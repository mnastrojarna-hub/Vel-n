-- =============================================================================
-- KRYPTO b3 (4/6): Velín — přehled, ruční párování, peněženky (jen superadmin), nastavení
--
-- Potřebuje a, b1, b2. Každá akce se zapisuje do admin_audit_log; veřejný klíč ani adresa peněženky se do auditu
-- NEZAPISUJÍ (jen „změněno“). Samotné potvrzení cíle po ručním spárování udělá edge crypto-sync (akce process)
-- stejnými rutinami jako automatika. Idempotentní. STATE 3, 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.admin_crypto_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  RETURN jsonb_build_object(
    'review', (SELECT count(*) FROM crypto_payment_requests WHERE status = 'review'),
    'failed_open', (SELECT count(*) FROM crypto_payment_requests r WHERE status = 'failed'
                     AND NOT EXISTS (SELECT 1 FROM crypto_refunds f WHERE f.request_id = r.id AND f.status <> 'cancelled')),
    'overpaid', (SELECT count(*) FROM crypto_payment_requests WHERE followup = 'overpaid' AND followup_done_at IS NULL),
    'unmatched', (SELECT count(*) FROM crypto_transactions WHERE status = 'unmatched'),
    'refunds_awaiting_address', (SELECT count(*) FROM crypto_refunds WHERE status = 'awaiting_address'),
    'refunds_ready', (SELECT count(*) FROM crypto_refunds WHERE status = 'ready'),
    'refunds_overdue', (SELECT count(*) FROM crypto_refunds WHERE status IN ('awaiting_address','ready') AND due_at < now()),
    'sync', (SELECT jsonb_build_object('last_run_at', last_run_at, 'last_ok_at', last_ok_at, 'last_error', last_error,
               'last_error_at', last_error_at, 'consecutive_failures', consecutive_failures) FROM crypto_sync_state WHERE id = 1),
    'assets', (SELECT COALESCE(jsonb_agg(jsonb_build_object('asset', w.asset, 'enabled', w.enabled, 'mode', w.mode,
               'verified', w.verified_at IS NOT NULL, 'min_confirmations', w.min_confirmations,
               'rate_czk', r.czk, 'rate_at', r.fetched_at,
               'open_requests', (SELECT count(*) FROM crypto_payment_requests q WHERE q.asset = w.asset AND q.status IN ('pending','detected')),
               'free_addresses', CASE WHEN w.mode = 'xpub' THEN (SELECT count(*) FROM crypto_addresses a WHERE a.asset = w.asset
                   AND NOT a.funded AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address)) END)
               ORDER BY w.sort_order), '[]'::jsonb)
               FROM crypto_wallets w LEFT JOIN crypto_rates r ON r.asset = w.asset));
END $$;

-- Ruční spárování nespárovaného převodu s požadavkem; p_accept = přijmout i nižší částku.
CREATE OR REPLACE FUNCTION public.admin_crypto_pair_transaction(p_tx_id bigint, p_request_id uuid, p_accept boolean DEFAULT false,
                                                                p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t crypto_transactions%ROWTYPE; r crypto_payment_requests%ROWTYPE; v_res jsonb;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO t FROM crypto_transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF t.status NOT IN ('new','unmatched','ignored') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', t.status); END IF;
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'target_not_found'); END IF;
  IF r.asset <> t.asset THEN RETURN jsonb_build_object('success', false, 'error', 'asset_mismatch'); END IF;
  IF r.status IN ('paid','failed') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', r.status); END IF;
  UPDATE crypto_transactions SET status = 'matched', request_id = r.id, resolved_by = auth.uid(), resolved_at = now(),
         note = NULLIF(left(btrim(COALESCE(p_note, '')), 500), '') WHERE id = p_tx_id;
  IF COALESCE(p_accept, false) THEN
    UPDATE crypto_payment_requests SET result = COALESCE(result, '{}'::jsonb) || '{"accept_underpaid":true}'::jsonb WHERE id = r.id;
  END IF;
  v_res := public._crypto_recalc_request(r.id);
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_transaction_paired', 'crypto_payment_request', r.id,
    jsonb_build_object('tx_id', p_tx_id, 'status', t.status),
    jsonb_build_object('tx_id', p_tx_id, 'txid', t.txid, 'amount', t.amount, 'asset', t.asset, 'accept', COALESCE(p_accept, false), 'note', p_note));
  RETURN jsonb_build_object('success', true) || v_res;
END $$;

CREATE OR REPLACE FUNCTION public.admin_crypto_ignore_transaction(p_tx_id bigint, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t crypto_transactions%ROWTYPE;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO t FROM crypto_transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF t.status NOT IN ('new','unmatched') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', t.status); END IF;
  UPDATE crypto_transactions SET status = 'ignored', resolved_by = auth.uid(), resolved_at = now(),
         note = NULLIF(left(btrim(COALESCE(p_note, '')), 500), '') WHERE id = p_tx_id;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_transaction_ignored', 'crypto_transaction', NULL,
    jsonb_build_object('tx_id', p_tx_id, 'status', t.status), jsonb_build_object('txid', t.txid, 'amount', t.amount, 'asset', t.asset, 'note', p_note));
  RETURN jsonb_build_object('success', true);
END $$;

-- Rozhodnutí obsluhy o požadavku: accept (přijmout nižší částku → potvrdí edge), refund (vrátit celé přijaté —
-- duplicita / pozdní platba; založí krypto vratku bez dobropisu), dismiss (bez peněz → zavřít), followup_done (přeplatek vyřízen).
CREATE OR REPLACE FUNCTION public.admin_crypto_resolve_request(p_request_id uuid, p_action text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_res jsonb := '{}'::jsonb; v_ref uuid;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF p_action = 'accept' AND r.status = 'review' AND r.reason = 'underpaid' THEN
    UPDATE crypto_payment_requests SET status = 'detected', reason = NULL,
           result = COALESCE(result, '{}'::jsonb) || '{"accept_underpaid":true}'::jsonb WHERE id = r.id;
    v_res := public._crypto_recalc_request(r.id);
  ELSIF p_action = 'refund' AND r.status IN ('review','failed') AND r.received_crypto > 0 THEN
    IF EXISTS (SELECT 1 FROM crypto_refunds WHERE request_id = r.id AND status <> 'cancelled') THEN
      RETURN jsonb_build_object('success', false, 'error', 'refund_exists');
    END IF;
    INSERT INTO crypto_refunds (booking_id, order_id, request_id, asset, amount_czk, rate_czk, amount_crypto, due_at, note)
    VALUES (r.booking_id, r.order_id, r.id, r.asset, GREATEST(round(r.received_crypto * r.rate_czk, 2), 0.01), r.rate_czk,
            r.received_crypto, now() + make_interval(days => public._crypto_setting('refund_days', 30)::integer),
            'vrácení celé platby (' || COALESCE(r.reason, r.status) || ')')
    RETURNING id INTO v_ref;
    UPDATE crypto_payment_requests SET status = 'failed', reason = COALESCE(reason, 'refunded') WHERE id = r.id;
    v_res := jsonb_build_object('refund_id', v_ref);
  ELSIF p_action = 'dismiss' AND r.status IN ('review','pending','expired') AND r.received_crypto = 0 THEN
    UPDATE crypto_payment_requests SET status = 'cancelled' WHERE id = r.id;
  ELSIF p_action = 'followup_done' AND r.followup IS NOT NULL AND r.followup_done_at IS NULL THEN
    UPDATE crypto_payment_requests SET followup_done_at = now() WHERE id = r.id;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed', 'status', r.status);
  END IF;
  UPDATE crypto_payment_requests SET note = COALESCE(note || ' · ', '') || p_action || COALESCE(': ' || NULLIF(left(btrim(COALESCE(p_note, '')), 300), ''), '')
   WHERE id = r.id;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_request_' || p_action, 'crypto_payment_request', r.id,
    jsonb_build_object('status', r.status, 'reason', r.reason, 'received_crypto', r.received_crypto),
    jsonb_build_object('note', p_note) || v_res);
  RETURN jsonb_build_object('success', true) || v_res;
END $$;

-- Peněženka (jen superadmin). Každá změna zruší ověření a minci vypne; změna veřejného klíče smaže zásobu adres
-- (jen když žádný požadavek té mince není otevřený). Formát kontroluje i edge (odvození adres).
CREATE OR REPLACE FUNCTION public.admin_crypto_wallet_save(p_asset text, p_mode text, p_xpub text DEFAULT NULL, p_address text DEFAULT NULL,
  p_addr_type text DEFAULT 'p2wpkh', p_min_conf integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w crypto_wallets%ROWTYPE; v_xpub text := NULLIF(btrim(COALESCE(p_xpub, '')), ''); v_addr text := NULLIF(btrim(COALESCE(p_address, '')), '');
BEGIN
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO w FROM crypto_wallets WHERE asset = p_asset FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF p_mode NOT IN ('xpub','static') OR (p_mode = 'xpub' AND p_asset NOT IN ('btc','ltc','dgb')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_mode');
  END IF;
  IF p_mode = 'xpub' AND (v_xpub IS NULL OR v_xpub !~ '^[1-9A-HJ-NP-Za-km-z]{100,120}$') THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_xpub');
  END IF;
  IF p_mode = 'static' AND (v_addr IS NULL OR v_addr !~ '^[A-Za-z0-9]{25,100}$') THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_address');
  END IF;
  IF p_addr_type NOT IN ('p2wpkh','p2pkh') OR (p_min_conf IS NOT NULL AND p_min_conf NOT BETWEEN 1 AND 200) THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_params');
  END IF;
  IF (w.mode, w.xpub, w.address, w.addr_type) IS DISTINCT FROM (p_mode, CASE WHEN p_mode = 'xpub' THEN v_xpub END,
                                                               CASE WHEN p_mode = 'static' THEN v_addr END, p_addr_type) THEN
    IF EXISTS (SELECT 1 FROM crypto_payment_requests WHERE asset = p_asset AND status IN ('pending','detected')) THEN
      RETURN jsonb_build_object('success', false, 'error', 'open_requests');
    END IF;
    DELETE FROM crypto_addresses WHERE asset = p_asset;
    UPDATE crypto_wallets SET mode = p_mode, xpub = CASE WHEN p_mode = 'xpub' THEN v_xpub END,
           address = CASE WHEN p_mode = 'static' THEN v_addr END, addr_type = p_addr_type,
           enabled = false, verified_at = NULL, verified_by = NULL WHERE asset = p_asset;
  END IF;
  UPDATE crypto_wallets SET min_confirmations = COALESCE(p_min_conf, min_confirmations), updated_at = now(), updated_by = auth.uid()
   WHERE asset = p_asset;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_wallet_saved', 'crypto_wallet', NULL,
    jsonb_build_object('asset', p_asset, 'mode', w.mode, 'enabled', w.enabled, 'min_confirmations', w.min_confirmations),
    jsonb_build_object('asset', p_asset, 'mode', p_mode, 'addr_type', p_addr_type, 'min_confirmations', p_min_conf,
      'key_changed', (w.xpub IS DISTINCT FROM v_xpub OR w.address IS DISTINCT FROM v_addr)));
  RETURN jsonb_build_object('success', true);
END $$;

-- Majitel potvrdil, že první adresy (zobrazené z odvození) vidí ve své peněžence.
CREATE OR REPLACE FUNCTION public.admin_crypto_wallet_verify(p_asset text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w crypto_wallets%ROWTYPE;
BEGIN
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO w FROM crypto_wallets WHERE asset = p_asset FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF (w.mode = 'xpub' AND (w.xpub IS NULL OR NOT EXISTS (SELECT 1 FROM crypto_addresses WHERE asset = p_asset AND idx = 0)))
     OR (w.mode = 'static' AND w.address IS NULL) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_ready');
  END IF;
  UPDATE crypto_wallets SET verified_at = now(), verified_by = auth.uid(), updated_at = now(), updated_by = auth.uid() WHERE asset = p_asset;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_wallet_verified', 'crypto_wallet', NULL, NULL, jsonb_build_object('asset', p_asset, 'mode', w.mode));
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_crypto_wallet_enable(p_asset text, p_on boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w crypto_wallets%ROWTYPE;
BEGIN
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO w FROM crypto_wallets WHERE asset = p_asset FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF COALESCE(p_on, false) AND w.verified_at IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_verified'); END IF;
  UPDATE crypto_wallets SET enabled = COALESCE(p_on, false), updated_at = now(), updated_by = auth.uid() WHERE asset = p_asset;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_wallet_enabled', 'crypto_wallet', NULL, jsonb_build_object('asset', p_asset, 'enabled', w.enabled),
          jsonb_build_object('asset', p_asset, 'enabled', COALESCE(p_on, false)));
  RETURN jsonb_build_object('success', true);
END $$;

-- Netajné nastavení (jen povolené klíče a rozsahy).
CREATE OR REPLACE FUNCTION public.admin_crypto_settings_save(p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old jsonb; v_new jsonb := '{}'::jsonb; k text; v numeric;
  lim CONSTANT jsonb := '{"quote_minutes_booking":[30,1440],"quote_minutes_other":[30,10080],"underpay_tolerance_pct":[0,5],
    "refund_days":[1,90],"min_czk":[1,100000],"rate_max_age_minutes":[5,60],"overpay_note_pct":[0,50],"overpay_note_czk":[0,10000]}';
BEGIN
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  FOR k IN SELECT jsonb_object_keys(COALESCE(p_patch, '{}'::jsonb)) LOOP
    IF NOT lim ? k OR jsonb_typeof(p_patch->k) <> 'number' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_key', 'key', k); END IF;
    v := (p_patch->>k)::numeric;
    IF v < (lim->k->>0)::numeric OR v > (lim->k->>1)::numeric THEN RETURN jsonb_build_object('success', false, 'error', 'out_of_range', 'key', k); END IF;
    v_new := v_new || jsonb_build_object(k, v);
  END LOOP;
  SELECT value INTO v_old FROM app_settings WHERE key = 'crypto_payments' FOR UPDATE;
  INSERT INTO app_settings (key, value) VALUES ('crypto_payments', COALESCE(v_old, '{}'::jsonb) || v_new)
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_settings_saved', 'app_settings', NULL, v_old, v_new);
  RETURN jsonb_build_object('success', true);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_crypto_overview()', 'admin_crypto_pair_transaction(bigint, uuid, boolean, text)',
    'admin_crypto_ignore_transaction(bigint, text)', 'admin_crypto_resolve_request(uuid, text, text)',
    'admin_crypto_wallet_save(text, text, text, text, text, integer)', 'admin_crypto_wallet_verify(text)',
    'admin_crypto_wallet_enable(text, boolean)', 'admin_crypto_settings_save(jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
