-- =============================================================================
-- PŘEDPLATNÉ p12a: obsluha ve Velínu (P2 §5 admin_subscription_*, P2 §4). Vše jen is_admin(), každá změna = událost.
-- Velín čte tabulky přímo (RLS _admin_select); tyto funkce jen zapisují.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._sub_admin_guard()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
END $$;

-- Ruční založení (hotově / převodem mimo systém): p_paid = zaplaceno hned → aktivace
CREATE OR REPLACE FUNCTION public.admin_subscription_create(p_user uuid, p_plan text, p_billing text, p_pay_channel text,
  p_paid boolean DEFAULT false, p_amount numeric DEFAULT NULL, p_method text DEFAULT 'bank', p_early_start boolean DEFAULT false,
  p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; a jsonb;
BEGIN
  PERFORM public._sub_admin_guard();
  r := public.subscription_create_pending(p_user, p_plan, p_billing, p_pay_channel, 'velin', 'cs',
         jsonb_build_object('early_start', p_early_start, 'by_admin', auth.uid()));
  IF NOT COALESCE((r->>'success')::boolean, false) THEN RETURN r; END IF;
  UPDATE subscriptions SET note = p_note WHERE id = (r->>'subscription_id')::uuid;
  IF p_paid THEN
    a := public.subscription_activate((r->>'subscription_id')::uuid, p_method, COALESCE(p_amount, (r->>'first_amount')::numeric),
           NULL, NULL, NULL, now());
    r := r || jsonb_build_object('activation', a);
  END IF;
  RETURN r;
END $$;

-- Akce: suspend | resume | end | cancel (end/cancel ruší budoucí výpůjčky zdarma)
CREATE OR REPLACE FUNCTION public.admin_subscription_action(p_id uuid, p_action text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; b record;
BEGIN
  PERFORM public._sub_admin_guard();
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  IF p_action = 'suspend' AND s.status = 'active' THEN
    UPDATE subscriptions SET status = 'suspended', suspended_at = now(), updated_at = now() WHERE id = p_id;
  ELSIF p_action = 'resume' AND s.status IN ('suspended','defaulted') THEN
    UPDATE subscriptions SET status = 'active', suspended_at = NULL, overdue_since = NULL, updated_at = now() WHERE id = p_id;
  ELSIF p_action IN ('end','cancel') AND s.status IN ('pending','active','suspended','defaulted') THEN
    FOR b IN SELECT id FROM bookings WHERE subscription_id = p_id AND status IN ('pending','reserved') LOOP
      PERFORM public._sub_cancel_booking(b.id, 'admin_' || p_action);
    END LOOP;
    UPDATE subscriptions SET status = CASE WHEN p_action = 'end' THEN 'ended' ELSE 'cancelled' END, auto_renew = false,
           cancel_reason = COALESCE(p_note, 'admin'), ended_at = now(), updated_at = now() WHERE id = p_id;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  PERFORM public._sub_event(p_id, 'admin_' || p_action, jsonb_build_object('note', p_note), NULL, p_action IN ('end','cancel'));
  RETURN jsonb_build_object('success', true);
END $$;

-- Úprava kopie parametrů / platnosti (prodloužení, změna tarifu bez platby, usable_from, auto_renew)
CREATE OR REPLACE FUNCTION public.admin_subscription_update(p_id uuid, p_fields jsonb, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; pl subscription_plans;
BEGIN
  PERFORM public._sub_admin_guard();
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF p_fields ? 'plan_code' THEN
    SELECT * INTO pl FROM subscription_plans WHERE code = p_fields->>'plan_code';
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
    s.plan_code := pl.code; s.plan_name := pl.name; s.max_rental_days := pl.max_rental_days; s.pause_days := pl.pause_days;
    s.staffed_branches := pl.staffed_branches; s.max_future_bookings := pl.max_future_bookings;
    s.delivery_km_rate := pl.delivery_km_rate; s.delivery_base_fee := pl.delivery_base_fee;
  END IF;
  UPDATE subscriptions SET plan_code = s.plan_code, plan_name = s.plan_name,
    max_rental_days = COALESCE((p_fields->>'max_rental_days')::int, s.max_rental_days),
    pause_days = COALESCE((p_fields->>'pause_days')::int, s.pause_days),
    staffed_branches = COALESCE((p_fields->>'staffed_branches')::boolean, s.staffed_branches),
    max_future_bookings = COALESCE((p_fields->>'max_future_bookings')::int, s.max_future_bookings),
    delivery_km_rate = COALESCE((p_fields->>'delivery_km_rate')::numeric, s.delivery_km_rate),
    delivery_base_fee = CASE WHEN p_fields ? 'delivery_base_fee' THEN (p_fields->>'delivery_base_fee')::numeric ELSE s.delivery_base_fee END,
    ends_at = COALESCE((p_fields->>'ends_at')::date, s.ends_at),
    paid_until = CASE WHEN s.billing = 'annual' AND p_fields ? 'ends_at' THEN (p_fields->>'ends_at')::date ELSE s.paid_until END,
    usable_from = COALESCE((p_fields->>'usable_from')::date, s.usable_from),
    auto_renew = COALESCE((p_fields->>'auto_renew')::boolean, s.auto_renew),
    note = COALESCE(p_note, note), updated_at = now()
  WHERE id = p_id;
  PERFORM public._sub_event(p_id, 'admin_update', jsonb_build_object('fields', p_fields, 'note', p_note), NULL, false);
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_subscription_debt_write_off(p_debt_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub uuid;
BEGIN
  PERFORM public._sub_admin_guard();
  UPDATE subscription_debts SET status = 'written_off', note = COALESCE(p_note, note) WHERE id = p_debt_id AND status = 'open'
  RETURNING subscription_id INTO v_sub;
  IF v_sub IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_event(v_sub, 'admin_debt_write_off', jsonb_build_object('debt_id', p_debt_id, 'note', p_note), NULL, false);
  RETURN jsonb_build_object('success', true);
END $$;

-- Potvrzení odeslané vratky (převod / krypto ručně) nebo označení selhání
CREATE OR REPLACE FUNCTION public.admin_subscription_refund_done(p_refund_id uuid, p_status text DEFAULT 'sent', p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub uuid;
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_status NOT IN ('sent','failed','cancelled') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  UPDATE subscription_refunds SET status = p_status, sent_at = CASE WHEN p_status = 'sent' THEN now() END, sent_by = auth.uid(),
         note = COALESCE(p_note, note) WHERE id = p_refund_id AND status IN ('pending','failed')
  RETURNING subscription_id INTO v_sub;
  IF v_sub IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_event(v_sub, 'refund_' || p_status, jsonb_build_object('refund_id', p_refund_id), NULL, p_status = 'sent');
  RETURN jsonb_build_object('success', true);
END $$;

-- Tarify a nastavení (app_settings.subscription se slučuje; netajné hodnoty)
CREATE OR REPLACE FUNCTION public.admin_subscription_save_plan(p_code text, p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._sub_admin_guard();
  INSERT INTO subscription_plans (code, name, monthly_price, max_rental_days, pause_days, staffed_branches, max_future_bookings,
    max_active_count, delivery_km_rate, delivery_base_fee, is_active, sort_order, translations)
  VALUES (p_code, COALESCE(p_fields->>'name', upper(p_code)), (p_fields->>'monthly_price')::numeric, (p_fields->>'max_rental_days')::int,
    (p_fields->>'pause_days')::int, COALESCE((p_fields->>'staffed_branches')::boolean, false), COALESCE((p_fields->>'max_future_bookings')::int, 3),
    (p_fields->>'max_active_count')::int, (p_fields->>'delivery_km_rate')::numeric, (p_fields->>'delivery_base_fee')::numeric,
    COALESCE((p_fields->>'is_active')::boolean, true), COALESCE((p_fields->>'sort_order')::int, 0), COALESCE(p_fields->'translations', '{}'::jsonb))
  ON CONFLICT (code) DO UPDATE SET
    name = COALESCE(p_fields->>'name', subscription_plans.name),
    monthly_price = COALESCE((p_fields->>'monthly_price')::numeric, subscription_plans.monthly_price),
    max_rental_days = COALESCE((p_fields->>'max_rental_days')::int, subscription_plans.max_rental_days),
    pause_days = COALESCE((p_fields->>'pause_days')::int, subscription_plans.pause_days),
    staffed_branches = COALESCE((p_fields->>'staffed_branches')::boolean, subscription_plans.staffed_branches),
    max_future_bookings = COALESCE((p_fields->>'max_future_bookings')::int, subscription_plans.max_future_bookings),
    max_active_count = CASE WHEN p_fields ? 'max_active_count' THEN (p_fields->>'max_active_count')::int ELSE subscription_plans.max_active_count END,
    delivery_km_rate = COALESCE((p_fields->>'delivery_km_rate')::numeric, subscription_plans.delivery_km_rate),
    delivery_base_fee = CASE WHEN p_fields ? 'delivery_base_fee' THEN (p_fields->>'delivery_base_fee')::numeric ELSE subscription_plans.delivery_base_fee END,
    is_active = COALESCE((p_fields->>'is_active')::boolean, subscription_plans.is_active),
    sort_order = COALESCE((p_fields->>'sort_order')::int, subscription_plans.sort_order),
    translations = COALESCE(p_fields->'translations', subscription_plans.translations), updated_at = now();
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_subscription_save_settings(p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._sub_admin_guard();
  IF jsonb_typeof(p_value) <> 'object' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  INSERT INTO app_settings (key, value) VALUES ('subscription', p_value)
  ON CONFLICT (key) DO UPDATE SET value = CASE WHEN jsonb_typeof(app_settings.value) = 'object' THEN app_settings.value ELSE '{}'::jsonb END || p_value;
  RETURN jsonb_build_object('success', true, 'value', public._sub_cfg());
END $$;

CREATE OR REPLACE FUNCTION public.admin_subscription_tester(p_user uuid, p_add boolean, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_add THEN INSERT INTO subscription_testers (user_id, note) VALUES (p_user, p_note) ON CONFLICT (user_id) DO UPDATE SET note = EXCLUDED.note;
  ELSE DELETE FROM subscription_testers WHERE user_id = p_user; END IF;
  RETURN jsonb_build_object('success', true);
END $$;

-- Úprava výpůjčky z předplatného obsluhou: stejné kontroly; p_override vědomě přebije pravidla tarifu (dostupnost ne)
CREATE OR REPLACE FUNCTION public.admin_subscription_change_booking(p_booking_id uuid, p_new_start date DEFAULT NULL,
  p_new_end date DEFAULT NULL, p_new_moto_id uuid DEFAULT NULL, p_dry_run boolean DEFAULT true, p_override boolean DEFAULT false,
  p_note text DEFAULT NULL, p_new_pickup_time time DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_override AND NULLIF(btrim(COALESCE(p_note, '')), '') IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'note_required'); END IF;
  RETURN public._subscription_change_core(p_booking_id, p_new_start, p_new_end, p_new_moto_id, p_dry_run, p_new_pickup_time,
    NULL, NULL, p_override, p_note, 'admin');
END $$;

DO $$
DECLARE f text;
BEGIN
  REVOKE ALL ON FUNCTION public._sub_admin_guard() FROM PUBLIC, anon, authenticated;
  FOREACH f IN ARRAY ARRAY['admin_subscription_create(uuid, text, text, text, boolean, numeric, text, boolean, text)',
    'admin_subscription_action(uuid, text, text)','admin_subscription_update(uuid, jsonb, text)',
    'admin_subscription_debt_write_off(uuid, text)','admin_subscription_refund_done(uuid, text, text)',
    'admin_subscription_save_plan(text, jsonb)','admin_subscription_save_settings(jsonb)','admin_subscription_tester(uuid, boolean, text)',
    'admin_subscription_change_booking(uuid, date, date, uuid, boolean, boolean, text, time)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
