-- =============================================================================
-- PŘEDPLATNÉ p08: výměna motorky u výpůjčky z předplatného (P10 §2, P11a 1.4) — vždy 0 Kč,
-- jen rozdíl ceníku PLACENÝCH dnů navíc (100 % oběma směry jako u běžné výměny).
-- Výměna celé nevyzvednuté rezervace = změna motorky (p07); jinak rozdělení A (do dne před výměnou;
-- aktivní při výměně od 1. dne si den nechá) + B (od dne výměny, continues_booking_id = A, značka sub_swap).
-- P13 C5: sjednaný ODVOZ na konci výpůjčky (způsob, adresa, poplatek) přechází z A na B — konec celé výpůjčky;
-- část A se vrací na pobočce výměny. Přistavení nové motorky se samo nezakládá (zákazník ho přidá úpravou B).
-- =============================================================================

-- Podíl poplatku v bookings.delivery_fee, který patří straně „odvoz“ (stejný výpočet jako pojistka dopravy
-- _delivery_guard_violation při odebrání strany, aby přesun pojistka nikdy neodmítla). Čte kontext dopravy rezervace.
CREATE OR REPLACE FUNCTION public._sub_return_share(b public.bookings)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_pd boolean := public._sub_side_delivery(b.pickup_method, b.pickup_address);
  v_rd boolean := public._sub_side_delivery(b.return_method, b.return_address);
  v_df numeric := GREATEST(COALESCE(b.delivery_fee, 0), 0); v_hp numeric; v_hr numeric; v_fp numeric; v_fr numeric; v_kept numeric := 0;
BEGIN
  IF NOT v_rd OR v_df = 0 THEN RETURN 0; END IF;
  IF NOT v_pd THEN RETURN v_df; END IF;
  BEGIN
    SELECT (x.e->>'pickup_fee_to')::numeric, (x.e->>'return_fee_to')::numeric INTO v_hp, v_hr
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.modification_history) = 'array' THEN b.modification_history ELSE '[]'::jsonb END)
           WITH ORDINALITY AS x(e, i)
     WHERE jsonb_typeof(x.e) = 'object' AND x.e ? 'pickup_fee_to' AND x.e ? 'return_fee_to' AND x.e->>'fee_split_exact' = 'true'
     ORDER BY x.i DESC LIMIT 1;
  EXCEPTION WHEN OTHERS THEN v_hp := NULL; v_hr := NULL; END;
  IF v_hp IS NOT NULL AND v_hr IS NOT NULL AND v_hp >= 0 AND v_hr >= 0 AND v_hp + v_hr = v_df THEN RETURN v_hr; END IF;
  PERFORM public._delivery_ctx_for_booking(b.id);
  v_fp := public._delivery_fee_floor(b.pickup_lat, b.pickup_lng, 2); v_fr := public._delivery_fee_floor(b.return_lat, b.return_lng, 2);
  PERFORM public._delivery_ctx_set(NULL, NULL, NULL);
  IF v_df >= v_fp + v_fr THEN v_kept := v_fp; END IF;
  RETURN LEAST(GREATEST(0, v_df - v_kept), v_fr);
END $$;

CREATE OR REPLACE FUNCTION public.subscription_swap_moto(
  p_booking_id uuid, p_new_moto_id uuid, p_swap_date date, p_swap_time text DEFAULT NULL,
  p_dry_run boolean DEFAULT true, p_paid numeric DEFAULT NULL, p_payment_ref text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_svc boolean := COALESCE(auth.role() = 'service_role', false); v_admin boolean := public.is_admin();
  b bookings; v_os date; v_oe date; v_a_end date; v_full boolean; v_cnt int; v_chk jsonb; v_r jsonb;
  v_x int; v_xb int; v_w int; v_wb int; v_pb int; v_paid numeric; v_paid_b numeric; v_new_paid numeric := 0; v_net numeric; v_refund numeric := 0;
  v_new_id uuid; v_time time; v_ref text := NULLIF(btrim(COALESCE(p_payment_ref, '')), ''); v_done jsonb;
  v_url text; v_key text; v_email text; v_name text; v_moto text;
  v_rd boolean; v_rs numeric := 0; v_rx numeric := 0;       -- C5: odvoz na konci (podíl v delivery_fee / řádky booking_extras webu)
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR NOT (v_svc OR v_admin OR (auth.uid() IS NOT NULL AND b.user_id IS NOT DISTINCT FROM auth.uid())) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF p_paid IS NOT NULL AND NOT v_svc THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  PERFORM public._sub_lock(b.user_id);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF b.subscription_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_subscription'); END IF;
  IF v_ref IS NOT NULL THEN       -- opakované potvrzení téže platby
    SELECT e INTO v_done FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.modification_history) = 'array'
      THEN b.modification_history ELSE '[]'::jsonb END) e WHERE e->>'payment_ref' = v_ref LIMIT 1;
    IF v_done IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'already_applied', true, 'mode', 'split',
        'new_booking_id', (SELECT s.id FROM bookings s WHERE s.continues_booking_id = b.id ORDER BY s.created_at DESC LIMIT 1));
    END IF;
  END IF;
  IF b.status NOT IN ('reserved','active') OR b.payment_status NOT IN ('paid','partial_refund','refund_pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  IF p_new_moto_id IS NULL OR p_new_moto_id = b.moto_id THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_new_moto'); END IF;
  IF EXISTS (SELECT 1 FROM bookings n WHERE n.continues_booking_id = b.id AND n.status IN ('pending','reserved','active','completed')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'sub_chain_locked');
  END IF;
  v_os := (b.start_date AT TIME ZONE 'Europe/Prague')::date; v_oe := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  IF p_swap_date IS NULL OR p_swap_date < v_os OR p_swap_date > v_oe OR p_swap_date < public._sub_today() THEN
    RETURN jsonb_build_object('success', false, 'error', 'swap_date_out_of_range');
  END IF;
  v_full := p_swap_date = v_os;
  IF v_full AND b.status = 'reserved' AND b.handover_prefilled_at IS NULL THEN   -- celá nevyzvednutá → změna motorky
    v_r := public._subscription_change_core(b.id, NULL, NULL, p_new_moto_id, p_dry_run, NULL, p_paid, v_ref, false, NULL, 'moto_swap');
    RETURN v_r || jsonb_build_object('mode', 'replace', 'new_booking_id', b.id, 'net', COALESCE(v_r->'net_diff', '0'::jsonb));
  END IF;
  v_a_end := CASE WHEN v_full THEN p_swap_date ELSE p_swap_date - 1 END;
  IF NOT v_svc AND b.trailer_moto_id IS NOT NULL AND public.moto_is_self_service(p_new_moto_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'trailer_staffed_only');
  END IF;
  SELECT count(*) INTO v_cnt FROM bookings b2
   WHERE b2.moto_id = p_new_moto_id AND b2.id <> b.id AND b2.status IN ('pending','reserved','active')
     AND NOT ((b2.end_date AT TIME ZONE 'Europe/Prague')::date < p_swap_date OR (b2.start_date AT TIME ZONE 'Europe/Prague')::date > v_oe);
  IF v_cnt = 0 THEN
    SELECT count(*) INTO v_cnt FROM maintenance_log m
     WHERE m.moto_id = p_new_moto_id AND m.service_date IS NOT NULL AND m.completed_date IS NULL
       AND COALESCE(m.status,'') NOT IN ('completed','cancelled')
       AND daterange(m.service_date::date, COALESCE(m.scheduled_date, m.service_date)::date, '[]') && daterange(p_swap_date, v_oe, '[]');
  END IF;
  IF v_cnt > 0 THEN RETURN jsonb_build_object('success', false, 'error', 'sub_moto_unavailable'); END IF;
  -- placené dny navíc jsou poslední dny jízdy → přejdou na B (nejvýš délka B)
  v_x := COALESCE(b.subscription_extra_days, 0); v_paid := COALESCE(b.subscription_extra_paid, 0);
  v_xb := LEAST(v_x, v_oe - p_swap_date + 1);
  -- z toho odpuštěné obsluhou (neplatí se) jdou s B přednostně; platí se jen zbytek
  v_w := LEAST(GREATEST(COALESCE(b.subscription_extra_waived, 0), 0), v_x); v_wb := LEAST(v_w, v_xb); v_pb := v_xb - v_wb;
  v_paid_b := CASE WHEN v_x - v_w > 0 THEN round(v_paid * v_pb / (v_x - v_w)) ELSE 0 END;
  -- pravidla tarifu pro B (motorka, pobočka, ŘP); jízda = řetěz s A
  v_chk := public._subscription_check(b.user_id, p_new_moto_id, p_swap_date, v_oe, NULL, 0, b.id);   -- dny navíc A se započtou přes řetěz
  IF NOT COALESCE((v_chk->>'ok')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', v_chk->>'code', 'params', v_chk->'params');
  END IF;
  IF v_pb > 0 THEN v_new_paid := COALESCE(public._moto_dayprice_sum(p_new_moto_id, v_oe - v_pb + 1, v_oe), 0); END IF;
  v_net := v_new_paid - v_paid_b;
  v_refund := GREATEST(0, -v_net);
  -- C5: odvoz na konci výpůjčky přejde na B (poplatek se jen přesune — součet A + B se nemění)
  v_rd := public._sub_side_delivery(b.return_method, b.return_address);
  IF v_rd THEN
    v_rs := public._sub_return_share(b);
    SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) INTO v_rx FROM booking_extras
     WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) = 'return';
  END IF;
  IF p_dry_run OR (v_net > 0 AND p_paid IS NULL) THEN
    RETURN jsonb_build_object('success', true, 'mode', 'split', 'net', v_net, 'payment_required', v_net > 0,
      'payment_type', CASE WHEN v_net > 0 THEN 'subscription_extra' END, 'refund_amount', v_refund,
      'a_end', v_a_end, 'b_start', p_swap_date, 'extra_days', v_xb,
      'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx);
  END IF;
  IF v_net > 0 AND (v_ref IS NULL OR p_paid < v_net - 0.5) THEN
    RETURN jsonb_build_object('success', false, 'error', 'paid_mismatch', 'params', jsonb_build_object('net', v_net, 'paid', p_paid));
  END IF;
  BEGIN v_time := NULLIF(btrim(COALESCE(p_swap_time, '')), '')::time; EXCEPTION WHEN OTHERS THEN v_time := NULL; END;

  PERFORM public._sub_rpc(true);
  UPDATE bookings SET end_date = v_a_end, original_end_date = COALESCE(original_end_date, end_date),
    total_price = GREATEST(COALESCE(total_price, 0) - v_paid_b - v_rs - v_rx, 0),
    delivery_fee = GREATEST(COALESCE(delivery_fee, 0) - v_rs, 0), extras_price = GREATEST(COALESCE(extras_price, 0) - v_rx, 0),
    return_method = CASE WHEN v_rd THEN 'store' ELSE return_method END,
    return_address = CASE WHEN v_rd THEN NULL ELSE return_address END,
    return_lat = CASE WHEN v_rd THEN NULL ELSE return_lat END, return_lng = CASE WHEN v_rd THEN NULL ELSE return_lng END,
    subscription_extra_days = v_x - v_xb, subscription_extra_paid = v_paid - v_paid_b, subscription_extra_waived = v_w - v_wb,
    subscription_list_price = public._moto_dayprice_sum(b.moto_id, v_os, v_a_end),
    modification_history = COALESCE(modification_history, '[]'::jsonb) || (jsonb_build_object('at', now(), 'type', 'moto_swap_shorten',
      'sub_swap', true, 'to_end', v_a_end, 'new_moto_id', p_new_moto_id, 'net', v_net, 'source', 'moto_swap', 'subscription', true,
      'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx)
      || CASE WHEN v_ref IS NOT NULL THEN jsonb_build_object('payment_ref', v_ref, 'payment_type', 'subscription_extra') ELSE '{}'::jsonb END)
  WHERE id = b.id;
  INSERT INTO bookings (user_id, moto_id, start_date, end_date, pickup_time, return_time, status, payment_status, payment_method,
    total_price, delivery_fee, extras_price, return_method, return_address, return_lat, return_lng,
    late_pickup_discount_amount, booking_source, continues_booking_id, notes, language,
    subscription_id, subscription_list_price, subscription_extra_days, subscription_extra_paid, subscription_extra_waived,
    delivery_km_rate, delivery_base_fee, delivery_origin_branch_id, confirmed_at, modification_history)
  VALUES (b.user_id, p_new_moto_id, p_swap_date, v_oe, COALESCE(v_time, b.pickup_time), b.return_time, 'reserved', 'paid', 'subscription',
    v_paid_b + v_net + v_rs + v_rx, v_rs, v_rx,
    CASE WHEN v_rd THEN COALESCE(b.return_method, 'store') ELSE 'store' END, CASE WHEN v_rd THEN b.return_address END,
    CASE WHEN v_rd THEN b.return_lat END, CASE WHEN v_rd THEN b.return_lng END,
    0, COALESCE(b.booking_source, 'web'), b.id,
    'Výměna motorky (předplatné) — navazuje na rezervaci ' || upper(right(b.id::text, 8)), b.language,
    b.subscription_id, public._moto_dayprice_sum(p_new_moto_id, p_swap_date, v_oe), v_xb, v_paid_b + v_net, v_wb,
    b.delivery_km_rate, b.delivery_base_fee, b.delivery_origin_branch_id, now(),
    jsonb_build_array(jsonb_build_object('at', now(), 'type', 'sub_swap', 'from_booking', b.id,
      'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx)))
  RETURNING id INTO v_new_id;
  IF v_rx > 0 THEN       -- web: řádek „Vrácení motorky…“ patří konci výpůjčky → k části B
    UPDATE booking_extras SET booking_id = v_new_id WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) = 'return';
  END IF;
  PERFORM public._sub_rpc(false);
  PERFORM public._sub_event(b.subscription_id, 'booking_swapped', jsonb_build_object('a', b.id, 'b', v_new_id,
    'swap_date', p_swap_date, 'net', v_net, 'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx), NULL, false, b.id);
  PERFORM public._sub_codes_sync(b.subscription_id);

  BEGIN
    SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
    SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
    IF COALESCE(v_url, '') <> '' AND COALESCE(v_key, '') <> '' THEN
      IF v_refund > 0 THEN
        PERFORM net.http_post(url := v_url || '/functions/v1/process-refund',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('booking_id', b.id, 'amount', v_refund, 'reason', 'moto_swap', 'source', 'edit'));
      END IF;
      SELECT p.email, p.full_name, m.model INTO v_email, v_name, v_moto
        FROM profiles p, motorcycles m WHERE p.id = b.user_id AND m.id = p_new_moto_id;
      IF COALESCE(v_email, '') <> '' THEN
        PERFORM net.http_post(url := v_url || '/functions/v1/send-booking-email',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('type', 'booking_reserved', 'booking_id', v_new_id, 'customer_email', v_email,
            'customer_name', COALESCE(v_name, ''), 'motorcycle', COALESCE(v_moto, ''), 'start_date', p_swap_date,
            'end_date', v_oe, 'source', COALESCE(b.booking_source, 'web')));
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log (source, action, status, error_message, request_data)
    VALUES ('subscription_swap_moto', 'dispatch_failed', 'error', SQLERRM, jsonb_build_object('booking_id', b.id));
  END;
  RETURN jsonb_build_object('success', true, 'mode', 'split', 'net', v_net, 'new_booking_id', v_new_id, 'refund_amount', v_refund,
    'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx);
END $$;

REVOKE ALL ON FUNCTION public._sub_return_share(public.bookings) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sub_return_share(public.bookings) TO service_role;
REVOKE ALL ON FUNCTION public.subscription_swap_moto(uuid, uuid, date, text, boolean, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subscription_swap_moto(uuid, uuid, date, text, boolean, numeric, text) TO authenticated, service_role;
