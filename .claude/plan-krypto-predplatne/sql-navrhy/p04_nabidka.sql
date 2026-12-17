-- =============================================================================
-- PŘEDPLATNÉ p04: nabídka (anon) a „Moje předplatné“ (přihlášený). Žádné ceny natvrdo v klientech.
-- Potřebuje p01–p03.
-- =============================================================================

-- Nabídka: tarify, ceny, pobočky podle tarifu, stav prodeje pro kanál (web / app / app_ios). Nic osobního.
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
    'free_cancel', true,          -- P13 A1 / F-APP4: storno zdarma platí pro všechny tarify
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

-- Poslední (už neběžící) předplatné pro „Moje předplatné“ (P13 F2): nezaplacené objednávky, čím ho lze obnovit,
-- dluh k doplacení a informace o platbě, která obnovit nešla.
CREATE OR REPLACE FUNCTION public._sub_last_info(p_user uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE x subscriptions; v_plan text; v_debt record; v_rev jsonb; v_nr jsonb; r jsonb;
BEGIN
  SELECT * INTO x FROM subscriptions WHERE user_id = p_user ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  r := jsonb_build_object('id', x.id, 'number', x.number, 'status', x.status, 'plan_code', x.plan_code, 'plan_name', x.plan_name,
    'ended_at', x.ended_at, 'cancel_reason', x.cancel_reason,
    'open_orders', COALESCE((SELECT jsonb_agg(jsonb_build_object('order_id', o.id, 'order_number', o.order_number,
        'purpose', o.subscription_purpose, 'amount', o.total, 'payment_method', o.payment_method) ORDER BY o.created_at) FROM shop_orders o
       WHERE o.subscription_id = x.id AND o.payment_status = 'pending' AND o.status NOT IN ('cancelled','refunded')
         AND COALESCE(o.subscription_meta->>'internal', '') = ''), '[]'::jsonb));
  SELECT sum(amount) AS amount, bool_or(kind = 'accelerated') AS acc INTO v_debt FROM subscription_debts
   WHERE subscription_id = x.id AND status = 'open';
  IF v_debt.amount IS NOT NULL THEN
    -- úhrada dluhu dluh JEN uzavře (nové období nezakládá); obnovit lze až bez dluhu
    r := r || jsonb_build_object('debt', jsonb_build_object('purpose', CASE WHEN v_debt.acc THEN 'accelerated' ELSE 'installments' END,
           'amount', v_debt.amount));
  ELSIF x.status IN ('ended','cancelled') AND x.activated_at IS NOT NULL THEN
    v_plan := COALESCE(x.next_plan_code, x.plan_code);
    IF public._sub_revive_block(x, v_plan) IS NULL THEN
      v_rev := jsonb_build_object('purpose', 'renewal', 'plan_code', v_plan,
        'amount', public._sub_annual_price((SELECT monthly_price FROM subscription_plans WHERE code = v_plan),
                                           (public._sub_cfg()->>'annual_discount_pct')::numeric));
      r := r || jsonb_build_object('revive', v_rev);
    END IF;
  END IF;
  -- poznámka vratky = „[inv:<id> ]<chyba>[:<kód>]“; co se k ní připíše později (krypto vratka, Stripe, chyba vratky
  -- kartou), je až za „ · “ → před rozborem se poznámka u prvního „ · “ ořízne
  SELECT jsonb_build_object('refund_amount', f.amount, 'error', NULLIF(split_part(n.base, ':', 1), ''),
           'code', NULLIF(split_part(n.base, ':', 2), ''), 'refund_status', f.status, 'created_at', f.created_at) INTO v_nr
    FROM subscription_refunds f
    CROSS JOIN LATERAL (SELECT btrim(regexp_replace(split_part(f.note, ' · ', 1), '^inv:\S+ ', '')) AS base) n
   WHERE f.subscription_id = x.id AND f.reason = 'late_payment' AND f.note LIKE '%sub_not_revived%'
     AND f.created_at > now() - interval '60 days' AND f.created_at > COALESCE(x.revived_at, '-infinity'::timestamptz)
   ORDER BY f.created_at DESC LIMIT 1;
  IF v_nr IS NOT NULL THEN r := r || jsonb_build_object('not_revived', v_nr); END IF;
  RETURN r;
END $$;

-- Moje předplatné (správa na webu i v appce). Bez živého předplatného vrací has_subscription=false + poslední.
CREATE OR REPLACE FUNCTION public.get_my_subscription(p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
         'needs_card', s.status IN ('active','suspended') AND s.billing = 'monthly' AND s.stripe_subscription_id IS NULL);
END $$;

REVOKE ALL ON FUNCTION public.get_subscription_offer(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_subscription_offer(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._sub_last_info(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sub_last_info(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.get_my_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_subscription(text) TO authenticated, service_role;
