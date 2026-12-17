-- =============================================================================
-- PŘEDPLATNÉ — slevové kódy a dárkové poukazy při koupi (2/5): založení koupě s kódem, zápis použití při zaplacení,
-- splátky za 0 Kč, aktivace koupě zcela pokryté slevou (schváleno majitelem 2026-12-17). Potřebuje 20261218a.
-- Předefinované funkce vychází z POSLEDNÍCH definic: subscription_create_pending (a19), _sub_revive a
-- subscription_activate (a20), admin_subscription_create (a30). Bez kódu se chovají přesně jako dosud.
-- Kód se při založení koupě JEN uloží k předplatnému; jako použitý se zapíše až při zaplacení (_sub_discount_consume).
-- Nezaplacená / opuštěná koupě tedy nic nespotřebuje — kód i poukaz zůstávají volné, není co uvolňovat.
-- Idempotentní, bez BEGIN/COMMIT.
-- =============================================================================

-- Zápis použití kódů při zaplacení (jednou; nikdy neshodí aktivaci). Slevový kód = řádek promo_code_usage
-- (+ used_count, stejně jako rezervace / e-shop), dárkový poukaz = stav „uplatněn“. Poukaz mezitím uplatněný jinde
-- → sleva zákazníkovi zůstává (jako u rezervace) a obsluha dostane upozornění (událost discount_conflict).
CREATE OR REPLACE FUNCTION public._sub_discount_consume(p_id uuid, p_order uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; l jsonb; v_conf jsonb := '[]'::jsonb; v_pc uuid; v_vo uuid;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR s.discount_codes IS NULL OR s.discount_consumed_at IS NOT NULL THEN RETURN; END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(s.discount_codes) LOOP
    v_pc := NULLIF(l->>'promo_code_id', '')::uuid; v_vo := NULLIF(l->>'voucher_id', '')::uuid;
    IF l->>'kind' = 'voucher' AND v_vo IS NOT NULL THEN
      UPDATE vouchers SET status = 'redeemed', redeemed_at = now(), redeemed_by = s.user_id, redeemed_for = 'Předplatné ' || s.number,
             subscription_id = s.id, updated_at = now()
       WHERE id = v_vo AND status = 'active';
      IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM vouchers WHERE id = v_vo AND subscription_id = s.id) THEN
        v_conf := v_conf || jsonb_build_object('code', l->>'code', 'kind', 'voucher', 'amount', l->'amount');
      END IF;
    ELSIF v_pc IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM promo_code_usage WHERE promo_code_id = v_pc AND subscription_id = s.id) THEN
        INSERT INTO promo_code_usage (promo_code_id, customer_id, subscription_id, shop_order_id, discount_applied, used_at)
        VALUES (v_pc, s.user_id, s.id, p_order, COALESCE((l->>'amount')::numeric, 0), now());
        UPDATE promo_codes SET used_count = COALESCE(used_count, 0) + 1 WHERE id = v_pc;
      END IF;
    END IF;
  END LOOP;
  UPDATE subscriptions SET discount_consumed_at = now() WHERE id = s.id;
  IF jsonb_array_length(v_conf) > 0 THEN
    PERFORM public._sub_event(s.id, 'discount_conflict', jsonb_build_object('codes', v_conf, 'number', s.number), 'discount_conflict', true);
  END IF;
EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO debug_log (source, action, status, error_message, request_data)
    VALUES ('_sub_discount_consume', 'failed', 'error', SQLERRM, jsonb_build_object('sub', p_id));
  EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- Splátky, které sleva pokryla celé (0 Kč), se zapíší jako zaplacené hned — nic se za ně nestrhává ani neupomíná.
-- Pevná částka spotřebovává splátky od první, takže jde vždy o souvislou řadu hned po poslední zaplacené splátce.
CREATE OR REPLACE FUNCTION public._sub_discount_autopay(p_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; n int := 0;
BEGIN
  LOOP
    SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
    EXIT WHEN NOT FOUND OR s.billing <> 'monthly' OR s.status NOT IN ('active','suspended') OR NOT public._sub_discount_on(s)
           OR s.installments_paid >= 12 OR public._sub_inst_amount(s, s.installments_paid + 1) > 0 OR n >= 12;
    INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, due_date, paid_at, method)
    VALUES (s.id, s.period_no, s.installments_paid + 1, 'installment', 0, 'paid',
            (s.starts_at + make_interval(months => s.installments_paid))::date, now(), 'discount');
    UPDATE subscriptions SET installments_paid = installments_paid + 1, updated_at = now() WHERE id = s.id;
    n := n + 1;
  END LOOP;
  IF n > 0 THEN
    PERFORM public._sub_recalc_overdue(p_id);
    PERFORM public._sub_event(p_id, 'discount_installments', jsonb_build_object('installments', n,
      'paid_until', (SELECT paid_until FROM subscriptions WHERE id = p_id)), NULL, false);
  END IF;
  RETURN n;
END $$;

-- Nová nezaplacená koupě (+ p_codes). Starý podpis bez kódů se ruší — volání bez p_codes fungují dál (výchozí NULL).
DROP FUNCTION IF EXISTS public.subscription_create_pending(uuid, text, text, text, text, text, jsonb);
CREATE OR REPLACE FUNCTION public.subscription_create_pending(p_user uuid, p_plan text, p_billing text, p_pay_channel text,
  p_source text, p_language text DEFAULT 'cs', p_consents jsonb DEFAULT '{}'::jsonb, p_codes text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pr profiles; pl subscription_plans; s subscriptions; v_disc numeric := (public._sub_cfg()->>'annual_discount_pct')::numeric;
  v_id uuid; v_num text; v_price numeric; v_old uuid; v_e jsonb; v_p jsonb; v_first numeric;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO pr FROM profiles WHERE id = p_user;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF COALESCE(pr.is_blocked, false) THEN RETURN jsonb_build_object('success', false, 'error', 'blocked'); END IF;
  IF pr.date_of_birth IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'dob_required'); END IF;
  IF pr.date_of_birth > public._sub_today() - interval '18 years' THEN RETURN jsonb_build_object('success', false, 'error', 'underage'); END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
  IF p_billing NOT IN ('monthly','annual') OR p_pay_channel NOT IN ('card','bank','crypto') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  IF p_billing = 'monthly' AND p_pay_channel <> 'card' THEN RETURN jsonb_build_object('success', false, 'error', 'monthly_card_only'); END IF;
  IF NOT (public._sub_sales_open(p_source, p_user) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'sales_closed');
  END IF;
  PERFORM public._sub_lock(p_user);
  s := public._sub_live(p_user);
  IF s.id IS NOT NULL AND s.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'already_subscribed'); END IF;
  -- R1-16: nezaplacený dluh z dřívějšího předplatného = nejdřív doplatit (nové se nezakládá)
  IF EXISTS (SELECT 1 FROM subscription_debts d JOIN subscriptions x ON x.id = d.subscription_id
              WHERE x.user_id = p_user AND d.status = 'open') THEN
    RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue');
  END IF;
  v_price := CASE WHEN p_billing = 'annual' THEN public._sub_annual_price(pl.monthly_price, v_disc) ELSE pl.monthly_price * 12 END;
  v_first := CASE WHEN p_billing = 'annual' THEN v_price ELSE pl.monthly_price END;
  -- slevové kódy / dárkové poukazy (2026-12-18): neplatný kód = koupě se nezaloží (rozpracovaná zůstává beze změny)
  IF COALESCE(array_length(p_codes, 1), 0) > 0 THEN
    v_e := public._sub_discount_eval(p_codes, v_price);
    IF jsonb_array_length(v_e->'invalid') > 0 THEN
      RETURN jsonb_build_object('success', false, 'error', v_e->'invalid'->0->>'error', 'bad_code', v_e->'invalid'->0->>'code',
        'message', v_e->'invalid'->0->>'message', 'invalid', v_e->'invalid')
        || CASE WHEN v_e->'invalid'->0 ? 'min' THEN jsonb_build_object('params', jsonb_build_object('min', v_e->'invalid'->0->'min')) ELSE '{}'::jsonb END;
    END IF;
    IF jsonb_array_length(v_e->'lines') > 0 THEN
      v_p := public._sub_discount_plan(v_first, CASE WHEN p_billing = 'annual' THEN 1 ELSE 12 END, p_pay_channel, v_e->'lines');
      IF (v_p->>'discount')::numeric <= 0 THEN v_p := NULL; ELSE v_first := (v_p->>'first_amount')::numeric; END IF;
    END IF;
  END IF;
  IF s.id IS NOT NULL THEN       -- dvě záložky / nová volba: starý pending pryč (P11b 4.6)
    UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'replaced', ended_at = now(), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'replaced', jsonb_build_object('order_id', s.order_id), 'replaced', true);
    v_old := s.id;
  END IF;
  IF pl.max_active_count IS NOT NULL AND (SELECT count(*) FROM subscriptions WHERE plan_code = pl.code
       AND status IN ('active','suspended','defaulted')) >= pl.max_active_count THEN
    RETURN jsonb_build_object('success', false, 'error', 'sold_out');
  END IF;
  v_num := 'PP-' || to_char(public._sub_today(), 'YYYY') || '-' || lpad(nextval('subscription_number_seq')::text, 4, '0');
  INSERT INTO subscriptions (number, user_id, plan_code, plan_name, max_rental_days, pause_days, staffed_branches, max_future_bookings,
    monthly_price, annual_discount_pct, delivery_km_rate, delivery_base_fee, billing, pay_channel, price_period, status,
    consents, consent_at, language, source, discount_codes, discount_total, discount_schedule, discount_period_no)
  VALUES (v_num, p_user, pl.code, pl.name, pl.max_rental_days, pl.pause_days, pl.staffed_branches, pl.max_future_bookings,
    pl.monthly_price, COALESCE(v_disc, 0), pl.delivery_km_rate, pl.delivery_base_fee, p_billing, p_pay_channel, v_price, 'pending',
    COALESCE(p_consents, '{}'::jsonb), now(), COALESCE(p_language, 'cs'), p_source,
    v_p->'lines', COALESCE((v_p->>'discount')::numeric, 0), v_p->'schedule', CASE WHEN v_p IS NOT NULL THEN 1 END)
  RETURNING id INTO v_id;
  PERFORM public._sub_event(v_id, 'created', jsonb_build_object('plan', pl.code, 'billing', p_billing, 'channel', p_pay_channel,
    'replaced', v_old, 'discount', v_p->'discount', 'discount_codes', v_p->'lines'), 'created', false);
  RETURN jsonb_build_object('success', true, 'subscription_id', v_id, 'number', v_num, 'plan_code', pl.code, 'plan_name', pl.name,
    'billing', p_billing, 'pay_channel', p_pay_channel, 'monthly_price', pl.monthly_price, 'price_period', v_price,
    'first_amount', v_first, 'replaced_subscription_id', v_old)
    || CASE WHEN v_p IS NOT NULL THEN jsonb_build_object('discount', v_p->'discount', 'discount_codes', v_p->'lines',
         'schedule', v_p->'schedule', 'total', v_p->'total', 'list_first', CASE WHEN p_billing = 'annual' THEN v_price ELSE pl.monthly_price END)
       ELSE '{}'::jsonb END;
END $$;

-- Obnova pozdní platbou: první aktivace vypršelé koupě s kódem počítá s cenou po slevě (jinak beze změny).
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
  IF v_first AND public._sub_discount_on(s) THEN      -- první aktivace koupě s kódem: platí cena po slevě, kód se zapíše jako použitý
    v_due := public._sub_first_due(s);
    PERFORM public._sub_discount_consume(s.id, p_order);
    PERFORM public._sub_discount_autopay(s.id);
  END IF;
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

-- Aktivace první platbou: navíc zápis použití kódů a splátek za 0 Kč.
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
  IF s.discount_codes IS NOT NULL THEN      -- kód se zapisuje jako použitý až teď (zaplaceno); splátky za 0 Kč rovnou zaplacené
    PERFORM public._sub_discount_consume(s.id, p_order_id);
    PERFORM public._sub_discount_autopay(s.id);
  END IF;
  PERFORM public._sub_event(s.id, 'activated', jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at,
    'usable_from', s.usable_from, 'amount', p_amount, 'method', p_method, 'early_start_blocked', v_blocked)
    || CASE WHEN s.discount_codes IS NOT NULL THEN jsonb_build_object('discount', public._sub_discount_info(s)) ELSE '{}'::jsonb END, 'activated', true);
  RETURN jsonb_build_object('success', true, 'status', 'active', 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'usable_from', s.usable_from,
    'early_start_blocked', v_blocked);
END $$;

-- Koupě, kterou sleva pokryla CELOU (roční platba 0 Kč): aktivace bez platby. Volá jen služba (edge) a obsluha.
-- Kartu u takové koupě nemáme → další období se platí objednávkou (karta / QR / krypto podle volby zákazníka).
CREATE OR REPLACE FUNCTION public.subscription_activate_free(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
  IF s.billing <> 'annual' OR public._sub_first_due(s) > 0 THEN RETURN jsonb_build_object('success', false, 'error', 'not_free'); END IF;
  IF s.pay_channel = 'card' THEN UPDATE subscriptions SET pay_channel = 'bank' WHERE id = s.id; END IF;
  RETURN public.subscription_activate(p_id, 'discount', 0, NULL, NULL, NULL, now()) || jsonb_build_object('free', true);
END $$;

-- Ruční založení obsluhou (+ p_codes). Starý podpis se ruší.
DROP FUNCTION IF EXISTS public.admin_subscription_create(uuid, text, text, text, boolean, numeric, text, boolean, text);
CREATE OR REPLACE FUNCTION public.admin_subscription_create(p_user uuid, p_plan text, p_billing text, p_pay_channel text,
  p_paid boolean DEFAULT false, p_amount numeric DEFAULT NULL, p_method text DEFAULT 'bank', p_early_start boolean DEFAULT false,
  p_note text DEFAULT NULL, p_codes text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; a jsonb;
BEGIN
  PERFORM public._sub_admin_guard();
  r := public.subscription_create_pending(p_user, p_plan, p_billing, p_pay_channel, 'velin', 'cs',
         jsonb_build_object('early_start', p_early_start, 'by_admin', auth.uid()), p_codes);
  IF NOT COALESCE((r->>'success')::boolean, false) THEN RETURN r; END IF;
  UPDATE subscriptions SET note = p_note WHERE id = (r->>'subscription_id')::uuid;
  IF p_paid THEN
    a := public.subscription_activate((r->>'subscription_id')::uuid, p_method, COALESCE(p_amount, (r->>'first_amount')::numeric),
           NULL, NULL, NULL, now());
    r := r || jsonb_build_object('activation', a);
  END IF;
  RETURN r;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_discount_consume(uuid, uuid)','_sub_discount_autopay(uuid)','subscription_create_pending(uuid, text, text, text, text, text, jsonb, text[])','_sub_revive(subscriptions, text, numeric, text, text, uuid, timestamptz, text)','subscription_activate(uuid, text, numeric, text, uuid, text, timestamptz)','subscription_activate_free(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_subscription_create(uuid, text, text, text, boolean, numeric, text, boolean, text, text[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
