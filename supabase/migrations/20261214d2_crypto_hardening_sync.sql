-- =============================================================================
-- KRYPTO d2 (zpevnění 2/4): přepočet požadavku, zápis převodu, vyřazení zmizelých převodů, upozornění obsluze, cron
--
-- Nahrazuje těla z b2 (_crypto_recalc_request, crypto_record_transfer, crypto_finish_request, crypto_sync_tick).
--   H1  přijato = jen POTVRZENÉ převody (received_crypto); nepotvrzené jen pending_crypto + stav „zachyceno“;
--       připraveno = součet převodů s dostatkem potvrzení (nepotvrzený / zmizelý převod už nic neblokuje);
--       nepotvrzený převod neviděný 60 min při úspěšném dotazu = 'dropped' (vrátí-li se, ožije); totéž log
--       ERC-20, který po reorganizaci zmizel z prohledaných bloků; požadavek bez peněz se vrátí do čekání / vyprší
--   H3  crypto_claim_notifications: požadavky poprvé „k rozhodnutí“ a nespárované převody → e-mail obsluze (edge)
--   M12 pozdní platba: jen při dnešním kurzu a nezačaté rezervaci, jinak k rozhodnutí
--   M13 hlídka stáří převodu i bez času bloku; L16 převod na znovu přidělenou adresu s částkou dřívějšího požadavku
--   L21 synchronizace 15 min bez úspěchu a čekají platby → e-mail obsluze (1× za 24 h) přímo ze SQL
--   L22 držení termínu po zachycení: jednou, o 6 h, až od 50 % částky; H2 sledování 30 dní jen s penězi (jinak 7)
-- Potřebuje d1. Idempotentní. STATE 3, 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._crypto_recalc_request(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_any numeric; v_conf_sum numeric; v_ok_sum numeric; v_conf integer; v_txids text[];
  v_ok boolean; v_conflict uuid; v_first timestamptz; v_acc boolean; v_need numeric; v_late text; v_rate crypto_rates%ROWTYPE; v_start timestamptz;
  v_tol numeric := public._crypto_setting('underpay_tolerance_pct', 1);
BEGIN
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF r.status IN ('paid', 'failed') THEN                      -- konečný stav: součty se už nemění
    RETURN jsonb_build_object('request_id', p_id, 'status', r.status, 'reason', r.reason, 'ready', false,
                              'received_crypto', r.received_crypto, 'confirmations', r.confirmations);
  END IF;
  SELECT COALESCE(sum(c), 0), COALESCE(sum(c) FILTER (WHERE confirmations >= 1), 0),
         COALESCE(sum(c) FILTER (WHERE confirmations >= r.min_confirmations), 0),
         min(confirmations) FILTER (WHERE confirmations >= 1), min(first_seen_at)
    INTO v_any, v_conf_sum, v_ok_sum, v_conf, v_first
    FROM (SELECT COALESCE(credit_amount, amount) AS c, confirmations, first_seen_at
            FROM crypto_transactions WHERE request_id = p_id AND status = 'matched') t;
  SELECT COALESCE(array_agg(txid ORDER BY f, i), '{}') INTO v_txids
    FROM (SELECT txid, min(first_seen_at) AS f, min(id) AS i FROM crypto_transactions
           WHERE request_id = p_id AND status = 'matched' GROUP BY txid) x;
  r.received_crypto := v_conf_sum; r.pending_crypto := v_any - v_conf_sum; r.txids := v_txids;
  r.confirmations := COALESCE(v_conf, CASE WHEN v_any > 0 THEN 0 END);
  v_acc := COALESCE((r.result->>'accept_underpaid')::boolean, false);

  IF v_any > 0 AND (r.status IN ('pending','expired','cancelled') OR (r.status = 'review' AND r.reason = 'underpaid')) THEN
    -- jiný otevřený požadavek téhož cíle (zákazník zatím zvolil jinou minci): bez peněz → zrušit; s penězi → obsluha
    SELECT id INTO v_conflict FROM crypto_payment_requests WHERE id <> p_id AND status IN ('pending','detected')
       AND ((r.order_id IS NOT NULL AND order_id = r.order_id) OR (r.booking_id IS NOT NULL AND booking_id = r.booking_id AND kind = r.kind))
     FOR UPDATE;
    IF v_conflict IS NOT NULL AND EXISTS (SELECT 1 FROM crypto_payment_requests WHERE id = v_conflict AND status = 'detected') THEN
      r.status := 'review'; r.reason := 'double_payment';
    ELSE
      IF v_conflict IS NOT NULL THEN
        UPDATE crypto_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'zaplaceno jiným požadavkem'
         WHERE id = v_conflict;
      END IF;
      r.status := 'detected'; r.reason := NULL; r.detected_at := COALESCE(r.detected_at, now());
    END IF;
    r.watch_until := GREATEST(r.watch_until, r.expires_at + interval '30 days');   -- s penězi sledovat 30 dní
  ELSIF v_any = 0 AND (r.status = 'detected' OR (r.status = 'review' AND r.reason = 'underpaid')) THEN
    -- převod zmizel (nahrazen / zahozen sítí) → zpět do čekání, po lhůtě vypršet; mimořádné držení termínu končí
    r.status := CASE WHEN r.expires_at <= now() THEN 'expired' ELSE 'pending' END;
    r.reason := NULL; r.detected_at := NULL; r.hold_extended_at := NULL; r.hold_until := LEAST(r.hold_until, r.expires_at);
  END IF;
  -- peníze jsou na cestě → termín držet: JEDNOU, o 6 h (K1 §5), až od poloviny částky (ne za drobné)
  IF r.status = 'detected' AND r.hold_extended_at IS NULL AND v_any >= r.amount_crypto * 0.5 THEN
    r.hold_extended_at := now(); r.hold_until := GREATEST(r.hold_until, now() + interval '6 hours');
  END IF;

  v_need := r.amount_crypto * (1 - v_tol / 100);
  v_ok := r.status = 'detected' AND (v_ok_sum >= v_need OR (v_acc AND v_ok_sum > 0 AND v_ok_sum = v_any));
  -- potvrzený nedoplatek po lhůtě (nic dalšího na cestě) → rozhodne obsluha
  IF r.status = 'detected' AND NOT v_ok AND v_any > 0 AND v_ok_sum = v_any AND r.expires_at <= now() THEN
    r.status := 'review'; r.reason := 'underpaid';
  END IF;
  -- M12: platba poprvé viděná víc než hodinu po lhůtě → sama se potvrdí jen při DNEŠNÍM kurzu a nezačaté rezervaci
  IF v_ok AND NOT v_acc AND COALESCE(r.result->>'late_ok', '') <> 'true' AND v_first > r.expires_at + interval '1 hour' THEN
    SELECT * INTO v_rate FROM crypto_rates WHERE asset = r.asset;
    IF v_rate.asset IS NULL OR v_rate.fetched_at < now() - interval '1 hour' THEN v_late := 'late_rate_unknown';
    ELSIF v_ok_sum * v_rate.czk < r.amount_czk * (1 - v_tol / 100) THEN v_late := 'late_rate';
    ELSIF r.kind = 'booking' THEN
      SELECT start_date INTO v_start FROM bookings WHERE id = r.booking_id;
      IF v_start IS NOT NULL AND v_start <= now() THEN v_late := 'late_started'; END IF;
    END IF;
    IF v_late IS NOT NULL THEN r.status := 'review'; r.reason := v_late; v_ok := false;
    ELSE r.result := COALESCE(r.result, '{}'::jsonb) || '{"late_ok":true}'::jsonb; END IF;
  END IF;
  UPDATE crypto_payment_requests SET received_crypto = r.received_crypto, pending_crypto = r.pending_crypto,
         confirmations = r.confirmations, txids = r.txids, status = r.status, reason = r.reason, detected_at = r.detected_at,
         hold_until = r.hold_until, hold_extended_at = r.hold_extended_at, watch_until = r.watch_until, result = r.result,
         last_checked_at = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('request_id', p_id, 'status', r.status, 'reason', r.reason, 'ready', v_ok,
                            'received_crypto', r.received_crypto, 'pending_crypto', r.pending_crypto, 'confirmations', r.confirmations);
END $$;

-- Jeden příchozí převod (opakované volání téhož převodu aktualizuje potvrzení a čas posledního spatření).
CREATE OR REPLACE FUNCTION public.crypto_record_transfer(p_asset text, p_txid text, p_idx integer, p_address text,
  p_from text, p_amount numeric, p_height bigint, p_time timestamptz, p_conf integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t crypto_transactions%ROWTYPE; v_req uuid; v_amt numeric; v_made timestamptz; v_note text;
BEGIN
  IF p_asset NOT IN (SELECT asset FROM crypto_wallets) OR COALESCE(p_amount, 0) <= 0 OR COALESCE(p_txid, '') = '' THEN
    RETURN jsonb_build_object('error', 'bad_input');
  END IF;
  INSERT INTO crypto_transactions (asset, txid, idx, address, from_address, amount, block_height, block_time, confirmations)
  VALUES (p_asset, p_txid, COALESCE(p_idx, 0), p_address, p_from, p_amount, p_height, p_time, GREATEST(COALESCE(p_conf, 0), 0))
  ON CONFLICT (asset, txid, idx) DO UPDATE SET confirmations = GREATEST(EXCLUDED.confirmations, 0),
     block_height = COALESCE(EXCLUDED.block_height, crypto_transactions.block_height),
     block_time = COALESCE(EXCLUDED.block_time, crypto_transactions.block_time), last_seen_at = now(),
     -- vyřazený převod se znovu objevil → projde párováním od začátku
     status = CASE WHEN crypto_transactions.status = 'dropped' THEN 'new' ELSE crypto_transactions.status END,
     request_id = CASE WHEN crypto_transactions.status = 'dropped' THEN NULL ELSE crypto_transactions.request_id END
  RETURNING * INTO t;
  UPDATE crypto_addresses SET funded = true WHERE asset = p_asset AND address = p_address AND NOT funded;

  IF t.request_id IS NULL AND t.status IN ('new', 'unmatched') THEN
    -- shoda: adresa (režim A) nebo přesná částka na pevné adrese (režim B), převod ne starší než požadavek
    -- (bez času bloku rozhoduje první spatření); otevřené mají přednost, pak nejstarší
    SELECT q.id, q.amount_crypto, q.created_at INTO v_req, v_amt, v_made FROM crypto_payment_requests q
     WHERE q.asset = p_asset AND (q.address = p_address OR (p_address ~ '^0x' AND lower(q.address) = lower(p_address)))
       AND q.watch_until > now()
       AND (q.status IN ('pending','detected','expired','cancelled') OR (q.status = 'review' AND q.reason = 'underpaid'))
       AND (q.match_mode = 'address'
            OR (q.amount_crypto = p_amount AND COALESCE(p_time, t.first_seen_at) >= q.created_at - interval '10 minutes'))
     ORDER BY (q.status IN ('pending','detected','review')) DESC, q.created_at
     LIMIT 1;
    -- adresa dřív patřila jinému požadavku a přišla přesně JEHO částka (opozdilec) → nepřipsat cizímu, rozhodne obsluha
    IF v_req IS NOT NULL AND v_amt <> p_amount AND EXISTS (SELECT 1 FROM crypto_payment_requests o
         WHERE o.asset = p_asset AND o.address = p_address AND o.id <> v_req AND o.match_mode = 'address'
           AND o.amount_crypto = p_amount AND o.created_at < v_made) THEN
      v_req := NULL; v_note := 'částka dřívějšího požadavku na téže adrese — nepřipsáno automaticky';
    END IF;
    IF v_req IS NULL THEN
      UPDATE crypto_transactions SET status = 'unmatched', note = COALESCE(v_note, note) WHERE id = t.id RETURNING * INTO t;
    ELSE
      UPDATE crypto_transactions SET status = 'matched', request_id = v_req WHERE id = t.id RETURNING * INTO t;
    END IF;
  END IF;
  IF t.request_id IS NULL OR t.status <> 'matched' THEN
    RETURN jsonb_build_object('tx_id', t.id, 'status', t.status, 'request_id', NULL, 'ready', false);
  END IF;
  RETURN jsonb_build_object('tx_id', t.id) || public._crypto_recalc_request(t.request_id);
END $$;

-- Po ÚSPĚŠNÉM dotazu na adresu: převody, které zdroj už neukazuje.
--   nepotvrzené (0 potvrzení) neviděné 60 min → vyřadit (nahrazeno vyšším poplatkem / vypadlo z fronty)
--   p_from_height…p_to_height = právě znovu prohledané bloky (Ethereum): log z nich, který 3 min nikdo neviděl → vyřadit
-- Převody zaplacených / uzavřených požadavků se nemění. Vrací dotčené požadavky (přepočtené).
CREATE OR REPLACE FUNCTION public.crypto_retire_unseen(p_asset text, p_address text, p_scan_started timestamptz,
  p_from_height bigint DEFAULT NULL, p_to_height bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ids uuid[]; v_n integer; v_id uuid; v_out jsonb := '[]'::jsonb;
BEGIN
  WITH gone AS (
    UPDATE crypto_transactions t SET status = 'dropped'
     WHERE t.asset = p_asset AND (t.address = p_address OR (p_address ~ '^0x' AND lower(t.address) = lower(p_address)))
       AND t.status IN ('new','matched','unmatched') AND t.last_seen_at < COALESCE(p_scan_started, now())
       AND ((t.confirmations = 0 AND t.last_seen_at < now() - interval '60 minutes')
            OR (p_from_height IS NOT NULL AND p_to_height IS NOT NULL AND t.block_height BETWEEN p_from_height AND p_to_height
                AND t.last_seen_at < now() - interval '3 minutes'))
       AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.id = t.request_id AND q.status IN ('paid','failed'))
    RETURNING t.request_id)
  SELECT count(*)::integer, array_agg(DISTINCT request_id) FILTER (WHERE request_id IS NOT NULL) INTO v_n, v_ids FROM gone;
  FOREACH v_id IN ARRAY COALESCE(v_ids, '{}'::uuid[]) LOOP
    v_out := v_out || jsonb_build_array(public._crypto_recalc_request(v_id));
  END LOOP;
  RETURN jsonb_build_object('dropped', COALESCE(v_n, 0), 'requests', v_out);
END $$;

-- Konečný stav po potvrzení cíle (paid / review / failed). Přeplatek > overpay_note_pct % a > overpay_note_czk Kč → followup.
-- p_result.ops_mail = true: e-mail obsluze už poslala edge (jinak ho pošle crypto_claim_notifications).
CREATE OR REPLACE FUNCTION public.crypto_finish_request(p_id uuid, p_status text, p_reason text DEFAULT NULL,
  p_followup text DEFAULT NULL, p_result jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_over numeric; v_follow text := p_followup;
BEGIN
  IF p_status NOT IN ('paid','review','failed') THEN RETURN jsonb_build_object('success', false, 'error', 'bad_status'); END IF;
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF r.status NOT IN ('detected','review') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', r.status);
  END IF;
  IF p_status = 'paid' AND v_follow IS NULL THEN
    v_over := round((r.received_crypto - r.amount_crypto) * r.rate_czk, 2);
    IF v_over > public._crypto_setting('overpay_note_czk', 50)
       AND v_over > r.amount_czk * public._crypto_setting('overpay_note_pct', 2) / 100 THEN v_follow := 'overpaid'; END IF;
  END IF;
  UPDATE crypto_payment_requests SET status = p_status, reason = NULLIF(left(COALESCE(p_reason, ''), 60), ''),
         followup = CASE WHEN v_follow = 'overpaid' THEN 'overpaid' ELSE followup END,
         result = COALESCE(result, '{}'::jsonb) || COALESCE(p_result, '{}'::jsonb),
         review_notified_at = CASE WHEN p_status = 'review' AND COALESCE((p_result->>'ops_mail')::boolean, false) THEN clock_timestamp() ELSE review_notified_at END,
         paid_at = CASE WHEN p_status = 'paid' THEN now() ELSE paid_at END, last_checked_at = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('success', true, 'followup', v_follow);
END $$;

-- H3: co má obsluha dostat e-mailem (každý řádek jednou). Volá edge crypto-sync na konci běhu a po akcích Velínu.
CREATE OR REPLACE FUNCTION public.crypto_claim_notifications()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_req jsonb; v_tx jsonb;
BEGIN
  WITH c AS (UPDATE crypto_payment_requests SET review_notified_at = now()
              WHERE id IN (SELECT id FROM crypto_payment_requests WHERE status = 'review' AND review_notified_at IS NULL
                            ORDER BY review_at NULLS FIRST LIMIT 20 FOR UPDATE SKIP LOCKED)
             RETURNING id, kind, booking_id, order_id, asset, amount_czk, amount_crypto, received_crypto, pending_crypto, txids, reason)
  SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb) INTO v_req FROM c;
  WITH c AS (UPDATE crypto_transactions SET ops_notified_at = now()
              WHERE id IN (SELECT id FROM crypto_transactions WHERE status = 'unmatched' AND ops_notified_at IS NULL
                              AND (confirmations >= 1 OR first_seen_at < now() - interval '15 minutes')
                            ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED)
             RETURNING id, asset, txid, amount, confirmations, note)
  SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb) INTO v_tx FROM c;
  RETURN jsonb_build_object('requests', v_req, 'transfers', v_tx);
END $$;

-- Cron každou minutu: vypršení + spuštění edge crypto-sync. L21: čekají platby a synchronizace 15 min neuspěla → e-mail.
CREATE OR REPLACE FUNCTION public.crypto_sync_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text; v_key text; v_ok timestamptz; v_n integer;
BEGIN
  BEGIN PERFORM public.crypto_expire_requests();
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'crypto_sync_tick: crypto_expire_requests: %', SQLERRM; END;
  IF NOT EXISTS (SELECT 1 FROM crypto_wallets WHERE enabled)
     AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests WHERE status IN ('pending','detected','review') OR watch_until > now()) THEN
    RETURN;
  END IF;
  BEGIN
    SELECT count(*) INTO v_n FROM crypto_payment_requests WHERE status IN ('pending','detected') AND created_at < now() - interval '15 minutes';
    SELECT last_ok_at INTO v_ok FROM crypto_sync_state WHERE id = 1;
    IF v_n > 0 AND (v_ok IS NULL OR v_ok < now() - interval '15 minutes') AND public.crypto_alert_due('stalled', 24) THEN
      PERFORM public._crypto_ops_mail('⚠️ Krypto: synchronizace plateb neběží',
        format('<p>Na platbu kryptoměnou čeká <strong>%s</strong> požadavků, ale synchronizace se sítí naposledy úspěšně doběhla <strong>%s</strong>. '
          || 'Platby se nepotvrzují (peníze nejsou ztracené — po obnově se dohledají). Zkontrolujte Velín → Finance → Krypto a běh funkce crypto-sync.</p>',
          v_n, COALESCE(to_char(v_ok AT TIME ZONE 'Europe/Prague', 'DD.MM.YYYY HH24:MI'), 'nikdy')));
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'crypto_sync_tick: stall check: %', SQLERRM; END;
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  IF COALESCE(v_url, '') = '' OR COALESCE(v_key, '') = '' THEN
    RAISE WARNING 'crypto_sync_tick: app_settings supabase_url/service_role_key chybí';
    RETURN;
  END IF;
  PERFORM net.http_post(url := v_url || '/functions/v1/crypto-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{"action":"sync"}'::jsonb, timeout_milliseconds := 55000);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_crypto_recalc_request(uuid)',
    'crypto_record_transfer(text, text, integer, text, text, numeric, bigint, timestamptz, integer)',
    'crypto_retire_unseen(text, text, timestamptz, bigint, bigint)', 'crypto_finish_request(uuid, text, text, text, jsonb)',
    'crypto_claim_notifications()', 'crypto_sync_tick()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
