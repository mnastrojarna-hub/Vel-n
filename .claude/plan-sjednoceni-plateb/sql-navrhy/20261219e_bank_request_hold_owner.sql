-- =====================================================================
-- 20261219e — bank_payment_requests: lhůta z nastavení + zrušení vlastníkem objednávky
-- =====================================================================
-- NÁVRH. Vyžaduje 20261219a. Celá znění = dnešní (20261130b2) s úpravami:
--   create_bank_payment_request: výchozí p_hold_minutes NULL; s jednotnou lhůtou platí vždy nastavení
--     (i kdyby edge poslala starou konstantu 60 / 10080), bez nastavení dnešní chování; vrací hold_minutes.
--   cancel_bank_payment_request: požadavek bez rezervace smí zrušit i vlastník objednávky (dnes jen obsluha)
--     — appka i web tak nabídnou „Zrušit platbu převodem“ u e-shopu, poukazu a předplatného.
-- Idempotentní.

CREATE OR REPLACE FUNCTION public.create_bank_payment_request(p_kind text, p_amount numeric, p_booking_id uuid DEFAULT NULL::uuid, p_order_id uuid DEFAULT NULL::uuid, p_hold_minutes integer DEFAULT NULL::integer, p_chg text DEFAULT NULL::text, p_srv text DEFAULT NULL::text, p_change_kind text DEFAULT NULL::text, p_language text DEFAULT NULL::text, p_created_by uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_amount numeric := round(COALESCE(p_amount, 0), 2); v_hash text := CASE WHEN p_chg IS NOT NULL THEN md5(p_chg) END;
  -- 2026-12-19: s jednotnou lhůtou (app_settings.payment_hold) platí VŽDY ona — parametr se nebere;
  -- bez ní parametr jako dosud, bez parametru dnešní lhůta druhu (doplatek 60 min, objednávka 7 dní)
  v_kind text := CASE WHEN p_kind = 'booking_change' THEN 'change' ELSE 'order' END;
  v_min integer := GREATEST(5, LEAST(CASE WHEN public._pay_hold_unified() THEN public._pay_hold_minutes(v_kind)
                                          ELSE COALESCE(p_hold_minutes, public._pay_hold_minutes(v_kind)) END, 43200));
  r bank_payment_requests%ROWTYPE; v_st text; v_pay text;
BEGIN
  IF auth.role() IS NOT NULL AND auth.role() <> 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF v_amount <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_amount'); END IF;

  IF p_kind = 'shop_order' AND p_order_id IS NOT NULL AND p_booking_id IS NULL THEN
    SELECT status, payment_status INTO v_st, v_pay FROM shop_orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
    IF v_pay = 'paid' THEN RETURN jsonb_build_object('success', false, 'error', 'already_paid'); END IF;
    IF v_st IN ('cancelled', 'refunded', 'returned') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    SELECT * INTO r FROM bank_payment_requests WHERE order_id = p_order_id AND status = 'pending' FOR UPDATE;
  ELSIF p_kind = 'booking_change' AND p_booking_id IS NOT NULL AND p_order_id IS NULL THEN
    IF COALESCE(p_chg, '') = '' THEN RETURN jsonb_build_object('success', false, 'error', 'missing_change'); END IF;
    SELECT status::text INTO v_st FROM bookings WHERE id = p_booking_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
    IF v_st NOT IN ('reserved', 'active') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    SELECT * INTO r FROM bank_payment_requests WHERE booking_id = p_booking_id AND status = 'pending' FOR UPDATE;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'bad_target');
  END IF;

  IF r.id IS NOT NULL THEN
    IF r.expires_at > now() AND r.amount = v_amount AND r.chg_hash IS NOT DISTINCT FROM v_hash THEN
      RETURN jsonb_build_object('success', true, 'reused', true, 'request_id', r.id, 'vs', r.vs,
                                'amount', r.amount, 'expires_at', r.expires_at, 'hold_minutes', v_min);
    END IF;
    UPDATE bank_payment_requests
       SET status = CASE WHEN expires_at <= now() THEN 'expired' ELSE 'cancelled' END,
           note = COALESCE(note || ' · ', '') || 'nahrazeno novým požadavkem'
     WHERE id = r.id;
  END IF;

  INSERT INTO bank_payment_requests (kind, vs, amount, booking_id, order_id, chg, srv, chg_hash, change_kind,
                                     expires_at, language, created_by)
  VALUES (p_kind, public._next_bank_vs(), v_amount, p_booking_id, p_order_id, p_chg, p_srv, v_hash,
          NULLIF(left(COALESCE(p_change_kind, ''), 20), ''), now() + make_interval(mins => v_min),
          NULLIF(left(COALESCE(p_language, ''), 5), ''), p_created_by)
  RETURNING * INTO r;
  RETURN jsonb_build_object('success', true, 'reused', false, 'request_id', r.id, 'vs', r.vs,
                            'amount', r.amount, 'expires_at', r.expires_at, 'hold_minutes', v_min);
END $function$;

CREATE OR REPLACE FUNCTION public.cancel_bank_payment_request(p_request_id uuid, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r bank_payment_requests%ROWTYPE; v_owner uuid; v_priv boolean;
BEGIN
  SELECT * INTO r FROM bank_payment_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  v_priv := auth.role() IS NULL OR auth.role() = 'service_role' OR COALESCE(public.is_admin(), false);
  IF NOT v_priv THEN
    -- 2026-12-19: požadavek objednávky (e-shop, poukaz, předplatné) smí zrušit i přihlášený vlastník objednávky
    IF r.booking_id IS NOT NULL THEN SELECT user_id INTO v_owner FROM bookings WHERE id = r.booking_id;
    ELSIF r.order_id IS NOT NULL THEN SELECT customer_id INTO v_owner FROM shop_orders WHERE id = r.order_id;
    END IF;
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM v_owner THEN
      RETURN jsonb_build_object('success', false, 'error', 'forbidden');
    END IF;
  END IF;
  IF r.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', r.status); END IF;
  UPDATE bank_payment_requests SET status = 'cancelled',
         note = COALESCE(note || ' · ', '') || CASE WHEN v_priv THEN COALESCE(NULLIF(left(btrim(COALESCE(p_note, '')), 200), ''), 'zrušeno obsluhou') ELSE 'zrušeno zákazníkem' END
   WHERE id = p_request_id;
  RETURN jsonb_build_object('success', true);
END $function$;

REVOKE ALL ON FUNCTION public.create_bank_payment_request(text, numeric, uuid, uuid, integer, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_bank_payment_request(text, numeric, uuid, uuid, integer, text, text, text, text, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.cancel_bank_payment_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_bank_payment_request(uuid, text) TO authenticated, service_role;
