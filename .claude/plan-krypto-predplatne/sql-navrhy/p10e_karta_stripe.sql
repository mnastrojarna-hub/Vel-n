-- =============================================================================
-- PŘEDPLATNÉ p10e: zásahy ve Stripe MIMO MotoGo24 (P13 F-edge FE1, FE2; A7 „nic nesmí uvíznout“). Volá jen
-- `webhook-receiver` (service role). Obě funkce jsou idempotentní — opakované doručení webhooku nic nezdvojí.
--  • subscription_card_lost        — Stripe předplatné zaniklo (zrušení ve Stripe, vyčerpané pokusy o stržení)
--  • subscription_payment_reversed — platba se vrátila: vratka provedená přímo ve Stripe / reklamace u banky
-- Potřebuje p10a–p10b (zámek, události, _sub_switch_unbind, _sub_recalc_overdue), p11a (_sub_codes_sync).
-- =============================================================================

-- Stripe předplatné zaniklo. Vazba karty se vynuluje, předplatné běží dál do konce zaplaceného období:
--  • karta běžícího období     → další splátky hlídá hodinová úloha z paid_until (upomínky, výzva k platbě /
--                                 k zadání nové karty); zákazník zaplatí převodem / kryptem / kartou nebo zadá kartu znovu
--  • karta zadaná pro DALŠÍ období (přechod na měsíční platbu) → stav jako před zadáním (původní Stripe předplatné
--                                 se vrátí a smí zase strhnout obnovení); bez karty zůstává další období roční
--  • dosavadní Stripe předplatné při zadané kartě pro další období → jen se zapomene
CREATE OR REPLACE FUNCTION public.subscription_card_lost(p_id uuid, p_stripe_subscription text, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; v_which text; v_prev text;
BEGIN
  IF NOT public._sub_is_service() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF COALESCE(p_stripe_subscription, '') = '' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status NOT IN ('active','suspended','defaulted') THEN
    RETURN jsonb_build_object('success', true, 'ignored', true, 'reason', 'not_running', 'status', s.status);
  END IF;
  IF s.prev_stripe_subscription_id = p_stripe_subscription THEN
    UPDATE subscriptions SET prev_stripe_subscription_id = NULL, updated_at = now() WHERE id = s.id;
    v_which := 'previous';
  ELSIF s.stripe_subscription_id IS DISTINCT FROM p_stripe_subscription THEN
    -- nedokončené / jiné zadání karty, opakované doručení → na řádku předplatného se nic nemění
    RETURN jsonb_build_object('success', true, 'ignored', true, 'reason', 'not_linked', 'status', s.status);
  ELSIF s.switch_bound_at IS NOT NULL THEN
    v_prev := s.prev_stripe_subscription_id;
    PERFORM public._sub_switch_unbind(s, 'card_lost');
    UPDATE subscriptions SET next_billing = CASE WHEN pay_channel = 'card' THEN next_billing END, renewal_stop_sent_at = NULL,
           updated_at = now() WHERE id = s.id;
    IF v_prev IS NOT NULL AND s.auto_renew THEN      -- původní Stripe předplatné mělo naplánovaný konec → smí zase strhnout obnovení
      PERFORM public._sub_event(s.id, 'renewal_unstop', jsonb_build_object('reason', 'card_lost', 'stripe_subscription_id', v_prev,
        'ends_at', s.ends_at), NULL, true);
    END IF;
    v_which := 'next_period';
  ELSE
    UPDATE subscriptions SET stripe_subscription_id = NULL, next_pay_channel = NULL, updated_at = now() WHERE id = s.id;
    v_which := 'current';
  END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  PERFORM public._sub_event(s.id, 'card_lost', jsonb_build_object('stripe_subscription_id', p_stripe_subscription, 'which', v_which,
    'reason', p_reason, 'billing', s.billing, 'paid_until', s.paid_until), 'card_lost:' || p_stripe_subscription, true);
  RETURN jsonb_build_object('success', true, 'which', v_which, 'status', s.status, 'billing', s.billing, 'paid_until', s.paid_until,
    'next_billing', COALESCE(s.next_billing, s.billing), 'next_pay_channel', s.next_pay_channel,
    'needs_card', s.billing = 'monthly' AND s.stripe_subscription_id IS NULL);
END $$;

-- Platba předplatného se vrátila mimo MotoGo24. p_kind: 'refund' (vratka přímo ve Stripe) | 'dispute' (reklamace
-- u banky); p_ref = id vratky / reklamace ve Stripe (klíč idempotence); p_stripe_invoice_id smí být NULL (jednorázová
-- platba kartou přes objednávku — platba se pak hledá podle částky). Co se stane (`action` v odpovědi):
--  • own_refund_settled  — byla to NAŠE čekající vratka kartou provedená ručně ve Stripe → uzavře se, jinak nic
--  • installment_unpaid  — splátka běžícího období je zase nezaplacená (paid_until zpět); po splatnosti → pozastaveno
--  • renewal_unpaid      — zaplacené DALŠÍ období je zase nezaplacené (běžící období se nemění; u reklamace se vypne obnovení)
--  • debt                — jiná platba běžícího předplatného → pohledávka ve výši vrácené částky + pozastaveno
--  • recorded            — předplatné už neběží / platba už byla vedená jako vrácená → jen záznam
-- Pozastavení tu není pozastavení obsluhou: doplacením (převod / krypto / karta) se předplatné samo zase rozběhne;
-- obsluha může pohledávku odepsat a předplatné obnovit / ukončit ve Velínu. E-mail zákazníkovi se neposílá
-- (obsluha dostává upozornění z edge a rozhodne).
CREATE OR REPLACE FUNCTION public.subscription_payment_reversed(p_id uuid, p_stripe_invoice_id text, p_kind text, p_amount numeric, p_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; p subscription_payments; f subscription_refunds; v_key text; v_amt numeric; v_full boolean := false;
  v_action text := 'recorded'; v_debt uuid; v_dispute boolean := p_kind = 'dispute'; v_suspended boolean := false;
  v_inv text := NULLIF(p_stripe_invoice_id, ''); v_ref text := COALESCE(NULLIF(p_ref, ''), NULLIF(p_stripe_invoice_id, ''));
BEGIN
  IF NOT public._sub_is_service() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('refund','dispute') OR v_ref IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  v_key := 'reversed:' || p_kind || ':' || v_ref;
  IF EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s.id AND dedupe_key = v_key) THEN
    RETURN jsonb_build_object('success', true, 'already', true, 'status', s.status);
  END IF;
  IF v_inv IS NOT NULL THEN
    SELECT * INTO p FROM subscription_payments WHERE subscription_id = s.id AND stripe_invoice_id = v_inv FOR UPDATE;
  END IF;
  IF p.id IS NULL AND COALESCE(p_amount, 0) > 0 THEN
    SELECT * INTO p FROM subscription_payments
     WHERE subscription_id = s.id AND status = 'paid' AND method = 'card' AND stripe_invoice_id IS NULL AND abs(amount - p_amount) <= 0.5
     ORDER BY paid_at DESC NULLS LAST LIMIT 1 FOR UPDATE;
  END IF;
  v_amt := COALESCE(NULLIF(p_amount, 0), p.amount, 0);
  IF NOT v_dispute AND v_amt > 0 THEN
    SELECT * INTO f FROM subscription_refunds
     WHERE subscription_id = s.id AND status IN ('pending','failed') AND method = 'card' AND abs(amount - v_amt) <= 0.5
     ORDER BY created_at LIMIT 1 FOR UPDATE;
  END IF;
  IF f.id IS NOT NULL THEN
    UPDATE subscription_refunds SET status = 'sent', sent_at = now(), note = concat_ws(' · ', NULLIF(note, ''), 'Stripe ' || v_ref) WHERE id = f.id;
    PERFORM public._sub_event(s.id, 'refund_sent', jsonb_build_object('refund_id', f.id, 'amount', f.amount, 'auto', true, 'external', true),
      'refund_sent:' || f.id, true);
    v_action := 'own_refund_settled';
  ELSE
    v_full := p.id IS NOT NULL AND p.status = 'paid' AND v_amt >= p.amount - 0.5;
    IF v_full THEN UPDATE subscription_payments SET status = 'refunded', updated_at = now() WHERE id = p.id; END IF;
    IF s.status IN ('active','suspended','defaulted') AND v_amt > 0 AND (p.id IS NULL OR p.status = 'paid') THEN
      IF v_full AND p.kind = 'renewal' AND p.period_no = s.period_no + 1 AND s.renewal_paid_at IS NOT NULL THEN
        UPDATE subscriptions SET renewal_paid_at = NULL, auto_renew = auto_renew AND NOT v_dispute, updated_at = now() WHERE id = s.id;
        v_action := 'renewal_unpaid';
      ELSIF v_full AND p.kind = 'installment' AND p.period_no = s.period_no AND s.billing = 'monthly' AND s.installments_paid > 0
            AND s.status IN ('active','suspended') THEN
        UPDATE subscriptions SET installments_paid = installments_paid - 1, updated_at = now() WHERE id = s.id;
        PERFORM public._sub_recalc_overdue(s.id);
        v_action := 'installment_unpaid';
      ELSE
        INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
        VALUES (s.id, 'installments', v_amt, public._sub_today() + 15,
                CASE WHEN v_dispute THEN 'Reklamovaná platba (Stripe ' ELSE 'Platba vrácená ve Stripe (' END || v_ref || ')')
        ON CONFLICT (subscription_id, kind) WHERE status = 'open'
        DO UPDATE SET amount = subscription_debts.amount + EXCLUDED.amount, note = concat_ws(' · ', subscription_debts.note, EXCLUDED.note)
        RETURNING id INTO v_debt;
        v_action := 'debt';
      END IF;
      SELECT * INTO s FROM subscriptions WHERE id = p_id;
      IF s.status = 'active' AND (v_action = 'debt' OR (v_action = 'installment_unpaid' AND s.overdue_since IS NOT NULL)) THEN
        UPDATE subscriptions SET status = 'suspended', suspended_at = now(), updated_at = now() WHERE id = s.id RETURNING * INTO s;
        v_suspended := true;
      END IF;
      PERFORM public._sub_codes_sync(s.id);
    END IF;
  END IF;
  PERFORM public._sub_event(s.id, 'payment_reversed', jsonb_build_object('kind', p_kind, 'amount', v_amt, 'ref', v_ref,
    'stripe_invoice_id', v_inv, 'payment_id', p.id, 'action', v_action, 'debt_id', v_debt, 'refund_id', f.id, 'suspended', v_suspended),
    v_key, false);
  RETURN jsonb_build_object('success', true, 'action', v_action, 'status', s.status, 'suspended', v_suspended, 'amount', v_amt,
    'payment_id', p.id, 'debt_id', v_debt, 'refund_id', f.id, 'paid_until', s.paid_until, 'overdue_since', s.overdue_since);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['subscription_card_lost(uuid, text, text)','subscription_payment_reversed(uuid, text, text, numeric, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
