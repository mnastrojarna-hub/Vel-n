-- =============================================================================
-- PŘEDPLATNÉ p10c: vyšší tarif (P2b §5), odstoupení (P2b §6, P11b 5.1, 5.11), objednávka e-shopu pro platbu
-- převodem / kryptem (roční platba, obnovení, upgrade, dluh — P11b 4.6, 4.7).
-- =============================================================================

CREATE OR REPLACE FUNCTION public._sub_upgrade_calc(s subscriptions, p_plan text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE pl subscription_plans; v_today date := public._sub_today(); d int; n int; v_new numeric; v_amt numeric;
BEGIN
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF NOT public._sub_sales_active(s.user_id) THEN RETURN jsonb_build_object('success', false, 'error', 'sales_closed'); END IF;
  IF s.overdue_since IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue'); END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
  IF pl.monthly_price <= s.monthly_price THEN RETURN jsonb_build_object('success', false, 'error', 'not_upgrade'); END IF;
  d := s.ends_at - v_today + 1; n := s.ends_at - s.starts_at + 1;
  IF s.billing = 'annual' THEN
    v_new := public._sub_annual_price(pl.monthly_price, s.annual_discount_pct);
    v_amt := round((v_new - s.price_period) * d / n);
  ELSE   -- měsíční: odhad poměru do konce zaplaceného měsíce; přesnou částku určí Stripe
    v_new := pl.monthly_price * 12;
    v_amt := round((pl.monthly_price - s.monthly_price) * GREATEST(s.paid_until - v_today + 1, 0)
                   / GREATEST(s.paid_until - (s.paid_until - interval '1 month')::date, 1));
  END IF;
  RETURN jsonb_build_object('success', true, 'plan_code', pl.code, 'plan_name', pl.name, 'monthly_price', pl.monthly_price,
    'price_period', v_new, 'amount', GREATEST(v_amt, 0), 'days_left', d, 'days_period', n,
    'via', CASE WHEN s.pay_channel = 'card' THEN 'stripe' ELSE 'order' END, 'exact', s.pay_channel <> 'card');
END $$;

CREATE OR REPLACE FUNCTION public.subscription_upgrade_quote(p_plan text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  RETURN public._sub_upgrade_calc(public._sub_live(auth.uid()), p_plan);
END $$;

-- Po zaplacení doplatku (Stripe faktura / objednávka): nová kopie parametrů, ends_at beze změny
CREATE OR REPLACE FUNCTION public.subscription_apply_upgrade(p_id uuid, p_plan text, p_amount numeric, p_method text,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; pl subscription_plans; v_ref uuid;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM subscription_payments WHERE subscription_id = s.id AND kind = 'upgrade' AND status = 'paid'
              AND (stripe_invoice_id = p_stripe_invoice_id OR order_id = p_order_id)) THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan;
  IF NOT FOUND OR s.status NOT IN ('active','suspended') OR pl.monthly_price <= s.monthly_price THEN
    v_ref := public._sub_late_refund(s.id, p_amount, p_method, p_order_id, 'upgrade_rejected');
    RETURN jsonb_build_object('success', false, 'error', 'not_upgrade', 'refund_id', v_ref);
  END IF;
  UPDATE subscriptions SET plan_code = pl.code, plan_name = pl.name, max_rental_days = pl.max_rental_days, pause_days = pl.pause_days,
    staffed_branches = pl.staffed_branches, max_future_bookings = pl.max_future_bookings, monthly_price = pl.monthly_price,
    delivery_km_rate = pl.delivery_km_rate, delivery_base_fee = pl.delivery_base_fee,
    price_period = CASE WHEN billing = 'annual' THEN public._sub_annual_price(pl.monthly_price, annual_discount_pct) ELSE pl.monthly_price * 12 END,
    -- naplánovaný tarif / cena dalšího období (i cena zapsaná upozorněním) → nový tarif, jinak by se obnovilo za starou cenu
    next_plan_code = CASE WHEN next_plan_code IS NOT NULL THEN pl.code END,
    next_price_monthly = CASE WHEN next_plan_code IS NOT NULL OR next_price_monthly IS NOT NULL THEN pl.monthly_price END,
    updated_at = now()
  WHERE id = s.id;
  INSERT INTO subscription_payments (subscription_id, period_no, kind, amount, status, paid_at, method, stripe_invoice_id, order_id)
  VALUES (s.id, s.period_no, 'upgrade', p_amount, 'paid', now(), p_method, p_stripe_invoice_id, p_order_id)
  ON CONFLICT (stripe_invoice_id) DO NOTHING;
  PERFORM public._sub_event(s.id, 'upgraded', jsonb_build_object('from', s.plan_code, 'to', pl.code, 'amount', p_amount), NULL, true);
  RETURN jsonb_build_object('success', true, 'plan_code', pl.code);
END $$;

-- Odstoupení do 14 dnů: bez souhlasu a bez jízdy vše zpět; jinak poměr z ceny, kterou zákazník skutečně zaplatil
CREATE OR REPLACE FUNCTION public._sub_withdraw_calc(s subscriptions)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today date := public._sub_today(); v_until date; v_paid numeric; v_from date; v_to date; u int; n int; v_part numeric := 0;
BEGIN
  IF s.id IS NULL OR s.status NOT IN ('active','suspended') OR s.contract_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'sub_none');
  END IF;
  v_until := (s.contract_at AT TIME ZONE 'Europe/Prague')::date + COALESCE((public._sub_cfg()->>'withdrawal_days')::int, 14);
  IF v_today > v_until OR s.period_no > 1 THEN RETURN jsonb_build_object('success', false, 'error', 'withdrawal_expired', 'params', jsonb_build_object('until', v_until)); END IF;
  SELECT COALESCE(sum(amount) FILTER (WHERE status = 'paid'), 0) INTO v_paid FROM subscription_payments WHERE subscription_id = s.id;
  SELECT min((b.start_date AT TIME ZONE 'Europe/Prague')::date), max(public._sub_return_day(b.id)) INTO v_from, v_to
    FROM bookings b WHERE b.subscription_id = s.id AND (b.status IN ('active','completed') OR b.picked_up_at IS NOT NULL);
  IF s.early_start_at IS NOT NULL THEN v_from := LEAST(COALESCE(v_from, v_today), (s.early_start_at AT TIME ZONE 'Europe/Prague')::date); END IF;
  IF v_from IS NOT NULL THEN
    u := GREATEST(COALESCE(v_to, v_today), v_today) - v_from + 1;
    n := s.ends_at - s.starts_at + 1;
    v_part := round(CASE WHEN s.billing = 'annual' THEN v_paid ELSE s.price_period END * u / n);
  END IF;
  RETURN jsonb_build_object('success', true, 'until', v_until, 'paid', v_paid, 'used_days', COALESCE(u, 0), 'period_days', n,
    'used_part', LEAST(v_part, v_paid), 'refund', GREATEST(v_paid - v_part, 0), 'method', s.pay_channel,
    'needs_bank_account', s.pay_channel = 'bank', 'needs_crypto_address', s.pay_channel = 'crypto',
    'cancel_bookings', (SELECT count(*) FROM bookings WHERE subscription_id = s.id AND status IN ('pending','reserved')));
END $$;

CREATE OR REPLACE FUNCTION public.subscription_withdraw_quote()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  RETURN public._sub_withdraw_calc(public._sub_live(auth.uid()));
END $$;

CREATE OR REPLACE FUNCTION public.subscription_withdraw(p_bank_account text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s subscriptions; q jsonb; b record; v_ref uuid; v_acc text := NULLIF(btrim(COALESCE(p_bank_account, '')), '');
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  PERFORM public._sub_lock(v_uid);
  s := public._sub_live(v_uid);
  q := public._sub_withdraw_calc(s);
  IF NOT COALESCE((q->>'success')::boolean, false) THEN RETURN q; END IF;
  IF (q->>'refund')::numeric > 0 AND s.pay_channel = 'bank' AND (v_acc IS NULL OR v_acc !~ '^[0-9]{0,6}-?[0-9]{2,10}/[0-9]{4}$|^[A-Z]{2}[0-9A-Z ]{13,32}$') THEN
    RETURN jsonb_build_object('success', false, 'error', 'bank_account_required');
  END IF;
  FOR b IN SELECT id FROM bookings WHERE subscription_id = s.id AND status IN ('pending','reserved') LOOP
    PERFORM public._sub_cancel_booking(b.id, 'withdrawal');
  END LOOP;
  UPDATE subscriptions SET status = 'cancelled', withdrawn_at = now(), cancel_reason = 'withdrawal', auto_renew = false,
         ended_at = now(), updated_at = now() WHERE id = s.id;
  IF (q->>'refund')::numeric > 0 THEN
    INSERT INTO subscription_refunds (subscription_id, reason, amount, method, bank_account, order_id)
    VALUES (s.id, 'withdrawal', (q->>'refund')::numeric, s.pay_channel, v_acc, s.order_id) RETURNING id INTO v_ref;
  END IF;
  PERFORM public._sub_event(s.id, 'withdrawn', q || jsonb_build_object('refund_id', v_ref), 'withdrawn', true);
  RETURN jsonb_build_object('success', true, 'refund', (q->>'refund')::numeric, 'refund_id', v_ref, 'method', s.pay_channel);
END $$;

-- Objednávka e-shopu pro platbu převodem / kryptem (otevřenou téhož účelu použije znovu — žádný druhý VS)
CREATE OR REPLACE FUNCTION public.subscription_create_order(p_id uuid, p_purpose text, p_plan text DEFAULT NULL, p_payment_method text DEFAULT 'bank')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; pr profiles; o shop_orders; v_amt numeric; v_plan text; v_name text; v_meta jsonb; q jsonb;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND OR NOT (public._sub_is_service() OR public.is_admin() OR s.user_id = auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF p_payment_method NOT IN ('bank','crypto') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  v_plan := COALESCE(p_plan, s.plan_code);
  IF p_purpose = 'annual' THEN
    IF s.status <> 'pending' OR s.billing <> 'annual' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    v_amt := s.price_period;
  ELSIF p_purpose = 'renewal' THEN
    IF s.status <> 'active' OR s.renewal_paid_at IS NOT NULL OR NOT s.auto_renew THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_status'); END IF;
    IF s.overdue_since IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue'); END IF;
    IF NOT public._sub_sales_active(s.user_id) THEN RETURN jsonb_build_object('success', false, 'error', 'sales_closed'); END IF;
    IF COALESCE(s.next_billing, s.billing) <> 'annual' THEN RETURN jsonb_build_object('success', false, 'error', 'monthly_card_only'); END IF;
    v_plan := COALESCE(s.next_plan_code, s.plan_code);
    v_amt := public._sub_annual_price((SELECT monthly_price FROM subscription_plans WHERE code = v_plan), (public._sub_cfg()->>'annual_discount_pct')::numeric);
  ELSIF p_purpose = 'upgrade' THEN
    q := public._sub_upgrade_calc(s, p_plan);
    IF NOT COALESCE((q->>'success')::boolean, false) THEN RETURN q; END IF;
    IF s.pay_channel = 'card' THEN RETURN jsonb_build_object('success', false, 'error', 'use_card'); END IF;
    v_amt := (q->>'amount')::numeric;
  ELSIF p_purpose IN ('accelerated','installments') THEN
    SELECT amount INTO v_amt FROM subscription_debts WHERE subscription_id = s.id AND status = 'open' ORDER BY created_at LIMIT 1;
    IF v_amt IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'no_debt'); END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  IF COALESCE(v_amt, 0) <= 0 THEN RETURN jsonb_build_object('success', false, 'error', 'nothing_to_pay'); END IF;
  SELECT * INTO o FROM shop_orders WHERE subscription_id = s.id AND subscription_purpose = p_purpose AND payment_status = 'pending'
     AND status NOT IN ('cancelled','refunded') ORDER BY created_at DESC LIMIT 1;
  IF FOUND AND o.total = v_amt AND COALESCE(o.subscription_meta->>'plan', '') = v_plan THEN
    UPDATE shop_orders SET payment_method = p_payment_method WHERE id = o.id;
    RETURN jsonb_build_object('success', true, 'order_id', o.id, 'order_number', o.order_number, 'amount', v_amt, 'reused', true);
  ELSIF FOUND THEN
    UPDATE shop_orders SET status = 'cancelled', cancelled_at = now() WHERE id = o.id;   -- jiná částka → stará pryč
  END IF;
  SELECT * INTO pr FROM profiles WHERE id = s.user_id;
  v_name := 'Předplatné MotoGo24 ' || (SELECT name FROM subscription_plans WHERE code = v_plan) || ' — ' ||
    CASE p_purpose WHEN 'annual' THEN 'roční platba' WHEN 'renewal' THEN 'další období' WHEN 'upgrade' THEN 'přechod na vyšší tarif'
                   ELSE 'úhrada dlužné částky' END || ' (' || s.number || ')';
  v_meta := jsonb_build_object('plan', v_plan, 'period_no', s.period_no + CASE WHEN p_purpose = 'renewal' THEN 1 ELSE 0 END);
  INSERT INTO shop_orders (customer_id, customer_name, customer_email, customer_phone, status, payment_status, payment_method,
    subtotal, shipping_cost, discount, total, language, shipping_method, subscription_id, subscription_purpose, subscription_meta)
  VALUES (s.user_id, pr.full_name, pr.email, pr.phone, 'new', 'pending', p_payment_method, v_amt, 0, 0, v_amt,
    COALESCE(s.language, 'cs'), NULL, s.id, p_purpose, v_meta)
  RETURNING * INTO o;
  INSERT INTO shop_order_items (order_id, product_name, product_sku, quantity, unit_price, total_price)
  VALUES (o.id, v_name, 'predplatne-' || v_plan || '-' || p_purpose, 1, v_amt, v_amt);
  IF p_purpose = 'annual' THEN UPDATE subscriptions SET order_id = o.id, updated_at = now() WHERE id = s.id; END IF;
  RETURN jsonb_build_object('success', true, 'order_id', o.id, 'order_number', o.order_number, 'amount', v_amt, 'reused', false);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_upgrade_calc(subscriptions, text)','_sub_withdraw_calc(subscriptions)',
                           'subscription_apply_upgrade(uuid, text, numeric, text, text, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['subscription_upgrade_quote(text)','subscription_withdraw_quote()','subscription_withdraw(text)',
                           'subscription_create_order(uuid, text, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
