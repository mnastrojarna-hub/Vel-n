-- =============================================================================
-- PŘEDPLATNÉ p10ac: další platby II — zaplacené obnovení, vstupní bod všech dalších plateb, neúspěšná platba,
-- zaplacená objednávka (P2 §5, P11b 5.2, P13 A2, B5, C2, C4, E2; nálezy R1-5, 15, 16). Vše idempotentní podle čísla
-- dokladu Stripe / objednávky, pod zámkem zákazníka. Potřebuje p10a, p10aa, p10ab; přetočení období p11b.
-- =============================================================================

-- Zaplacené obnovení (karta, objednávka převodem / kryptem, první splátka po přechodu na měsíční platbu).
-- Skončilo-li už období, přetočí se hned; skončilo-li celé předplatné, obnoví se (P13 C2). Odmítnutí = vratka.
CREATE OR REPLACE FUNCTION public._sub_renewal_paid(s subscriptions, p_amount numeric, p_method text,
  p_invoice text, p_order uuid, p_paid_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_err text; v_rolled boolean := false; v_offline boolean;
BEGIN
  IF s.status IN ('ended','cancelled') OR (s.status = 'defaulted' AND s.ends_at < public._sub_today()) THEN
    -- R1-16: dluh z ukončeného předplatného má přednost — platba ho uhradí (přeplatek do vratky), nové období nezakládá
    IF EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s.id AND status = 'open') THEN
      RETURN public._sub_pay_debt(s, 'debt', p_amount, p_method, p_invoice, p_order, p_paid_at, NULL);
    END IF;
    RETURN public._sub_revive(s, 'renewal', p_amount, p_method, p_invoice, p_order, p_paid_at, NULL);
  END IF;
  IF s.renewal_paid_at IS NOT NULL THEN
    RETURN public._sub_reject(s, 'renewal', p_amount, p_method, p_invoice, p_order, p_paid_at, 'renewal_already_paid', NULL, 'duplicate');
  END IF;
  IF s.status <> 'active' OR s.overdue_since IS NOT NULL
     OR EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s.id AND status = 'open') THEN v_err := 'sub_payment_overdue';
  ELSIF NOT s.auto_renew THEN v_err := 'auto_renew_off';          -- R1-15: zákazník obnovení vypnul (doklad Stripe prošel omylem)
  ELSIF NOT public._sub_sales_active(s.user_id) THEN v_err := 'sales_closed';
  END IF;
  IF v_err IS NOT NULL THEN
    RETURN public._sub_reject(s, 'renewal', p_amount, p_method, p_invoice, p_order, p_paid_at, v_err, NULL);
  END IF;
  v_offline := p_invoice IS NULL AND (s.pay_channel = 'card' OR s.next_pay_channel = 'card');
  UPDATE subscriptions SET renewal_paid_at = p_paid_at, renewal_failed_at = NULL, updated_at = now() WHERE id = s.id;
  PERFORM public._sub_pay_row(s.id, s.period_no + 1, 1, 'renewal', p_amount, 'paid', p_method, p_invoice, NULL, p_order, p_paid_at, s.ends_at + 1);
  -- druhá cesta téhož obnovení se zavře (čekající objednávka převodem / kryptem); zamčené řádky se přeskočí
  UPDATE shop_orders SET status = 'cancelled', cancelled_at = now()
   WHERE id IN (SELECT id FROM shop_orders WHERE subscription_id = s.id AND subscription_purpose = 'renewal'
                 AND payment_status = 'pending' AND status NOT IN ('cancelled','refunded') AND id IS DISTINCT FROM p_order
                 FOR UPDATE SKIP LOCKED);
  IF s.renewal_stop_sent_at IS NOT NULL THEN       -- Stripe dostal pokyn skončit → vzít zpět (R1-6)
    UPDATE subscriptions SET renewal_stop_sent_at = NULL WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'renewal_unstop', jsonb_build_object('reason', 'renewal_paid'), NULL, true);
  END IF;
  PERFORM public._sub_event(s.id, 'renewal_paid', jsonb_build_object('amount', p_amount, 'next_start', s.ends_at + 1,
    'method', p_method, 'offline', v_offline, 'stripe_subscription_id', s.stripe_subscription_id), 'renewal_paid:' || (s.period_no + 1), true);
  IF s.ends_at < public._sub_today() THEN
    PERFORM public._sub_rollover(s.id);
    v_rolled := true;
  END IF;
  PERFORM public._sub_codes_sync(s.id);
  RETURN jsonb_build_object('success', true, 'renewal_paid', true, 'next_start', s.ends_at + 1, 'rolled_over', v_rolled, 'revived', false);
END $$;

-- Další platba (splátka uvnitř období, obnovení, úhrada dluhu). Idempotentní podle stripe_invoice_id / order_id.
-- Vrací navíc `revived` (P13 E2); odmítnutí pozdní platby `{success:false, error:'sub_not_revived', code, refund_id}`.
CREATE OR REPLACE FUNCTION public.subscription_record_payment(p_id uuid, p_kind text, p_amount numeric, p_method text,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL, p_paid_at timestamptz DEFAULT now(),
  p_stripe_payment_intent_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; p subscription_payments; v_ref uuid; v_n int; v_at timestamptz := COALESCE(p_paid_at, now());
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_kind NOT IN ('installment','renewal','debt','accelerated','annual') OR COALESCE(p_amount, 0) <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  SELECT * INTO p FROM subscription_payments WHERE subscription_id = s.id
     AND ((p_stripe_invoice_id IS NOT NULL AND stripe_invoice_id = p_stripe_invoice_id) OR (p_order_id IS NOT NULL AND order_id = p_order_id))
   LIMIT 1;
  IF FOUND AND p.status = 'paid' THEN RETURN jsonb_build_object('success', true, 'already', true, 'status', s.status, 'revived', false); END IF;
  IF FOUND AND p.status = 'refunded' THEN
    RETURN jsonb_build_object('success', false, 'already', true, 'error', 'already_rejected', 'refund_id',
      (SELECT id FROM subscription_refunds WHERE subscription_id = s.id AND (order_id = p_order_id OR note LIKE 'inv:' || p_stripe_invoice_id || ' %')
        ORDER BY created_at DESC LIMIT 1));
  END IF;
  IF FOUND AND p.status = 'void' THEN      -- doklad nahrazený platbou mimo Stripe, a přesto stržený → duplicita, celé zpět
    v_ref := public._sub_refund_row(s.id, 'duplicate', p_amount, p_method, p_order_id, p_stripe_invoice_id, 'superseded_invoice');
    UPDATE subscription_payments SET status = 'refunded', amount = p_amount, paid_at = v_at, updated_at = now() WHERE id = p.id;
    RETURN jsonb_build_object('success', false, 'error', 'duplicate', 'refund_id', v_ref);
  END IF;
  IF s.status = 'pending' OR p_kind = 'annual' THEN
    RETURN public.subscription_activate(p_id, p_method, p_amount, p_stripe_invoice_id, p_order_id, NULL, v_at);
  END IF;
  IF p_kind IN ('debt','accelerated') THEN
    RETURN public._sub_pay_debt(s, p_kind, p_amount, p_method, p_stripe_invoice_id, p_order_id, v_at, p_stripe_payment_intent_id);
  END IF;
  IF p_kind = 'renewal' THEN
    RETURN public._sub_renewal_paid(s, p_amount, p_method, p_stripe_invoice_id, p_order_id, v_at);
  END IF;
  -- splátka
  IF s.status IN ('ended','cancelled') THEN
    IF EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s.id AND status = 'open') THEN
      RETURN public._sub_pay_debt(s, 'debt', p_amount, p_method, p_stripe_invoice_id, p_order_id, v_at, p_stripe_payment_intent_id);
    END IF;
    RETURN public._sub_revive(s, 'installment', p_amount, p_method, p_stripe_invoice_id, p_order_id, v_at, p_stripe_payment_intent_id);
  END IF;
  IF s.billing = 'annual' OR s.installments_paid >= 12 THEN     -- zaplacené období → první platba dalšího (E1: přechod na měsíční)
    RETURN public._sub_renewal_paid(s, p_amount, p_method, p_stripe_invoice_id, p_order_id, v_at);
  END IF;
  v_n := CASE WHEN p_stripe_invoice_id IS NOT NULL THEN 1
              ELSE GREATEST(1, COALESCE((SELECT (subscription_meta->>'installments')::int FROM shop_orders WHERE id = p_order_id), 1)) END;
  RETURN public._sub_pay_installments(s, v_n, p_amount, p_method, p_stripe_invoice_id, p_order_id, v_at, p_stripe_payment_intent_id);
END $$;

-- Veřejné pojmenování pro edge (obnovení zaplacené mimo trigger objednávky)
CREATE OR REPLACE FUNCTION public.subscription_renew(p_id uuid, p_amount numeric, p_method text,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL, p_paid_at timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.subscription_record_payment(p_id, 'renewal', p_amount, p_method, p_stripe_invoice_id, p_order_id, p_paid_at, NULL)
$$;

-- Neúspěšná platba: první platba dalšího období → jen renewal_failed_at (konec bez dluhu); splátka uvnitř → overdue_since.
-- R1-5: zpráva o neúspěchu doručená AŽ PO zaplacení téhož dokladu (nebo po zaplaceném obnovení) nic nemění.
CREATE OR REPLACE FUNCTION public.subscription_payment_failed(p_id uuid, p_kind text, p_amount numeric,
  p_stripe_invoice_id text DEFAULT NULL, p_due_date date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_renewal boolean;
BEGIN
  IF NOT (public._sub_is_service() OR public.is_admin()) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF p_stripe_invoice_id IS NOT NULL AND EXISTS (SELECT 1 FROM subscription_payments WHERE subscription_id = s.id
       AND stripe_invoice_id = p_stripe_invoice_id AND status IN ('paid','void','refunded')) THEN
    RETURN jsonb_build_object('success', true, 'ignored', true, 'reason', 'already_settled');
  END IF;
  v_renewal := p_kind = 'renewal' OR (p_due_date IS NOT NULL AND p_due_date > s.ends_at)
               OR (s.status = 'active' AND (s.billing = 'annual' OR s.installments_paid >= 12));
  IF v_renewal THEN
    IF s.renewal_paid_at IS NOT NULL OR s.status NOT IN ('active','suspended') THEN
      RETURN jsonb_build_object('success', true, 'ignored', true, 'reason', 'renewal_settled');
    END IF;
    UPDATE subscriptions SET renewal_failed_at = now(), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'renewal_failed', jsonb_build_object('amount', p_amount),
      'renewal_failed:' || s.period_no || ':' || public._sub_today(), true);
    RETURN jsonb_build_object('success', true, 'renewal_failed', true);
  END IF;
  IF s.status NOT IN ('active','suspended','defaulted') THEN RETURN jsonb_build_object('success', true, 'ignored', true); END IF;
  IF p_stripe_invoice_id IS NULL OR NOT EXISTS (SELECT 1 FROM subscription_payments WHERE stripe_invoice_id = p_stripe_invoice_id) THEN
    INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, due_date, method, stripe_invoice_id)
    VALUES (s.id, s.period_no, s.installments_paid + 1, 'installment', p_amount, 'failed', COALESCE(p_due_date, s.paid_until + 1), 'card', p_stripe_invoice_id)
    ON CONFLICT (stripe_invoice_id) DO NOTHING;
  END IF;
  UPDATE subscriptions SET overdue_since = COALESCE(overdue_since, LEAST(COALESCE(p_due_date, paid_until + 1), paid_until + 1)), updated_at = now()
   WHERE id = s.id;
  PERFORM public._sub_event(s.id, 'payment_failed', jsonb_build_object('amount', p_amount, 'due_date', COALESCE(p_due_date, s.paid_until + 1)),
    'payment_failed:' || COALESCE(p_stripe_invoice_id, public._sub_today()::text), true);
  RETURN jsonb_build_object('success', true, 'overdue_since', COALESCE(s.overdue_since, COALESCE(p_due_date, s.paid_until + 1)));
END $$;

-- Zaplacená objednávka předplatného → aktivace / obnovení / vyšší tarif / dluh. Výsledek se uloží k objednávce
-- (subscription_meta.applied / result) — co se nezapsalo (chyba), zkusí znovu hodinová úloha; nic se neztratí.
CREATE OR REPLACE FUNCTION public._sub_order_apply(p_order_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o shop_orders; v jsonb; v_method text; v_at timestamptz;
BEGIN
  SELECT * INTO o FROM shop_orders WHERE id = p_order_id;
  IF NOT FOUND OR o.subscription_id IS NULL OR o.payment_status <> 'paid' THEN RETURN NULL; END IF;
  IF COALESCE(o.subscription_meta, '{}'::jsonb) ? 'applied' THEN RETURN o.subscription_meta->'result'; END IF;
  v_method := CASE WHEN o.payment_method IN ('card','bank','crypto','cash') THEN o.payment_method
                   WHEN o.payment_method ILIKE '%crypto%' THEN 'crypto' WHEN o.payment_method ILIKE '%card%' OR o.payment_method = 'stripe' THEN 'card'
                   ELSE 'bank' END;
  v_at := now();
  PERFORM set_config('motogo.sub_internal', '1', true);
  v := CASE o.subscription_purpose
    WHEN 'annual' THEN public.subscription_activate(o.subscription_id, v_method, o.total, NULL, o.id, NULL, v_at)
    WHEN 'renewal' THEN public.subscription_record_payment(o.subscription_id, 'renewal', o.total, v_method, NULL, o.id, v_at, NULL)
    WHEN 'upgrade' THEN public.subscription_apply_upgrade(o.subscription_id, o.subscription_meta->>'plan', o.total, v_method, NULL, o.id)
    WHEN 'accelerated' THEN public.subscription_record_payment(o.subscription_id, 'accelerated', o.total, v_method, NULL, o.id, v_at, NULL)
    WHEN 'installments' THEN public.subscription_record_payment(o.subscription_id,
           CASE WHEN EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = o.subscription_id AND status = 'open')
                THEN 'debt' ELSE 'installment' END, o.total, v_method, NULL, o.id, v_at, NULL)
  END;
  PERFORM set_config('motogo.sub_internal', '', true);
  UPDATE shop_orders SET subscription_meta = COALESCE(subscription_meta, '{}'::jsonb) || jsonb_build_object(
           'applied', COALESCE((v->>'success')::boolean, false), 'applied_at', now(), 'result', v) WHERE id = o.id;
  RETURN v;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_renewal_paid(subscriptions, numeric, text, text, uuid, timestamptz)',
    'subscription_record_payment(uuid, text, numeric, text, text, uuid, timestamptz, text)',
    'subscription_renew(uuid, numeric, text, text, uuid, timestamptz)',
    'subscription_payment_failed(uuid, text, numeric, text, date)','_sub_order_apply(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
