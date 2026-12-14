-- =============================================================================
-- PŘEDPLATNÉ p10a: založení, aktivace, platby, obnovení (P2 §5, P2b, P11b 4.6, 5.1–5.3, 5.6, 8.3).
-- Volá jen služba (edge: subscription-checkout, webhook-receiver, fio-sync / krypto přes trigger p11a).
-- =============================================================================

CREATE OR REPLACE FUNCTION public._sub_annual_price(p_monthly numeric, p_disc numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT round(p_monthly * 12 * (1 - COALESCE(p_disc, 0) / 100.0)) $$;

CREATE OR REPLACE FUNCTION public._sub_is_service()
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(public._sub_jwt_role(), 'none') = 'service_role' OR public._sub_jwt_role() IS NULL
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

-- Vratka platby, která přišla k předplatnému, jež ji už nemůže přijmout (P11b 4.6) — nikdy nevyhazuje výjimku
CREATE OR REPLACE FUNCTION public._sub_late_refund(p_sub uuid, p_amount numeric, p_method text, p_order uuid, p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN RETURN NULL; END IF;
  INSERT INTO subscription_refunds (subscription_id, reason, amount, method, order_id, note)
  VALUES (p_sub, 'late_payment', p_amount, CASE WHEN p_method IN ('card','bank','crypto') THEN p_method ELSE 'bank' END, p_order, p_note)
  RETURNING id INTO v_id;
  PERFORM public._sub_event(p_sub, 'late_payment_refund', jsonb_build_object('refund_id', v_id, 'amount', p_amount), NULL, true);
  RETURN v_id;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO debug_log (source, action, status, error_message, request_data)
  VALUES ('_sub_late_refund', 'failed', 'error', SQLERRM, jsonb_build_object('sub', p_sub, 'amount', p_amount));
  RETURN NULL;
END $$;

-- Aktivace první platbou. contract_at = připsání platby; usable_from bez souhlasu = den po konci 14denní lhůty (P11b 5.1).
CREATE OR REPLACE FUNCTION public.subscription_activate(p_id uuid, p_method text, p_amount numeric,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL, p_stripe_subscription_id text DEFAULT NULL,
  p_paid_at timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_day date; v_start date; v_early boolean; v_ref uuid;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM subscription_payments WHERE subscription_id = s.id AND status = 'paid'
              AND (stripe_invoice_id = p_stripe_invoice_id OR order_id = p_order_id)) THEN
    RETURN jsonb_build_object('success', true, 'already', true, 'status', s.status);
  END IF;
  IF s.status <> 'pending' THEN       -- zaniklý pending / jiný stav → automatická vratka
    v_ref := public._sub_late_refund(s.id, p_amount, p_method, p_order_id, 'activation_after_' || s.status);
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'refund_id', v_ref);
  END IF;
  v_day := (p_paid_at AT TIME ZONE 'Europe/Prague')::date;
  v_start := GREATEST(v_day, public._sub_today());
  v_early := COALESCE((s.consents->>'early_start')::boolean, false);
  UPDATE subscriptions SET status = 'active', period_no = 1, starts_at = v_start,
    ends_at = (v_start + make_interval(months => COALESCE((public._sub_cfg()->>'period_months')::int, 12)))::date - 1,
    paid_until = CASE WHEN billing = 'annual' THEN (v_start + interval '12 months')::date - 1 ELSE (v_start + interval '1 month')::date - 1 END,
    installments_paid = CASE WHEN billing = 'monthly' THEN 1 ELSE 0 END,
    contract_at = p_paid_at, early_start_at = CASE WHEN v_early THEN now() END,
    usable_from = CASE WHEN v_early THEN v_start ELSE v_day + COALESCE((public._sub_cfg()->>'withdrawal_days')::int, 14) + 1 END,
    valid_from = CASE WHEN v_early THEN v_start ELSE v_day + COALESCE((public._sub_cfg()->>'withdrawal_days')::int, 14) + 1 END,
    stripe_subscription_id = COALESCE(p_stripe_subscription_id, stripe_subscription_id), payment_method = p_method,
    order_id = COALESCE(p_order_id, order_id), activated_at = now(), updated_at = now()
  WHERE id = s.id RETURNING * INTO s;
  INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, due_date, paid_at, method, stripe_invoice_id, order_id)
  VALUES (s.id, 1, 1, CASE WHEN s.billing = 'annual' THEN 'annual' ELSE 'installment' END, p_amount, 'paid', v_start, p_paid_at,
          p_method, p_stripe_invoice_id, p_order_id);
  PERFORM public._sub_event(s.id, 'activated', jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at,
    'usable_from', s.usable_from, 'amount', p_amount, 'method', p_method), 'activated', true);
  RETURN jsonb_build_object('success', true, 'status', 'active', 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'usable_from', s.usable_from);
END $$;

-- Placené do / nejstarší nezaplacená splátka (P11b 5.6)
CREATE OR REPLACE FUNCTION public._sub_recalc_overdue(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF s.billing = 'monthly' THEN
    s.paid_until := (s.starts_at + make_interval(months => s.installments_paid))::date - 1;
  END IF;
  UPDATE subscriptions SET paid_until = s.paid_until,
    overdue_since = CASE WHEN s.paid_until >= public._sub_today() OR s.paid_until >= s.ends_at THEN NULL ELSE s.paid_until + 1 END,
    status = CASE WHEN status = 'suspended' AND (s.paid_until >= public._sub_today() OR s.paid_until >= s.ends_at) THEN 'active' ELSE status END,
    suspended_at = CASE WHEN status = 'suspended' AND (s.paid_until >= public._sub_today() OR s.paid_until >= s.ends_at) THEN NULL ELSE suspended_at END,
    updated_at = now()
  WHERE id = p_id;
END $$;

-- Další platba (splátka uvnitř období, obnovení, úhrada dluhu). Idempotentní podle stripe_invoice_id / order_id.
CREATE OR REPLACE FUNCTION public.subscription_record_payment(p_id uuid, p_kind text, p_amount numeric, p_method text,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL, p_paid_at timestamptz DEFAULT now(),
  p_stripe_payment_intent_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_ref uuid; v_r jsonb;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF s.status = 'pending' THEN
    RETURN public.subscription_activate(p_id, p_method, p_amount, p_stripe_invoice_id, p_order_id, NULL, p_paid_at);
  END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM subscription_payments WHERE subscription_id = s.id AND status = 'paid'
              AND (stripe_invoice_id = p_stripe_invoice_id OR order_id = p_order_id)) THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF p_kind = 'renewal' THEN RETURN public._sub_renewal_paid(s, p_amount, p_method, p_stripe_invoice_id, p_order_id, p_paid_at); END IF;
  IF s.status NOT IN ('active','suspended','defaulted') THEN
    v_ref := public._sub_late_refund(s.id, p_amount, p_method, p_order_id, p_kind || '_after_' || s.status);
    RETURN jsonb_build_object('success', false, 'error', 'not_active', 'refund_id', v_ref);
  END IF;
  IF p_kind = 'installment' THEN
    UPDATE subscriptions SET installments_paid = LEAST(12, installments_paid + 1) WHERE id = s.id;
    UPDATE subscription_payments SET status = 'void', updated_at = now()     -- dřívější neúspěšný pokus téže faktury
     WHERE subscription_id = s.id AND status = 'failed' AND stripe_invoice_id = p_stripe_invoice_id;
  ELSIF p_kind IN ('debt','accelerated') THEN
    UPDATE subscription_debts SET status = 'paid', paid_at = p_paid_at, order_id = COALESCE(p_order_id, order_id)
     WHERE subscription_id = s.id AND status = 'open';
    UPDATE subscriptions SET installments_paid = 12, paid_until = ends_at WHERE id = s.id;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, paid_at, method,
    stripe_invoice_id, stripe_payment_intent_id, order_id)
  VALUES (s.id, s.period_no, CASE WHEN p_kind = 'installment' THEN s.installments_paid + 1 END, p_kind, p_amount, 'paid', p_paid_at,
    p_method, p_stripe_invoice_id, p_stripe_payment_intent_id, p_order_id)
  ON CONFLICT (stripe_invoice_id) DO UPDATE SET status = 'paid', paid_at = EXCLUDED.paid_at, amount = EXCLUDED.amount;
  PERFORM public._sub_recalc_overdue(s.id);
  IF p_kind IN ('debt','accelerated') THEN
    UPDATE subscriptions SET status = 'active', overdue_since = NULL, suspended_at = NULL WHERE id = s.id AND status = 'defaulted';
  END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  PERFORM public._sub_event(s.id, 'payment_' || p_kind, jsonb_build_object('amount', p_amount, 'paid_until', s.paid_until,
    'status', s.status), COALESCE('pay:' || COALESCE(p_stripe_invoice_id, p_order_id::text), NULL), true);
  RETURN jsonb_build_object('success', true, 'status', s.status, 'paid_until', s.paid_until, 'overdue_since', s.overdue_since);
END $$;

-- Zaplacené obnovení (karta 3 dny předem / objednávka převodem či kryptem). Období přetočí subscription_tick po ends_at.
CREATE OR REPLACE FUNCTION public._sub_renewal_paid(s subscriptions, p_amount numeric, p_method text,
  p_invoice text, p_order uuid, p_paid_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ref uuid; v_err text;
BEGIN
  IF s.renewal_paid_at IS NOT NULL THEN v_err := 'renewal_already_paid';
  ELSIF s.status NOT IN ('active') OR s.ends_at < public._sub_today() THEN v_err := 'not_active';
  ELSIF s.overdue_since IS NOT NULL OR EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s.id AND status = 'open') THEN v_err := 'sub_payment_overdue';
  ELSIF NOT public._sub_sales_active(s.user_id) THEN v_err := 'sales_closed';
  END IF;
  IF v_err IS NOT NULL THEN
    v_ref := public._sub_late_refund(s.id, p_amount, p_method, p_order, 'renewal_' || v_err);
    RETURN jsonb_build_object('success', false, 'error', v_err, 'refund_id', v_ref);
  END IF;
  UPDATE subscriptions SET renewal_paid_at = p_paid_at, renewal_failed_at = NULL, updated_at = now() WHERE id = s.id;
  INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, due_date, paid_at, method, stripe_invoice_id, order_id)
  VALUES (s.id, s.period_no + 1, 1, 'renewal', p_amount, 'paid', s.ends_at + 1, p_paid_at, p_method, p_invoice, p_order)
  ON CONFLICT (stripe_invoice_id) DO UPDATE SET status = 'paid', paid_at = EXCLUDED.paid_at, amount = EXCLUDED.amount;
  PERFORM public._sub_event(s.id, 'renewal_paid', jsonb_build_object('amount', p_amount, 'next_start', s.ends_at + 1),
    'renewal_paid:' || (s.period_no + 1), true);
  RETURN jsonb_build_object('success', true, 'renewal_paid', true, 'next_start', s.ends_at + 1);
END $$;

-- Veřejné pojmenování pro edge (obnovení zaplacené mimo trigger objednávky)
CREATE OR REPLACE FUNCTION public.subscription_renew(p_id uuid, p_amount numeric, p_method text,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL, p_paid_at timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.subscription_record_payment(p_id, 'renewal', p_amount, p_method, p_stripe_invoice_id, p_order_id, p_paid_at, NULL)
$$;

-- Neúspěšná platba: první platba dalšího období → jen renewal_failed_at (konec bez dluhu); splátka uvnitř → overdue_since
CREATE OR REPLACE FUNCTION public.subscription_payment_failed(p_id uuid, p_kind text, p_amount numeric,
  p_stripe_invoice_id text DEFAULT NULL, p_due_date date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF p_kind = 'renewal' OR (p_due_date IS NOT NULL AND p_due_date > s.ends_at) THEN
    UPDATE subscriptions SET renewal_failed_at = now(), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'renewal_failed', jsonb_build_object('amount', p_amount),
      'renewal_failed:' || s.period_no || ':' || public._sub_today(), true);
    RETURN jsonb_build_object('success', true, 'renewal_failed', true);
  END IF;
  IF s.status NOT IN ('active','suspended','defaulted') THEN RETURN jsonb_build_object('success', true, 'ignored', true); END IF;
  INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, due_date, method, stripe_invoice_id)
  VALUES (s.id, s.period_no, s.installments_paid + 1, 'installment', p_amount, 'failed', COALESCE(p_due_date, s.paid_until + 1), 'card', p_stripe_invoice_id)
  ON CONFLICT (stripe_invoice_id) DO NOTHING;
  UPDATE subscriptions SET overdue_since = COALESCE(overdue_since, LEAST(COALESCE(p_due_date, paid_until + 1), paid_until + 1)), updated_at = now()
   WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'payment_failed', jsonb_build_object('amount', p_amount, 'due_date', COALESCE(p_due_date, s.paid_until + 1)),
    'payment_failed:' || COALESCE(p_stripe_invoice_id, public._sub_today()::text), true);
  RETURN jsonb_build_object('success', true, 'overdue_since', COALESCE(s.overdue_since, COALESCE(p_due_date, s.paid_until + 1)));
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_annual_price(numeric, numeric)','_sub_is_service()','_sub_late_refund(uuid, numeric, text, uuid, text)',
    '_sub_recalc_overdue(uuid)','_sub_renewal_paid(subscriptions, numeric, text, text, uuid, timestamptz)',
    'subscription_create_pending(uuid, text, text, text, text, text, jsonb)',
    'subscription_activate(uuid, text, numeric, text, uuid, text, timestamptz)',
    'subscription_record_payment(uuid, text, numeric, text, text, uuid, timestamptz, text)',
    'subscription_renew(uuid, numeric, text, text, uuid, timestamptz)',
    'subscription_payment_failed(uuid, text, numeric, text, date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
