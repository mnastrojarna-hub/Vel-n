-- =============================================================================
-- KRYPTO d4 (zpevnění): rozhodnutí obsluhy — fronta „ke kontrole“, párování převodu, nastavení
--
-- Nahrazuje těla z b3 (admin_crypto_pair_transaction, admin_crypto_resolve_request, admin_crypto_settings_save).
--   M10 accept / retry pro každý důvod (i pro „failed“ bez vratky), to_review pro zaseknutý „zachyceno“, čisté kódy
--       chyb místo 23505, párování převodu JINÉ mince s výslovným potvrzením (admin_crypto_pair_cross)
--   M14 vratka z fronty: e-mail zákazníkovi s odkazem na zadání adresy odejde ze serveru (edge crypto-sync)
--   H2  nové klíče nastavení (stropy zakládání)
-- Potřebuje d1–d3. Idempotentní. STATE 3, 6.
-- =============================================================================

-- Ruční spárování převodu s požadavkem TÉŽE mince; p_accept = přijmout i nižší částku. Jiná mince → asset_mismatch
-- s nabídkou admin_crypto_pair_cross (obsluha musí výslovně potvrdit přepočet).
CREATE OR REPLACE FUNCTION public.admin_crypto_pair_transaction(p_tx_id bigint, p_request_id uuid, p_accept boolean DEFAULT false,
                                                                p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public._crypto_pair(p_tx_id, p_request_id, COALESCE(p_accept, false), p_note, false);
END $$;

CREATE OR REPLACE FUNCTION public.admin_crypto_pair_cross(p_tx_id bigint, p_request_id uuid, p_confirm boolean,
                                                          p_accept boolean DEFAULT false, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_confirm IS NOT TRUE THEN RETURN jsonb_build_object('success', false, 'error', 'confirm_required'); END IF;
  RETURN public._crypto_pair(p_tx_id, p_request_id, COALESCE(p_accept, false), p_note, true);
END $$;

-- Společné tělo párování. Jiná mince: připsaná částka = množství × dnešní kurz mince převodu ÷ kurz požadavku.
CREATE OR REPLACE FUNCTION public._crypto_pair(p_tx_id bigint, p_request_id uuid, p_accept boolean, p_note text, p_cross boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t crypto_transactions%ROWTYPE; r crypto_payment_requests%ROWTYPE; v_res jsonb; v_credit numeric; v_rate crypto_rates%ROWTYPE;
  v_other uuid;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO t FROM crypto_transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF t.status NOT IN ('new','unmatched','ignored') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', t.status); END IF;
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'target_not_found'); END IF;
  IF r.status IN ('paid','failed') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', r.status); END IF;
  IF r.asset <> t.asset THEN
    SELECT * INTO v_rate FROM crypto_rates WHERE asset = t.asset;
    IF v_rate.asset IS NULL OR v_rate.fetched_at < now() - interval '1 hour' THEN
      RETURN jsonb_build_object('success', false, 'error', CASE WHEN p_cross THEN 'rate_stale' ELSE 'asset_mismatch' END, 'tx_asset', t.asset, 'request_asset', r.asset);
    END IF;
    v_credit := trunc(t.amount * v_rate.czk / r.rate_czk, 8);
    IF NOT p_cross THEN
      RETURN jsonb_build_object('success', false, 'error', 'asset_mismatch', 'tx_asset', t.asset, 'request_asset', r.asset,
        'credit_amount', v_credit, 'value_czk', round(t.amount * v_rate.czk, 2), 'confirm_with', 'admin_crypto_pair_cross');
    END IF;
    IF v_credit <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'nothing_to_credit'); END IF;
  END IF;
  -- přijetí vrací požadavek do zpracování → jiný čekající požadavek téhož cíle nejdřív zrušit (jinak 23505)
  IF p_accept AND r.status = 'review' THEN
    v_res := public._crypto_reopen(r.id, true);
    IF v_res->>'success' = 'false' THEN RETURN v_res; END IF;
  END IF;
  UPDATE crypto_transactions SET status = 'matched', request_id = r.id, resolved_by = auth.uid(), resolved_at = now(),
         credit_amount = v_credit, note = NULLIF(left(btrim(COALESCE(p_note, '')), 500), '') WHERE id = p_tx_id;
  IF p_accept AND r.status <> 'review' THEN
    UPDATE crypto_payment_requests SET result = COALESCE(result, '{}'::jsonb) || '{"accept_underpaid":true,"staff_accepted":true}'::jsonb WHERE id = r.id;
  END IF;
  IF v_credit IS NOT NULL THEN
    UPDATE crypto_payment_requests SET note = COALESCE(note || ' · ', '') || format('připsán převod jiné mince (%s %s)', t.amount, t.asset),
           result = COALESCE(result, '{}'::jsonb) || jsonb_build_object('cross_asset', t.asset) WHERE id = r.id;
  END IF;
  v_res := public._crypto_recalc_request(r.id);
  INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (auth.uid(), 'crypto_transaction_paired', 'crypto_payment_request', r.id,
    jsonb_build_object('tx_id', p_tx_id, 'status', t.status),
    jsonb_build_object('tx_id', p_tx_id, 'txid', t.txid, 'amount', t.amount, 'asset', t.asset, 'accept', p_accept, 'note', p_note,
                       'cross_asset', v_credit IS NOT NULL, 'credit_amount', v_credit));
  RETURN jsonb_build_object('success', true, 'credit_amount', v_credit) || v_res;
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success', false, 'error', 'request_conflict');
END $$;

-- Požadavek „k rozhodnutí“ zpět do zpracování (accept = přijmout tak, jak je; jinak jen zkusit znovu).
-- Čekající požadavek téhož cíle bez peněz se zruší; má-li peníze, vrací other_request_has_money.
CREATE OR REPLACE FUNCTION public._crypto_reopen(p_id uuid, p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; o crypto_payment_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_id FOR UPDATE;
  FOR o IN SELECT * FROM crypto_payment_requests WHERE id <> p_id AND status IN ('pending','detected')
      AND ((r.order_id IS NOT NULL AND order_id = r.order_id) OR (r.booking_id IS NOT NULL AND booking_id = r.booking_id AND kind = r.kind))
      FOR UPDATE LOOP
    IF o.status = 'detected' THEN
      RETURN jsonb_build_object('success', false, 'error', 'other_request_has_money', 'other_request_id', o.id);
    END IF;
    UPDATE crypto_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'zrušeno rozhodnutím obsluhy o jiné platbě'
     WHERE id = o.id;
  END LOOP;
  UPDATE crypto_payment_requests SET status = 'detected', reason = NULL, detected_at = COALESCE(detected_at, now()),
         result = COALESCE(result, '{}'::jsonb) || jsonb_build_object('retry_since', now())
           || CASE WHEN p_accept THEN '{"accept_underpaid":true,"staff_accepted":true}'::jsonb ELSE '{}'::jsonb END
   WHERE id = p_id;
  RETURN jsonb_build_object('success', true);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success', false, 'error', 'request_conflict');
END $$;

-- Rozhodnutí obsluhy: accept (přijmout — KAŽDÝ důvod, i dříve „selhalo“ bez vratky), retry (zpracovat znovu), to_review (zaseknuté
-- „zachyceno“ předat obsluze), refund (vrátit celé přijaté; e-mail s odkazem na adresu jde ze serveru),
-- dismiss (bez peněz → zavřít), followup_done (přeplatek vyřízen). Potvrzení cíle dělá edge (akce process).
CREATE OR REPLACE FUNCTION public.admin_crypto_resolve_request(p_request_id uuid, p_action text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_res jsonb := '{}'::jsonb; v_ref uuid;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF p_action IN ('accept', 'retry') AND r.status IN ('review', 'failed') THEN
    IF r.received_crypto + r.pending_crypto <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'no_money'); END IF;
    IF EXISTS (SELECT 1 FROM crypto_refunds WHERE request_id = r.id AND status <> 'cancelled') THEN
      RETURN jsonb_build_object('success', false, 'error', 'refund_exists');
    END IF;
    v_res := public._crypto_reopen(r.id, p_action = 'accept');
    IF v_res->>'success' = 'false' THEN RETURN v_res; END IF;
    v_res := public._crypto_recalc_request(r.id);
  ELSIF p_action = 'to_review' AND r.status = 'detected' THEN
    UPDATE crypto_payment_requests SET status = 'review', reason = 'manual' WHERE id = r.id;
  ELSIF p_action = 'refund' AND r.status IN ('review','failed') AND r.received_crypto > 0 THEN
    IF EXISTS (SELECT 1 FROM crypto_refunds WHERE request_id = r.id AND status <> 'cancelled') THEN
      RETURN jsonb_build_object('success', false, 'error', 'refund_exists');
    END IF;
    INSERT INTO crypto_refunds (booking_id, order_id, request_id, asset, amount_czk, rate_czk, amount_crypto, due_at, token_expires_at, note)
    VALUES (r.booking_id, r.order_id, r.id, r.asset, GREATEST(round(r.received_crypto * r.rate_czk, 2), 0.01), r.rate_czk,
            r.received_crypto, now() + make_interval(days => public._crypto_setting('refund_days', 30)::integer),
            now() + interval '60 days', 'vrácení celé platby (' || COALESCE(r.reason, r.status) || ')')
    RETURNING id INTO v_ref;
    UPDATE crypto_payment_requests SET status = 'failed', reason = COALESCE(reason, 'refunded') WHERE id = r.id;
    v_res := jsonb_build_object('refund_id', v_ref,
      'mail_queued', public._crypto_edge_call('crypto-sync', jsonb_build_object('action', 'refund_mail', 'refund_id', v_ref)));
  ELSIF p_action = 'dismiss' AND r.status IN ('review','pending','expired') AND r.received_crypto + r.pending_crypto = 0 THEN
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
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success', false, 'error', 'request_conflict');
END $$;

-- Netajné nastavení (jen povolené klíče a rozsahy) — navíc stropy zakládání požadavků.
CREATE OR REPLACE FUNCTION public.admin_crypto_settings_save(p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old jsonb; v_new jsonb := '{}'::jsonb; k text; v numeric;
  lim CONSTANT jsonb := '{"quote_minutes_booking":[30,1440],"quote_minutes_other":[30,10080],"underpay_tolerance_pct":[0,5],
    "refund_days":[1,90],"min_czk":[1,100000],"rate_max_age_minutes":[5,60],"overpay_note_pct":[0,50],"overpay_note_czk":[0,10000],
    "max_requests_per_hour":[5,1000],"max_requests_per_target_day":[3,100],"max_requests_per_client_hour":[2,100]}';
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


REVOKE ALL ON FUNCTION public._crypto_pair(bigint, uuid, boolean, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._crypto_reopen(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._crypto_pair(bigint, uuid, boolean, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public._crypto_reopen(uuid, boolean) TO service_role;
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_crypto_pair_transaction(bigint, uuid, boolean, text)', 'admin_crypto_pair_cross(bigint, uuid, boolean, boolean, text)',
    'admin_crypto_resolve_request(uuid, text, text)', 'admin_crypto_settings_save(jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
