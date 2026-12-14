-- =============================================================================
-- PŘEDPLATNÉ p09e: obnovení zrušené a pozdní platba (P11b 4.x) — pravidla tarifu místo ceníku
-- =============================================================================

-- Těla existujících funkcí = kopie z živé DB (pg_get_functiondef 2026-12-14, shodné se snapshotem);
-- změny jen v blocích označených „PŘEDPLATNÉ“.

CREATE OR REPLACE FUNCTION public._customer_restore_check(p_b bookings, p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/Prague')::date;
  r record;
  v_uses bigint;
  v_rental numeric;
  v_gross numeric;
  v_vouchers numeric;
  v_promos numeric;
  v_loyalty numeric;
  v_late numeric;
  v_floor numeric;
  v_sub jsonb;   -- PŘEDPLATNÉ
BEGIN
  IF p_uid IS NULL OR p_b.user_id IS DISTINCT FROM p_uid THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF p_b.status IS DISTINCT FROM 'cancelled' THEN
    RETURN jsonb_build_object('error', 'not_cancelled');
  END IF;
  -- Zaplacená / vrácená (storno s vratkou), převzatá nebo SOS náhrada → jen Velín.
  -- 2026-11-12: výpůjčka jen výbavy (booking_kind 'gear', od 20261023a) také jen Velín — kontrola
  -- ceny níže počítá ceník motorky, cenu výbavy by neověřila (gear se pozná VÝHRADNĚ podle booking_kind).
  IF p_b.payment_status IS DISTINCT FROM 'unpaid' OR p_b.picked_up_at IS NOT NULL
     OR COALESCE(p_b.sos_replacement, false)
     OR p_b.booking_kind IS NOT DISTINCT FROM 'gear' THEN
    RETURN jsonb_build_object('error', 'not_restorable');
  END IF;
  IF p_b.cancelled_by_source IN ('admin', 'velin', 'stripe_portal') THEN
    RETURN jsonb_build_object('error', 'cancelled_by_staff');
  END IF;
  IF p_b.start_date IS NULL OR p_b.start_date::date <= v_today THEN
    -- 2026-11-12: reason 'today' = začíná dnes (appka má pro to vlastní text pdRestoreStartsToday)
    RETURN jsonb_build_object('error', 'date_passed',
      'reason', CASE WHEN p_b.start_date::date = v_today THEN 'today' ELSE 'past' END);
  END IF;
  IF COALESCE(p_b.restore_count, 0) >= 3 THEN
    RETURN jsonb_build_object('error', 'restore_limit');
  END IF;
  -- PŘEDPLATNÉ: výpůjčka z předplatného — místo ceníku pravidla tarifu; systémem zrušenou neobnovovat
  IF p_b.subscription_id IS NOT NULL THEN
    IF p_b.cancelled_by_source = 'system' THEN RETURN jsonb_build_object('error', 'cancelled_by_staff'); END IF;
    v_sub := public._subscription_check(p_b.user_id, p_b.moto_id, (p_b.start_date AT TIME ZONE 'Europe/Prague')::date,
               (p_b.end_date AT TIME ZONE 'Europe/Prague')::date, p_b.id, COALESCE(p_b.subscription_extra_days, 0), NULL);
    IF NOT COALESCE((v_sub->>'ok')::boolean, false) THEN
      RETURN jsonb_build_object('error', v_sub->>'code', 'params', v_sub->'params');
    END IF;
    IF (v_sub->>'subscription_id')::uuid IS DISTINCT FROM p_b.subscription_id THEN
      RETURN jsonb_build_object('error', 'sub_ended');
    END IF;
    RETURN NULL;
  END IF;

  -- Poukazy (booking_discounts + legacy discount_code): aktivní a platné, nebo
  -- už uplatněné právě pro tuto rezervaci.
  FOR r IN
    SELECT v.code, v.status, v.valid_until, v.booking_id
      FROM vouchers v
     WHERE v.id IN (SELECT d.voucher_id FROM booking_discounts d
                     WHERE d.booking_id = p_b.id AND d.kind = 'voucher' AND d.voucher_id IS NOT NULL)
        OR (COALESCE(p_b.discount_code, '') <> ''
            AND upper(v.code) IN (SELECT upper(btrim(x)) FROM unnest(string_to_array(p_b.discount_code, ',')) x
                                   WHERE btrim(x) <> ''))
  LOOP
    IF (r.valid_until IS NOT NULL AND r.valid_until < v_today)
       OR NOT (r.status = 'active' OR (r.status = 'redeemed' AND r.booking_id = p_b.id)) THEN
      RETURN jsonb_build_object('error', 'voucher_unavailable', 'code', r.code);
    END IF;
  END LOOP;

  -- Slevové kódy: aktivní, nevypršené, nevyčerpané (bez použití touto rezervací).
  FOR r IN
    SELECT p.id, p.code, p.active, p.valid_to, p.max_uses
      FROM promo_codes p
     WHERE p.id IN (SELECT d.promo_code_id FROM booking_discounts d
                     WHERE d.booking_id = p_b.id AND d.kind = 'promo_code' AND d.promo_code_id IS NOT NULL)
        OR p.id = p_b.promo_code_id
  LOOP
    IF NOT COALESCE(r.active, false) OR (r.valid_to IS NOT NULL AND r.valid_to < v_today) THEN
      RETURN jsonb_build_object('error', 'promo_unavailable', 'code', r.code);
    END IF;
    IF COALESCE(r.max_uses, 0) > 0 THEN
      SELECT count(*) INTO v_uses FROM promo_code_usage u
       WHERE u.promo_code_id = r.id AND u.booking_id IS DISTINCT FROM p_b.id;
      IF v_uses >= r.max_uses THEN
        RETURN jsonb_build_object('error', 'promo_unavailable', 'code', r.code);
      END IF;
    END IF;
  END LOOP;

  -- Cena musí odpovídat AKTUÁLNÍMU ceníku (stejná spodní mez jako process-payment
  -- due-verify.ts): pronájem dle ceníku dní − doložitelné slevy; výbava a doprava
  -- se nepočítají (mez jen snižují). Mez > cena + 1 Kč → obnovit nejde (nová rezervace).
  v_rental := COALESCE(public._moto_dayprice_sum(p_b.moto_id, p_b.start_date::date, p_b.end_date::date), 0);
  v_gross  := v_rental + GREATEST(COALESCE(p_b.extras_price, 0), 0) + GREATEST(COALESCE(p_b.delivery_fee, 0), 0);

  -- poukazy rezervace (booking_discounts, voucher_id, discount_code): platné a volné / pro ni
  SELECT COALESCE(SUM(GREATEST(COALESCE(v.amount, 0), 0)), 0) INTO v_vouchers
    FROM vouchers v
   WHERE (v.id IN (SELECT d.voucher_id FROM booking_discounts d
                    WHERE d.booking_id = p_b.id AND d.kind = 'voucher' AND d.voucher_id IS NOT NULL)
          OR v.id = p_b.voucher_id
          OR (COALESCE(p_b.discount_code, '') <> ''
              AND v.code IN (SELECT btrim(x) FROM unnest(string_to_array(p_b.discount_code, ',')) x WHERE btrim(x) <> ''
                             UNION SELECT upper(btrim(x)) FROM unnest(string_to_array(p_b.discount_code, ',')) x WHERE btrim(x) <> '')))
     AND (v.valid_until IS NULL OR v.valid_until >= v_today)
     AND (v.status = 'active' OR (v.status = 'redeemed' AND v.booking_id = p_b.id));

  -- slevové kódy (id z booking_discounts / promo_code_id i podle discount_code), jen aktivní
  SELECT COALESCE(SUM(CASE WHEN p.type = 'percent'
                           THEN v_gross * LEAST(GREATEST(COALESCE(p.value, 0), 0), 100) / 100
                           ELSE GREATEST(COALESCE(p.value, 0), 0) END), 0) INTO v_promos
    FROM promo_codes p
   WHERE p.active IS DISTINCT FROM false
     AND (p.id IN (SELECT d.promo_code_id FROM booking_discounts d
                    WHERE d.booking_id = p_b.id AND d.kind = 'promo_code' AND d.promo_code_id IS NOT NULL)
          OR p.id = p_b.promo_code_id
          OR (COALESCE(p_b.discount_code, '') <> ''
              AND p.code IN (SELECT btrim(x) FROM unnest(string_to_array(p_b.discount_code, ',')) x WHERE btrim(x) <> ''
                             UNION SELECT upper(btrim(x)) FROM unnest(string_to_array(p_b.discount_code, ',')) x WHERE btrim(x) <> '')));

  -- věrnost (strop pravidla 20 %) + sleva za vyzvednutí od 12:00 (nejvýš dle pravidla)
  v_loyalty := LEAST(GREATEST(COALESCE(p_b.loyalty_discount_amount, 0), 0), round(v_gross * 0.2));
  v_late := GREATEST(COALESCE(p_b.late_pickup_discount_amount, 0), 0);
  IF v_late > 0 THEN
    v_late := LEAST(v_late, GREATEST(COALESCE(public._late_pickup_discount(p_b.moto_id, p_b.start_date, p_b.end_date, p_b.pickup_time), 0), 0));
  END IF;
  v_floor := GREATEST(round(v_rental - v_vouchers - v_promos - v_loyalty - v_late, 2), 0);
  IF v_floor > COALESCE(p_b.total_price, 0) + 1 THEN
    RETURN jsonb_build_object('error', 'price_changed', 'current_floor', v_floor, 'total_price', COALESCE(p_b.total_price, 0));
  END IF;

  RETURN NULL;  -- lze obnovit
END;
$function$
;

CREATE OR REPLACE FUNCTION public.confirm_payment(p_booking_id uuid, p_method text DEFAULT 'card'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_booking bookings%ROWTYPE;
  v_new_status text;
  v_row_count int;
  v_was_already_paid boolean := false;
  v_revived boolean := false;
  v_sub jsonb; v_url text; v_key text;   -- PŘEDPLATNÉ
BEGIN
  -- Guard 2026-09-23: jen server (service_role) nebo admin Velínu. Přímé
  -- připojení k DB (SQL editor, bez JWT → auth.role() IS NULL) zůstává povolené.
  IF auth.role() IS NOT NULL
     AND auth.role() <> 'service_role'
     AND NOT COALESCE(public.is_admin(), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Rezervace nenalezena');
  END IF;

  -- PŘEDPLATNÉ: pozdní platba zrušené výpůjčky z předplatného — oživit jen při splněných pravidlech tarifu,
  -- jinak zůstává zrušená, platba se zapíše a celá se vrátí (process-refund)
  IF v_booking.status = 'cancelled' AND v_booking.subscription_id IS NOT NULL AND v_booking.payment_status <> 'paid' THEN
    v_sub := public._subscription_check(v_booking.user_id, v_booking.moto_id, (v_booking.start_date AT TIME ZONE 'Europe/Prague')::date,
               (v_booking.end_date AT TIME ZONE 'Europe/Prague')::date, v_booking.id, COALESCE(v_booking.subscription_extra_days, 0), NULL);
    IF v_booking.cancelled_by_source = 'system' OR NOT COALESCE((v_sub->>'ok')::boolean, false)
       OR (v_sub->>'subscription_id')::uuid IS DISTINCT FROM v_booking.subscription_id THEN
      -- zápis jen jednou (souběh dvou potvrzení téže platby čeká na zámek řádku a druhé už nic nevrací)
      UPDATE bookings SET payment_status = 'paid', payment_method = p_method WHERE id = p_booking_id AND payment_status <> 'paid';
      GET DIAGNOSTICS v_row_count = ROW_COUNT;
      BEGIN
        SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
        SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
        IF v_row_count > 0 AND COALESCE(v_url, '') <> '' AND COALESCE(v_key, '') <> '' AND COALESCE(v_booking.total_price, 0) > 0 THEN
          PERFORM net.http_post(url := v_url || '/functions/v1/process-refund',
            headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
            body := jsonb_build_object('booking_id', p_booking_id, 'amount', v_booking.total_price, 'reason', 'subscription_late_payment', 'source', 'subscription'));
        END IF;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
      RETURN jsonb_build_object('success', false, 'error', 'sub_not_revived', 'code', COALESCE(v_sub->>'code', 'sub_ended'),
        'refund_dispatched', v_row_count > 0, 'new_status', 'cancelled');
    END IF;
  END IF;

  -- Cílový stav: pending NEBO cancelled → reserved/active (podle start_date)
  IF v_booking.status IN ('pending', 'cancelled') THEN
    IF v_booking.start_date::date <= CURRENT_DATE THEN
      v_new_status := 'active';
    ELSE
      v_new_status := 'reserved';
    END IF;
    IF v_booking.status = 'cancelled' THEN
      v_revived := true;
    END IF;
  ELSE
    v_new_status := v_booking.status;
  END IF;

  BEGIN
    UPDATE bookings SET
      payment_status = 'paid',
      payment_method = p_method,
      status = v_new_status::booking_status,
      confirmed_at = CASE
        WHEN v_booking.status IN ('pending','cancelled') AND confirmed_at IS NULL
        THEN now() ELSE confirmed_at END,
      picked_up_at = CASE
        WHEN v_booking.status IN ('pending','cancelled')
          AND v_new_status = 'active'
          AND picked_up_at IS NULL
        THEN now() ELSE picked_up_at END,
      cancelled_at          = CASE WHEN v_revived THEN NULL ELSE cancelled_at END,
      cancelled_by          = CASE WHEN v_revived THEN NULL ELSE cancelled_by END,
      cancelled_by_source   = CASE WHEN v_revived THEN NULL ELSE cancelled_by_source END,
      cancellation_reason   = CASE WHEN v_revived THEN NULL ELSE cancellation_reason END,
      cancellation_notified = CASE WHEN v_revived THEN false ELSE cancellation_notified END
    WHERE id = p_booking_id
      AND payment_status <> 'paid';

    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    v_was_already_paid := (v_row_count = 0);

    IF v_revived AND NOT v_was_already_paid THEN
      BEGIN
        INSERT INTO debug_log (source, action, component, status, request_data)
        VALUES ('confirm_payment', 'cancelled_booking_revived', 'booking', 'ok',
                jsonb_build_object('booking_id', p_booking_id,
                                   'previous_status', v_booking.status,
                                   'new_status', v_new_status,
                                   'previous_cancelled_by_source', v_booking.cancelled_by_source));
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'was_already_paid', v_was_already_paid,
      'revived', v_revived AND NOT v_was_already_paid,
      'new_status', v_new_status,
      'transaction_id', 'TXN-' || substr(p_booking_id::text, 1, 8)
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'confirm_payment failed: %', SQLERRM;
    RETURN jsonb_build_object('success', false, 'error', 'Potvrzení platby selhalo: ' || SQLERRM);
  END;
END;
$function$
;

