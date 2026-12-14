-- =============================================================================
-- PŘEDPLATNÉ p10a: založení nezaplacené koupě a společné pomocné funkce plateb — řádek platby, vratka, odmítnutí
-- platby (P2 §5, P2b, P11b 4.6, nálezy R1-15). Aktivace a obnova = p10aa, další platby = p10ab, p10ac.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._sub_annual_price(p_monthly numeric, p_disc numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT round(p_monthly * 12 * (1 - COALESCE(p_disc, 0) / 100.0)) $$;

CREATE OR REPLACE FUNCTION public._sub_is_service()
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(public._sub_jwt_role(), 'none') = 'service_role' OR public._sub_jwt_role() IS NULL
      OR COALESCE(current_setting('motogo.sub_internal', true), '') = '1'      -- vnitřní volání (trigger objednávky, obsluha)
$$;

-- Nová nezaplacená koupě. Nahradí vlastní nezaplacené pending (edge zneplatní jeho Checkout / objednávku / krypto).
CREATE OR REPLACE FUNCTION public.subscription_create_pending(p_user uuid, p_plan text, p_billing text, p_pay_channel text,
  p_source text, p_language text DEFAULT 'cs', p_consents jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pr profiles; pl subscription_plans; s subscriptions; v_disc numeric := (public._sub_cfg()->>'annual_discount_pct')::numeric;
  v_id uuid; v_num text; v_price numeric; v_old uuid;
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
  IF s.id IS NOT NULL THEN       -- dvě záložky / nová volba: starý pending pryč (P11b 4.6)
    UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'replaced', ended_at = now(), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'replaced', jsonb_build_object('order_id', s.order_id), 'replaced', true);
    v_old := s.id;
  END IF;
  IF pl.max_active_count IS NOT NULL AND (SELECT count(*) FROM subscriptions WHERE plan_code = pl.code
       AND status IN ('active','suspended','defaulted')) >= pl.max_active_count THEN
    RETURN jsonb_build_object('success', false, 'error', 'sold_out');
  END IF;
  v_price := CASE WHEN p_billing = 'annual' THEN public._sub_annual_price(pl.monthly_price, v_disc) ELSE pl.monthly_price * 12 END;
  v_num := 'PP-' || to_char(public._sub_today(), 'YYYY') || '-' || lpad(nextval('subscription_number_seq')::text, 4, '0');
  INSERT INTO subscriptions (number, user_id, plan_code, plan_name, max_rental_days, pause_days, staffed_branches, max_future_bookings,
    monthly_price, annual_discount_pct, delivery_km_rate, delivery_base_fee, billing, pay_channel, price_period, status,
    consents, consent_at, language, source)
  VALUES (v_num, p_user, pl.code, pl.name, pl.max_rental_days, pl.pause_days, pl.staffed_branches, pl.max_future_bookings,
    pl.monthly_price, COALESCE(v_disc, 0), pl.delivery_km_rate, pl.delivery_base_fee, p_billing, p_pay_channel, v_price, 'pending',
    COALESCE(p_consents, '{}'::jsonb), now(), COALESCE(p_language, 'cs'), p_source)
  RETURNING id INTO v_id;
  PERFORM public._sub_event(v_id, 'created', jsonb_build_object('plan', pl.code, 'billing', p_billing, 'channel', p_pay_channel,
    'replaced', v_old), 'created', false);
  RETURN jsonb_build_object('success', true, 'subscription_id', v_id, 'number', v_num, 'plan_code', pl.code, 'plan_name', pl.name,
    'billing', p_billing, 'pay_channel', p_pay_channel, 'monthly_price', pl.monthly_price, 'price_period', v_price,
    'first_amount', CASE WHEN p_billing = 'annual' THEN v_price ELSE pl.monthly_price END, 'replaced_subscription_id', v_old);
END $$;

-- Řádek vratky (odstoupení řeší p10c). Opakované doručení téže platby (stejná objednávka / doklad, důvod, částka)
-- druhý řádek nezaloží. Nikdy nevyhazuje výjimku.
CREATE OR REPLACE FUNCTION public._sub_refund_row(p_sub uuid, p_reason text, p_amount numeric, p_method text,
  p_order uuid, p_invoice text, p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_m text := CASE WHEN p_method IN ('card','bank','crypto') THEN p_method ELSE 'bank' END;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN NULL; END IF;
  SELECT id INTO v_id FROM subscription_refunds
   WHERE subscription_id = p_sub AND reason = p_reason AND amount = p_amount
     AND ((p_order IS NOT NULL AND order_id = p_order) OR (p_invoice IS NOT NULL AND note LIKE 'inv:' || p_invoice || ' %')
          -- platba bez čísla dokladu (ruční volání): stejná vratka do 10 minut = opakované doručení
          OR (p_order IS NULL AND p_invoice IS NULL AND order_id IS NULL AND note = COALESCE(p_note, '')
              AND created_at > now() - interval '10 minutes' AND status = 'pending'))
   LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  INSERT INTO subscription_refunds (subscription_id, reason, amount, method, order_id, note)
  VALUES (p_sub, p_reason, p_amount, v_m, p_order, CASE WHEN p_invoice IS NOT NULL THEN 'inv:' || p_invoice || ' ' ELSE '' END || COALESCE(p_note, ''))
  RETURNING id INTO v_id;
  PERFORM public._sub_event(p_sub, 'late_payment_refund', jsonb_build_object('refund_id', v_id, 'amount', p_amount,
    'reason', p_reason, 'method', v_m, 'note', p_note, 'stripe_invoice_id', p_invoice, 'order_id', p_order), NULL, true);
  RETURN v_id;
EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO debug_log (source, action, status, error_message, request_data)
    VALUES ('_sub_refund_row', 'failed', 'error', SQLERRM, jsonb_build_object('sub', p_sub, 'amount', p_amount, 'reason', p_reason));
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NULL;
END $$;

-- Dřívější jméno (pozdní platba) — ponecháno pro volající z p10c
CREATE OR REPLACE FUNCTION public._sub_late_refund(p_sub uuid, p_amount numeric, p_method text, p_order uuid, p_note text)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public._sub_refund_row(p_sub, 'late_payment', p_amount, p_method, p_order, NULL, p_note)
$$;

-- Zápis platby (jedna platba = jeden řádek; neúspěšný pokus téhož dokladu Stripe se přepíše)
CREATE OR REPLACE FUNCTION public._sub_pay_row(p_sub uuid, p_period int, p_seq int, p_kind text, p_amount numeric, p_status text,
  p_method text, p_invoice text, p_pi text, p_order uuid, p_paid_at timestamptz, p_due date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  SELECT id INTO v_id FROM subscription_payments
   WHERE subscription_id = p_sub AND ((p_invoice IS NOT NULL AND stripe_invoice_id = p_invoice) OR (p_order IS NOT NULL AND order_id = p_order))
   LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE subscription_payments SET period_no = p_period, seq = p_seq, kind = p_kind, amount = p_amount, status = p_status,
           method = p_method, paid_at = p_paid_at, due_date = COALESCE(p_due, due_date),
           stripe_payment_intent_id = COALESCE(p_pi, stripe_payment_intent_id), updated_at = now() WHERE id = v_id;
  ELSE
    INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, due_date, paid_at, method,
      stripe_invoice_id, stripe_payment_intent_id, order_id)
    VALUES (p_sub, p_period, p_seq, p_kind, p_amount, p_status, p_due, p_paid_at, p_method, p_invoice, p_pi, p_order)
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $$;

-- Platba, kterou nejde přijmout: vratka + (s číslem dokladu / objednávky) řádek platby 'refunded' — opakované
-- doručení už nic nezaloží.
CREATE OR REPLACE FUNCTION public._sub_reject(s subscriptions, p_kind text, p_amount numeric, p_method text, p_invoice text,
  p_order uuid, p_paid_at timestamptz, p_error text, p_code text, p_reason text DEFAULT 'late_payment')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ref uuid;
BEGIN
  v_ref := public._sub_refund_row(s.id, p_reason, p_amount, p_method, p_order, p_invoice, p_error || COALESCE(':' || p_code, ''));
  IF p_invoice IS NOT NULL OR p_order IS NOT NULL THEN
    PERFORM public._sub_pay_row(s.id, s.period_no, NULL, CASE WHEN p_kind IN ('installment','annual','renewal','upgrade','accelerated','debt')
      THEN p_kind ELSE 'debt' END, p_amount, 'refunded', p_method, p_invoice, NULL, p_order, p_paid_at, NULL);
  END IF;
  RETURN jsonb_build_object('success', false, 'error', p_error, 'refund_id', v_ref)
         || CASE WHEN p_code IS NOT NULL THEN jsonb_build_object('code', p_code) ELSE '{}'::jsonb END;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_annual_price(numeric, numeric)','_sub_is_service()',
    '_sub_late_refund(uuid, numeric, text, uuid, text)','_sub_refund_row(uuid, text, numeric, text, uuid, text, text)',
    '_sub_pay_row(uuid, integer, integer, text, numeric, text, text, text, text, uuid, timestamptz, date)',
    '_sub_reject(subscriptions, text, numeric, text, text, uuid, timestamptz, text, text, text)',
    'subscription_create_pending(uuid, text, text, text, text, text, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
