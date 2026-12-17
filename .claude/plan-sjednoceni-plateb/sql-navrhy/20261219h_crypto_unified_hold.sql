-- =====================================================================
-- 20261219h — Sjednocení plateb: krypto se řídí jednotnou lhůtou
-- =====================================================================
-- NÁVRH (nepatří do supabase/migrations, dokud majitel neřekne „ano“). Potřebuje 20261219a a b.
-- 1) _crypto_setting: dokud NENÍ zapnutá jednotná lhůta (app_settings.payment_hold), vrací jako dnes hodnoty
--    z app_settings.crypto_payments. Se zapnutou jednotnou lhůtou vrací pro quote_minutes_booking i
--    quote_minutes_other tutéž lhůtu jako QR / převod (e-shop, poukaz, doplatek tedy 24 h → 3 h).
-- 2) create_crypto_payment_request (celé znění z 20261214d3, jediná změna u rezervace z appky): appka, která si
--    vyžádala okno na zaplacení (bookings.pay_hold_until, booking_pay_window), drží termín do konce okna;
--    bez okna zůstává dnešních 30 minut (starší verze appky).
-- Po nasazení bez nastavení lhůty se nic nemění. Idempotentní.

CREATE OR REPLACE FUNCTION public._crypto_setting(p_key text, p_default numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN p_key IN ('quote_minutes_booking', 'quote_minutes_other') AND public._pay_hold_unified()
      THEN public._pay_hold_minutes(CASE WHEN p_key = 'quote_minutes_booking' THEN 'booking' ELSE 'order' END)::numeric
    ELSE COALESCE((SELECT NULLIF(value->>p_key, '')::numeric FROM app_settings WHERE key = 'crypto_payments'), p_default)
  END
$$;

CREATE OR REPLACE FUNCTION public.create_crypto_payment_request(p_kind text, p_asset text, p_amount_czk numeric, p_booking_id uuid DEFAULT NULL::uuid, p_order_id uuid DEFAULT NULL::uuid, p_hold_minutes integer DEFAULT NULL::integer, p_chg text DEFAULT NULL::text, p_srv text DEFAULT NULL::text, p_change_kind text DEFAULT NULL::text, p_language text DEFAULT NULL::text, p_source text DEFAULT NULL::text, p_created_by uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_czk numeric := round(COALESCE(p_amount_czk, 0), 2); v_hash text := CASE WHEN p_chg IS NOT NULL THEN md5(p_chg) END;
  w crypto_wallets%ROWTYPE; v_rate crypto_rates%ROWTYPE; r crypto_payment_requests%ROWTYPE;
  v_st text; v_pay text; v_due numeric; v_dec integer; v_step numeric; v_amt numeric; v_addr text; v_idx integer;
  v_min integer; v_tries integer := 0; v_app boolean := false; v_first timestamptz; v_exp timestamptz; v_hold timestamptz; v_win timestamptz;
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
    SELECT status::text, payment_status::text, mod_surcharge_due, (booking_source = 'app' OR restored_by_source = 'app'), pay_hold_until
      INTO v_st, v_pay, v_due, v_app, v_win FROM bookings WHERE id = p_booking_id FOR UPDATE;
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

  IF r.id IS NOT NULL AND (r.status = 'detected' OR (r.asset = p_asset AND r.amount_czk = v_czk AND r.chg_hash IS NOT DISTINCT FROM v_hash
                                                    AND r.expires_at > now())) THEN
    RETURN (to_jsonb(r) - 'chg' - 'srv' - 'chg_hash' - 'rate_sources') || jsonb_build_object('success', true, 'reused', true);
  END IF;
  -- H2: stropy zakládání (obsluha z Velínu bez stropu). Kontrola PŘED zrušením starého požadavku.
  IF COALESCE(p_source, '') <> 'velin' THEN
    IF (SELECT count(*) FROM crypto_payment_requests WHERE asset = p_asset AND created_at > now() - interval '1 hour')
         >= public._crypto_setting('max_requests_per_hour', 60) THEN
      RETURN jsonb_build_object('success', false, 'error', 'too_many_requests', 'scope', 'asset');
    END IF;
    IF (SELECT count(*) FROM crypto_payment_requests WHERE created_at > now() - interval '24 hours'
          AND ((p_booking_id IS NOT NULL AND booking_id = p_booking_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id)))
         >= public._crypto_setting('max_requests_per_target_day', 12) THEN
      RETURN jsonb_build_object('success', false, 'error', 'too_many_requests', 'scope', 'target');
    END IF;
  END IF;
  IF r.id IS NOT NULL THEN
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
    -- M13: částka jedinečná mezi VŠEMI mincemi, které sdílejí tuto adresu (i prošlé, dokud se sledují)
    PERFORM pg_advisory_xact_lock(hashtext('crypto_addr_' || lower(v_addr)));
    WHILE EXISTS (SELECT 1 FROM crypto_payment_requests WHERE match_mode = 'amount' AND lower(address) = lower(v_addr)
                   AND amount_crypto = v_amt AND (watch_until > now() OR status IN ('pending','detected'))) LOOP
      v_tries := v_tries + 1;
      IF v_tries > 200 THEN RETURN jsonb_build_object('success', false, 'error', 'no_free_amount'); END IF;
      v_amt := v_amt + v_step;
    END LOOP;
  ELSE
    -- L16: adresa, na kterou kdy cokoli přišlo (nebo patří rozjetému / uzavřenému požadavku), se už nepřidělí
    SELECT a.idx, a.address INTO v_idx, v_addr FROM crypto_addresses a
     WHERE a.asset = p_asset AND NOT a.funded
       AND NOT EXISTS (SELECT 1 FROM crypto_transactions t WHERE t.asset = a.asset AND t.address = a.address)
       AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address
                        AND (q.watch_until > now() OR q.status IN ('pending','detected','review','paid','failed')
                             OR q.detected_at IS NOT NULL OR q.received_crypto > 0))
     ORDER BY a.idx LIMIT 1;
    IF v_idx IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'no_free_address'); END IF;
  END IF;

  v_min := COALESCE(p_hold_minutes, CASE WHEN p_kind = 'booking' THEN public._crypto_setting('quote_minutes_booking', 180)
                                         ELSE public._crypto_setting('quote_minutes_other', 1440) END::integer);
  v_min := GREATEST(10, LEAST(v_min, 10080));    -- 10 min … 7 dní
  v_exp := now() + make_interval(mins => v_min);
  v_hold := v_exp;
  IF p_kind = 'booking' THEN
    -- H5: termín drží nejdéle lhůta PRVNÍHO krypto požadavku této rezervace (appka: 30 min od něj)
    SELECT min(created_at) INTO v_first FROM crypto_payment_requests WHERE booking_id = p_booking_id AND kind = 'booking';
    v_first := COALESCE(v_first, now());
    v_hold := LEAST(v_exp, v_first + make_interval(mins => v_min),
                    CASE WHEN NOT COALESCE(v_app, false) THEN 'infinity'::timestamptz
                         -- 20261219h: appka s vyžádaným oknem (booking_pay_window) drží termín do konce okna
                         WHEN v_win IS NOT NULL AND v_win > v_first THEN v_win
                         ELSE v_first + interval '30 minutes' END);
    -- lhůta zobrazená zákazníkovi = skutečné držení termínu (nejméně 10 min na odeslání)
    v_exp := LEAST(v_exp, GREATEST(v_hold, now() + interval '10 minutes'));
  END IF;
  INSERT INTO crypto_payment_requests (kind, booking_id, order_id, chg, srv, chg_hash, change_kind, asset, match_mode,
    address, address_idx, amount_czk, rate_czk, rate_sources, amount_crypto, min_confirmations,
    expires_at, hold_until, watch_until, source, language, created_by)
  VALUES (p_kind, p_booking_id, p_order_id, p_chg, p_srv, v_hash, NULLIF(left(COALESCE(p_change_kind, ''), 20), ''),
    p_asset, CASE WHEN w.mode = 'static' THEN 'amount' ELSE 'address' END, v_addr, v_idx, v_czk, v_rate.czk,
    v_rate.sources, v_amt, w.min_confirmations, v_exp, v_hold, v_exp + interval '7 days',
    CASE WHEN p_source IN ('web','app','velin') THEN p_source END, NULLIF(left(COALESCE(p_language, ''), 5), ''), p_created_by)
  RETURNING * INTO r;
  RETURN (to_jsonb(r) - 'chg' - 'srv' - 'chg_hash' - 'rate_sources') || jsonb_build_object('success', true, 'reused', false);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('success', false, 'error', 'request_conflict');
END $function$;
