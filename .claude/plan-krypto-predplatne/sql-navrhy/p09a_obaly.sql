-- =============================================================================
-- PŘEDPLATNÉ p09a: obaly úprav (P2 §4 tabulka, P10 §1.2–1.3, P11a 3.1). Těla existujících funkcí jsou
-- zkopírovaná z živé DB (pg_get_functiondef, 2026-12-14); změněné řádky mají komentář „PŘEDPLATNÉ“.
-- =============================================================================

-- Směrování úpravy výpůjčky z předplatného: termín / motorka / čas → subscription_change_booking (zdarma,
-- dny navíc se platí); jen místo / doprava → jádro s kontextem dopravy a bez slevy za pozdní vyzvednutí,
-- a to jen když suchý běh mění VÝHRADNĚ dopravu; obojí najednou → sub_two_steps.
CREATE OR REPLACE FUNCTION public._sub_apply_changes_route(
  p_user uuid, p_booking_id uuid, p_new_start date, p_new_end date, p_new_moto_id uuid,
  p_new_pickup_method text, p_new_pickup_address text, p_new_pickup_lat double precision, p_new_pickup_lng double precision,
  p_new_pickup_fee numeric, p_new_return_method text, p_new_return_address text, p_new_return_lat double precision,
  p_new_return_lng double precision, p_new_return_fee numeric, p_reason text, p_dry_run boolean, p_source text,
  p_new_pickup_time time)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b bookings; v_term boolean; v_loc boolean; v_dry jsonb; v_res jsonb;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR b.user_id IS DISTINCT FROM p_user THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  v_term := (p_new_start IS NOT NULL AND p_new_start <> (b.start_date AT TIME ZONE 'Europe/Prague')::date)
         OR (p_new_end IS NOT NULL AND p_new_end <> (b.end_date AT TIME ZONE 'Europe/Prague')::date)
         OR (p_new_moto_id IS NOT NULL AND p_new_moto_id <> b.moto_id)
         OR (p_new_pickup_time IS NOT NULL AND p_new_pickup_time IS DISTINCT FROM b.pickup_time);
  v_loc := (p_new_pickup_method IS NOT NULL AND p_new_pickup_method IS DISTINCT FROM b.pickup_method)
        OR (p_new_pickup_address IS NOT NULL AND p_new_pickup_address IS DISTINCT FROM b.pickup_address)
        OR (p_new_return_method IS NOT NULL AND p_new_return_method IS DISTINCT FROM b.return_method)
        OR (p_new_return_address IS NOT NULL AND p_new_return_address IS DISTINCT FROM b.return_address);
  IF v_term AND v_loc THEN RETURN jsonb_build_object('success', false, 'error', 'sub_two_steps'); END IF;
  IF v_term OR NOT v_loc THEN
    RETURN public._subscription_change_core(p_booking_id, p_new_start, p_new_end, p_new_moto_id, p_dry_run,
      p_new_pickup_time, NULL, NULL, false, p_reason, p_source);
  END IF;
  -- jen místo: kontext dopravy rezervace + bez slevy za pozdní vyzvednutí
  PERFORM public._delivery_ctx_for_booking(p_booking_id);
  PERFORM set_config('motogo.sub_no_late_pickup', '1', true);
  v_dry := public._apply_booking_changes_core(p_user, p_booking_id, NULL, NULL, NULL,
    p_new_pickup_method, p_new_pickup_address, p_new_pickup_lat, p_new_pickup_lng, p_new_pickup_fee,
    p_new_return_method, p_new_return_address, p_new_return_lat, p_new_return_lng, p_new_return_fee,
    p_reason, true, p_source, NULL);
  IF COALESCE((v_dry->>'success')::boolean, false)
     AND (COALESCE((v_dry->>'new_total')::numeric, 0) - COALESCE(b.total_price, 0)
          <> COALESCE((v_dry->>'new_delivery_fee')::numeric, 0) - COALESCE(b.delivery_fee, 0)
          OR COALESCE((v_dry->>'new_discount')::numeric, 0) <> COALESCE(b.discount_amount, 0)) THEN
    v_dry := jsonb_build_object('success', false, 'error', 'subscription_change_only_via_rpc');
  END IF;
  IF p_dry_run OR NOT COALESCE((v_dry->>'success')::boolean, false) OR COALESCE((v_dry->>'payment_required')::boolean, false) THEN
    PERFORM set_config('motogo.sub_no_late_pickup', '', true);
    PERFORM public._delivery_ctx_set(NULL, NULL, NULL);
    RETURN v_dry;
  END IF;
  v_res := public._apply_booking_changes_core(p_user, p_booking_id, NULL, NULL, NULL,
    p_new_pickup_method, p_new_pickup_address, p_new_pickup_lat, p_new_pickup_lng, p_new_pickup_fee,
    p_new_return_method, p_new_return_address, p_new_return_lat, p_new_return_lng, p_new_return_fee,
    p_reason, false, p_source, NULL);
  PERFORM set_config('motogo.sub_no_late_pickup', '', true);
  PERFORM public._delivery_ctx_set(NULL, NULL, NULL);
  RETURN v_res;
END $$;
REVOKE ALL ON FUNCTION public._sub_apply_changes_route(uuid, uuid, date, date, uuid, text, text, double precision, double precision, numeric, text, text, double precision, double precision, numeric, text, boolean, text, time) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sub_apply_changes_route(uuid, uuid, date, date, uuid, text, text, double precision, double precision, numeric, text, text, double precision, double precision, numeric, text, boolean, text, time) TO service_role;

-- P9b / P11b 6.3: předvyplněný předávací protokol (obsluha vydala motorku na kiosku pro přistavení) = převzato:
-- začátek, motorka ani místo / čas převzetí se už nemění (stejné kódy jako u aktivní rezervace). Bez P9b vždy NULL.
CREATE OR REPLACE FUNCTION public._sd_prefill_lock(p_booking_id uuid, p_new_start date, p_new_moto_id uuid,
  p_new_pickup_method text, p_new_pickup_address text, p_new_pickup_time time)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN b.handover_prefilled_at IS NULL OR b.status <> 'reserved' THEN NULL
    WHEN p_new_start IS NOT NULL AND p_new_start <> (b.start_date AT TIME ZONE 'Europe/Prague')::date THEN 'active_start_locked'
    WHEN p_new_moto_id IS NOT NULL AND p_new_moto_id <> b.moto_id THEN 'active_moto_locked'
    WHEN (p_new_pickup_method IS NOT NULL AND p_new_pickup_method IS DISTINCT FROM b.pickup_method)
      OR (p_new_pickup_address IS NOT NULL AND p_new_pickup_address IS DISTINCT FROM b.pickup_address) THEN 'active_pickup_locked'
    WHEN p_new_pickup_time IS NOT NULL AND p_new_pickup_time IS DISTINCT FROM b.pickup_time THEN 'active_pickup_time_locked'
  END
  FROM bookings b WHERE b.id = p_booking_id
$$;
REVOKE ALL ON FUNCTION public._sd_prefill_lock(uuid, date, uuid, text, text, time) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sd_prefill_lock(uuid, date, uuid, text, text, time) TO service_role;

-- Těla existujících funkcí = kopie z živé DB (pg_get_functiondef 2026-12-14, shodné se snapshotem);
-- změny jen v blocích označených „PŘEDPLATNÉ“.

CREATE OR REPLACE FUNCTION public.apply_booking_changes(p_booking_id uuid, p_new_start date DEFAULT NULL::date, p_new_end date DEFAULT NULL::date, p_new_moto_id uuid DEFAULT NULL::uuid, p_new_pickup_method text DEFAULT NULL::text, p_new_pickup_address text DEFAULT NULL::text, p_new_pickup_lat double precision DEFAULT NULL::double precision, p_new_pickup_lng double precision DEFAULT NULL::double precision, p_new_pickup_fee numeric DEFAULT NULL::numeric, p_new_return_method text DEFAULT NULL::text, p_new_return_address text DEFAULT NULL::text, p_new_return_lat double precision DEFAULT NULL::double precision, p_new_return_lng double precision DEFAULT NULL::double precision, p_new_return_fee numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text, p_dry_run boolean DEFAULT false, p_new_pickup_time time without time zone DEFAULT NULL::time without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthenticated');
  END IF;
  IF public._sd_prefill_lock(p_booking_id, p_new_start, p_new_moto_id, p_new_pickup_method, p_new_pickup_address, p_new_pickup_time) IS NOT NULL THEN   -- PŘEDPLATNÉ (P11b 6.3): předvyplněno = převzato
    RETURN jsonb_build_object('success', false, 'error', public._sd_prefill_lock(p_booking_id, p_new_start, p_new_moto_id, p_new_pickup_method, p_new_pickup_address, p_new_pickup_time));
  END IF;
  -- PŘEDPLATNÉ: výpůjčka z předplatného → směrování; jinak kontext dopravy rezervace (sazba předplatitele)
  IF EXISTS (SELECT 1 FROM bookings WHERE id = p_booking_id AND user_id = v_user AND subscription_id IS NOT NULL) THEN
    RETURN public._sub_apply_changes_route(v_user, p_booking_id, p_new_start, p_new_end, p_new_moto_id,
      p_new_pickup_method, p_new_pickup_address, p_new_pickup_lat, p_new_pickup_lng, p_new_pickup_fee,
      p_new_return_method, p_new_return_address, p_new_return_lat, p_new_return_lng, p_new_return_fee,
      p_reason, p_dry_run, 'web_customer', p_new_pickup_time);
  END IF;
  PERFORM public._delivery_ctx_for_booking(p_booking_id);
  RETURN public._apply_booking_changes_core(
    v_user, p_booking_id, p_new_start, p_new_end, p_new_moto_id,
    p_new_pickup_method, p_new_pickup_address, p_new_pickup_lat, p_new_pickup_lng, p_new_pickup_fee,
    p_new_return_method, p_new_return_address, p_new_return_lat, p_new_return_lng, p_new_return_fee,
    p_reason, p_dry_run, 'web_customer', p_new_pickup_time
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.apply_booking_change_light(p_booking_id uuid, p_new_start date DEFAULT NULL::date, p_new_end date DEFAULT NULL::date, p_new_moto_id uuid DEFAULT NULL::uuid, p_new_pickup_method text DEFAULT NULL::text, p_new_pickup_address text DEFAULT NULL::text, p_new_pickup_fee numeric DEFAULT NULL::numeric, p_new_return_method text DEFAULT NULL::text, p_new_return_address text DEFAULT NULL::text, p_new_return_fee numeric DEFAULT NULL::numeric, p_new_pickup_time time without time zone DEFAULT NULL::time without time zone, p_reason text DEFAULT NULL::text, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_b bookings%ROWTYPE;
  v_mods_today int := 0;
  v_preview jsonb;
  v_zero boolean;
  v_net numeric;
BEGIN
  IF p_booking_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'missing_inputs'); END IF;
  SELECT * INTO v_b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF COALESCE(v_b.booking_source,'') <> 'web' THEN RETURN jsonb_build_object('success', false, 'error', 'not_web_booking'); END IF;
  IF v_b.status NOT IN ('reserved','active') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  IF v_b.payment_status NOT IN ('paid','partial_refund','refund_pending') THEN RETURN jsonb_build_object('success', false, 'error', 'not_paid'); END IF;

  SELECT count(*) INTO v_mods_today
  FROM jsonb_array_elements(COALESCE(v_b.modification_history,'[]'::jsonb)) e
  WHERE COALESCE(e->>'source','') = 'ai_agent' AND (e->>'at')::timestamptz::date = current_date;
  IF NOT p_dry_run AND v_mods_today >= 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'daily_limit_reached');
  END IF;
  IF public._sd_prefill_lock(p_booking_id, p_new_start, p_new_moto_id, p_new_pickup_method, p_new_pickup_address, p_new_pickup_time) IS NOT NULL THEN   -- PŘEDPLATNÉ (P11b 6.3): předvyplněno = převzato
    RETURN jsonb_build_object('success', false, 'error', public._sd_prefill_lock(p_booking_id, p_new_start, p_new_moto_id, p_new_pickup_method, p_new_pickup_address, p_new_pickup_time));
  END IF;
  -- PŘEDPLATNÉ: výpůjčka z předplatného → směrování; jinak kontext dopravy rezervace
  IF v_b.subscription_id IS NOT NULL THEN
    RETURN public._sub_apply_changes_route(v_b.user_id, p_booking_id, p_new_start, p_new_end, p_new_moto_id,
      p_new_pickup_method, p_new_pickup_address, NULL, NULL, p_new_pickup_fee,
      p_new_return_method, p_new_return_address, NULL, NULL, p_new_return_fee,
      COALESCE(p_reason, 'light'), p_dry_run, 'ai_agent', p_new_pickup_time);
  END IF;
  PERFORM public._delivery_ctx_for_booking(p_booking_id);

  -- VŽDY nejdřív dry-run přes jádro → dopad počítá server
  v_preview := public._apply_booking_changes_core(
    v_b.user_id, p_booking_id, p_new_start, p_new_end, p_new_moto_id,
    p_new_pickup_method, p_new_pickup_address, NULL, NULL, p_new_pickup_fee,
    p_new_return_method, p_new_return_address, NULL, NULL, p_new_return_fee,
    COALESCE(p_reason,'light_preview'), true, 'ai_agent', p_new_pickup_time);

  IF COALESCE((v_preview->>'success')::boolean, false) IS NOT TRUE THEN
    RETURN v_preview;  -- overlap / license_insufficient / no_change / active_* ...
  END IF;

  v_net := COALESCE((v_preview->>'net_diff')::numeric, 0);
  v_zero := (v_net = 0)
        AND COALESCE((v_preview->>'payment_required')::boolean, false) = false
        AND COALESCE((v_preview->>'refund_amount')::numeric, 0) = 0;

  -- 2026-10-01: změna MÍSTA (přistavení/odvoz, adresa) jen po plném ověření
  -- (heslo/3FA) — bez něj by kdokoli se znalostí čísla rezervace mohl
  -- přesměrovat odvoz cizí rezervace (při nulovém rozdílu ceny).
  v_zero := v_zero AND COALESCE((v_preview->>'location_changed')::boolean, false) = false;

  IF p_dry_run THEN
    RETURN v_preview || jsonb_build_object('light', true, 'light_allowed', v_zero);
  END IF;

  IF NOT v_zero THEN
    RETURN jsonb_build_object('success', false, 'error', 'full_verification_required',
      'net_diff', v_net,
      'payment_required', COALESCE((v_preview->>'payment_required')::boolean, false),
      'refund_amount', COALESCE((v_preview->>'refund_amount')::numeric, 0));
  END IF;

  -- nulový dopad → reálně proveď
  RETURN public._apply_booking_changes_core(
    v_b.user_id, p_booking_id, p_new_start, p_new_end, p_new_moto_id,
    p_new_pickup_method, p_new_pickup_address, NULL, NULL, p_new_pickup_fee,
    p_new_return_method, p_new_return_address, NULL, NULL, p_new_return_fee,
    COALESCE(p_reason,'light_edit'), false, 'ai_agent', p_new_pickup_time);
END; $function$
;

CREATE OR REPLACE FUNCTION public.check_booking_delivery_change(p_booking_id uuid, p_change jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  o public.bookings;
  n public.bookings;
  v_ch jsonb;
BEGIN
  SELECT * INTO o FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;
  -- PŘEDPLATNÉ: podlaha dopravy podle podmínek rezervace (sazba předplatitele, pobočka motorky)
  PERFORM public._delivery_ctx_set(o.delivery_km_rate, o.delivery_base_fee, o.delivery_origin_branch_id);
  IF o.status NOT IN ('reserved', 'active') THEN
    RETURN NULL;
  END IF;
  -- jen sloupce místa a poplatku (zbytek payloadu sem nepatří)
  SELECT COALESCE(jsonb_object_agg(e.k, e.v), '{}'::jsonb) INTO v_ch
    FROM jsonb_each(CASE WHEN jsonb_typeof(p_change) = 'object' THEN p_change ELSE '{}'::jsonb END) AS e(k, v)
   WHERE e.k IN ('delivery_fee', 'pickup_method', 'pickup_address', 'pickup_lat', 'pickup_lng',
                 'return_method', 'return_address', 'return_lat', 'return_lng');
  n := jsonb_populate_record(o, v_ch);
  IF o.pickup_method = 'delivery' AND n.pickup_method IS DISTINCT FROM 'delivery'
     AND n.pickup_address IS NOT DISTINCT FROM o.pickup_address THEN
    n.pickup_address := NULL; n.pickup_lat := NULL; n.pickup_lng := NULL;
  END IF;
  IF o.return_method = 'delivery' AND n.return_method IS DISTINCT FROM 'delivery'
     AND n.return_address IS NOT DISTINCT FROM o.return_address THEN
    n.return_address := NULL; n.return_lat := NULL; n.return_lng := NULL;
  END IF;
  RETURN public._delivery_guard_violation(o, n);
END;
$function$
;

CREATE OR REPLACE FUNCTION public._late_pickup_discount(p_moto_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_pickup_time time without time zone)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_moto motorcycles%ROWTYPE; v_days int; v_dow int; v_first_price numeric;
BEGIN
  -- PŘEDPLATNÉ: u výpůjčky z předplatného se sleva za vyzvednutí od 12:00 nikdy nepřepočítává (P11a 3.1)
  IF current_setting('motogo.sub_no_late_pickup', true) = '1' THEN RETURN 0; END IF;
  IF p_moto_id IS NULL OR p_start IS NULL OR p_end IS NULL OR p_pickup_time IS NULL THEN RETURN 0; END IF;
  IF p_pickup_time < TIME '12:00' THEN RETURN 0; END IF;
  v_days := (p_end::date - p_start::date) + 1;
  IF v_days < 2 THEN RETURN 0; END IF;
  SELECT * INTO v_moto FROM motorcycles WHERE id = p_moto_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_dow := EXTRACT(ISODOW FROM p_start::date)::int;
  v_first_price := CASE v_dow
    WHEN 1 THEN COALESCE(v_moto.price_mon, v_moto.price_weekday, 0)
    WHEN 2 THEN COALESCE(v_moto.price_tue, v_moto.price_weekday, 0)
    WHEN 3 THEN COALESCE(v_moto.price_wed, v_moto.price_weekday, 0)
    WHEN 4 THEN COALESCE(v_moto.price_thu, v_moto.price_weekday, 0)
    WHEN 5 THEN COALESCE(v_moto.price_fri, v_moto.price_weekday, 0)
    WHEN 6 THEN COALESCE(v_moto.price_sat, v_moto.price_weekend, v_moto.price_weekday, 0)
    WHEN 7 THEN COALESCE(v_moto.price_sun, v_moto.price_weekend, v_moto.price_weekday, 0)
  END;
  RETURN ROUND(COALESCE(v_first_price, 0) * 0.5);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.extend_booking(p_booking_id uuid, p_new_end_date timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    booking RECORD;
    is_available BOOLEAN;
    price_result jsonb;
    extra_price NUMERIC;
    v_chk jsonb;
BEGIN
    SELECT * INTO booking FROM bookings WHERE id = p_booking_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Booking not found');
    END IF;
    -- PREDPLATNE: placené prodloužení (starší appka) u výpůjčky z předplatného nikdy — úprava je zdarma
    IF booking.subscription_id IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'sub_no_payment_needed');
    END IF;
    IF booking.status NOT IN ('pending', 'active', 'reserved') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Booking cannot be modified');
    END IF;
    IF p_new_end_date <= booking.end_date THEN
        RETURN jsonb_build_object('success', false, 'error', 'New end date must be after current end date');
    END IF;

    IF booking.booking_kind = 'gear' THEN
        v_chk := public._gear_change_dates_check(p_booking_id, booking.start_date::date, p_new_end_date::date);
        IF v_chk IS NOT NULL THEN RETURN v_chk; END IF;
        extra_price := COALESCE(booking.gear_per_day, 0) * (p_new_end_date::date - booking.end_date::date);
        PERFORM set_config('motogo.gear_rpc', '1', true);
        UPDATE bookings
        SET end_date = p_new_end_date,
            total_price = COALESCE(total_price, 0) + extra_price,
            gear_lines = public._gear_lines_for_days(gear_lines, (p_new_end_date::date - start_date::date) + 1)
        WHERE id = p_booking_id;
        RETURN jsonb_build_object('success', true, 'extra_price', extra_price,
            'new_end_date', p_new_end_date, 'new_total', COALESCE(booking.total_price, 0) + extra_price);
    END IF;

    is_available := check_moto_availability(
        booking.moto_id, booking.end_date, p_new_end_date, p_booking_id
    );
    IF NOT is_available THEN
        RETURN jsonb_build_object('success', false, 'error', 'Motorcycle not available');
    END IF;

    -- calc_booking_price_v2 returns jsonb with total_price field
    price_result := calc_booking_price_v2(
        booking.moto_id,
        (booking.end_date + INTERVAL '1 day')::DATE,
        p_new_end_date::DATE
    );
    extra_price := COALESCE((price_result->>'total_price')::numeric, 0);

    UPDATE bookings
    SET end_date = p_new_end_date,
        total_price = COALESCE(total_price, 0) + extra_price
    WHERE id = p_booking_id;

    RETURN jsonb_build_object(
        'success', true,
        'extra_price', extra_price,
        'new_end_date', p_new_end_date,
        'new_total', COALESCE(booking.total_price, 0) + extra_price
    );
END;
$function$
;

