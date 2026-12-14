-- =============================================================================
-- PŘEDPLATNÉ p10ab: další platby I — splátky uvnitř období, úhrada dluhu, zneplatnění dokladů Stripe po platbě mimo Stripe
-- (P2 §5, P11b 5.6, P13 A5, B5; nálezy R1-2, 9, 15, 16). Volá se jen se zámkem zákazníka a zamčeným řádkem předplatného.
-- Potřebuje p10a. Vstupní funkce plateb (obnovení, record_payment, neúspěšná platba, zaplacená objednávka) = p10ac.
-- =============================================================================

-- Placené do / nejstarší nezaplacená splátka (P11b 5.6). Pozastavení obsluhou platba NEzruší (R1-9); s otevřenou
-- pohledávkou (vrácená / reklamovaná platba — p10e) zůstává pozastavené, dokud se pohledávka nedoplatí.
CREATE OR REPLACE FUNCTION public._sub_recalc_overdue(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_ok boolean; v_free boolean;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND OR s.starts_at IS NULL THEN RETURN; END IF;
  v_free := NOT s.admin_suspended AND NOT EXISTS (SELECT 1 FROM subscription_debts d WHERE d.subscription_id = p_id AND d.status = 'open');
  IF s.billing = 'monthly' THEN
    s.paid_until := (s.starts_at + make_interval(months => s.installments_paid))::date - 1;
  END IF;
  v_ok := s.paid_until >= public._sub_today() OR s.paid_until >= s.ends_at;
  UPDATE subscriptions SET paid_until = s.paid_until,
    overdue_since = CASE WHEN v_ok THEN NULL ELSE s.paid_until + 1 END,
    status = CASE WHEN status = 'suspended' AND v_ok AND v_free THEN 'active' ELSE status END,
    suspended_at = CASE WHEN status = 'suspended' AND v_ok AND v_free THEN NULL ELSE suspended_at END,
    updated_at = now()
  WHERE id = p_id;
END $$;

-- Kartové předplatné zaplacené MIMO Stripe (QR / krypto / hotově): neúspěšné doklady Stripe tohoto předplatného
-- se označí 'void' a edge je zneplatní (událost stripe_void_invoice) — nic nezůstane otevřené, nic se nestrhne podruhé.
-- Kdyby Stripe takový doklad přesto strhl, platba se pozná jako duplicitní a vrátí (subscription_record_payment).
CREATE OR REPLACE FUNCTION public._sub_stripe_void(s subscriptions, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ids jsonb;
BEGIN
  IF s.pay_channel <> 'card' AND s.stripe_subscription_id IS NULL THEN RETURN; END IF;
  WITH v AS (UPDATE subscription_payments SET status = 'void', updated_at = now()
              WHERE subscription_id = s.id AND status = 'failed' AND stripe_invoice_id IS NOT NULL RETURNING stripe_invoice_id)
  SELECT COALESCE(jsonb_agg(stripe_invoice_id), '[]'::jsonb) INTO v_ids FROM v;
  PERFORM public._sub_event(s.id, 'stripe_void_invoice', jsonb_build_object('invoice_ids', v_ids, 'void_open', true,
    'stripe_subscription_id', s.stripe_subscription_id, 'reason', p_reason), NULL, true);
END $$;

-- Splátky uvnitř období (p_n kusů; doklad Stripe = vždy 1). Přijaté ve stavu „zesplatněno“ snižují zesplatněný dluh.
CREATE OR REPLACE FUNCTION public._sub_pay_installments(s subscriptions, p_n int, p_amount numeric, p_method text, p_invoice text,
  p_order uuid, p_paid_at timestamptz, p_pi text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int := LEAST(GREATEST(COALESCE(p_n, 1), 1), 12 - s.installments_paid); v_use numeric; v_over numeric := 0; v_ref uuid;
  d subscription_debts; v_revived boolean := false;
BEGIN
  IF n < 1 THEN RETURN public._sub_reject(s, 'installment', p_amount, p_method, p_invoice, p_order, p_paid_at, 'nothing_to_pay', NULL, 'duplicate'); END IF;
  v_use := CASE WHEN p_invoice IS NULL THEN LEAST(p_amount, n * s.monthly_price) ELSE p_amount END;
  IF p_invoice IS NULL AND p_amount < n * s.monthly_price - 0.5 THEN       -- částka nestačí na n splátek → jen celé splátky
    n := floor((p_amount + 0.5) / s.monthly_price)::int;
    IF n < 1 THEN RETURN public._sub_reject(s, 'installment', p_amount, p_method, p_invoice, p_order, p_paid_at, 'amount_too_low', NULL, 'overpayment'); END IF;
    v_use := n * s.monthly_price;
  END IF;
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
  PERFORM public._sub_recalc_overdue(s.id);
  SELECT * INTO s FROM subscriptions WHERE id = s.id;
  PERFORM public._sub_codes_sync(s.id);
  PERFORM public._sub_event(s.id, 'payment_installment', jsonb_build_object('amount', v_use, 'installments', n, 'paid_until', s.paid_until,
    'status', s.status, 'method', p_method, 'refund_id', v_ref), 'pay:' || COALESCE(p_invoice, p_order::text, gen_random_uuid()::text),
    NOT v_revived);       -- F-edge FE4: při obnově jde zákazníkovi JEDEN e-mail (revived), ne dva
  IF v_revived THEN
    PERFORM public._sub_event(s.id, 'revived', jsonb_build_object('mode', 'continued', 'period_no', s.period_no, 'ends_at', s.ends_at,
      'amount', v_use, 'new_period', false, 'order_id', p_order), 'revived:' || s.period_no || ':cont', true);
  END IF;
  RETURN jsonb_build_object('success', true, 'status', s.status, 'paid_until', s.paid_until, 'overdue_since', s.overdue_since,
    'installments', n, 'revived', v_revived, 'refund_id', v_ref);
END $$;

-- Úhrada dluhu (R1-2: nezávisle na stavu předplatného; R1-15: podle částky — částečná úhrada dluh sníží, přeplatek
-- jde do vratky). Úhrada starého dluhu NIKDY nezakládá nové období: běží-li původní období, předplatné v něm
-- pokračuje (revived), jinak se jen uzavře dluh.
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
                                  floor((p_amount + 0.5) / s.monthly_price)::int));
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

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_recalc_overdue(uuid)','_sub_stripe_void(subscriptions, text)',
    '_sub_pay_installments(subscriptions, integer, numeric, text, text, uuid, timestamptz, text)',
    '_sub_pay_debt(subscriptions, text, numeric, text, text, uuid, timestamptz, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
