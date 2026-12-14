-- =============================================================================
-- PŘEDPLATNÉ p10aa: aktivace první platbou a obnova pozdní platbou (P2 §5, P11b 5.1, P13 A2, C2, E2; nálezy R1-8,
-- R1-15, R1-16). Potřebuje p10a. Volá jen služba (edge) a obsluha.
-- =============================================================================

-- Proč předplatné NEJDE obnovit pozdní platbou (P13 C2 + R1-15); NULL = jde.
CREATE OR REPLACE FUNCTION public._sub_revive_block(s subscriptions, p_plan text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF s.user_id IS NULL OR s.anonymized_at IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = s.user_id AND NOT COALESCE(is_blocked, false)) THEN RETURN 'blocked'; END IF;
  IF s.withdrawn_at IS NOT NULL OR s.cancel_reason = 'withdrawal' THEN RETURN 'withdrawn'; END IF;
  IF EXISTS (SELECT 1 FROM subscription_events e WHERE e.subscription_id = s.id AND e.type IN ('admin_cancel','admin_end')
              AND e.created_at > COALESCE(s.revived_at, '-infinity'::timestamptz)) THEN RETURN 'cancelled_by_staff'; END IF;
  IF s.cancel_reason = 'suspended_by_staff' THEN RETURN 'cancelled_by_staff'; END IF;   -- skončilo pozastavené obsluhou
  IF s.cancel_reason = 'auto_renew_off' THEN RETURN 'auto_renew_off'; END IF;      -- zákazník sám obnovení vypnul
  IF EXISTS (SELECT 1 FROM subscriptions x WHERE x.user_id = s.user_id AND x.id <> s.id
              AND x.status IN ('active','suspended','defaulted')) THEN RETURN 'other_subscription'; END IF;
  IF NOT EXISTS (SELECT 1 FROM subscription_plans WHERE code = p_plan AND is_active) THEN RETURN 'plan_gone'; END IF;
  IF NOT public._sub_sales_active(s.user_id) THEN RETURN 'sales_closed'; END IF;
  RETURN NULL;
END $$;

-- Obnova pozdní platbou (P13 A2, C2): nové období ode dne platby, stejný tarif za AKTUÁLNÍ cenu; rozdíl proti
-- zaplacené částce = pohledávka / přeplatek do vratky. Nikdy nezaplacená koupě (vypršelá) se takto poprvé aktivuje.
-- Volá se jen se zámkem zákazníka a zamčeným řádkem předplatného.
CREATE OR REPLACE FUNCTION public._sub_revive(s subscriptions, p_kind text, p_amount numeric, p_method text, p_invoice text,
  p_order uuid, p_paid_at timestamptz, p_pi text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c jsonb := public._sub_cfg(); pl subscription_plans; v_plan text; v_code text; v_first boolean := s.activated_at IS NULL;
  v_bill text; v_chan text; v_disc numeric := (c->>'annual_discount_pct')::numeric; v_price numeric; v_due numeric;
  v_day date := (p_paid_at AT TIME ZONE 'Europe/Prague')::date; v_start date; v_end date; v_early boolean; v_wd int := (c->>'withdrawal_days')::int;
  v_diff numeric; v_ref uuid; v_debt numeric := 0; x record;
BEGIN
  v_plan := COALESCE((SELECT subscription_meta->>'plan' FROM shop_orders WHERE id = p_order), s.next_plan_code, s.plan_code);
  v_code := public._sub_revive_block(s, v_plan);
  IF v_code IS NOT NULL THEN
    PERFORM public._sub_event(s.id, 'not_revived', jsonb_build_object('code', v_code, 'amount', p_amount), NULL, false);
    RETURN public._sub_reject(s, p_kind, p_amount, p_method, p_invoice, p_order, p_paid_at, 'sub_not_revived', v_code);
  END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = v_plan;
  -- rozpracovaná (nezaplacená) jiná koupě ustoupí zaplacenému předplatnému
  FOR x IN SELECT id, order_id FROM subscriptions WHERE user_id = s.user_id AND id <> s.id AND status = 'pending' FOR UPDATE LOOP
    UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'replaced', ended_at = now(), updated_at = now() WHERE id = x.id;
    PERFORM public._sub_event(x.id, 'replaced', jsonb_build_object('order_id', x.order_id, 'by', s.id), 'replaced', true);
  END LOOP;
  v_bill := CASE WHEN v_first THEN s.billing
                 WHEN p_invoice IS NOT NULL AND (p_kind = 'installment' OR COALESCE(s.next_billing, s.billing) = 'monthly') THEN 'monthly'
                 ELSE 'annual' END;
  v_chan := CASE WHEN v_bill = 'monthly' THEN 'card' WHEN p_method IN ('card','bank','crypto') THEN p_method ELSE 'bank' END;
  v_price := CASE WHEN v_bill = 'annual' THEN public._sub_annual_price(pl.monthly_price, v_disc) ELSE pl.monthly_price * 12 END;
  v_due := CASE WHEN v_bill = 'annual' THEN v_price ELSE pl.monthly_price END;
  v_start := GREATEST(v_day, public._sub_today());
  v_end := (v_start + make_interval(months => (c->>'period_months')::int))::date - 1;
  v_early := COALESCE((s.consents->>'early_start')::boolean, false)
             AND NOT EXISTS (SELECT 1 FROM subscriptions w WHERE w.user_id = s.user_id AND w.id <> s.id
                              AND w.withdrawn_at > now() - interval '12 months');
  UPDATE subscriptions SET status = 'active', period_no = CASE WHEN v_first THEN 1 ELSE period_no + 1 END,
    starts_at = v_start, ends_at = v_end, plan_code = pl.code, plan_name = pl.name, max_rental_days = pl.max_rental_days,
    pause_days = pl.pause_days, staffed_branches = pl.staffed_branches, max_future_bookings = pl.max_future_bookings,
    monthly_price = pl.monthly_price, annual_discount_pct = COALESCE(v_disc, annual_discount_pct),
    delivery_km_rate = pl.delivery_km_rate, delivery_base_fee = pl.delivery_base_fee,
    billing = v_bill, pay_channel = v_chan, price_period = v_price,
    paid_until = CASE WHEN v_bill = 'annual' THEN v_end ELSE (v_start + interval '1 month')::date - 1 END,
    installments_paid = CASE WHEN v_bill = 'monthly' THEN 1 ELSE 0 END,
    overdue_since = NULL, suspended_at = NULL, defaulted_at = NULL, admin_suspended = false, ended_at = NULL, cancel_reason = NULL,
    auto_renew = true, renewal_paid_at = NULL, renewal_failed_at = NULL, renewal_notice_1_at = NULL, renewal_notice_2_at = NULL,
    renewal_stop_sent_at = NULL, next_plan_code = NULL, next_billing = NULL, next_price_monthly = NULL, next_pay_channel = NULL,
    switch_bound_at = NULL, prev_stripe_subscription_id = NULL, revived_at = now(),
    contract_at = CASE WHEN v_first THEN p_paid_at ELSE contract_at END,
    early_start_at = CASE WHEN v_first AND v_early THEN now() ELSE early_start_at END,
    usable_from = CASE WHEN NOT v_first OR v_early THEN v_start ELSE v_day + v_wd + 1 END,
    valid_from = CASE WHEN NOT v_first THEN COALESCE(valid_from, v_start) WHEN v_early THEN v_start ELSE v_day + v_wd + 1 END,
    payment_method = p_method, order_id = CASE WHEN v_first THEN COALESCE(p_order, order_id) ELSE order_id END,
    activated_at = COALESCE(activated_at, now()), updated_at = now()
  WHERE id = s.id RETURNING * INTO s;
  PERFORM public._sub_pay_row(s.id, s.period_no, 1, CASE WHEN NOT v_first THEN 'renewal' WHEN v_bill = 'annual' THEN 'annual' ELSE 'installment' END,
    p_amount, 'paid', p_method, p_invoice, p_pi, p_order, p_paid_at, v_start);
  v_diff := COALESCE(p_amount, 0) - v_due;
  IF v_diff > 0.5 THEN
    v_ref := public._sub_refund_row(s.id, 'overpayment', v_diff, p_method, p_order, p_invoice, 'revive_overpaid');
  ELSIF v_diff < -0.5 THEN
    v_debt := -v_diff;
    INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
    VALUES (s.id, 'installments', v_debt, public._sub_today() + 15, 'Doplatek do aktuální ceny tarifu po obnově pozdní platbou')
    ON CONFLICT (subscription_id, kind) WHERE status = 'open' DO UPDATE SET amount = subscription_debts.amount + EXCLUDED.amount;
  END IF;
  IF v_first THEN
    PERFORM public._sub_event(s.id, 'activated', jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at,
      'usable_from', s.usable_from, 'amount', p_amount, 'method', p_method, 'revived', true), 'activated', true);
  END IF;
  PERFORM public._sub_event(s.id, 'revived', jsonb_build_object('mode', CASE WHEN v_first THEN 'first_activation' ELSE 'new_period' END,
    'period_no', s.period_no, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'plan', s.plan_code, 'billing', s.billing,
    'pay_channel', s.pay_channel, 'paid', p_amount, 'due', v_due, 'debt', v_debt, 'refund_id', v_ref,
    'needs_stripe_subscription', v_bill = 'monthly', 'amount', p_amount, 'new_period', true, 'order_id', p_order)
    || CASE WHEN abs(v_diff) > 0.5 THEN jsonb_build_object('difference', v_diff) ELSE '{}'::jsonb END,
    'revived:' || s.period_no || ':' || v_start, NOT v_first);
  RETURN jsonb_build_object('success', true, 'revived', true, 'status', 'active', 'starts_at', s.starts_at, 'ends_at', s.ends_at,
    'usable_from', s.usable_from, 'period_no', s.period_no, 'debt', v_debt, 'refund_id', v_ref);
END $$;

-- Aktivace první platbou. contract_at = připsání platby; usable_from bez souhlasu = den po konci 14denní lhůty (P11b 5.1).
-- Platba k nezaplacené koupi, která mezitím vypršela / byla nahrazena → obnova (_sub_revive); druhá platba téže koupě
-- (už aktivní) → vratka jako duplicita. Kdo v posledních 12 měsících odstoupil, nemůže čerpat hned (R1-8).
CREATE OR REPLACE FUNCTION public.subscription_activate(p_id uuid, p_method text, p_amount numeric,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL, p_stripe_subscription_id text DEFAULT NULL,
  p_paid_at timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_day date; v_start date; v_early boolean; v_blocked boolean; p subscription_payments; v_r jsonb;
  v_paid_at timestamptz := COALESCE(p_paid_at, now());
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  SELECT * INTO p FROM subscription_payments WHERE subscription_id = s.id
     AND ((p_stripe_invoice_id IS NOT NULL AND stripe_invoice_id = p_stripe_invoice_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id))
   LIMIT 1;
  IF FOUND AND p.status = 'paid' THEN RETURN jsonb_build_object('success', true, 'already', true, 'status', s.status); END IF;
  IF FOUND AND p.status = 'refunded' THEN
    RETURN jsonb_build_object('success', false, 'already', true, 'error', 'already_rejected', 'refund_id',
      (SELECT id FROM subscription_refunds WHERE subscription_id = s.id AND (order_id = p_order_id OR note LIKE 'inv:' || p_stripe_invoice_id || ' %')
        ORDER BY created_at DESC LIMIT 1));
  END IF;
  IF s.status <> 'pending' THEN
    IF s.status = 'cancelled' AND s.activated_at IS NULL THEN       -- vypršelá / nahrazená nezaplacená koupě → obnova
      v_r := public._sub_revive(s, CASE WHEN s.billing = 'annual' THEN 'annual' ELSE 'installment' END, p_amount, p_method,
               p_stripe_invoice_id, p_order_id, v_paid_at, NULL);
      IF COALESCE((v_r->>'success')::boolean, false) AND p_stripe_subscription_id IS NOT NULL THEN
        UPDATE subscriptions SET stripe_subscription_id = p_stripe_subscription_id WHERE id = s.id;
      END IF;
      RETURN v_r;
    END IF;
    RETURN public._sub_reject(s, CASE WHEN s.billing = 'annual' THEN 'annual' ELSE 'installment' END, p_amount, p_method,
             p_stripe_invoice_id, p_order_id, v_paid_at, 'not_pending', s.status, 'duplicate');
  END IF;
  v_day := (v_paid_at AT TIME ZONE 'Europe/Prague')::date;
  v_start := GREATEST(v_day, public._sub_today());
  v_blocked := EXISTS (SELECT 1 FROM subscriptions w WHERE w.user_id = s.user_id AND w.id <> s.id
                        AND w.withdrawn_at > now() - interval '12 months');
  v_early := COALESCE((s.consents->>'early_start')::boolean, false) AND NOT v_blocked;
  UPDATE subscriptions SET status = 'active', period_no = 1, starts_at = v_start,
    ends_at = (v_start + make_interval(months => COALESCE((public._sub_cfg()->>'period_months')::int, 12)))::date - 1,
    paid_until = CASE WHEN billing = 'annual' THEN (v_start + interval '12 months')::date - 1 ELSE (v_start + interval '1 month')::date - 1 END,
    installments_paid = CASE WHEN billing = 'monthly' THEN 1 ELSE 0 END,
    contract_at = v_paid_at, early_start_at = CASE WHEN v_early THEN now() END,
    usable_from = CASE WHEN v_early THEN v_start ELSE v_day + COALESCE((public._sub_cfg()->>'withdrawal_days')::int, 14) + 1 END,
    valid_from = CASE WHEN v_early THEN v_start ELSE v_day + COALESCE((public._sub_cfg()->>'withdrawal_days')::int, 14) + 1 END,
    stripe_subscription_id = COALESCE(p_stripe_subscription_id, stripe_subscription_id), payment_method = p_method,
    order_id = COALESCE(p_order_id, order_id), activated_at = now(), updated_at = now()
  WHERE id = s.id RETURNING * INTO s;
  PERFORM public._sub_pay_row(s.id, 1, 1, CASE WHEN s.billing = 'annual' THEN 'annual' ELSE 'installment' END, p_amount, 'paid',
    p_method, p_stripe_invoice_id, NULL, p_order_id, v_paid_at, v_start);
  PERFORM public._sub_event(s.id, 'activated', jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at,
    'usable_from', s.usable_from, 'amount', p_amount, 'method', p_method, 'early_start_blocked', v_blocked), 'activated', true);
  RETURN jsonb_build_object('success', true, 'status', 'active', 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'usable_from', s.usable_from,
    'early_start_blocked', v_blocked);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_revive_block(subscriptions, text)',
    '_sub_revive(subscriptions, text, numeric, text, text, uuid, timestamptz, text)',
    'subscription_activate(uuid, text, numeric, text, uuid, text, timestamptz)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
