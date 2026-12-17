-- =============================================================================
-- PŘEDPLATNÉ p10b: volby zákazníka — obnovení, tarif dalšího období, „čerpat hned“ (P2 §5, P10 §3,
-- P11b 5.4, 5.5, 8.3), přechod roční → měsíční platba (P13 A4, B1, E1). Přepínače: obnovení a změna tarifu jen
-- při aktivním prodeji (_sub_sales_active).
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

-- Lze přejít z roční na měsíční platbu? (P13 B1): roční, běží, bez dluhu, další období ještě není zaplacené ani
-- nastavené na měsíční platbu kartou, obnovení je zapnuté nebo jde zapnout (prodej běží).
CREATE OR REPLACE FUNCTION public._sub_can_switch_monthly(s subscriptions)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id IS NOT NULL AND s.status = 'active' AND s.billing = 'annual' AND s.overdue_since IS NULL AND s.renewal_paid_at IS NULL
     AND s.ends_at >= public._sub_today() AND s.defaulted_at IS NULL
     AND NOT (COALESCE(s.next_billing, s.billing) = 'monthly' AND s.next_pay_channel = 'card')
     AND public._sub_sales_active(s.user_id)
     AND NOT EXISTS (SELECT 1 FROM subscription_debts d WHERE d.subscription_id = s.id AND d.status = 'open')
$$;

-- Zrušení zadané karty pro měsíční platbu (návrat k roční platbě): edge zruší nové Stripe předplatné (switch_unbound).
CREATE OR REPLACE FUNCTION public._sub_switch_unbind(s subscriptions, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF s.switch_bound_at IS NULL THEN RETURN; END IF;
  UPDATE subscriptions SET stripe_subscription_id = prev_stripe_subscription_id, prev_stripe_subscription_id = NULL,
         switch_bound_at = NULL, next_pay_channel = NULL, updated_at = now() WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'switch_unbound', jsonb_build_object('stripe_subscription_id', s.stripe_subscription_id,
    'restored_stripe_subscription_id', s.prev_stripe_subscription_id, 'reason', p_reason), NULL, true);
END $$;

-- P13 E1: po dokončení Stripe Checkout „přejít na měsíční platbu“ (karta zadaná, první splátka první den dalšího
-- období). Idempotentní podle čísla Stripe předplatného — i po přetočení období a v libovolném pořadí doručení
-- (F-edge FE3). Měsíční předplatné = nová karta po zaniklém Stripe předplatném (rebind_card, FE14).
-- Při chybě edge nové Stripe předplatné zruší.
CREATE OR REPLACE FUNCTION public.subscription_bind_card(p_id uuid, p_stripe_customer text, p_stripe_subscription text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_ok jsonb := jsonb_build_object('success', true, 'next_billing', 'monthly', 'next_pay_channel', 'card');
BEGIN
  IF NOT public._sub_is_service() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF COALESCE(p_stripe_subscription, '') = '' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status IN ('pending','ended','cancelled') THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF s.stripe_subscription_id = p_stripe_subscription THEN RETURN v_ok || jsonb_build_object('already', true); END IF;
  IF s.billing = 'monthly' THEN        -- nová karta měsíčního předplatného (dluh se strhne prvním dokladem nového Stripe předplatného)
    IF s.status NOT IN ('active','suspended') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    UPDATE subscriptions SET stripe_subscription_id = p_stripe_subscription,
           stripe_customer_id = COALESCE(NULLIF(p_stripe_customer, ''), stripe_customer_id), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'card_bound', jsonb_build_object('stripe_subscription_id', p_stripe_subscription,
      'prev_stripe_subscription_id', s.stripe_subscription_id), 'card_bound:' || p_stripe_subscription, false);
    RETURN jsonb_build_object('success', true, 'rebound', true, 'billing', 'monthly', 'pay_channel', 'card');
  END IF;
  IF s.status <> 'active' OR s.overdue_since IS NOT NULL
     OR EXISTS (SELECT 1 FROM subscription_debts d WHERE d.subscription_id = s.id AND d.status = 'open') THEN
    RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue');
  END IF;
  IF s.billing <> 'annual' THEN RETURN jsonb_build_object('success', false, 'error', 'not_annual'); END IF;
  IF COALESCE(s.next_billing, s.billing) = 'monthly' AND s.next_pay_channel = 'card' THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_monthly');
  END IF;
  IF s.renewal_paid_at IS NOT NULL OR s.ends_at < public._sub_today() OR NOT public._sub_sales_active(s.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  UPDATE subscriptions SET next_billing = 'monthly', next_pay_channel = 'card', switch_bound_at = now(), auto_renew = true,
         prev_stripe_subscription_id = stripe_subscription_id, stripe_subscription_id = p_stripe_subscription,
         stripe_customer_id = COALESCE(NULLIF(p_stripe_customer, ''), stripe_customer_id),
         next_price_monthly = COALESCE(next_price_monthly, (SELECT monthly_price FROM subscription_plans
                                                             WHERE code = COALESCE(s.next_plan_code, s.plan_code))),
         renewal_stop_sent_at = NULL, updated_at = now()
   WHERE id = s.id;
  -- čekající objednávka ročního obnovení už neplatí (další období se platí měsíčně kartou)
  UPDATE shop_orders SET status = 'cancelled', cancelled_at = now()
   WHERE id IN (SELECT id FROM shop_orders WHERE subscription_id = s.id AND subscription_purpose = 'renewal'
                 AND payment_status = 'pending' AND status NOT IN ('cancelled','refunded') FOR UPDATE SKIP LOCKED);
  PERFORM public._sub_event(s.id, 'switch_bound', jsonb_build_object('stripe_subscription_id', p_stripe_subscription,
    'prev_stripe_subscription_id', s.stripe_subscription_id, 'first_charge', s.ends_at + 1, 'ends_at', s.ends_at),
    'switch_bound:' || p_stripe_subscription, true);
  RETURN v_ok;
END $$;

CREATE OR REPLACE FUNCTION public.subscription_set_auto_renew(p_on boolean, p_confirm boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s subscriptions; v_list jsonb; r jsonb; v_notice boolean; v_orders jsonb;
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
  -- čekající objednávka obnovení (převod / krypto) se zavře; kdyby platba přesto dorazila, jde do vratky (p10ab)
  WITH c AS (UPDATE shop_orders SET status = 'cancelled', cancelled_at = now()
              WHERE id IN (SELECT id FROM shop_orders WHERE subscription_id = s.id AND subscription_purpose = 'renewal'
                            AND payment_status = 'pending' AND status NOT IN ('cancelled','refunded') FOR UPDATE SKIP LOCKED)
              RETURNING id)
  SELECT COALESCE(jsonb_agg(id), '[]'::jsonb) INTO v_orders FROM c;
  PERFORM public._sub_event(s.id, 'auto_renew_off', jsonb_build_object('cancelled', v_list, 'cancelled_orders', v_orders,
    'stripe_subscription_id', s.stripe_subscription_id), 'auto_renew_off:' || public._sub_today(), true);
  RETURN jsonb_build_object('success', true, 'auto_renew', false, 'cancelled', v_list);
END $$;

-- Tarif / platba dalšího období (nižší i vyšší). Dotčené rezervace dalšího období ukázat a potvrdit (P11b 5.5).
CREATE OR REPLACE FUNCTION public.subscription_set_next_plan(p_plan text, p_billing text DEFAULT NULL, p_confirm boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s subscriptions; t subscriptions; pl subscription_plans; v_bad jsonb := '[]'::jsonb; b record; v jsonb;
  v_bill text;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  PERFORM public._sub_lock(v_uid);
  s := public._sub_live(v_uid);
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF NOT public._sub_sales_active(v_uid) THEN RETURN jsonb_build_object('success', false, 'error', 'sales_closed'); END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
  IF COALESCE(p_billing, s.billing) NOT IN ('monthly','annual') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  v_bill := COALESCE(p_billing, s.next_billing, s.billing);
  -- měsíčně jen s kartou: kartové předplatné, nebo karta už zadaná přes „přejít na měsíční platbu“ (P13 B3)
  IF v_bill = 'monthly' AND s.pay_channel <> 'card' AND s.next_pay_channel IS DISTINCT FROM 'card' THEN
    RETURN jsonb_build_object('success', false, 'error', 'monthly_card_only', 'needs_card', true);
  END IF;
  IF s.renewal_paid_at IS NOT NULL AND (pl.code <> COALESCE(s.next_plan_code, s.plan_code) OR v_bill <> COALESCE(s.next_billing, s.billing)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'renewal_already_paid');     -- další období je už zaplacené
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
  IF v_bill = 'annual' THEN PERFORM public._sub_switch_unbind(s, 'back_to_annual'); END IF;   -- zadaná karta pro měsíční platbu se ruší
  UPDATE subscriptions SET next_plan_code = pl.code, next_billing = v_bill, next_price_monthly = pl.monthly_price,
         next_pay_channel = CASE WHEN v_bill = 'monthly' THEN 'card' END, updated_at = now() WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'next_plan_set', jsonb_build_object('plan', pl.code, 'billing', v_bill,
    'cancelled', v_bad), NULL, true);
  RETURN jsonb_build_object('success', true, 'next_plan_code', pl.code, 'next_billing', v_bill,
    'next_pay_channel', CASE WHEN v_bill = 'monthly' THEN 'card' END, 'next_price_monthly', pl.monthly_price, 'cancelled', v_bad);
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
  -- R1-8: kdo v posledních 12 měsících od jiného předplatného odstoupil, jezdí až po uplynutí lhůty pro odstoupení
  IF EXISTS (SELECT 1 FROM subscriptions w WHERE w.user_id = v_uid AND w.id <> s.id AND w.withdrawn_at > now() - interval '12 months') THEN
    RETURN jsonb_build_object('success', false, 'error', 'early_start_blocked', 'params', jsonb_build_object('usable_from', s.usable_from));
  END IF;
  UPDATE subscriptions SET early_start_at = now(), usable_from = v_today, valid_from = LEAST(COALESCE(valid_from, v_today), v_today),
         consents = consents || jsonb_build_object('early_start', true, 'early_start_at', now()), updated_at = now()
   WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'early_start', jsonb_build_object('usable_from', v_today), 'early_start', true);
  RETURN jsonb_build_object('success', true, 'usable_from', v_today);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_conditional_bookings(subscriptions)','_sub_can_switch_monthly(subscriptions)',
                           '_sub_switch_unbind(subscriptions, text)','subscription_bind_card(uuid, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['subscription_set_auto_renew(boolean, boolean)','subscription_set_next_plan(text, text, boolean)',
                           'subscription_start_now()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
