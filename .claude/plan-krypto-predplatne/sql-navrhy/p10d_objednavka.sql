-- =============================================================================
-- PŘEDPLATNÉ p10d: objednávka e-shopu pro jednorázovou platbu předplatného převodem / kryptem / kartou — roční
-- platba, obnovení, obnova ukončeného, vyšší tarif, dluh, dlužné splátky (P11b 4.6, 4.7, P13 A5, B5, C2, F2, F3;
-- R1-17, R2-3). Potřebuje p10a–p10c.
-- =============================================================================

-- Vložení objednávky e-shopu pro platbu předplatného (i vnitřní objednávka ručního „zaplaceno“ obsluhy — p12c)
CREATE OR REPLACE FUNCTION public._sub_order_insert(s subscriptions, p_purpose text, p_amount numeric, p_method text, p_plan text, p_meta jsonb)
RETURNS shop_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pr profiles; o shop_orders; v_name text;
BEGIN
  SELECT * INTO pr FROM profiles WHERE id = s.user_id;
  v_name := 'Předplatné MotoGo24 ' || COALESCE((SELECT name FROM subscription_plans WHERE code = p_plan), s.plan_name) || ' — ' ||
    CASE p_purpose WHEN 'annual' THEN 'roční platba' WHEN 'renewal' THEN 'další období' WHEN 'upgrade' THEN 'přechod na vyšší tarif'
                   ELSE 'úhrada dlužné částky' END || ' (' || s.number || ')';
  INSERT INTO shop_orders (customer_id, customer_name, customer_email, customer_phone, status, payment_status, payment_method,
    subtotal, shipping_cost, discount, total, language, shipping_method, subscription_id, subscription_purpose, subscription_meta)
  VALUES (s.user_id, pr.full_name, pr.email, pr.phone, 'new', 'pending', p_method, p_amount, 0, 0, p_amount,
    CASE WHEN s.language IN ('cs','en','de','nl','es','fr','pl','uk') THEN s.language ELSE 'cs' END, NULL, s.id, p_purpose,
    jsonb_build_object('plan', p_plan, 'period_no', s.period_no + CASE WHEN p_purpose = 'renewal' THEN 1 ELSE 0 END) || COALESCE(p_meta, '{}'::jsonb))
  RETURNING * INTO o;
  INSERT INTO shop_order_items (order_id, product_name, product_sku, quantity, unit_price, total_price)
  VALUES (o.id, v_name, 'predplatne-' || p_plan || '-' || p_purpose, 1, p_amount, p_amount);
  RETURN o;
END $$;

-- Objednávka e-shopu pro jednorázovou platbu předplatného — převodem, kryptem i kartou (P13 A5, B5; R2-3), také
-- u předplatného běžícího na kartě. Otevřenou objednávku téhož účelu a částky použije znovu (žádný druhý VS).
-- Dvojí platba proti Stripe: zaplacená objednávka zneplatní otevřené doklady (událost stripe_void_invoice),
-- zaplacené obnovení zastaví stržení kartou (renewal_paid.offline); co by přesto prošlo, jde do vratky (p10ab).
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
    v_amt := s.price_period;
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
      v_amt := v_n * s.monthly_price;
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
  RETURN jsonb_build_object('success', true, 'order_id', o.id, 'order_number', o.order_number, 'amount', v_amt, 'reused', false,
    'payment_method', p_payment_method) || v_meta;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_order_insert(subscriptions, text, numeric, text, text, jsonb)'] LOOP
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
