-- PŘEDPLATNÉ — důvod odmítnutí dopravy ještě PŘED založením rezervace (zadání majitele 2026-12-17, „Dokonči to“).
-- Nové RPC subscription_delivery_check: stejné kontroly a kódy jako apply_subscription_to_booking
-- (self_service_no_delivery, outside_cz) + volitelně závazná cena dopravy sazbou tarifu. Nic nezapisuje.
-- subscription_check_booking ani subscription_delivery_quote se nemění. Idempotentní.

CREATE OR REPLACE FUNCTION public.subscription_delivery_check(
  p_moto_id uuid DEFAULT NULL, p_branch_id uuid DEFAULT NULL,
  p_pickup_delivery boolean DEFAULT false, p_return_delivery boolean DEFAULT false,
  p_pickup_lat double precision DEFAULT NULL, p_pickup_lng double precision DEFAULT NULL,
  p_return_lat double precision DEFAULT NULL, p_return_lng double precision DEFAULT NULL,
  p_pickup_fee numeric DEFAULT NULL, p_return_fee numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_uid uuid := auth.uid(); s subscriptions; v_std numeric[] := public._sub_dlv_std(); v_base numeric;
  v_btype text; v_bid uuid; v_dlv boolean := COALESCE(p_pickup_delivery, false) OR COALESCE(p_return_delivery, false);
  v_sd boolean := public._sub_sd_enabled(); v_cz boolean := COALESCE((public._sub_cfg()->>'cz_only')::boolean, true);
  v_ref text; v_p numeric := 0; v_r numeric := 0; v_out jsonb; v_params jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated'); END IF;
  s := public._sub_live(v_uid);
  IF s.id IS NULL OR s.status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'code', CASE WHEN s.id IS NULL THEN 'sub_none' ELSE 'sub_not_active' END,
      'delivery_refusal', NULL, 'params', jsonb_build_object('sub_status', s.status, 'plan_name', s.plan_name, 'plan_code', s.plan_code));
  END IF;
  IF p_moto_id IS NOT NULL THEN
    SELECT br.type, br.id INTO v_btype, v_bid FROM motorcycles m LEFT JOIN branches br ON br.id = m.branch_id WHERE m.id = p_moto_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'moto_not_found', 'delivery_refusal', NULL); END IF;
  ELSIF p_branch_id IS NOT NULL THEN
    SELECT br.type, br.id INTO v_btype, v_bid FROM branches br WHERE br.id = p_branch_id;
  END IF;
  -- stejné pořadí jako _sub_apply_to_booking: samoobslužná pobočka, pak území ČR
  v_ref := CASE
    WHEN NOT v_dlv THEN NULL
    WHEN v_btype = 'samoobslužná' AND NOT v_sd THEN 'self_service_no_delivery'
    WHEN v_cz AND NOT (public._sub_in_cz(CASE WHEN p_pickup_delivery THEN p_pickup_lat END, CASE WHEN p_pickup_delivery THEN p_pickup_lng END)
                       AND public._sub_in_cz(CASE WHEN p_return_delivery THEN p_return_lat END, CASE WHEN p_return_delivery THEN p_return_lng END))
      THEN 'outside_cz'
  END;
  v_base := COALESCE(s.delivery_base_fee, v_std[1]);
  v_params := jsonb_build_object('plan_name', s.plan_name, 'plan_code', s.plan_code, 'sub_status', s.status,
    'branch_type', v_btype, 'branch_id', v_bid, 'self_service_delivery', v_sd, 'cz_only', v_cz);
  v_out := jsonb_build_object('ok', v_ref IS NULL, 'delivery_refusal', v_ref, 'params', v_params,
    'km_rate', s.delivery_km_rate, 'base_fee', v_base, 'standard_km_rate', v_std[2], 'standard_base_fee', v_std[1],
    'plan_code', s.plan_code, 'plan_name', s.plan_name);
  IF v_ref IS NOT NULL THEN v_out := v_out || jsonb_build_object('code', v_ref); END IF;
  IF p_pickup_fee IS NOT NULL OR p_return_fee IS NOT NULL THEN
    v_p := CASE WHEN COALESCE(p_pickup_delivery, false) AND COALESCE(p_pickup_fee, 0) > 0
                THEN round(v_base + GREATEST(0, p_pickup_fee - v_std[1]) * s.delivery_km_rate / v_std[2]) ELSE 0 END;
    v_r := CASE WHEN COALESCE(p_return_delivery, false) AND COALESCE(p_return_fee, 0) > 0
                THEN round(v_base + GREATEST(0, p_return_fee - v_std[1]) * s.delivery_km_rate / v_std[2]) ELSE 0 END;
    v_out := v_out || jsonb_build_object('amount', v_p + v_r, 'pickup', v_p, 'return', v_r,
      'standard_amount', CASE WHEN COALESCE(p_pickup_delivery, false) THEN GREATEST(COALESCE(p_pickup_fee, 0), 0) ELSE 0 END
                       + CASE WHEN COALESCE(p_return_delivery, false) THEN GREATEST(COALESCE(p_return_fee, 0), 0) ELSE 0 END);
  END IF;
  RETURN v_out;
END $f$;

REVOKE ALL ON FUNCTION public.subscription_delivery_check(uuid, uuid, boolean, boolean, double precision, double precision,
  double precision, double precision, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscription_delivery_check(uuid, uuid, boolean, boolean, double precision, double precision,
  double precision, double precision, numeric, numeric) TO authenticated, service_role;
