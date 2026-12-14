-- =============================================================================
-- PŘEDPLATNÉ p12c: obsluha ve Velínu — novinky P13 C3 / E3 (vše přes _sub_admin_guard, audit událostí, povinná
-- poznámka): způsob platby dalšího období, ruční „zaplaceno“, výpůjčka z předplatného založená obsluhou,
-- opětovné odeslání e-mailu. Potřebuje p05, p10a–p10c, p11a.
-- =============================================================================

-- Způsob platby dalšího období. 'monthly' u předplatného bez karty jen pošle zákazníkovi e-mail s odkazem na zadání
-- karty (událost switch_monthly_request → šablona subscription_switch_monthly; B3) — next_billing se změní až po zadání.
CREATE OR REPLACE FUNCTION public.admin_subscription_set_billing(p_id uuid, p_billing text, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_billing NOT IN ('monthly','annual') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  IF v_note IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'note_required'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  -- už nastaveno (P13 F-Velín F3): nic se nemění ani neposílá
  IF p_billing = 'annual' AND COALESCE(s.next_billing, s.billing) = 'annual' AND s.switch_bound_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_annual');
  END IF;
  IF p_billing = 'monthly' AND COALESCE(s.next_billing, s.billing) = 'monthly' AND (s.pay_channel = 'card' OR s.next_pay_channel = 'card') THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_monthly');
  END IF;
  IF s.renewal_paid_at IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'renewal_already_paid'); END IF;
  IF p_billing = 'monthly' AND s.pay_channel <> 'card' AND s.next_pay_channel IS DISTINCT FROM 'card' THEN
    PERFORM public._sub_event(s.id, 'switch_monthly_request', jsonb_build_object('note', v_note, 'by', auth.uid(), 'ends_at', s.ends_at),
      'switch_monthly_request:' || public._sub_today(), true);
    RETURN jsonb_build_object('success', true, 'next_billing', COALESCE(s.next_billing, s.billing), 'needs_card', true);
  END IF;
  IF p_billing = 'annual' THEN PERFORM public._sub_switch_unbind(s, 'admin'); END IF;
  UPDATE subscriptions SET next_billing = p_billing, next_pay_channel = CASE WHEN p_billing = 'monthly' THEN 'card' END,
         updated_at = now() WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'admin_set_billing', jsonb_build_object('billing', p_billing, 'note', v_note), NULL, false);
  -- edge srovná Stripe (kartu zadanou pro měsíční platbu zruší / přecení) — stejná cesta jako next_plan_set (F-edge FE4)
  PERFORM public._sub_event(s.id, 'billing_set', jsonb_build_object('billing', p_billing, 'needs_card', false), NULL, true);
  RETURN jsonb_build_object('success', true, 'next_billing', p_billing, 'needs_card', false);
END $$;

-- Ruční „zaplaceno“ (hotově, převod mimo systém, karta v terminálu, krypto): vede STEJNOU cestou jako skutečná platba
-- — vnitřní objednávka e-shopu označená za zaplacenou (doklad vystaví živé triggery e-shopu) → _sub_order_apply →
-- subscription_record_payment / subscription_activate. p_what: 'purchase' | 'renewal' | 'installment' | 'debt:<uuid>'.
-- Dvojklik nic nezdvojí: p_key (klíč pokusu z Velínu); bez něj se klíč odvodí z údajů a dne (R1-15).
-- Platbu, kterou nejde použít, funkce NEzapíše vůbec (vše se vrátí zpět) a vrátí důvod.
CREATE OR REPLACE FUNCTION public.admin_subscription_mark_paid(p_id uuid, p_what text, p_amount numeric, p_method text, p_note text,
  p_key text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; o shop_orders; d subscription_debts; v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_key text; v_purpose text; v_meta jsonb; v_res jsonb; v_plan text; v_msg text; v_det text;
BEGIN
  PERFORM public._sub_admin_guard();
  IF v_note IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'note_required'); END IF;
  IF p_method NOT IN ('cash','bank','card','crypto') OR COALESCE(p_amount, 0) <= 0 OR COALESCE(p_what, '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  v_key := COALESCE(NULLIF(btrim(COALESCE(p_key, '')), ''),
                    'auto:' || md5(p_id::text || '|' || p_what || '|' || p_amount::text || '|' || p_method || '|' || public._sub_today()::text));
  SELECT * INTO o FROM shop_orders WHERE subscription_id = s.id AND subscription_meta->>'admin_key' = v_key LIMIT 1;
  IF FOUND THEN
    RETURN COALESCE(o.subscription_meta->'result', '{}'::jsonb) || jsonb_build_object('already', true, 'order_id', o.id, 'order_number', o.order_number);
  END IF;
  v_plan := COALESCE(s.next_plan_code, s.plan_code);
  v_meta := jsonb_build_object('internal', true, 'admin_key', v_key, 'admin_note', v_note, 'admin_by', auth.uid(), 'what', p_what);
  IF p_what = 'purchase' THEN
    IF s.activated_at IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    v_purpose := 'annual'; v_plan := s.plan_code;
  ELSIF p_what = 'renewal' THEN
    v_purpose := 'renewal';
  ELSIF p_what = 'installment' THEN
    IF s.billing <> 'monthly' THEN RETURN jsonb_build_object('success', false, 'error', 'not_monthly'); END IF;
    v_purpose := 'installments'; v_plan := s.plan_code;
    v_meta := v_meta || jsonb_build_object('installments', GREATEST(1, floor((p_amount + 0.5) / s.monthly_price)::int));
  ELSIF p_what LIKE 'debt:%' THEN
    BEGIN
      SELECT * INTO d FROM subscription_debts WHERE id = substr(p_what, 6)::uuid AND subscription_id = s.id AND status = 'open';
    EXCEPTION WHEN invalid_text_representation THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
    END;
    IF d.id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'no_debt'); END IF;
    v_purpose := d.kind; v_plan := s.plan_code;
    v_meta := v_meta || jsonb_build_object('debt_id', d.id);
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  BEGIN
    o := public._sub_order_insert(s, v_purpose, p_amount, p_method, v_plan, v_meta);
    UPDATE shop_orders SET payment_status = 'paid', confirmed_at = now(), notes = 'Zaplaceno ručně obsluhou: ' || v_note WHERE id = o.id;
    SELECT subscription_meta->'result' INTO v_res FROM shop_orders WHERE id = o.id AND subscription_meta ? 'applied';
    IF v_res IS NULL THEN RAISE EXCEPTION 'SUBAPPLY' USING DETAIL = 'apply_failed'; END IF;
    IF NOT COALESCE((v_res->>'success')::boolean, false) THEN RAISE EXCEPTION 'SUBREJECT' USING DETAIL = v_res::text; END IF;
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT, v_det = PG_EXCEPTION_DETAIL;
    PERFORM set_config('motogo.sub_internal', '', true);
    IF v_msg IN ('SUBREJECT','SUBAPPLY') THEN
      -- platbu nejde použít → nic se nezapsalo (objednávka, platba ani vratka); zůstane jen stopa pokusu pro obsluhu
      v_res := CASE WHEN v_msg = 'SUBREJECT' THEN v_det::jsonb - 'refund_id' ELSE jsonb_build_object('error', 'apply_failed') END;
      PERFORM public._sub_event(s.id, 'admin_mark_paid_refused', jsonb_build_object('what', p_what, 'amount', p_amount,
        'method', p_method, 'note', v_note, 'error', v_res->>'error', 'code', v_res->>'code', 'by', auth.uid()), NULL, false);
      RETURN v_res || jsonb_build_object('success', false, 'saved', false);
    END IF;
    RAISE;
  END;
  PERFORM public._sub_event(s.id, 'admin_mark_paid', jsonb_build_object('what', p_what, 'amount', p_amount, 'method', p_method,
    'note', v_note, 'order_id', o.id, 'result', v_res), 'admin_mark_paid:' || v_key, false);
  RETURN v_res || jsonb_build_object('saved', true, 'order_id', o.id, 'order_number', o.order_number);
END $$;

-- Výpůjčka z předplatného založená obsluhou za zákazníka: vložení + použití předplatného v JEDNÉ transakci — žádný
-- mezistav „čekající nezaplacená“, žádný e-mail o nezaplacené rezervaci. p_override (jen s poznámkou) přebije pravidla
-- tarifu (pauza, délka, počet budoucích, začátek čerpání, platnost, pobočka), nikdy dostupnost motorky ani ŘP.
-- p_fields: pickup_time, return_time, pickup_method/address/lat/lng, return_method/address/lat/lng, notes, language,
-- delivery_paid (true = poplatek za přistavení vybrán jinak → rezervace se rovnou potvrdí), payment_method.
-- Nezaplacené přistavení bez delivery_paid → nic se nezaloží (`delivery_payment_required` + částka).
CREATE OR REPLACE FUNCTION public.admin_create_subscription_booking(p_user uuid, p_moto uuid, p_start date, p_end date,
  p_fields jsonb DEFAULT '{}'::jsonb, p_override boolean DEFAULT false, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f jsonb := COALESCE(p_fields, '{}'::jsonb); v_note text := NULLIF(btrim(COALESCE(p_note, '')), ''); s subscriptions;
  v_id uuid; v jsonb; b bookings; v_msg text; v_det text; v_lang text;
BEGIN
  PERFORM public._sub_admin_guard();
  IF COALESCE(p_override, false) AND v_note IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'note_required'); END IF;
  IF p_user IS NULL OR p_moto IS NULL OR p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  PERFORM public._sub_lock(p_user);
  s := public._sub_live(p_user);
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF NOT EXISTS (SELECT 1 FROM motorcycles WHERE id = p_moto) THEN RETURN jsonb_build_object('success', false, 'error', 'moto_not_found'); END IF;
  v_lang := COALESCE(f->>'language', s.language, 'cs');
  IF v_lang NOT IN ('cs','en','de','nl','es','fr','pl','uk') THEN v_lang := 'cs'; END IF;
  BEGIN
    INSERT INTO bookings (user_id, moto_id, start_date, end_date, pickup_time, return_time, status, payment_status, total_price,
      booking_source, language, notes, pickup_method, pickup_address, pickup_lat, pickup_lng,
      return_method, return_address, return_lat, return_lng, delivery_fee, extras_price)
    VALUES (p_user, p_moto, p_start, p_end, COALESCE(NULLIF(f->>'pickup_time', '')::time, time '09:00'), NULLIF(f->>'return_time', ''),
      'pending', 'unpaid', COALESCE(public._moto_dayprice_sum(p_moto, p_start, p_end), 0) + COALESCE((f->>'delivery_fee')::numeric, 0),
      'velin', v_lang, COALESCE(f->>'notes', v_note),
      COALESCE(NULLIF(f->>'pickup_method', ''), 'store'), NULLIF(f->>'pickup_address', ''), (f->>'pickup_lat')::float8, (f->>'pickup_lng')::float8,
      COALESCE(NULLIF(f->>'return_method', ''), 'store'), NULLIF(f->>'return_address', ''), (f->>'return_lat')::float8, (f->>'return_lng')::float8,
      COALESCE((f->>'delivery_fee')::numeric, 0), 0)
    RETURNING id INTO v_id;
    v := public._sub_apply_to_booking(v_id, COALESCE(p_override, false));
    IF NOT COALESCE((v->>'success')::boolean, false) THEN RAISE EXCEPTION 'SUBREJECT' USING DETAIL = v::text; END IF;
    SELECT * INTO b FROM bookings WHERE id = v_id;
    IF b.payment_status::text <> 'paid' THEN       -- zbývá poplatek za přistavení
      IF COALESCE((f->>'delivery_paid')::boolean, false) THEN
        PERFORM public.confirm_payment(v_id, COALESCE(NULLIF(f->>'payment_method', ''), 'cash'));
        SELECT * INTO b FROM bookings WHERE id = v_id;
      END IF;
      IF b.payment_status::text <> 'paid' THEN
        RAISE EXCEPTION 'SUBREJECT' USING DETAIL = jsonb_build_object('success', false, 'error', 'delivery_payment_required',
          'amount', b.total_price)::text;
      END IF;
    END IF;
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT, v_det = PG_EXCEPTION_DETAIL;
    PERFORM public._sub_rpc(false);
    IF v_msg = 'SUBREJECT' THEN RETURN v_det::jsonb || jsonb_build_object('saved', false); END IF;
    -- dostupnost motorky (check_booking_overlap), uzavírka pobočky apod. → nic se nezaložilo
    RETURN jsonb_build_object('success', false, 'error', 'booking_rejected', 'message', v_msg, 'saved', false);
  END;
  PERFORM public._sub_event(s.id, 'admin_booking_created', jsonb_build_object('booking_id', v_id, 'override', COALESCE(p_override, false),
    'overridden', COALESCE(v->'overridden', '[]'::jsonb), 'note', v_note, 'by', auth.uid()), 'admin_booking:' || v_id, false, v_id);
  RETURN jsonb_build_object('success', true, 'saved', true, 'booking_id', v_id, 'overridden', COALESCE(v->'overridden', '[]'::jsonb),
    'status', b.status, 'total', b.total_price, 'conditional', v->'conditional', 'conditional_until', v->'conditional_until',
    'extra_days', COALESCE((v->>'extra_days')::int, 0), 'extra_waived', COALESCE((v->>'extra_waived')::int, 0));
END $$;

-- P13 E3: opětovné odeslání e-mailu — jen zapíše událost, pošle ji subscription-cron jako každou jinou.
CREATE OR REPLACE FUNCTION public.admin_subscription_resend(p_id uuid, p_what text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_data jsonb;
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_what NOT IN ('contract','confirmation','payment_request') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF s.user_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  IF p_what IN ('contract','confirmation') AND s.activated_at IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  v_data := jsonb_build_object('by', auth.uid(), 'status', s.status);
  IF p_what = 'payment_request' THEN
    -- co zákazník dluží / má zaplatit: nezaplacené objednávky, otevřený dluh, prošlé splátky
    v_data := v_data || jsonb_build_object(
      'open_orders', COALESCE((SELECT jsonb_agg(jsonb_build_object('order_id', o.id, 'order_number', o.order_number,
          'purpose', o.subscription_purpose, 'amount', o.total, 'payment_method', o.payment_method)) FROM shop_orders o
         WHERE o.subscription_id = s.id AND o.payment_status = 'pending' AND o.status NOT IN ('cancelled','refunded')
           AND COALESCE(o.subscription_meta->>'internal', '') = ''), '[]'::jsonb),
      'debt_open', (SELECT COALESCE(sum(amount), 0) FROM subscription_debts WHERE subscription_id = s.id AND status = 'open'),
      'overdue_since', s.overdue_since, 'monthly_price', s.monthly_price);
    IF jsonb_array_length(v_data->'open_orders') = 0 AND (v_data->>'debt_open')::numeric = 0 AND s.overdue_since IS NULL
       AND s.status <> 'pending' THEN
      RETURN jsonb_build_object('success', false, 'error', 'nothing_to_pay');
    END IF;
  END IF;
  PERFORM public._sub_event(s.id, 'resend_' || p_what, v_data, NULL, true);
  RETURN jsonb_build_object('success', true, 'event', 'resend_' || p_what);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_subscription_set_billing(uuid, text, text)',
    'admin_subscription_mark_paid(uuid, text, numeric, text, text, text)',
    'admin_create_subscription_booking(uuid, uuid, date, date, jsonb, boolean, text)',
    'admin_subscription_resend(uuid, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
