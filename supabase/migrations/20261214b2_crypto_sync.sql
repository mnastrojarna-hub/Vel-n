-- =============================================================================
-- KRYPTO b2 (3/6): synchronizace s blockchainem (volá jen edge crypto-sync = service_role) + cron
--
-- Edge stáhne kurzy a příchozí převody, každý převod zapíše crypto_record_transfer; požadavek „ready“
-- potvrdí stejnými rutinami jako kartu / převod a pak zavolá crypto_finish_request. Idempotentní. STATE 3, 5 (cron), 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.crypto_sync_begin(p_lease_seconds integer DEFAULT 120)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s crypto_sync_state%ROWTYPE;
BEGIN
  UPDATE crypto_sync_state
     SET lease_until = now() + make_interval(secs => GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600))),
         last_run_at = now(), updated_at = now()
   WHERE id = 1 AND (lease_until IS NULL OR lease_until < now())
   RETURNING * INTO s;
  IF NOT FOUND THEN RETURN jsonb_build_object('acquired', false); END IF;
  RETURN jsonb_build_object('acquired', true, 'cursors', s.cursors);
END $$;

-- Konec běhu. Vrací alert/recovered/rates_alert → provozní e-mail pošle edge (nejvýš 1× za 24 h, ne každou minutu).
CREATE OR REPLACE FUNCTION public.crypto_sync_end(p_ok boolean, p_error text DEFAULT NULL, p_cursors jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s crypto_sync_state%ROWTYPE; v_alert boolean := false; v_recovered boolean := false;
  v_rates_alert boolean := false; v_stale text[];
BEGIN
  SELECT * INTO s FROM crypto_sync_state WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'no_state'); END IF;
  SELECT array_agg(w.asset ORDER BY w.sort_order) INTO v_stale FROM crypto_wallets w
    LEFT JOIN crypto_rates r ON r.asset = w.asset
   WHERE w.enabled AND (r.fetched_at IS NULL OR r.fetched_at < now() - interval '30 minutes');
  v_rates_alert := v_stale IS NOT NULL AND (s.rates_alert_at IS NULL OR s.rates_alert_at < now() - interval '24 hours');
  IF p_ok IS TRUE THEN
    v_recovered := s.failure_alert_at IS NOT NULL;
    UPDATE crypto_sync_state SET last_ok_at = now(), consecutive_failures = 0, last_error = NULL, failure_alert_at = NULL,
           lease_until = NULL, cursors = cursors || COALESCE(p_cursors, '{}'::jsonb),
           rates_alert_at = CASE WHEN v_stale IS NULL THEN NULL WHEN v_rates_alert THEN now() ELSE rates_alert_at END,
           updated_at = now()
     WHERE id = 1;
  ELSE
    v_alert := s.consecutive_failures + 1 >= 5 AND (s.failure_alert_at IS NULL OR s.failure_alert_at < now() - interval '24 hours');
    UPDATE crypto_sync_state SET consecutive_failures = consecutive_failures + 1,
           last_error = left(COALESCE(p_error, 'unknown'), 500), last_error_at = now(), lease_until = NULL,
           cursors = cursors || COALESCE(p_cursors, '{}'::jsonb),
           failure_alert_at = CASE WHEN v_alert THEN now() ELSE failure_alert_at END,
           rates_alert_at = CASE WHEN v_rates_alert THEN now() ELSE rates_alert_at END, updated_at = now()
     WHERE id = 1;
  END IF;
  RETURN jsonb_build_object('success', true, 'alert', v_alert, 'recovered', v_recovered,
    'failures', CASE WHEN p_ok IS TRUE THEN 0 ELSE s.consecutive_failures + 1 END,
    'rates_alert', v_rates_alert, 'stale_assets', to_jsonb(COALESCE(v_stale, '{}'::text[])));
END $$;

-- Kurzy: [{asset, czk, sources}] — neplatné řádky se přeskočí
CREATE OR REPLACE FUNCTION public.crypto_upsert_rates(p_rates jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  INSERT INTO crypto_rates (asset, czk, sources, fetched_at)
  SELECT e->>'asset', (e->>'czk')::numeric, e->'sources', now()
    FROM jsonb_array_elements(COALESCE(p_rates, '[]'::jsonb)) e
   WHERE e->>'asset' IN (SELECT asset FROM crypto_wallets) AND (e->>'czk') ~ '^[0-9]+(\.[0-9]+)?$' AND (e->>'czk')::numeric > 0
  ON CONFLICT (asset) DO UPDATE SET czk = EXCLUDED.czk, sources = EXCLUDED.sources, fetched_at = EXCLUDED.fetched_at;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Zásoba adres z veřejného klíče: [{idx, address}]. Jiná adresa na existujícím idx = chyba odvození → nic nezapíše.
CREATE OR REPLACE FUNCTION public.crypto_fill_addresses(p_asset text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; v_bad integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM crypto_wallets WHERE asset = p_asset AND mode = 'xpub') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_xpub');
  END IF;
  SELECT count(*) INTO v_bad FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) e
    JOIN crypto_addresses a ON a.asset = p_asset AND a.idx = (e->>'idx')::integer
   WHERE a.address <> e->>'address';
  IF v_bad > 0 THEN RETURN jsonb_build_object('success', false, 'error', 'address_mismatch', 'count', v_bad); END IF;
  INSERT INTO crypto_addresses (asset, idx, address)
  SELECT p_asset, (e->>'idx')::integer, btrim(e->>'address') FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) e
   WHERE (e->>'idx') ~ '^[0-9]+$' AND COALESCE(btrim(e->>'address'), '') <> ''
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'inserted', n,
    'free', (SELECT count(*) FROM crypto_addresses a WHERE a.asset = p_asset AND NOT a.funded
              AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address)),
    'max_idx', (SELECT max(idx) FROM crypto_addresses WHERE asset = p_asset));
END $$;

-- Přepočet požadavku ze spárovaných převodů → {status, ready}. ready = dost potvrzení A částka v toleranci
-- (nebo nižší částku přijala obsluha: result.accept_underpaid).
CREATE OR REPLACE FUNCTION public._crypto_recalc_request(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_sum numeric; v_conf integer; v_txids text[]; v_ok boolean; v_conflict uuid;
  v_tol numeric := public._crypto_setting('underpay_tolerance_pct', 1);
BEGIN
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  SELECT COALESCE(sum(amount), 0), min(confirmations), COALESCE(array_agg(DISTINCT txid), '{}')
    INTO v_sum, v_conf, v_txids FROM crypto_transactions WHERE request_id = p_id AND status = 'matched';
  r.received_crypto := v_sum; r.confirmations := v_conf; r.txids := v_txids;
  IF v_sum > 0 AND (r.status IN ('pending','expired','cancelled') OR (r.status = 'review' AND r.reason = 'underpaid')) THEN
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
      r.hold_until := GREATEST(r.hold_until, now() + interval '24 hours');   -- peníze jsou na cestě → termín držet
    END IF;
  END IF;
  v_ok := r.status = 'detected' AND COALESCE(v_conf, 0) >= r.min_confirmations
          AND (v_sum >= r.amount_crypto * (1 - v_tol / 100) OR COALESCE((r.result->>'accept_underpaid')::boolean, false));
  -- potvrzený nedoplatek po lhůtě → rozhodne obsluha (v režimu adres se doplatek na tutéž adresu přičte sám)
  IF r.status = 'detected' AND NOT v_ok AND COALESCE(v_conf, 0) >= r.min_confirmations AND r.expires_at <= now() THEN
    r.status := 'review'; r.reason := 'underpaid';
  END IF;
  UPDATE crypto_payment_requests SET received_crypto = r.received_crypto, confirmations = r.confirmations, txids = r.txids,
         status = r.status, reason = r.reason, detected_at = r.detected_at, hold_until = r.hold_until, last_checked_at = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('request_id', p_id, 'status', r.status, 'reason', r.reason, 'ready', v_ok,
                            'received_crypto', v_sum, 'confirmations', v_conf);
END $$;

-- Jeden příchozí převod (opakované volání téhož převodu jen aktualizuje potvrzení).
CREATE OR REPLACE FUNCTION public.crypto_record_transfer(p_asset text, p_txid text, p_idx integer, p_address text,
  p_from text, p_amount numeric, p_height bigint, p_time timestamptz, p_conf integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t crypto_transactions%ROWTYPE; v_req uuid; v_mode text;
BEGIN
  IF p_asset NOT IN (SELECT asset FROM crypto_wallets) OR COALESCE(p_amount, 0) <= 0 OR COALESCE(p_txid, '') = '' THEN
    RETURN jsonb_build_object('error', 'bad_input');
  END IF;
  INSERT INTO crypto_transactions (asset, txid, idx, address, from_address, amount, block_height, block_time, confirmations)
  VALUES (p_asset, p_txid, COALESCE(p_idx, 0), p_address, p_from, p_amount, p_height, p_time, GREATEST(COALESCE(p_conf, 0), 0))
  ON CONFLICT (asset, txid, idx) DO UPDATE SET confirmations = GREATEST(EXCLUDED.confirmations, 0),
     block_height = COALESCE(EXCLUDED.block_height, crypto_transactions.block_height),
     block_time = COALESCE(EXCLUDED.block_time, crypto_transactions.block_time)
  RETURNING * INTO t;
  UPDATE crypto_addresses SET funded = true WHERE asset = p_asset AND address = p_address AND NOT funded;

  IF t.request_id IS NULL AND t.status IN ('new', 'unmatched') THEN
    SELECT mode INTO v_mode FROM crypto_wallets WHERE asset = p_asset;
    -- shoda: adresa (režim A) nebo přesná částka na pevné adrese (režim B); otevřené mají přednost, pak nejstarší
    SELECT id INTO v_req FROM crypto_payment_requests q
     WHERE q.asset = p_asset AND q.address = p_address AND q.watch_until > now()
       AND (q.status IN ('pending','detected','expired','cancelled') OR (q.status = 'review' AND q.reason = 'underpaid'))
       AND (q.match_mode = 'address'
            OR (q.amount_crypto = p_amount AND (p_time IS NULL OR p_time >= q.created_at - interval '10 minutes')))
     ORDER BY (q.status IN ('pending','detected','review')) DESC, q.created_at
     LIMIT 1;
    IF v_req IS NULL THEN
      UPDATE crypto_transactions SET status = 'unmatched' WHERE id = t.id RETURNING * INTO t;
    ELSE
      UPDATE crypto_transactions SET status = 'matched', request_id = v_req WHERE id = t.id RETURNING * INTO t;
    END IF;
  END IF;
  IF t.request_id IS NULL OR t.status <> 'matched' THEN
    RETURN jsonb_build_object('tx_id', t.id, 'status', t.status, 'request_id', NULL, 'ready', false);
  END IF;
  RETURN jsonb_build_object('tx_id', t.id) || public._crypto_recalc_request(t.request_id);
END $$;

-- Konečný stav po potvrzení cíle (paid / review / failed). Přeplatek > overpay_note_pct % a > overpay_note_czk Kč → followup.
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
         paid_at = CASE WHEN p_status = 'paid' THEN now() ELSE paid_at END, last_checked_at = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('success', true, 'followup', v_follow);
END $$;

-- Vypršení čekajících (bez peněz). Adresa / částka se sleduje dál do watch_until.
CREATE OR REPLACE FUNCTION public.crypto_expire_requests()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE crypto_payment_requests SET status = 'expired' WHERE status = 'pending' AND expires_at <= now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Cron každou minutu: vypršení (čisté SQL) + spuštění edge crypto-sync (vzor fio_sync_tick).
-- Dokud žádná mince není zapnutá, edge se nevolá vůbec (nic se nesleduje, žádné zbytečné volání).
CREATE OR REPLACE FUNCTION public.crypto_sync_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text; v_key text;
BEGIN
  BEGIN PERFORM public.crypto_expire_requests();
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'crypto_sync_tick: crypto_expire_requests: %', SQLERRM; END;
  IF NOT EXISTS (SELECT 1 FROM crypto_wallets WHERE enabled)
     AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests WHERE status IN ('pending','detected','review') OR watch_until > now()) THEN
    RETURN;
  END IF;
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
  FOREACH f IN ARRAY ARRAY['crypto_sync_begin(integer)', 'crypto_sync_end(boolean, text, jsonb)', 'crypto_upsert_rates(jsonb)',
    'crypto_fill_addresses(text, jsonb)', '_crypto_recalc_request(uuid)',
    'crypto_record_transfer(text, text, integer, text, text, numeric, bigint, timestamptz, integer)',
    'crypto_finish_request(uuid, text, text, text, jsonb)', 'crypto_expire_requests()', 'crypto_sync_tick()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

DO $$
BEGIN
  BEGIN
    PERFORM cron.unschedule('crypto-sync');
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  PERFORM cron.schedule('crypto-sync', '* * * * *', $cron$ SELECT public.crypto_sync_tick(); $cron$);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'cron.schedule selhalo (pg_cron nedostupné?): %', SQLERRM;
END $$;
