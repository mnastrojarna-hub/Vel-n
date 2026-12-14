-- =============================================================================
-- KRYPTO b1 (2/6): nabídka mincí, založení požadavku, stav pro čekací obrazovku, zrušení
--
-- Potřebuje a (crypto_*). Zákazník NIKDY nevolá založení přímo — volá ho edge crypto-payment (service_role)
-- po všech svých kontrolách (částku v Kč počítá server stejně jako u převodu). Idempotentní. STATE 3, 6.
-- =============================================================================

-- Počet desetinných míst částky v minci (K1 §2) a nejmenší krok
CREATE OR REPLACE FUNCTION public._crypto_decimals(p_asset text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_asset WHEN 'btc' THEN 6 WHEN 'ltc' THEN 5 ELSE 2 END
$$;
REVOKE ALL ON FUNCTION public._crypto_decimals(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._crypto_decimals(text) TO authenticated, service_role;

-- Nastavení s výchozími hodnotami (chybějící klíč = výchozí)
CREATE OR REPLACE FUNCTION public._crypto_setting(p_key text, p_default numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT NULLIF(value->>p_key, '')::numeric FROM app_settings WHERE key = 'crypto_payments'), p_default)
$$;
REVOKE ALL ON FUNCTION public._crypto_setting(text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._crypto_setting(text, numeric) TO service_role;

-- Nabídka pro web / appku. p_source: 'web' | 'app' | 'app_ios' (iPhone = oba přepínače appky).
-- Tichý režim (K7 §2): admin vidí nabídku i při vypnutém přepínači. Nikdy nevrací adresy ani klíče.
CREATE OR REPLACE FUNCTION public.get_crypto_payment_options(p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_flag boolean; v_assets jsonb;
  v_age integer := public._crypto_setting('rate_max_age_minutes', 15)::integer;
BEGIN
  v_flag := CASE p_source
    WHEN 'web' THEN EXISTS (SELECT 1 FROM feature_flags WHERE key = 'crypto_payments_web' AND enabled)
    WHEN 'app' THEN EXISTS (SELECT 1 FROM feature_flags WHERE key = 'crypto_payments_app' AND enabled)
    WHEN 'app_ios' THEN EXISTS (SELECT 1 FROM feature_flags WHERE key = 'crypto_payments_app' AND enabled)
                    AND EXISTS (SELECT 1 FROM feature_flags WHERE key = 'crypto_payments_app_ios' AND enabled)
    ELSE false END;
  v_flag := v_flag OR COALESCE(public.is_admin(), false);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('asset', w.asset, 'min_confirmations', w.min_confirmations,
           'decimals', public._crypto_decimals(w.asset), 'sort', w.sort_order) ORDER BY w.sort_order), '[]'::jsonb)
    INTO v_assets
    FROM crypto_wallets w JOIN crypto_rates r ON r.asset = w.asset
   WHERE w.enabled AND r.fetched_at > now() - make_interval(mins => v_age);
  RETURN jsonb_build_object('enabled', v_flag AND jsonb_array_length(v_assets) > 0,
    'assets', CASE WHEN v_flag THEN v_assets ELSE '[]'::jsonb END,
    'quote_minutes_booking', public._crypto_setting('quote_minutes_booking', 180),
    'quote_minutes_other', public._crypto_setting('quote_minutes_other', 1440),
    'min_czk', public._crypto_setting('min_czk', 50));
END $$;
REVOKE ALL ON FUNCTION public.get_crypto_payment_options(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_crypto_payment_options(text) TO anon, authenticated, service_role;

-- Založení požadavku (jen service_role). Týž cíl + táž mince + táž částka → vrátí čekající požadavek (reused).
-- Jiná mince / částka → starý čekající zruší (jeho adresa / částka se dál 30 dní sleduje — pozdní platba se najde).
-- Požadavek, na který už přišly peníze (detected), se nikdy nenahrazuje — vrátí se.
CREATE OR REPLACE FUNCTION public.create_crypto_payment_request(
  p_kind text, p_asset text, p_amount_czk numeric, p_booking_id uuid DEFAULT NULL, p_order_id uuid DEFAULT NULL,
  p_hold_minutes integer DEFAULT NULL, p_chg text DEFAULT NULL, p_srv text DEFAULT NULL, p_change_kind text DEFAULT NULL,
  p_language text DEFAULT NULL, p_source text DEFAULT NULL, p_created_by uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_czk numeric := round(COALESCE(p_amount_czk, 0), 2); v_hash text := CASE WHEN p_chg IS NOT NULL THEN md5(p_chg) END;
  w crypto_wallets%ROWTYPE; v_rate crypto_rates%ROWTYPE; r crypto_payment_requests%ROWTYPE;
  v_st text; v_pay text; v_due numeric; v_dec integer; v_step numeric; v_amt numeric; v_addr text; v_idx integer;
  v_min integer; v_tries integer := 0;
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF v_czk <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_amount'); END IF;
  IF v_czk < public._crypto_setting('min_czk', 50) THEN RETURN jsonb_build_object('success', false, 'error', 'below_minimum'); END IF;
  SELECT * INTO w FROM crypto_wallets WHERE asset = p_asset;
  IF NOT FOUND OR NOT w.enabled THEN RETURN jsonb_build_object('success', false, 'error', 'asset_disabled'); END IF;
  SELECT * INTO v_rate FROM crypto_rates WHERE asset = p_asset;
  IF NOT FOUND OR v_rate.fetched_at <= now() - make_interval(mins => public._crypto_setting('rate_max_age_minutes', 15)::integer) THEN
    RETURN jsonb_build_object('success', false, 'error', 'rate_stale');
  END IF;

  -- cíl (zamčený řádek = souběžná volání téhož cíle čekají na sebe)
  IF p_kind = 'shop_order' AND p_order_id IS NOT NULL AND p_booking_id IS NULL THEN
    SELECT status, payment_status INTO v_st, v_pay FROM shop_orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
    IF v_pay = 'paid' THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
    IF v_st IN ('cancelled', 'refunded', 'returned') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    SELECT * INTO r FROM crypto_payment_requests WHERE order_id = p_order_id AND status IN ('pending','detected') FOR UPDATE;
  ELSIF p_kind IN ('booking','surcharge','booking_change') AND p_booking_id IS NOT NULL AND p_order_id IS NULL THEN
    SELECT status::text, payment_status::text, mod_surcharge_due INTO v_st, v_pay, v_due FROM bookings WHERE id = p_booking_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
    IF p_kind = 'booking' THEN
      IF v_pay = 'paid' THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
      IF v_st NOT IN ('pending', 'reserved') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    ELSIF p_kind = 'surcharge' THEN
      IF COALESCE(v_due, 0) <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
      IF v_st NOT IN ('pending', 'reserved', 'active') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    ELSE
      IF COALESCE(p_chg, '') = '' THEN RETURN jsonb_build_object('success', false, 'error', 'missing_change'); END IF;
      IF v_st NOT IN ('reserved', 'active') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    END IF;
    SELECT * INTO r FROM crypto_payment_requests WHERE kind = p_kind AND booking_id = p_booking_id
       AND status IN ('pending','detected') FOR UPDATE;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'bad_target');
  END IF;

  IF r.id IS NOT NULL THEN
    IF r.status = 'detected' OR (r.asset = p_asset AND r.amount_czk = v_czk AND r.chg_hash IS NOT DISTINCT FROM v_hash
                                 AND r.expires_at > now()) THEN
      RETURN (to_jsonb(r) - 'chg' - 'srv' - 'chg_hash' - 'rate_sources') || jsonb_build_object('success', true, 'reused', true);
    END IF;
    UPDATE crypto_payment_requests
       SET status = CASE WHEN expires_at <= now() THEN 'expired' ELSE 'cancelled' END,
           note = COALESCE(note || ' · ', '') || 'nahrazeno novým požadavkem'
     WHERE id = r.id;
  END IF;

  -- jedna mince = jedna fronta přidělování (souběh nedostane stejnou adresu ani částku)
  PERFORM pg_advisory_xact_lock(hashtext('crypto_' || p_asset));
  v_dec := public._crypto_decimals(p_asset);
  v_step := power(10::numeric, -v_dec);
  v_amt := ceil(v_czk / v_rate.czk * power(10::numeric, v_dec)) / power(10::numeric, v_dec);   -- nahoru
  IF w.mode = 'static' THEN
    v_addr := w.address;
    -- částka nesmí kolidovat s žádným sledovaným požadavkem (ani prošlým) → jednoznačné spárování i pozdní platby
    WHILE EXISTS (SELECT 1 FROM crypto_payment_requests WHERE asset = p_asset AND match_mode = 'amount'
                   AND amount_crypto = v_amt AND watch_until > now()) LOOP
      v_tries := v_tries + 1;
      IF v_tries > 200 THEN RETURN jsonb_build_object('success', false, 'error', 'no_free_amount'); END IF;
      v_amt := v_amt + v_step;
    END LOOP;
  ELSE
    SELECT a.idx, a.address INTO v_idx, v_addr FROM crypto_addresses a
     WHERE a.asset = p_asset AND NOT a.funded
       AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address
                        AND (q.watch_until > now() OR q.status IN ('pending','detected','review')))
     ORDER BY a.idx LIMIT 1;
    IF v_idx IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'no_free_address'); END IF;
  END IF;

  v_min := COALESCE(p_hold_minutes, CASE WHEN p_kind = 'booking' THEN public._crypto_setting('quote_minutes_booking', 180)
                                         ELSE public._crypto_setting('quote_minutes_other', 1440) END::integer);
  v_min := GREATEST(10, LEAST(v_min, 10080));    -- 10 min … 7 dní
  INSERT INTO crypto_payment_requests (kind, booking_id, order_id, chg, srv, chg_hash, change_kind, asset, match_mode,
    address, address_idx, amount_czk, rate_czk, rate_sources, amount_crypto, min_confirmations,
    expires_at, hold_until, watch_until, source, language, created_by)
  VALUES (p_kind, p_booking_id, p_order_id, p_chg, p_srv, v_hash, NULLIF(left(COALESCE(p_change_kind, ''), 20), ''),
    p_asset, CASE WHEN w.mode = 'static' THEN 'amount' ELSE 'address' END, v_addr, v_idx, v_czk, v_rate.czk,
    v_rate.sources, v_amt, w.min_confirmations,
    now() + make_interval(mins => v_min), now() + make_interval(mins => v_min), now() + make_interval(mins => v_min) + interval '30 days',
    CASE WHEN p_source IN ('web','app','velin') THEN p_source END, NULLIF(left(COALESCE(p_language, ''), 5), ''), p_created_by)
  RETURNING * INTO r;
  RETURN (to_jsonb(r) - 'chg' - 'srv' - 'chg_hash' - 'rate_sources') || jsonb_build_object('success', true, 'reused', false);
END $$;
REVOKE ALL ON FUNCTION public.create_crypto_payment_request(text, text, numeric, uuid, uuid, integer, text, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_crypto_payment_request(text, text, numeric, uuid, uuid, integer, text, text, text, text, text, uuid) TO service_role;

-- Stav pro čekací obrazovku (web / appka, dotaz každých pár sekund).
--   p_request_id / p_order_id: znalost UUID = oprávnění (jen platební údaje, žádné osobní)
--   p_booking_id: jen vlastník rezervace nebo admin
CREATE OR REPLACE FUNCTION public.get_crypto_payment_request(p_request_id uuid DEFAULT NULL, p_booking_id uuid DEFAULT NULL,
                                                             p_order_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_owner uuid;
BEGIN
  IF p_request_id IS NOT NULL THEN
    SELECT * INTO r FROM crypto_payment_requests WHERE id = p_request_id;
  ELSIF p_order_id IS NOT NULL THEN
    SELECT * INTO r FROM crypto_payment_requests WHERE order_id = p_order_id
     ORDER BY (status IN ('pending','detected')) DESC, created_at DESC LIMIT 1;
  ELSIF p_booking_id IS NOT NULL THEN
    SELECT user_id INTO v_owner FROM bookings WHERE id = p_booking_id;
    IF NOT (COALESCE(public.is_admin(), false) OR auth.role() = 'service_role'
            OR (auth.uid() IS NOT NULL AND auth.uid() = v_owner)) THEN
      RETURN jsonb_build_object('error', 'login_required');
    END IF;
    SELECT * INTO r FROM crypto_payment_requests WHERE booking_id = p_booking_id
     ORDER BY (status IN ('pending','detected')) DESC, created_at DESC LIMIT 1;
  ELSE
    RETURN jsonb_build_object('error', 'missing_identifier');
  END IF;
  IF r.id IS NULL THEN RETURN jsonb_build_object('status', 'none'); END IF;
  RETURN jsonb_build_object(
    'request_id', r.id, 'kind', r.kind, 'booking_id', r.booking_id, 'order_id', r.order_id,
    'status', CASE WHEN r.status = 'pending' AND r.expires_at <= now() THEN 'expired' ELSE r.status END,
    'reason', CASE WHEN r.status IN ('review','failed') THEN r.reason END,
    'asset', r.asset, 'address', r.address, 'amount_crypto', r.amount_crypto, 'amount_czk', r.amount_czk,
    'rate_czk', r.rate_czk, 'expires_at', r.expires_at, 'received_crypto', r.received_crypto,
    'confirmations', COALESCE(r.confirmations, 0), 'min_confirmations', r.min_confirmations,
    'change_kind', r.change_kind, 'created_at', r.created_at, 'paid_at', r.paid_at);
END $$;
REVOKE ALL ON FUNCTION public.get_crypto_payment_request(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_crypto_payment_request(uuid, uuid, uuid) TO anon, authenticated, service_role;

-- Zrušení čekajícího požadavku (zákazník zvolil jinou platbu): vlastník rezervace, admin, server.
-- Adresa / částka se dál 30 dní sleduje — platba odeslaná i po zrušení se najde.
CREATE OR REPLACE FUNCTION public.cancel_crypto_payment_request(p_request_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r crypto_payment_requests%ROWTYPE; v_owner uuid; v_priv boolean;
BEGIN
  SELECT * INTO r FROM crypto_payment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  v_priv := auth.role() IS NULL OR auth.role() = 'service_role' OR COALESCE(public.is_admin(), false);
  IF NOT v_priv THEN
    IF r.booking_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
    SELECT user_id INTO v_owner FROM bookings WHERE id = r.booking_id;
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM v_owner THEN
      RETURN jsonb_build_object('success', false, 'error', 'forbidden');
    END IF;
  END IF;
  IF r.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', r.status); END IF;
  UPDATE crypto_payment_requests SET status = 'cancelled',
         note = COALESCE(note || ' · ', '') || CASE WHEN v_priv THEN COALESCE(NULLIF(left(btrim(COALESCE(p_note, '')), 200), ''), 'zrušeno obsluhou') ELSE 'zrušeno zákazníkem' END
   WHERE id = p_request_id;
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.cancel_crypto_payment_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_crypto_payment_request(uuid, text) TO authenticated, service_role;
