-- =============================================================================
-- PŘEDPLATNÉ — slevové kódy a dárkové poukazy při koupi (3/5): platby podle rozpisu slevy (schváleno majitelem 2026-12-17).
-- Potřebuje 20261218a, b. Předefinované funkce vychází z POSLEDNÍCH definic: _sub_pay_installments a _sub_pay_debt (a21),
-- subscription_create_order (a25), _sub_tick_dunning (a28), admin_subscription_mark_paid (a32).
-- Všude, kde se dosud počítalo „počet splátek × měsíční cena“, se počítá součet splátek podle rozpisu slevy
-- (_sub_inst_sum / _sub_inst_count). Bez slevy vychází přesně stejné částky jako dosud.
-- Doklad Stripe stržený NAD rozpis (kupón se ve Stripe nepodařilo nastavit) → rozdíl jde automaticky do vratky.
-- Roční platba převodem / kryptem / kartou přes objednávku: objednávka nese běžnou cenu, slevu a částku k úhradě.
-- Idempotentní, bez BEGIN/COMMIT.
-- =============================================================================

-- Splátky uvnitř období — částky podle rozpisu slevy.
CREATE OR REPLACE FUNCTION public._sub_pay_installments(s subscriptions, p_n int, p_amount numeric, p_method text, p_invoice text,
  p_order uuid, p_paid_at timestamptz, p_pi text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int := LEAST(GREATEST(COALESCE(p_n, 1), 1), 12 - s.installments_paid); v_use numeric; v_over numeric := 0; v_ref uuid;
  d subscription_debts; v_revived boolean := false; v_due numeric;
BEGIN
  IF n < 1 THEN RETURN public._sub_reject(s, 'installment', p_amount, p_method, p_invoice, p_order, p_paid_at, 'nothing_to_pay', NULL, 'duplicate'); END IF;
  v_due := public._sub_inst_sum(s, s.installments_paid + 1, n);       -- splátky podle rozpisu slevy (bez slevy n × měsíční cena)
  v_use := CASE WHEN p_invoice IS NULL THEN LEAST(p_amount, v_due) ELSE p_amount END;
  IF p_invoice IS NULL AND p_amount < v_due - 0.5 THEN       -- částka nestačí na n splátek → jen celé splátky
    n := public._sub_inst_count(s, s.installments_paid + 1, p_amount);
    IF n < 1 THEN RETURN public._sub_reject(s, 'installment', p_amount, p_method, p_invoice, p_order, p_paid_at, 'amount_too_low', NULL, 'overpayment'); END IF;
    v_use := public._sub_inst_sum(s, s.installments_paid + 1, n);
  END IF;
  -- doklad Stripe stržený nad rozpis slevy (kupón se ve Stripe nenastavil) → splátka platí, rozdíl se vrací
  IF p_invoice IS NOT NULL AND public._sub_discount_on(s) AND p_amount > v_due + 0.5 THEN v_use := v_due; END IF;
  v_over := p_amount - v_use;
  UPDATE subscriptions SET installments_paid = installments_paid + n, updated_at = now() WHERE id = s.id;
  PERFORM public._sub_pay_row(s.id, s.period_no, s.installments_paid + n, 'installment', v_use, 'paid', p_method, p_invoice, p_pi, p_order, p_paid_at, NULL);
  IF v_over > 0.5 THEN v_ref := public._sub_refund_row(s.id, 'overpayment', v_over, p_method, p_order, p_invoice, 'installments_overpaid'); END IF;
  IF s.status = 'defaulted' THEN        -- R1-16: splátka snižuje zesplatněný dluh
    SELECT * INTO d FROM subscription_debts WHERE subscription_id = s.id AND kind = 'accelerated' AND status = 'open' FOR UPDATE;
    IF FOUND THEN
      IF d.amount - v_use <= 0.5 THEN
        UPDATE subscription_debts SET status = 'paid', paid_at = p_paid_at WHERE id = d.id;
        IF s.ends_at >= public._sub_today() THEN
          UPDATE subscriptions SET status = 'active', overdue_since = NULL, suspended_at = NULL, defaulted_at = NULL WHERE id = s.id;
          v_revived := true;
        END IF;
      ELSE
        UPDATE subscription_debts SET amount = d.amount - v_use,
               note = COALESCE(note || ' · ', '') || 'sníženo o splátku ' || v_use WHERE id = d.id;
      END IF;
    END IF;
  END IF;
  IF p_invoice IS NULL THEN PERFORM public._sub_stripe_void(s, 'installments_paid_offline'); END IF;
  IF s.discount_schedule IS NOT NULL THEN PERFORM public._sub_discount_autopay(s.id); END IF;
  PERFORM public._sub_recalc_overdue(s.id);
  SELECT * INTO s FROM subscriptions WHERE id = s.id;
  PERFORM public._sub_codes_sync(s.id);
  PERFORM public._sub_event(s.id, 'payment_installment', jsonb_build_object('amount', v_use, 'installments', n, 'paid_until', s.paid_until,
    'status', s.status, 'method', p_method, 'refund_id', v_ref, 'seq', s.installments_paid,
    'next_amount', CASE WHEN s.installments_paid < 12 THEN public._sub_inst_amount(s, s.installments_paid + 1) END), 'pay:' || COALESCE(p_invoice, p_order::text, gen_random_uuid()::text),
    NOT v_revived);       -- F-edge FE4: při obnově jde zákazníkovi JEDEN e-mail (revived), ne dva
  IF v_revived THEN
    PERFORM public._sub_event(s.id, 'revived', jsonb_build_object('mode', 'continued', 'period_no', s.period_no, 'ends_at', s.ends_at,
      'amount', v_use, 'new_period', false, 'order_id', p_order), 'revived:' || s.period_no || ':cont', true);
  END IF;
  RETURN jsonb_build_object('success', true, 'status', s.status, 'paid_until', s.paid_until, 'overdue_since', s.overdue_since,
    'installments', n, 'revived', v_revived, 'refund_id', v_ref);
END $$;

-- Úhrada dluhu — počet splátek z částky podle rozpisu slevy.
CREATE OR REPLACE FUNCTION public._sub_pay_debt(s subscriptions, p_kind text, p_amount numeric, p_method text, p_invoice text,
  p_order uuid, p_paid_at timestamptz, p_pi text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d subscription_debts; v_left numeric := COALESCE(p_amount, 0); v_any boolean := false; v_acc boolean := false;
  v_closed_acc boolean := false; v_ref uuid; v_open numeric; v_revived boolean := false; v_n int;
BEGIN
  FOR d IN SELECT * FROM subscription_debts WHERE subscription_id = s.id AND status = 'open'
            ORDER BY (kind = CASE WHEN p_kind = 'accelerated' THEN 'accelerated' ELSE 'installments' END) DESC, created_at FOR UPDATE LOOP
    v_any := true;
    EXIT WHEN v_left <= 0.5;
    v_acc := v_acc OR d.kind = 'accelerated';
    IF v_left >= d.amount - 0.5 THEN
      UPDATE subscription_debts SET status = 'paid', paid_at = p_paid_at, order_id = COALESCE(p_order, order_id) WHERE id = d.id;
      v_left := v_left - d.amount; v_closed_acc := v_closed_acc OR d.kind = 'accelerated';
    ELSE
      UPDATE subscription_debts SET amount = d.amount - v_left,
             note = COALESCE(note || ' · ', '') || 'částečná úhrada ' || v_left WHERE id = d.id;
      v_left := 0;
    END IF;
  END LOOP;
  IF NOT v_any THEN
    -- dluh neeviduji: běžící měsíční předplatné s prošlými splátkami = úhrada splátek; jinak není co platit → vratka
    IF s.status IN ('active','suspended') AND s.billing = 'monthly' AND s.installments_paid < 12 AND s.overdue_since IS NOT NULL THEN
      v_n := GREATEST(1, COALESCE((SELECT (subscription_meta->>'installments')::int FROM shop_orders WHERE id = p_order),
                                  public._sub_inst_count(s, s.installments_paid + 1, p_amount)));
      RETURN public._sub_pay_installments(s, v_n, p_amount, p_method, p_invoice, p_order, p_paid_at, p_pi);
    END IF;
    RETURN public._sub_reject(s, p_kind, p_amount, p_method, p_invoice, p_order, p_paid_at, 'no_debt', NULL, 'duplicate');
  END IF;
  v_left := GREATEST(v_left, 0);
  PERFORM public._sub_pay_row(s.id, s.period_no, NULL, CASE WHEN v_acc THEN 'accelerated' ELSE 'debt' END, p_amount - v_left, 'paid',
    p_method, p_invoice, p_pi, p_order, p_paid_at, NULL);
  IF v_left > 0.5 THEN v_ref := public._sub_refund_row(s.id, 'overpayment', v_left, p_method, p_order, p_invoice, 'debt_overpaid'); END IF;
  SELECT COALESCE(sum(amount), 0) INTO v_open FROM subscription_debts WHERE subscription_id = s.id AND status = 'open';
  IF v_closed_acc AND s.status IN ('defaulted','suspended','active') THEN
    UPDATE subscriptions SET installments_paid = 12, paid_until = ends_at, updated_at = now() WHERE id = s.id;
  END IF;
  IF v_open = 0 AND s.status = 'defaulted' THEN
    IF s.ends_at >= public._sub_today() THEN
      UPDATE subscriptions SET status = 'active', overdue_since = NULL, suspended_at = NULL, defaulted_at = NULL, updated_at = now() WHERE id = s.id;
      v_revived := true;
    ELSE
      UPDATE subscriptions SET status = 'ended', ended_at = COALESCE(ended_at, now()), cancel_reason = COALESCE(cancel_reason, 'defaulted'),
             overdue_since = NULL, updated_at = now() WHERE id = s.id;
    END IF;
  ELSIF v_open = 0 AND s.status = 'suspended' THEN
    PERFORM public._sub_recalc_overdue(s.id);
  END IF;
  IF p_invoice IS NULL THEN PERFORM public._sub_stripe_void(s, 'debt_paid_offline'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = s.id;
  PERFORM public._sub_codes_sync(s.id);
  PERFORM public._sub_event(s.id, 'payment_' || CASE WHEN v_acc THEN 'accelerated' ELSE 'debt' END,
    jsonb_build_object('amount', p_amount - v_left, 'paid_until', s.paid_until, 'status', s.status, 'debt_open', v_open,
      'method', p_method, 'refund_id', v_ref), 'pay:' || COALESCE(p_invoice, p_order::text, gen_random_uuid()::text), NOT v_revived);
  IF v_revived THEN        -- F-edge FE4: jeden e-mail (revived), ne dva
    PERFORM public._sub_event(s.id, 'revived', jsonb_build_object('mode', 'continued', 'period_no', s.period_no, 'ends_at', s.ends_at,
      'amount', p_amount - v_left, 'new_period', false, 'order_id', p_order), 'revived:' || s.period_no || ':cont', true);
  END IF;
  RETURN jsonb_build_object('success', true, 'status', s.status, 'paid_until', s.paid_until, 'overdue_since', s.overdue_since,
    'debt_open', v_open, 'revived', v_revived, 'refund_id', v_ref);
END $$;

-- Objednávka jednorázové platby — roční koupě za cenu po slevě, dlužné splátky podle rozpisu.
CREATE OR REPLACE FUNCTION public.subscription_create_order(p_id uuid, p_purpose text, p_plan text DEFAULT NULL, p_payment_method text DEFAULT 'bank')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; o shop_orders; v_amt numeric; v_plan text; v_meta jsonb := '{}'::jsonb; q jsonb; v_n int; v_today date := public._sub_today();
  v_code text;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND OR NOT (public._sub_is_service() OR public.is_admin() OR s.user_id = auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF p_payment_method NOT IN ('bank','crypto','card') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  v_plan := COALESCE(p_plan, s.plan_code);
  IF p_purpose = 'annual' THEN
    IF s.status <> 'pending' OR s.billing <> 'annual' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    v_plan := s.plan_code;
    v_amt := public._sub_first_due(s);      -- cena po slevě z kódu / poukazu (bez slevy = cena období)
    IF v_amt <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'nothing_to_pay', 'free', true); END IF;
    IF public._sub_discount_on(s) THEN
      v_meta := jsonb_build_object('list_price', s.price_period, 'discount', s.price_period - v_amt, 'discount_codes', s.discount_codes);
    END IF;
  ELSIF p_purpose = 'renewal' AND s.status IN ('ended','cancelled') AND s.activated_at IS NOT NULL THEN
    -- P13 C2, F2, F3: obnova ukončeného předplatného zaplacením nového období (roční platba za AKTUÁLNÍ cenu tarifu).
    -- Dluh se musí doplatit zvlášť (účel installments / accelerated dluh jen uzavře — nové období nezakládá).
    IF EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s.id AND status = 'open') THEN
      RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue');
    END IF;
    v_plan := COALESCE(s.next_plan_code, s.plan_code);
    v_code := public._sub_revive_block(s, v_plan);
    IF v_code IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'sub_not_revived', 'code', v_code); END IF;
    v_amt := public._sub_annual_price((SELECT monthly_price FROM subscription_plans WHERE code = v_plan),
                                      (public._sub_cfg()->>'annual_discount_pct')::numeric);
    v_meta := jsonb_build_object('revive', true);
  ELSIF p_purpose = 'renewal' THEN
    IF s.status <> 'active' OR s.renewal_paid_at IS NOT NULL OR NOT s.auto_renew THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    IF s.overdue_since IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue'); END IF;
    IF NOT public._sub_sales_active(s.user_id) THEN RETURN jsonb_build_object('success', false, 'error', 'sales_closed'); END IF;
    IF COALESCE(s.next_billing, s.billing) <> 'annual' THEN RETURN jsonb_build_object('success', false, 'error', 'monthly_card_only'); END IF;
    v_plan := COALESCE(s.next_plan_code, s.plan_code);
    -- R1-17: cena oznámená v upozornění (next_price_monthly), ne dnešní ceník
    v_amt := public._sub_annual_price(COALESCE(s.next_price_monthly, (SELECT monthly_price FROM subscription_plans WHERE code = v_plan)),
                                      (public._sub_cfg()->>'annual_discount_pct')::numeric);
  ELSIF p_purpose = 'upgrade' THEN
    q := public._sub_upgrade_calc(s, p_plan);
    IF NOT COALESCE((q->>'success')::boolean, false) THEN RETURN q; END IF;
    v_amt := (q->>'amount')::numeric;
    v_meta := jsonb_build_object('amount_current', q->'amount_current', 'amount_next', q->'amount_next');
  ELSIF p_purpose IN ('accelerated','installments') THEN
    SELECT amount INTO v_amt FROM subscription_debts WHERE subscription_id = s.id AND status = 'open'
     ORDER BY (kind = p_purpose) DESC, created_at LIMIT 1;
    IF v_amt IS NULL AND p_purpose = 'installments' AND s.status IN ('active','suspended') AND s.billing = 'monthly'
       AND s.overdue_since IS NOT NULL AND s.installments_paid < 12 THEN
      -- dlužné splátky běžícího měsíčního předplatného (P13 A5): všechny splatné k dnešku
      v_n := LEAST(12 - s.installments_paid, GREATEST(1,
               (extract(year FROM age(v_today + 1, s.starts_at)) * 12 + extract(month FROM age(v_today + 1, s.starts_at)))::int + 1 - s.installments_paid));
      v_amt := public._sub_inst_sum(s, s.installments_paid + 1, v_n);
      v_meta := jsonb_build_object('installments', v_n);
    END IF;
    IF v_amt IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'no_debt'); END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  IF COALESCE(v_amt, 0) <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'nothing_to_pay'); END IF;
  SELECT * INTO o FROM shop_orders WHERE subscription_id = s.id AND subscription_purpose = p_purpose AND payment_status = 'pending'
     AND status NOT IN ('cancelled','refunded') AND COALESCE(subscription_meta->>'internal', '') = '' ORDER BY created_at DESC LIMIT 1;
  IF FOUND AND o.total = v_amt AND COALESCE(o.subscription_meta->>'plan', '') = v_plan THEN
    UPDATE shop_orders SET payment_method = p_payment_method WHERE id = o.id;
    RETURN jsonb_build_object('success', true, 'order_id', o.id, 'order_number', o.order_number, 'amount', v_amt, 'reused', true,
      'payment_method', p_payment_method);
  ELSIF FOUND THEN
    UPDATE shop_orders SET status = 'cancelled', cancelled_at = now() WHERE id = o.id;   -- jiná částka → stará pryč
  END IF;
  o := public._sub_order_insert(s, p_purpose, v_amt, p_payment_method, v_plan, v_meta);
  IF p_purpose = 'annual' THEN UPDATE subscriptions SET order_id = o.id, updated_at = now() WHERE id = s.id; END IF;
  IF p_purpose = 'annual' AND v_meta ? 'discount' AND (v_meta->>'discount')::numeric > 0 THEN
    -- doklad: položka za běžnou cenu, sleva zvlášť, k úhradě cena po slevě (případné dorovnání karty je v položce)
    UPDATE shop_orders SET subtotal = v_amt + (v_meta->>'discount')::numeric, discount = (v_meta->>'discount')::numeric WHERE id = o.id;
    UPDATE shop_order_items SET unit_price = v_amt + (v_meta->>'discount')::numeric, total_price = v_amt + (v_meta->>'discount')::numeric
     WHERE order_id = o.id;
  END IF;
  RETURN jsonb_build_object('success', true, 'order_id', o.id, 'order_number', o.order_number, 'amount', v_amt, 'reused', false,
    'payment_method', p_payment_method) || v_meta;
END $$;

-- Upomínky a zesplatnění — dlužná splátka a zbytek období podle rozpisu slevy.
CREATE OR REPLACE FUNCTION public._sub_tick_dunning(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; c jsonb := public._sub_cfg(); dn jsonb := c->'dunning'; v_today date := public._sub_today(); v_days int; d int;
  v_acc numeric;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status = 'active' AND s.billing = 'monthly' AND s.overdue_since IS NULL AND s.installments_paid < 12
     AND s.paid_until < LEAST(v_today - (c->>'overdue_grace_days')::int, s.ends_at) THEN
    UPDATE subscriptions SET overdue_since = paid_until + 1, updated_at = now() WHERE id = s.id RETURNING * INTO s;
    PERFORM public._sub_event(s.id, 'payment_failed', jsonb_build_object('amount', public._sub_inst_amount(s, s.installments_paid + 1), 'due_date', s.overdue_since,
      'derived', true, 'stripe_subscription_id', s.stripe_subscription_id), 'payment_missed:' || s.paid_until, true);
  END IF;
  IF s.status NOT IN ('active','suspended') OR s.overdue_since IS NULL THEN RETURN; END IF;
  v_days := v_today - s.overdue_since;
  FOR d IN SELECT (x #>> '{}')::int FROM jsonb_array_elements(dn->'reminder_days') x LOOP
    IF v_days >= d THEN PERFORM public._sub_event(s.id, 'dunning_reminder', jsonb_build_object('day', d, 'overdue_since', s.overdue_since),
      'dunning:' || s.overdue_since || ':' || d, true); END IF;
  END LOOP;
  IF v_days >= (dn->>'suspend_day')::int AND s.status = 'active' THEN
    UPDATE subscriptions SET status = 'suspended', suspended_at = now(), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'suspended', jsonb_build_object('overdue_since', s.overdue_since), 'suspended:' || s.overdue_since, true);
  END IF;
  IF v_days >= (dn->>'final_notice_day')::int THEN
    PERFORM public._sub_event(s.id, 'final_notice', jsonb_build_object('overdue_since', s.overdue_since), 'final:' || s.overdue_since, true);
  END IF;
  IF v_days >= (dn->>'accelerate_day')::int AND s.installments_paid < 12 AND s.ends_at >= v_today THEN
    v_acc := GREATEST(public._sub_inst_sum(s, s.installments_paid + 1, 12 - s.installments_paid), 1);      -- zbytek období podle rozpisu slevy
    UPDATE subscriptions SET status = 'defaulted', defaulted_at = now(), auto_renew = false, updated_at = now() WHERE id = s.id;
    INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
    VALUES (s.id, 'accelerated', v_acc,
            v_today + (dn->>'accelerated_due_days')::int, 'Zesplatnění zbytku období ' || s.period_no)
    ON CONFLICT DO NOTHING;
    PERFORM public._sub_event(s.id, 'accelerated', jsonb_build_object('amount', v_acc),
      'accelerated:' || s.period_no, true);
  END IF;
  PERFORM public._sub_codes_sync(s.id);
END $$;

-- Ruční „zaplaceno“ obsluhy — počet splátek z přijaté částky podle rozpisu slevy.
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
    v_meta := v_meta || jsonb_build_object('installments', GREATEST(1, public._sub_inst_count(s, s.installments_paid + 1, p_amount)));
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

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_pay_installments(subscriptions, integer, numeric, text, text, uuid, timestamptz, text)','_sub_pay_debt(subscriptions, text, numeric, text, text, uuid, timestamptz, text)','_sub_tick_dunning(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['subscription_create_order(uuid, text, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_subscription_mark_paid(uuid, text, numeric, text, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
