-- =============================================================================
-- PŘEDPLATNÉ p09b: posun zdarma a zkrácení → subscription_change_booking (P2 §4)
-- =============================================================================

-- Těla existujících funkcí = kopie z živé DB (pg_get_functiondef 2026-12-14, shodné se snapshotem);
-- změny jen v blocích označených „PŘEDPLATNÉ“.

CREATE OR REPLACE FUNCTION public.reschedule_booking_free(p_booking_id uuid, p_new_start date, p_new_end date, p_source text DEFAULT 'web_customer'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid     uuid := auth.uid();
  v_bk      bookings%ROWTYPE;
  v_today   date := (now() AT TIME ZONE 'Europe/Prague')::date;
  v_hist    jsonb;
  v_chk     jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthenticated');
  END IF;

  SELECT * INTO v_bk FROM bookings WHERE id = p_booking_id;
  -- 2026-10-23e: NULL-bezpečně (rezervace bez vlastníka nepatří nikomu)
  IF NOT FOUND OR v_bk.user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF public._sd_prefill_lock(p_booking_id, p_new_start, NULL, NULL, NULL, NULL) IS NOT NULL THEN   -- PŘEDPLATNÉ (P11b 6.3): předvyplněno = převzato
    RETURN jsonb_build_object('success', false, 'error', public._sd_prefill_lock(p_booking_id, p_new_start, NULL, NULL, NULL, NULL));
  END IF;
  -- PŘEDPLATNÉ: výpůjčka z předplatného → pravidla tarifu (posun zdarma, bez vratky)
  IF v_bk.subscription_id IS NOT NULL THEN
    RETURN public._subscription_change_core(p_booking_id, p_new_start, p_new_end, NULL, false, NULL, NULL, NULL, false, NULL, p_source);
  END IF;

  -- Motorka nesmí být převzatá: na samoobslužné pobočce překlápí rezervaci na
  -- 'active' zadání kódu do boxu, na obslužné předávací protokol.
  IF v_bk.status <> 'reserved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  IF v_bk.payment_status <> 'paid' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_paid');
  END IF;

  -- NOVÉ: posun zdarma jen do konce dne začátku termínu.
  IF v_bk.start_date::date < v_today THEN
    RETURN jsonb_build_object('success', false, 'error', 'term_started');
  END IF;

  IF (p_new_end - p_new_start) <> (v_bk.end_date::date - v_bk.start_date::date) THEN
    RETURN jsonb_build_object('success', false, 'error', 'length_mismatch');
  END IF;

  IF p_new_start < v_today THEN
    RETURN jsonb_build_object('success', false, 'error', 'past_date');
  END IF;

  IF p_new_start = v_bk.start_date::date AND p_new_end = v_bk.end_date::date THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_change');
  END IF;

  IF v_bk.booking_kind = 'gear' THEN
    -- 2026-10-23e: výbava — uzavírka pobočky, délka, sklad (přidané dny, bez sebe)
    v_chk := public._gear_change_dates_check(v_bk.id, p_new_start, p_new_end);
    IF v_chk IS NOT NULL THEN RETURN v_chk; END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM bookings b
       WHERE b.id <> v_bk.id
         AND b.moto_id = v_bk.moto_id
         AND b.status IN ('pending','reserved','active')
         AND b.start_date::date <= p_new_end
         AND b.end_date::date   >= p_new_start
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'moto_overlap');
    END IF;

    IF EXISTS (
      SELECT 1 FROM bookings b
       JOIN motorcycles m ON m.id = b.moto_id
       WHERE b.id <> v_bk.id
         AND b.user_id = v_bk.user_id
         AND b.status IN ('pending','reserved','active')
         AND m.license_required IS DISTINCT FROM 'N'
         AND b.start_date::date <= p_new_end
         AND b.end_date::date   >= p_new_start
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'customer_overlap');
    END IF;
  END IF;

  v_hist := COALESCE(v_bk.modification_history, '[]'::jsonb) || jsonb_build_array(
    jsonb_build_object(
      'at', now(),
      'from_start', v_bk.start_date::date, 'from_end', v_bk.end_date::date,
      'to_start', p_new_start, 'to_end', p_new_end,
      'source', COALESCE(p_source,'web_customer'), 'free_move', true
    )
  );

  IF v_bk.booking_kind = 'gear' THEN PERFORM set_config('motogo.gear_rpc', '1', true); END IF;
  UPDATE bookings SET
    start_date           = p_new_start,
    end_date             = p_new_end,
    original_start_date  = COALESCE(original_start_date, v_bk.start_date),
    original_end_date    = COALESCE(original_end_date,   v_bk.end_date),
    modification_history = v_hist
  WHERE id = v_bk.id;

  RETURN jsonb_build_object('success', true, 'new_start', p_new_start, 'new_end', p_new_end, 'free', true);

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', 'server_error',
                            'detail', SQLERRM, 'sqlstate', SQLSTATE);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.shorten_booking_with_refund(p_booking_id uuid, p_new_start date, p_new_end date, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user        uuid := auth.uid();
  v_b           bookings%ROWTYPE;
  v_moto        motorcycles%ROWTYPE;
  v_orig_total  numeric;
  v_new_total_g numeric;
  v_diff        numeric;
  v_percent     int;
  v_refund_gross numeric;
  v_refund      numeric;
  v_now         timestamptz := now();
  v_d           date;
  v_dow         int;
  v_price       numeric;
  v_dtype       text;
  v_calc        jsonb;
  v_new_total   numeric;
  v_new_discount numeric;
  v_url         text;
  v_key         text;
  v_old_late    numeric := 0;
  v_new_late    numeric := 0;
  v_late_store  numeric := 0;
  v_gear        boolean;
BEGIN
  IF v_user IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  SELECT * INTO v_b FROM bookings WHERE id = p_booking_id;
  -- 2026-10-23e: NULL-bezpečně (rezervace bez vlastníka nepatří nikomu)
  IF NOT FOUND OR v_b.user_id IS DISTINCT FROM v_user THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF public._sd_prefill_lock(p_booking_id, p_new_start, NULL, NULL, NULL, NULL) IS NOT NULL THEN   -- PŘEDPLATNÉ (P11b 6.3): předvyplněno = převzato
    RETURN jsonb_build_object('success', false, 'error', public._sd_prefill_lock(p_booking_id, p_new_start, NULL, NULL, NULL, NULL));
  END IF;
  -- PŘEDPLATNÉ: výpůjčka z předplatného → pravidla tarifu (zkrácení vrací jen za placené dny navíc)
  IF v_b.subscription_id IS NOT NULL THEN
    RETURN public._subscription_change_core(p_booking_id, p_new_start, p_new_end, NULL, false, NULL, NULL, NULL, false, p_reason, 'web_customer');
  END IF;
  IF v_b.status NOT IN ('reserved','active') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  IF v_b.payment_status NOT IN ('paid','partial_refund','refund_pending') THEN RETURN jsonb_build_object('success', false, 'error', 'not_paid'); END IF;
  IF p_new_start < v_b.start_date OR p_new_end > v_b.end_date THEN RETURN jsonb_build_object('success', false, 'error', 'not_a_shortening'); END IF;
  IF p_new_start > p_new_end THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_range'); END IF;
  IF v_b.status = 'active' AND p_new_start <> v_b.start_date THEN RETURN jsonb_build_object('success', false, 'error', 'active_start_locked'); END IF;
  IF p_new_start = v_b.start_date AND p_new_end = v_b.end_date THEN RETURN jsonb_build_object('success', false, 'error', 'no_change'); END IF;
  v_gear := (v_b.booking_kind = 'gear');

  IF v_gear THEN
    -- výbava: cena dne = gear_per_day (bez ceníku motorky)
    v_orig_total  := COALESCE(v_b.gear_per_day, 0) * ((v_b.end_date::date - v_b.start_date::date) + 1);
    v_new_total_g := COALESCE(v_b.gear_per_day, 0) * ((p_new_end - p_new_start) + 1);
  ELSE
    SELECT * INTO v_moto FROM motorcycles WHERE id = v_b.moto_id;

    v_orig_total := 0;
    v_d := v_b.start_date;
    WHILE v_d <= v_b.end_date LOOP
      v_dow := EXTRACT(ISODOW FROM v_d)::int;
      v_price := CASE v_dow
        WHEN 1 THEN COALESCE(v_moto.price_mon, v_moto.price_weekday, 0)
        WHEN 2 THEN COALESCE(v_moto.price_tue, v_moto.price_weekday, 0)
        WHEN 3 THEN COALESCE(v_moto.price_wed, v_moto.price_weekday, 0)
        WHEN 4 THEN COALESCE(v_moto.price_thu, v_moto.price_weekday, 0)
        WHEN 5 THEN COALESCE(v_moto.price_fri, v_moto.price_weekday, 0)
        WHEN 6 THEN COALESCE(v_moto.price_sat, v_moto.price_weekend, 0)
        WHEN 7 THEN COALESCE(v_moto.price_sun, v_moto.price_weekend, 0)
      END;
      v_orig_total := v_orig_total + v_price;
      v_d := v_d + 1;
    END LOOP;

    v_new_total_g := 0;
    v_d := p_new_start;
    WHILE v_d <= p_new_end LOOP
      v_dow := EXTRACT(ISODOW FROM v_d)::int;
      v_price := CASE v_dow
        WHEN 1 THEN COALESCE(v_moto.price_mon, v_moto.price_weekday, 0)
        WHEN 2 THEN COALESCE(v_moto.price_tue, v_moto.price_weekday, 0)
        WHEN 3 THEN COALESCE(v_moto.price_wed, v_moto.price_weekday, 0)
        WHEN 4 THEN COALESCE(v_moto.price_thu, v_moto.price_weekday, 0)
        WHEN 5 THEN COALESCE(v_moto.price_fri, v_moto.price_weekday, 0)
        WHEN 6 THEN COALESCE(v_moto.price_sat, v_moto.price_weekend, 0)
        WHEN 7 THEN COALESCE(v_moto.price_sun, v_moto.price_weekend, 0)
      END;
      v_new_total_g := v_new_total_g + v_price;
      v_d := v_d + 1;
    END LOOP;
  END IF;

  v_old_late := COALESCE(v_b.late_pickup_discount_amount, 0);   -- reálně uložená, ne přepočet
  v_new_late := public._late_pickup_discount(v_b.moto_id, p_new_start, p_new_end, v_b.pickup_time);  -- výbava: 0

  v_diff := (v_orig_total - v_old_late) - (v_new_total_g - v_new_late);
  IF v_diff <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'no_diff'); END IF;

  -- 2026-10-23e: pásmo k AKTUÁLNÍMU začátku (před změnou) v čase vyzvednutí, Praha
  v_percent := public._refund_tier_pct(v_b.start_date, LEAST(v_b.refund_pickup_time, v_b.pickup_time), v_now);
  -- 2026-08-22c: strop po posunu termínu — po posunu startu už nikdy 100 %
  v_percent := LEAST(v_percent, public._storno_cap_after_move(
    v_b.modification_history, v_b.original_start_date::date, v_b.start_date::date));
  IF public._sub_free_cancel(v_b) THEN v_percent := 100; END IF;   -- PŘEDPLATNÉ (P13 A1): předplatitel = vždy 100 %
  v_refund_gross := ROUND(v_diff * v_percent / 100.0);
  -- 2026-10-23e: uloží se jen přiznaná late sleva (neproplacená část zisku late
  -- slevy = storno z té části rozdílu, kterou late sleva tvoří) — parita s jádrem
  v_late_store := GREATEST(0, v_new_late - ROUND(LEAST(GREATEST(0, v_new_late - v_old_late), v_diff)
                                                 * (100 - v_percent) / 100.0));

  -- typ slevy a multi-rozklad řeší _recalc_booking_discount (krok 3c)
  v_calc  := public._recalc_booking_discount(v_b.id, v_b.total_price, v_b.discount_amount, -v_refund_gross, false);
  v_new_total    := (v_calc->>'new_total')::numeric;
  v_new_discount := (v_calc->>'new_discount')::numeric;
  v_refund       := GREATEST(0, -((v_calc->>'net_diff')::numeric));

  IF v_gear THEN PERFORM set_config('motogo.gear_rpc', '1', true); END IF;
  UPDATE bookings SET
    original_start_date = COALESCE(original_start_date, start_date),
    original_end_date   = COALESCE(original_end_date,   end_date),
    start_date          = p_new_start,
    end_date            = p_new_end,
    total_price         = v_new_total,
    discount_amount     = v_new_discount,
    late_pickup_discount_amount = v_late_store,
    gear_lines          = CASE WHEN v_gear THEN public._gear_lines_for_days(gear_lines, (p_new_end - p_new_start) + 1)
                               ELSE gear_lines END,
    modification_history = COALESCE(modification_history, '[]'::jsonb) || jsonb_build_object(
      'at', v_now, 'from_start', v_b.start_date, 'from_end', v_b.end_date,
      'to_start', p_new_start, 'to_end', p_new_end, 'source', 'web_customer',
      'refund_amount', v_refund, 'refund_percent', v_percent, 'gross_refund', v_refund_gross,
      'refund_ref', public._refund_tier_ref(v_b.start_date, LEAST(v_b.refund_pickup_time, v_b.pickup_time)),
      'discount_type', v_dtype, 'from_discount', v_b.discount_amount, 'to_discount', v_new_discount,
      'from_late_pickup', v_old_late, 'to_late_pickup', v_late_store, 'reason', p_reason
    ) || CASE WHEN public._sub_free_cancel(v_b) THEN jsonb_build_object('free_cancel', true) ELSE '{}'::jsonb END   -- PŘEDPLATNÉ
  WHERE id = p_booking_id;

  -- 2026-08-04: dispatch VŽDY když je co vracet — process-refund si PI dohledá
  -- ze stripe_session_id, a bez Stripe platby vystaví dobropis + označí
  -- 'refund_pending' (manuální vratka převodem na účet do 14 dnů).
  IF v_refund > 0 THEN
    BEGIN
      SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
      SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
      IF v_url IS NOT NULL AND v_url <> '' AND v_key IS NOT NULL AND v_key <> '' THEN
        PERFORM net.http_post(
          url := v_url || '/functions/v1/process-refund',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('booking_id', p_booking_id, 'amount', v_refund, 'reason', 'shortening', 'source', 'shorten')
        );
      ELSE
        INSERT INTO debug_log(source, action, status, error_message, request_data)
        VALUES ('shorten_booking_with_refund','refund_dispatch_skipped_no_settings','error',
                'app_settings supabase_url/service_role_key missing',
                jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('shorten_booking_with_refund','refund_dispatch_failed','error',SQLERRM,
              jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
    END;
  END IF;

  RETURN jsonb_build_object('success', true, 'refund_amount', v_refund, 'refund_percent', v_percent, 'new_total', v_new_total);
END;
$function$
;

