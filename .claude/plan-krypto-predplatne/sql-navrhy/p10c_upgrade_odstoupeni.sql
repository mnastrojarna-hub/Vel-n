-- =============================================================================
-- PŘEDPLATNÉ p10c: vyšší tarif (P2b §5, R1-3) a odstoupení (P2b §6, P11b 5.1, 5.11). Objednávka e-shopu pro
-- jednorázovou platbu (roční platba, obnovení, upgrade, dluh) = p10d.
-- =============================================================================

-- Doplatek vyššího tarifu: část za zbytek běžícího období + (R1-3) rozdíl ceny DALŠÍHO období, je-li už zaplacené
-- (jinak by další rok běžel ve vyšším tarifu za starou cenu).
CREATE OR REPLACE FUNCTION public._sub_upgrade_amounts(s subscriptions, pl subscription_plans)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_today date := public._sub_today(); d int; n int; v_new numeric; v_cur numeric; v_next numeric := 0; v_due numeric; v_paid numeric;
  v_np numeric;
BEGIN
  d := GREATEST(s.ends_at - v_today + 1, 0); n := GREATEST(s.ends_at - s.starts_at + 1, 1);
  IF s.billing = 'annual' THEN
    v_new := public._sub_annual_price(pl.monthly_price, s.annual_discount_pct);
    v_cur := round((v_new - s.price_period) * d / n);
  ELSE   -- měsíční: poměr do konce zaplaceného měsíce
    v_new := pl.monthly_price * 12;
    v_cur := round((pl.monthly_price - s.monthly_price) * GREATEST(s.paid_until - v_today + 1, 0)
                   / GREATEST(s.paid_until - (s.paid_until - interval '1 month')::date, 1));
  END IF;
  IF s.renewal_paid_at IS NOT NULL THEN
    SELECT monthly_price INTO v_np FROM subscription_plans WHERE code = COALESCE(s.next_plan_code, s.plan_code);
    IF COALESCE(s.next_price_monthly, v_np, 0) < pl.monthly_price THEN      -- další období je levnější tarif → doplatit rozdíl
      v_due := CASE WHEN COALESCE(s.next_billing, s.billing) = 'annual'
                    THEN public._sub_annual_price(pl.monthly_price, (public._sub_cfg()->>'annual_discount_pct')::numeric) ELSE pl.monthly_price END;
      SELECT COALESCE(sum(amount), 0) INTO v_paid FROM subscription_payments
       WHERE subscription_id = s.id AND period_no = s.period_no + 1 AND kind = 'renewal' AND status = 'paid';
      v_next := GREATEST(v_due - v_paid, 0);
    END IF;
  END IF;
  RETURN jsonb_build_object('price_period', v_new, 'amount_current', GREATEST(COALESCE(v_cur, 0), 0), 'amount_next', v_next,
    'amount', GREATEST(COALESCE(v_cur, 0), 0) + v_next, 'days_left', d, 'days_period', n);
END $$;

CREATE OR REPLACE FUNCTION public._sub_upgrade_calc(s subscriptions, p_plan text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE pl subscription_plans; a jsonb; v_order boolean;
BEGIN
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  IF NOT public._sub_sales_active(s.user_id) THEN RETURN jsonb_build_object('success', false, 'error', 'sales_closed'); END IF;
  IF s.overdue_since IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'sub_payment_overdue'); END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
  IF pl.monthly_price <= s.monthly_price THEN RETURN jsonb_build_object('success', false, 'error', 'not_upgrade'); END IF;
  a := public._sub_upgrade_amounts(s, pl);
  -- kartové předplatné dopočítá Stripe; je-li už zaplacené další období, jde doplatek VŽDY přes objednávku (přesná částka)
  v_order := s.pay_channel <> 'card' OR (a->>'amount_next')::numeric > 0;
  RETURN jsonb_build_object('success', true, 'plan_code', pl.code, 'plan_name', pl.name, 'monthly_price', pl.monthly_price,
    'via', CASE WHEN v_order THEN 'order' ELSE 'stripe' END, 'exact', v_order, 'renewal_paid', s.renewal_paid_at IS NOT NULL) || a;
END $$;

CREATE OR REPLACE FUNCTION public.subscription_upgrade_quote(p_plan text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  RETURN public._sub_upgrade_calc(public._sub_live(auth.uid()), p_plan);
END $$;

-- Po zaplacení doplatku (Stripe faktura / objednávka): nová kopie parametrů, ends_at beze změny. Platba, kterou nejde
-- použít (není vyšší tarif, předplatné neběží, objednávka nepokrývá doplatek vč. zaplaceného dalšího období) → vratka.
CREATE OR REPLACE FUNCTION public.subscription_apply_upgrade(p_id uuid, p_plan text, p_amount numeric, p_method text,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; pl subscription_plans; p subscription_payments; a jsonb; v_next numeric := 0; v_np numeric;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  SELECT * INTO p FROM subscription_payments WHERE subscription_id = s.id
     AND ((p_stripe_invoice_id IS NOT NULL AND stripe_invoice_id = p_stripe_invoice_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id))
   LIMIT 1;
  IF FOUND AND p.status = 'paid' THEN RETURN jsonb_build_object('success', true, 'already', true); END IF;
  IF FOUND AND p.status = 'refunded' THEN RETURN jsonb_build_object('success', false, 'already', true, 'error', 'already_rejected'); END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan;
  IF NOT FOUND OR s.status NOT IN ('active','suspended') OR pl.monthly_price <= s.monthly_price THEN
    RETURN public._sub_reject(s, 'upgrade', p_amount, p_method, p_stripe_invoice_id, p_order_id, now(), 'not_upgrade', NULL);
  END IF;
  a := public._sub_upgrade_amounts(s, pl);
  v_next := (a->>'amount_next')::numeric;
  IF p_order_id IS NOT NULL AND COALESCE(p_amount, 0) < (a->>'amount')::numeric - 0.5 THEN       -- R1-3: nepokrývá další období
    RETURN public._sub_reject(s, 'upgrade', p_amount, p_method, p_stripe_invoice_id, p_order_id, now(), 'upgrade_amount_mismatch', NULL);
  END IF;
  v_next := LEAST(v_next, COALESCE(p_amount, 0));
  SELECT monthly_price INTO v_np FROM subscription_plans WHERE code = s.next_plan_code;
  UPDATE subscriptions SET plan_code = pl.code, plan_name = pl.name, max_rental_days = pl.max_rental_days, pause_days = pl.pause_days,
    staffed_branches = pl.staffed_branches, max_future_bookings = pl.max_future_bookings, monthly_price = pl.monthly_price,
    delivery_km_rate = pl.delivery_km_rate, delivery_base_fee = pl.delivery_base_fee,
    price_period = CASE WHEN billing = 'annual' THEN public._sub_annual_price(pl.monthly_price, annual_discount_pct) ELSE pl.monthly_price * 12 END,
    -- naplánovaný NIŽŠÍ tarif / cena dalšího období (i cena zapsaná upozorněním) → nový tarif, jinak by se obnovilo za starou
    -- cenu; naplánovaný ještě vyšší tarif zůstává
    next_plan_code = CASE WHEN next_plan_code IS NOT NULL AND COALESCE(v_np, 0) <= pl.monthly_price THEN pl.code ELSE next_plan_code END,
    next_price_monthly = CASE WHEN next_plan_code IS NOT NULL AND COALESCE(v_np, 0) > pl.monthly_price THEN next_price_monthly
                              WHEN next_plan_code IS NOT NULL OR next_price_monthly IS NOT NULL THEN pl.monthly_price END,
    updated_at = now()
  WHERE id = s.id;
  PERFORM public._sub_pay_row(s.id, s.period_no, NULL, 'upgrade', p_amount - v_next, 'paid', p_method, p_stripe_invoice_id, NULL, p_order_id, now(), NULL);
  IF v_next > 0 THEN       -- doplatek zaplaceného dalšího období = další platba obnovení (bez čísla dokladu; hlídá ji řádek upgrade)
    INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, paid_at, method, due_date)
    VALUES (s.id, s.period_no + 1, 1, 'renewal', v_next, 'paid', now(), p_method, s.ends_at + 1);
  END IF;
  PERFORM public._sub_codes_sync(s.id);
  PERFORM public._sub_event(s.id, 'upgraded', jsonb_build_object('from', s.plan_code, 'to', pl.code, 'amount', p_amount,
    'amount_next', v_next, 'method', p_method), NULL, true);
  RETURN jsonb_build_object('success', true, 'plan_code', pl.code, 'amount_next', v_next);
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

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_upgrade_calc(subscriptions, text)','_sub_withdraw_calc(subscriptions)',
    '_sub_upgrade_amounts(subscriptions, subscription_plans)','subscription_apply_upgrade(uuid, text, numeric, text, text, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['subscription_upgrade_quote(text)','subscription_withdraw_quote()','subscription_withdraw(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
