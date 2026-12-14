-- =============================================================================
-- PŘEDPLATNÉ p10b: volby zákazníka — obnovení, tarif dalšího období, „čerpat hned“ (P2 §5, P10 §3,
-- P11b 5.4, 5.5, 8.3). Přepínače: obnovení a změna tarifu jen při aktivním prodeji (_sub_sales_active).
-- =============================================================================

-- Rezervace podmíněné obnovením (za koncem období, obnovení nezaplacené)
CREATE OR REPLACE FUNCTION public._sub_conditional_bookings(s subscriptions)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('booking_id', b.id, 'start_date', (b.start_date AT TIME ZONE 'Europe/Prague')::date,
           'end_date', (b.end_date AT TIME ZONE 'Europe/Prague')::date, 'moto_id', b.moto_id) ORDER BY b.start_date), '[]'::jsonb)
    FROM bookings b
   WHERE b.subscription_id = s.id AND b.status IN ('pending','reserved') AND s.renewal_paid_at IS NULL
     AND (b.end_date AT TIME ZONE 'Europe/Prague')::date > s.ends_at
$$;

CREATE OR REPLACE FUNCTION public.subscription_set_auto_renew(p_on boolean, p_confirm boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s subscriptions; v_list jsonb; r jsonb; v_notice boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  PERFORM public._sub_lock(v_uid);
  s := public._sub_live(v_uid);
  IF s.id IS NULL OR s.status = 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF p_on THEN
    IF NOT public._sub_sales_active(v_uid) THEN RETURN jsonb_build_object('success', false, 'error', 'sales_closed'); END IF;
    IF s.defaulted_at IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue'); END IF;
    UPDATE subscriptions SET auto_renew = true, updated_at = now() WHERE id = s.id;
    -- zapnutí po dni upozornění → upozornění hned (P11b 5.4); edge zruší Stripe cancel_at
    v_notice := s.renewal_notice_1_at IS NOT NULL OR s.ends_at - public._sub_today() <= 30;
    PERFORM public._sub_event(s.id, 'auto_renew_on', jsonb_build_object('send_notice', v_notice), 'auto_renew_on:' || public._sub_today(), true);
    RETURN jsonb_build_object('success', true, 'auto_renew', true);
  END IF;
  v_list := public._sub_conditional_bookings(s);
  IF jsonb_array_length(v_list) > 0 AND NOT p_confirm THEN
    RETURN jsonb_build_object('success', false, 'error', 'confirm_required', 'bookings', v_list);
  END IF;
  FOR r IN SELECT * FROM jsonb_array_elements(v_list) LOOP
    PERFORM public._sub_cancel_booking((r->>'booking_id')::uuid, 'auto_renew_off');
  END LOOP;
  UPDATE subscriptions SET auto_renew = false, updated_at = now() WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'auto_renew_off', jsonb_build_object('cancelled', v_list), 'auto_renew_off:' || public._sub_today(), true);
  RETURN jsonb_build_object('success', true, 'auto_renew', false, 'cancelled', v_list);
END $$;

-- Tarif / platba dalšího období (nižší i vyšší). Dotčené rezervace dalšího období ukázat a potvrdit (P11b 5.5).
CREATE OR REPLACE FUNCTION public.subscription_set_next_plan(p_plan text, p_billing text DEFAULT NULL, p_confirm boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s subscriptions; t subscriptions; pl subscription_plans; v_bad jsonb := '[]'::jsonb; b record; v jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  PERFORM public._sub_lock(v_uid);
  s := public._sub_live(v_uid);
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF NOT public._sub_sales_active(v_uid) THEN RETURN jsonb_build_object('success', false, 'error', 'sales_closed'); END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
  IF COALESCE(p_billing, s.billing) NOT IN ('monthly','annual') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  IF COALESCE(p_billing, s.billing) = 'monthly' AND s.pay_channel <> 'card' THEN
    RETURN jsonb_build_object('success', false, 'error', 'monthly_card_only');
  END IF;
  t := s; t.next_plan_code := pl.code;
  FOR b IN SELECT id, moto_id, (start_date AT TIME ZONE 'Europe/Prague')::date AS sd, (end_date AT TIME ZONE 'Europe/Prague')::date AS ed,
                  subscription_extra_days AS x
             FROM bookings WHERE subscription_id = s.id AND status IN ('pending','reserved')
              AND (start_date AT TIME ZONE 'Europe/Prague')::date > s.ends_at LOOP
    v := public._sub_rules(t, b.moto_id, b.sd, b.ed, b.id, NULL, b.x);
    IF NOT COALESCE((v->>'ok')::boolean, false) THEN
      v_bad := v_bad || jsonb_build_array(jsonb_build_object('booking_id', b.id, 'start_date', b.sd, 'end_date', b.ed, 'code', v->>'code'));
    END IF;
  END LOOP;
  IF jsonb_array_length(v_bad) > 0 AND NOT p_confirm THEN
    RETURN jsonb_build_object('success', false, 'error', 'confirm_required', 'bookings', v_bad);
  END IF;
  FOR v IN SELECT * FROM jsonb_array_elements(v_bad) LOOP
    PERFORM public._sub_cancel_booking((v->>'booking_id')::uuid, 'plan_change');
  END LOOP;
  UPDATE subscriptions SET next_plan_code = pl.code, next_billing = COALESCE(p_billing, billing), next_price_monthly = pl.monthly_price,
         updated_at = now() WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'next_plan_set', jsonb_build_object('plan', pl.code, 'billing', COALESCE(p_billing, s.billing),
    'cancelled', v_bad), NULL, true);
  RETURN jsonb_build_object('success', true, 'next_plan_code', pl.code, 'next_billing', COALESCE(p_billing, s.billing),
    'next_price_monthly', pl.monthly_price, 'cancelled', v_bad);
END $$;

-- Dodatečný souhlas „chci čerpat hned“ — jen během lhůty pro odstoupení
CREATE OR REPLACE FUNCTION public.subscription_start_now()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s subscriptions; v_today date := public._sub_today();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  PERFORM public._sub_lock(v_uid);
  s := public._sub_live(v_uid);
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF s.early_start_at IS NOT NULL OR s.usable_from <= v_today THEN RETURN jsonb_build_object('success', false, 'error', 'already_started'); END IF;
  UPDATE subscriptions SET early_start_at = now(), usable_from = v_today, valid_from = LEAST(COALESCE(valid_from, v_today), v_today),
         consents = consents || jsonb_build_object('early_start', true, 'early_start_at', now()), updated_at = now()
   WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'early_start', jsonb_build_object('usable_from', v_today), 'early_start', true);
  RETURN jsonb_build_object('success', true, 'usable_from', v_today);
END $$;

DO $$
DECLARE f text;
BEGIN
  REVOKE ALL ON FUNCTION public._sub_conditional_bookings(subscriptions) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public._sub_conditional_bookings(subscriptions) TO service_role;
  FOREACH f IN ARRAY ARRAY['subscription_set_auto_renew(boolean, boolean)','subscription_set_next_plan(text, text, boolean)',
                           'subscription_start_now()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
