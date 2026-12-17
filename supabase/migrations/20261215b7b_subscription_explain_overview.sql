-- PŘEDPLATNÉ — vysvětlení ceny a důvody odmítnutí (2/4): přehled předplatného a uplatnění na rezervaci
-- Zadání majitele 2026-12-17: předplatitel všude vidí, co má v rámci předplatného a proč je to zdarma,
-- a každé odmítnutí nese důvod srozumitelný zákazníkovi i obsluze.
-- get_my_subscription.bookings[] nese ceny a rozpis; _sub_apply_to_booking vrací rozpis a u wrong_status stav rezervace.
-- Vyžaduje 20261215b7a.
-- Jen nové klíče a texty — stávající klíče, kódy, částky ani vydané doklady se nemění. Idempotentní.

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
         'needs_card', s.status IN ('active','suspended') AND s.billing = 'monthly' AND s.stripe_subscription_id IS NULL);
END $function$;

CREATE OR REPLACE FUNCTION public._sub_apply_to_booking(p_booking_id uuid, p_override boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_staff boolean := public._rpc_caller_is_staff(); b bookings; s subscriptions;
  v_chk jsonb; v_today date := public._sub_today(); v_s date; v_e date; v_dlv boolean; v_btype text; v_bid uuid;
  v_blat numeric; v_r jsonb; v_min int := COALESCE((public._sub_cfg()->>'payment_in_progress_minutes')::int, 10); v_status text;
  v_over jsonb := '[]'::jsonb; v_vs text; v_nb int := 0; v_nc int := 0; v_hard jsonb; v_need int := 0;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR (NOT v_staff AND (v_uid IS NULL OR b.user_id IS DISTINCT FROM v_uid)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  PERFORM public._sub_lock(b.user_id);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  v_s := (b.start_date AT TIME ZONE 'Europe/Prague')::date; v_e := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  -- už uplatněno → idempotentně ok (kontrola s vyloučením sebe sama)
  IF b.subscription_id IS NOT NULL AND b.status <> 'cancelled' THEN
    RETURN jsonb_build_object('success', true, 'ok', true, 'already', true, 'total', b.total_price,
      'list_price', b.subscription_list_price, 'confirmed', b.payment_status = 'paid', 'status', b.status,
      'delivery_amount', public._sub_booking_delivery_amount(b.id), 'breakdown', public._sub_booking_breakdown(b.id));   -- b7
  END IF;
  IF b.booking_kind <> 'moto' OR COALESCE(b.sos_replacement, false) OR COALESCE(b.is_test, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_applicable', 'params', jsonb_build_object(   -- b7
      'reason', CASE WHEN b.booking_kind <> 'moto' THEN 'gear_only' WHEN COALESCE(b.sos_replacement, false) THEN 'sos_replacement' ELSE 'test_booking' END));
  END IF;
  IF b.status <> 'pending' OR b.payment_status <> 'unpaid' THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status',
      'params', jsonb_build_object('status', b.status, 'payment_status', b.payment_status, 'required_status', 'pending', 'required_payment_status', 'unpaid'));   -- b7
  END IF;
  -- rozjetá platba (P11a 2.5): jiná záložka může právě platit běžnou cenu
  IF (b.checkout_started_at IS NOT NULL AND b.checkout_started_at > now() - make_interval(mins => v_min))
     OR EXISTS (SELECT 1 FROM crypto_payment_requests r WHERE r.booking_id = b.id AND r.status = 'detected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'payment_in_progress', 'params', jsonb_build_object('minutes', v_min));
  END IF;
  v_chk := public._subscription_check(b.user_id, b.moto_id, v_s, v_e, b.id, 0, NULL);
  IF NOT COALESCE((v_chk->>'ok')::boolean, false) THEN
    IF COALESCE(p_override, false) AND v_chk->>'code' IN ('sub_pause','sub_pause_between','sub_max_future','sub_too_long',
         'sub_not_started','sub_outside_validity','sub_branch') THEN
      v_hard := public._sub_moto_block(b.user_id, b.moto_id);      -- motorku ani ŘP přebít nejde
      IF v_hard IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', v_hard->>'code', 'params', v_hard->'params'); END IF;
      v_over := jsonb_build_array(v_chk->>'code');
    ELSE
      RETURN jsonb_build_object('success', false, 'error', v_chk->>'code', 'params', v_chk->'params',
        'next_possible_date', v_chk->'next_possible_date', 'list_price', v_chk->'list_price');
    END IF;
  END IF;
  s := public._sub_live(b.user_id);
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  -- výjimka obsluhy: dny nad limit tarifu se zapíší jako odpuštěné → pozdější změna je po zákazníkovi nechce znovu
  IF jsonb_array_length(v_over) > 0 THEN v_need := LEAST(public._sub_extra_need(s, v_s, v_e, b.id, NULL), v_e - v_s + 1); END IF;
  v_dlv := public._sub_side_delivery(b.pickup_method, b.pickup_address) OR public._sub_side_delivery(b.return_method, b.return_address);
  SELECT br.type, br.id, br.gps_lat INTO v_btype, v_bid, v_blat FROM motorcycles m JOIN branches br ON br.id = m.branch_id WHERE m.id = b.moto_id;
  IF v_dlv AND v_btype = 'samoobslužná' AND NOT public._sub_sd_enabled() THEN
    RETURN jsonb_build_object('success', false, 'error', 'self_service_no_delivery', 'params', jsonb_build_object('plan_name', s.plan_name));   -- b7
  END IF;
  IF v_dlv AND COALESCE((public._sub_cfg()->>'cz_only')::boolean, true)
     AND NOT (public._sub_in_cz(b.pickup_lat, b.pickup_lng) AND public._sub_in_cz(b.return_lat, b.return_lng)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'outside_cz', 'params', jsonb_build_object('plan_name', s.plan_name));   -- b7
  END IF;

  -- rozpracovaná platba převodem / kryptem končí (R1-1, R2-10)
  UPDATE bank_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'zrušeno: použito předplatné'
   WHERE booking_id = b.id AND status = 'pending';
  GET DIAGNOSTICS v_nb = ROW_COUNT;
  UPDATE crypto_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'zrušeno: použito předplatné'
   WHERE booking_id = b.id AND status = 'pending';
  GET DIAGNOSTICS v_nc = ROW_COUNT;
  v_vs := b.payment_vs;
  PERFORM public._sub_rpc(true);
  IF b.payment_vs IS NOT NULL OR b.pay_channel IS NOT NULL THEN
    UPDATE bookings SET payment_vs = NULL, pay_channel = NULL WHERE id = b.id;
  END IF;
  DELETE FROM booking_discounts WHERE booking_id = b.id;     -- nezaplacená je ještě neuplatnila
  -- vše kromě dopravy zdarma: výbava řidiče i spolujezdce, boty, vozík (P11b 8.1)
  UPDATE booking_extras SET unit_price = 0
   WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) IS NULL AND COALESCE(unit_price, 0) <> 0;
  IF v_dlv THEN
    v_r := public._sub_delivery_reprice(b.id, s.delivery_km_rate, s.delivery_base_fee);
  ELSE
    v_r := jsonb_build_object('delivery_fee', 0, 'new', 0,
      'extras_total', (SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) FROM booking_extras WHERE booking_id = b.id));
  END IF;
  v_status := CASE WHEN (v_r->>'new')::numeric > 0 THEN 'pending'
                   WHEN b.start_date::date <= CURRENT_DATE THEN 'active' ELSE 'reserved' END;   -- parita confirm_payment
  UPDATE bookings SET
    subscription_id = s.id, subscription_list_price = public._moto_dayprice_sum(b.moto_id, v_s, v_e),
    subscription_pause_counts = false, subscription_conflict = NULL, subscription_extra_days = v_need, subscription_extra_paid = 0,
    subscription_extra_waived = v_need,
    delivery_km_rate = s.delivery_km_rate, delivery_base_fee = s.delivery_base_fee,
    delivery_origin_branch_id = CASE WHEN public._sub_sd_enabled() AND v_blat IS NOT NULL THEN v_bid END,
    delivery_fee = (v_r->>'delivery_fee')::numeric, extras_price = (v_r->>'extras_total')::numeric,
    total_price = (v_r->>'new')::numeric,
    discount_amount = 0, discount_code = NULL, promo_code = NULL, promo_code_id = NULL, voucher_id = NULL,
    loyalty_level = NULL, loyalty_percent = NULL, loyalty_discount_amount = 0, late_pickup_discount_amount = 0,
    payment_status = CASE WHEN v_status = 'pending' THEN payment_status ELSE 'paid' END,
    payment_method = CASE WHEN v_status = 'pending' THEN payment_method ELSE 'subscription' END,
    status = v_status::booking_status,
    confirmed_at = CASE WHEN v_status = 'pending' THEN confirmed_at ELSE COALESCE(confirmed_at, now()) END,
    picked_up_at = CASE WHEN v_status = 'active' THEN COALESCE(picked_up_at, now()) ELSE picked_up_at END
  WHERE id = b.id RETURNING * INTO b;
  PERFORM public._sub_rpc(false);
  PERFORM public._sub_event(s.id, 'booking_applied', jsonb_build_object('total', b.total_price, 'list_price', b.subscription_list_price,
    'overridden', v_over, 'extra_waived', v_need, 'cleared_vs', v_vs, 'cancelled_bank_requests', v_nb, 'cancelled_crypto_requests', v_nc),
    'booking_applied:' || b.id, false, b.id);
  RETURN jsonb_build_object('success', true, 'ok', true, 'total', b.total_price, 'list_price', b.subscription_list_price,
    'confirmed', b.payment_status = 'paid', 'status', b.status, 'subscription_id', s.id, 'plan_name', s.plan_name,
    'conditional', v_chk->'conditional', 'conditional_until', v_chk->'conditional_until', 'overridden', v_over,
    'extra_days', v_need, 'extra_waived', v_need,
    'delivery_amount', public._sub_booking_delivery_amount(b.id), 'breakdown', public._sub_booking_breakdown(b.id));   -- b7
END $function$;
