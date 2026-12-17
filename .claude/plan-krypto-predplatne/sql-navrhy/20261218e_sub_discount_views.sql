-- =============================================================================
-- PŘEDPLATNÉ — slevové kódy a dárkové poukazy při koupi (5/5): odstoupení, vyšší tarif, přehled a nabídka
-- (schváleno majitelem 2026-12-17). Potřebuje 20261218a–d. Předefinované funkce vychází z POSLEDNÍCH definic:
-- _sub_upgrade_calc, subscription_apply_upgrade, _sub_withdraw_calc, subscription_withdraw (a24),
-- get_my_subscription (b7b), get_subscription_offer (20261217a).
--  • Odstoupení: poměrná část se počítá z ceny PO SLEVĚ (roční = ze zaplacené částky jako dosud, měsíční = z ceny
--    období po slevě). Odstoupení bez čerpání vrátí i dárkový poukaz (znovu platný, jako storno rezervace).
--  • Vyšší tarif: doplatek z běžných cen (beze změny); zbývající sleva na dalších splátkách přechodem ZANIKÁ
--    (nabídka vrací discount_lost, aby to klient zákazníkovi řekl předem).
--  • Moje předplatné: klíč `discount` (kódy, sleva, rozpis splátek), `first_due`, `next_installment_amount`.
--  • Nabídka: `discount_codes: true` = klienti smí ukázat pole pro kód; `cancel_pending: true` = umí zrušení koupě.
--  • Moje předplatné: `can_cancel_pending` = nezaplacenou koupi lze teď zrušit (20261218d).
-- Idempotentní, bez BEGIN/COMMIT.
-- =============================================================================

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
    'via', CASE WHEN v_order THEN 'order' ELSE 'stripe' END, 'exact', v_order, 'renewal_paid', s.renewal_paid_at IS NOT NULL,
    'discount_lost', public._sub_discount_left(s)) || a;      -- zbývající sleva z kódu přechodem zaniká
END $$;

CREATE OR REPLACE FUNCTION public.subscription_apply_upgrade(p_id uuid, p_plan text, p_amount numeric, p_method text,
  p_stripe_invoice_id text DEFAULT NULL, p_order_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; pl subscription_plans; p subscription_payments; a jsonb; v_next numeric := 0; v_np numeric; v_lost numeric := 0;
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
  -- sleva z kódu se na vyšší tarif nepřenáší: zbývající splátky jdou za běžnou cenu nového tarifu
  v_lost := public._sub_discount_left(s);
  IF v_lost > 0 THEN
    UPDATE subscriptions SET discount_total = GREATEST(discount_total - v_lost, 0),
      discount_schedule = (SELECT jsonb_agg(CASE WHEN (e->>'seq')::int > s.installments_paid
          THEN e || jsonb_build_object('list', pl.monthly_price, 'discount', 0, 'rounding', 0, 'amount', pl.monthly_price, 'ended', true) ELSE e END
          ORDER BY (e->>'seq')::int) FROM jsonb_array_elements(discount_schedule) e)
     WHERE id = s.id;
  END IF;
  PERFORM public._sub_pay_row(s.id, s.period_no, NULL, 'upgrade', p_amount - v_next, 'paid', p_method, p_stripe_invoice_id, NULL, p_order_id, now(), NULL);
  IF v_next > 0 THEN       -- doplatek zaplaceného dalšího období = další platba obnovení (bez čísla dokladu; hlídá ji řádek upgrade)
    INSERT INTO subscription_payments (subscription_id, period_no, seq, kind, amount, status, paid_at, method, due_date)
    VALUES (s.id, s.period_no + 1, 1, 'renewal', v_next, 'paid', now(), p_method, s.ends_at + 1);
  END IF;
  PERFORM public._sub_codes_sync(s.id);
  PERFORM public._sub_event(s.id, 'upgraded', jsonb_build_object('from', s.plan_code, 'to', pl.code, 'amount', p_amount,
    'amount_next', v_next, 'method', p_method, 'discount_lost', v_lost), NULL, true);
  RETURN jsonb_build_object('success', true, 'plan_code', pl.code, 'amount_next', v_next, 'discount_lost', v_lost);
END $$;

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
    -- měsíční platba: poměr z ceny období PO SLEVĚ z kódu / poukazu (roční: ze zaplacené částky = už po slevě)
    v_part := round(CASE WHEN s.billing = 'annual' THEN v_paid
                         ELSE s.price_period - CASE WHEN public._sub_discount_on(s) THEN COALESCE(s.discount_total, 0) ELSE 0 END END * u / n);
  END IF;
  RETURN jsonb_build_object('success', true, 'until', v_until, 'paid', v_paid, 'used_days', COALESCE(u, 0), 'period_days', n,
    'used_part', LEAST(v_part, v_paid), 'refund', GREATEST(v_paid - v_part, 0), 'method', s.pay_channel,
    'needs_bank_account', s.pay_channel = 'bank', 'needs_crypto_address', s.pay_channel = 'crypto',
    'cancel_bookings', (SELECT count(*) FROM bookings WHERE subscription_id = s.id AND status IN ('pending','reserved')),
    'discount', COALESCE(s.discount_total, 0),
    -- dárkové poukazy, které se odstoupením bez čerpání vrátí (znovu platné)
    'vouchers_restored', CASE WHEN COALESCE(u, 0) = 0 THEN COALESCE((SELECT jsonb_agg(v.code ORDER BY v.code) FROM vouchers v
        WHERE v.subscription_id = s.id AND v.status = 'redeemed' AND v.source IS DISTINCT FROM 'slevomat'), '[]'::jsonb) ELSE '[]'::jsonb END);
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
  IF jsonb_array_length(COALESCE(q->'vouchers_restored', '[]'::jsonb)) > 0 THEN      -- bez čerpání: poukaz je znovu platný
    UPDATE vouchers SET status = 'active', redeemed_at = NULL, redeemed_by = NULL, redeemed_for = NULL, subscription_id = NULL, updated_at = now()
     WHERE subscription_id = s.id AND status = 'redeemed' AND source IS DISTINCT FROM 'slevomat';
  END IF;
  IF (q->>'refund')::numeric > 0 THEN
    INSERT INTO subscription_refunds (subscription_id, reason, amount, method, bank_account, order_id)
    VALUES (s.id, 'withdrawal', (q->>'refund')::numeric, s.pay_channel, v_acc, s.order_id) RETURNING id INTO v_ref;
  END IF;
  PERFORM public._sub_event(s.id, 'withdrawn', q || jsonb_build_object('refund_id', v_ref), 'withdrawn', true);
  RETURN jsonb_build_object('success', true, 'refund', (q->>'refund')::numeric, 'refund_id', v_ref, 'method', s.pay_channel,
    'vouchers_restored', COALESCE(q->'vouchers_restored', '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.get_my_subscription(p_source text DEFAULT 'web'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid(); s subscriptions; c jsonb := public._sub_cfg(); v_today date := public._sub_today();
  v_chk jsonb; v_next date; v_wd_until date; v_debt numeric; v_sales boolean; v_wd_block boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('error', 'unauthenticated'); END IF;
  s := public._sub_live(v_uid);
  IF s.id IS NULL THEN
    RETURN jsonb_build_object('has_subscription', false, 'sales_open', public._sub_sales_open(p_source, v_uid),
      'free_cancel', false, 'can_switch_monthly', false, 'needs_card', false, 'last', public._sub_last_info(v_uid));
  END IF;
  v_sales := public._sub_sales_active(v_uid);
  IF s.status = 'active' THEN
    v_chk := public._subscription_check(v_uid, NULL, GREATEST(v_today, s.usable_from), GREATEST(v_today, s.usable_from));
    v_next := CASE WHEN (v_chk->>'ok')::boolean THEN GREATEST(v_today, s.usable_from)
                   ELSE (v_chk->>'next_possible_date')::date END;
  END IF;
  v_wd_until := (s.contract_at AT TIME ZONE 'Europe/Prague')::date + (c->>'withdrawal_days')::int;
  v_wd_block := EXISTS (SELECT 1 FROM subscriptions w WHERE w.user_id = v_uid AND w.id <> s.id AND w.withdrawn_at > now() - interval '12 months');
  SELECT COALESCE(sum(amount), 0) INTO v_debt FROM subscription_debts WHERE subscription_id = s.id AND status = 'open';
  RETURN jsonb_build_object(
    'has_subscription', true, 'id', s.id, 'number', s.number, 'status', s.status,
    'plan_code', s.plan_code, 'plan_name', s.plan_name, 'billing', s.billing, 'pay_channel', s.pay_channel,
    'monthly_price', s.monthly_price, 'price_period', s.price_period, 'currency', 'CZK',
    'period_no', s.period_no, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'paid_until', s.paid_until,
    'installments_paid', s.installments_paid,
    'next_installment_date', CASE WHEN s.billing = 'monthly' AND s.status <> 'pending' AND s.paid_until < s.ends_at THEN s.paid_until + 1 END,
    'overdue_since', s.overdue_since, 'debt_open', v_debt,
    'params', jsonb_build_object('max_rental_days', s.max_rental_days, 'pause_days', s.pause_days,
      'staffed_branches', s.staffed_branches, 'max_future_bookings', s.max_future_bookings),
    'benefits', jsonb_build_object('delivery_km_rate', s.delivery_km_rate, 'delivery_base_fee', s.delivery_base_fee,
      'cz_only', COALESCE((c->'cz_only') = 'true'::jsonb, true),
      'self_service_delivery', s.status = 'active' AND public._sub_sd_enabled(), 'active', s.status = 'active'),
    'auto_renew', s.auto_renew, 'next_plan_code', s.next_plan_code, 'next_billing', s.next_billing,
    'next_price_monthly', s.next_price_monthly,
    'renewal', jsonb_build_object('charge_date', s.ends_at - (c->>'renewal_charge_days_before')::int,
      'paid_at', s.renewal_paid_at, 'failed_at', s.renewal_failed_at, 'sales_active', v_sales,
      'will_renew', s.auto_renew AND v_sales AND s.status = 'active' AND s.overdue_since IS NULL AND v_debt = 0),
    'contract_at', s.contract_at, 'early_start_at', s.early_start_at, 'usable_from', s.usable_from,
    'withdrawal', jsonb_build_object('until', v_wd_until,
      'can_withdraw', s.contract_at IS NOT NULL AND v_today <= v_wd_until AND s.period_no = 1 AND s.status IN ('active','suspended')),
    'can_start_now', s.status = 'active' AND s.early_start_at IS NULL AND (s.contract_at IS NULL OR v_today <= v_wd_until)
                     AND (s.usable_from IS NULL OR s.usable_from > v_today) AND NOT v_wd_block,
    'can_upgrade', s.status = 'active' AND s.overdue_since IS NULL AND v_sales
                   AND EXISTS (SELECT 1 FROM subscription_plans p WHERE p.is_active AND p.monthly_price > s.monthly_price),
    'can_change_next_plan', s.status = 'active' AND v_sales AND s.renewal_paid_at IS NULL,
    'next_possible_date', v_next,
    'bookings', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'status', b.status, 'start_date', b.start_date,
        'end_date', b.end_date, 'moto_id', b.moto_id, 'conflict', b.subscription_conflict,
        'extra_days', b.subscription_extra_days, 'extra_waived', b.subscription_extra_waived,
        -- b7: ceny výpůjčky a závazný rozpis (co je zdarma v rámci předplatného a co se platí)
        'total', b.total_price, 'payment_status', b.payment_status, 'list_price', b.subscription_list_price,
        'extra_paid_amount', COALESCE(b.subscription_extra_paid, 0),
        'extra_paid_days', GREATEST(COALESCE(b.subscription_extra_days, 0) - COALESCE(b.subscription_extra_waived, 0), 0),
        'delivery_amount', public._sub_booking_delivery_amount(b.id), 'breakdown', public._sub_booking_breakdown(b.id),
        'conditional', (b.end_date AT TIME ZONE 'Europe/Prague')::date > s.ends_at AND s.renewal_paid_at IS NULL)
        ORDER BY b.start_date) FROM bookings b
       WHERE b.subscription_id = s.id AND b.status IN ('pending','reserved','active')), '[]'::jsonb),
    'usage', jsonb_build_object(
      'rides_period', (SELECT count(*) FROM bookings b WHERE b.subscription_id = s.id AND b.status = 'completed'
                        AND (b.start_date AT TIME ZONE 'Europe/Prague')::date >= s.starts_at
                        AND b.continues_booking_id IS NULL AND b.replacement_for_booking_id IS NULL),
      'list_value_period', (SELECT COALESCE(sum(b.subscription_list_price), 0) FROM bookings b WHERE b.subscription_id = s.id
                        AND b.status = 'completed' AND (b.start_date AT TIME ZONE 'Europe/Prague')::date >= s.starts_at)),
    'payments', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', p.kind, 'amount', p.amount, 'status', p.status,
        'paid_at', p.paid_at, 'period_no', p.period_no, 'seq', p.seq, 'invoice_id', p.invoice_id) ORDER BY p.created_at DESC)
        FROM subscription_payments p WHERE p.subscription_id = s.id), '[]'::jsonb),
    'open_orders', COALESCE((SELECT jsonb_agg(jsonb_build_object('order_id', o.id, 'order_number', o.order_number,
        'purpose', o.subscription_purpose, 'amount', o.total, 'payment_method', o.payment_method) ORDER BY o.created_at) FROM shop_orders o
       WHERE o.subscription_id = s.id AND o.payment_status = 'pending' AND o.status NOT IN ('cancelled','refunded')
         AND COALESCE(o.subscription_meta->>'internal', '') = ''), '[]'::jsonb),
    'contract_doc_id', s.contract_doc_id)
    -- P13 B1, F1 (jsonb_build_object má strop 100 argumentů → druhý objekt)
    || jsonb_build_object('free_cancel', s.status = 'active', 'can_switch_monthly', public._sub_can_switch_monthly(s),
         'next_pay_channel', s.next_pay_channel, 'revived_at', s.revived_at, 'admin_suspended', s.admin_suspended,
         -- měsíční platba kartou bez živé vazby na Stripe (nikdy nezadaná / zaniklá — subscription_card_lost) → „Zadat kartu znovu“
         'needs_card', s.status IN ('active','suspended') AND s.billing = 'monthly' AND s.stripe_subscription_id IS NULL,
         -- 2026-12-18: slevový kód / dárkový poukaz z koupě (kódy, sleva, rozpis splátek) a skutečné částky plateb
         'discount', public._sub_discount_info(s), 'first_due', public._sub_first_due(s),
         'next_installment_amount', CASE WHEN s.billing = 'monthly' AND s.status <> 'pending' AND s.installments_paid < 12
                                         THEN public._sub_inst_amount(s, s.installments_paid + 1) END,
         -- nezaplacenou koupi lze teď zrušit (subscription_cancel_pending; kartu ověřuje edge ve Stripe)
         'can_cancel_pending', s.status = 'pending' AND public._sub_pending_cancel_block(s, true) IS NULL);
END $function$;

CREATE OR REPLACE FUNCTION public.get_subscription_offer(p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c jsonb := public._sub_cfg(); v_disc numeric := COALESCE((c->>'annual_discount_pct')::numeric, 8);
BEGIN
  RETURN jsonb_build_object(
    'sales_open', public._sub_sales_open(p_source, auth.uid()),
    'annual_discount_pct', v_disc,
    'period_months', COALESCE((c->>'period_months')::int, 12),
    'withdrawal_days', COALESCE((c->>'withdrawal_days')::int, 14),
    'cz_only', COALESCE((c->>'cz_only')::boolean, true),
    -- 2026-12-17: podmínky, které web / appka / AI agenti dřív psali natvrdo (Velín → Předplatné → Nastavení)
    'late_cancel_hours', COALESCE((c->>'late_cancel_hours')::int, 48),
    'self_service_delivery', public._sub_sd_enabled(),
    'renewal_notice_days', COALESCE(c->'renewal_notice_days', '[30,7]'::jsonb),
    'renewal_charge_days_before', COALESCE((c->>'renewal_charge_days_before')::int, 3),
    'overdue_grace_days', COALESCE((c->>'overdue_grace_days')::int, 3),
    'switch_grace_days', COALESCE((c->>'switch_grace_days')::int, 3),
    'free_cancel', true,          -- P13 A1 / F-APP4: storno zdarma platí pro všechny tarify
    'discount_codes', true,       -- 2026-12-18: koupě přijímá slevové kódy a dárkové poukazy (subscription_quote)
    'cancel_pending', true,       -- 2026-12-18: nezaplacenou koupi zákazník zruší sám (subscription_cancel_pending)
    'currency', 'CZK',
    'plans', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'code', p.code, 'name', p.name, 'monthly_price', p.monthly_price,
        'monthly_total', p.monthly_price * 12,
        'annual_price', round(p.monthly_price * 12 * (1 - v_disc / 100)),
        'annual_saving', p.monthly_price * 12 - round(p.monthly_price * 12 * (1 - v_disc / 100)),
        'max_rental_days', p.max_rental_days, 'pause_days', p.pause_days, 'staffed_branches', p.staffed_branches,
        'max_future_bookings', p.max_future_bookings, 'delivery_km_rate', p.delivery_km_rate,
        'delivery_base_fee', p.delivery_base_fee, 'translations', p.translations,
        'sold_out', (p.max_active_count IS NOT NULL AND (SELECT count(*) FROM subscriptions x WHERE x.plan_code = p.code
                      AND x.status IN ('pending','active','suspended','defaulted')) >= p.max_active_count),
        'branches', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', br.id, 'name', br.name, 'city', br.city, 'type', br.type)
                                ORDER BY br.name) FROM branches br
                               WHERE br.active IS NOT FALSE AND (p.staffed_branches OR br.type = 'samoobslužná')), '[]'::jsonb))
        ORDER BY p.sort_order) FROM subscription_plans p WHERE p.is_active), '[]'::jsonb));
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_upgrade_calc(subscriptions, text)','_sub_withdraw_calc(subscriptions)','subscription_apply_upgrade(uuid, text, numeric, text, text, uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['subscription_withdraw(text)','get_my_subscription(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.get_subscription_offer(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_subscription_offer(text) TO anon, authenticated, service_role;
