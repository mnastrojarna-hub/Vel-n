-- =============================================================================
-- PŘEDPLATNÉ p11b: hodinová úloha — kroky nad JEDNÍM předplatným (P2 §5 tick, P10 §3, P11b 5.2–5.6, 8.3, P13 C4, C6;
-- nálezy R1-4, 6, 7, 9, 16). Každý krok jen jednou (dedupe_key / sloupec). Řízení úlohy, fronta událostí a
-- plánovač = p11c. E-maily a Stripe dělá edge `subscription-cron` podle subscription_events.notify.
-- =============================================================================

-- Přetočení období po zaplaceném obnovení: parametry a cena z tarifu dalšího období (nebo stávajícího z ceníku).
-- Přechod na měsíční platbu (P13 E1) jen s kartou; zaplaceno jinak, než kolik stojí první platba období → pohledávka / vratka.
CREATE OR REPLACE FUNCTION public._sub_rollover(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; o subscriptions; pl subscription_plans; v_bill text; v_disc numeric := (public._sub_cfg()->>'annual_discount_pct')::numeric;
  v_start date; v_end date; r record; v jsonb; v_due numeric; v_paid numeric; v_m text; v_ref uuid; v_debt numeric := 0;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  o := s;
  SELECT * INTO pl FROM subscription_plans WHERE code = COALESCE(s.next_plan_code, s.plan_code);
  IF NOT FOUND THEN SELECT * INTO pl FROM subscription_plans WHERE code = s.plan_code; END IF;
  v_bill := COALESCE(s.next_billing, s.billing);
  IF v_bill = 'monthly' AND s.pay_channel <> 'card' AND s.next_pay_channel IS DISTINCT FROM 'card' THEN v_bill := 'annual'; END IF;
  v_start := s.ends_at + 1;
  v_end := (v_start + make_interval(months => (public._sub_cfg()->>'period_months')::int))::date - 1;
  UPDATE subscriptions SET period_no = period_no + 1, starts_at = v_start, ends_at = v_end,
    plan_code = pl.code, plan_name = pl.name, max_rental_days = pl.max_rental_days, pause_days = pl.pause_days,
    staffed_branches = pl.staffed_branches, max_future_bookings = pl.max_future_bookings,
    monthly_price = COALESCE(s.next_price_monthly, pl.monthly_price), annual_discount_pct = COALESCE(v_disc, annual_discount_pct),
    delivery_km_rate = pl.delivery_km_rate, delivery_base_fee = pl.delivery_base_fee, billing = v_bill,
    pay_channel = CASE WHEN v_bill = 'monthly' THEN 'card' ELSE pay_channel END,
    price_period = CASE WHEN v_bill = 'annual' THEN public._sub_annual_price(COALESCE(s.next_price_monthly, pl.monthly_price), v_disc)
                        ELSE COALESCE(s.next_price_monthly, pl.monthly_price) * 12 END,
    installments_paid = CASE WHEN v_bill = 'monthly' THEN 1 ELSE 0 END,
    paid_until = CASE WHEN v_bill = 'annual' THEN v_end ELSE (v_start + interval '1 month')::date - 1 END,
    renewal_paid_at = NULL, renewal_failed_at = NULL, renewal_notice_1_at = NULL, renewal_notice_2_at = NULL,
    renewal_stop_sent_at = NULL, next_plan_code = NULL, next_billing = NULL, next_price_monthly = NULL,
    next_pay_channel = NULL, switch_bound_at = NULL, prev_stripe_subscription_id = NULL, updated_at = now()
  WHERE id = s.id RETURNING * INTO s;
  -- zaplacené obnovení proti první platbě nového období
  v_due := CASE WHEN v_bill = 'annual' THEN s.price_period ELSE s.monthly_price END;
  SELECT COALESCE(sum(amount), 0), max(method) INTO v_paid, v_m FROM subscription_payments
   WHERE subscription_id = s.id AND period_no = s.period_no AND kind = 'renewal' AND status = 'paid';
  IF v_paid - v_due > 0.5 THEN
    v_ref := public._sub_refund_row(s.id, 'overpayment', v_paid - v_due, v_m, NULL, NULL, 'renewal_overpaid:' || s.period_no);
  ELSIF v_due - v_paid > 0.5 THEN
    v_debt := v_due - v_paid;
    INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
    VALUES (s.id, 'installments', v_debt, public._sub_today() + 15, 'Doplatek první platby období ' || s.period_no)
    ON CONFLICT (subscription_id, kind) WHERE status = 'open' DO UPDATE SET amount = subscription_debts.amount + EXCLUDED.amount;
    PERFORM public._sub_event(s.id, 'renewal_shortfall', jsonb_build_object('period_no', s.period_no, 'due', v_due, 'paid', v_paid,
      'debt', v_debt), 'renewal_shortfall:' || s.period_no, true);
  END IF;
  PERFORM public._sub_event(s.id, 'renewed', jsonb_build_object('period_no', s.period_no, 'starts_at', v_start, 'ends_at', v_end,
    'plan', s.plan_code, 'billing', s.billing, 'pay_channel', s.pay_channel, 'switched_to_monthly', o.billing = 'annual' AND v_bill = 'monthly',
    'prev_stripe_subscription_id', o.prev_stripe_subscription_id, 'refund_id', v_ref, 'debt', v_debt), 'renewed:' || s.period_no, true);
  -- rezervace nového období proti novým parametrům (P10 §3) → kolize
  FOR r IN SELECT id, moto_id, subscription_extra_days AS x, (start_date AT TIME ZONE 'Europe/Prague')::date AS sd,
                  (end_date AT TIME ZONE 'Europe/Prague')::date AS ed
             FROM bookings WHERE subscription_id = s.id AND status IN ('pending','reserved') LOOP
    v := public._sub_rules(s, r.moto_id, r.sd, r.ed, r.id, NULL, r.x);
    IF NOT COALESCE((v->>'ok')::boolean, false) THEN
      PERFORM public._sub_rpc(true);
      UPDATE bookings SET subscription_conflict = COALESCE(v->>'code', 'params') WHERE id = r.id;
      PERFORM public._sub_rpc(false);
      PERFORM public._sub_event(s.id, 'conflict', jsonb_build_object('booking_id', r.id, 'code', v->>'code'), 'conflict:' || r.id || ':renew', true, r.id);
    END IF;
  END LOOP;
  PERFORM public._sub_codes_sync(s.id);       -- P13 C6: podmínka zaplacení dalšího období pominula → kódy se uvolní
END $$;

-- Neplacení splátek uvnitř období (P1 §7, P11b 5.6, 5.10) + R1-7: prošlou splátku pozná úloha sama z paid_until
CREATE OR REPLACE FUNCTION public._sub_tick_dunning(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; c jsonb := public._sub_cfg(); dn jsonb := c->'dunning'; v_today date := public._sub_today(); v_days int; d int;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status = 'active' AND s.billing = 'monthly' AND s.overdue_since IS NULL AND s.installments_paid < 12
     AND s.paid_until < LEAST(v_today - (c->>'overdue_grace_days')::int, s.ends_at) THEN
    UPDATE subscriptions SET overdue_since = paid_until + 1, updated_at = now() WHERE id = s.id RETURNING * INTO s;
    PERFORM public._sub_event(s.id, 'payment_failed', jsonb_build_object('amount', s.monthly_price, 'due_date', s.overdue_since,
      'derived', true, 'stripe_subscription_id', s.stripe_subscription_id), 'payment_missed:' || s.paid_until, true);
  END IF;
  IF s.status NOT IN ('active','suspended') OR s.overdue_since IS NULL THEN RETURN; END IF;
  v_days := v_today - s.overdue_since;
  FOR d IN SELECT (x #>> '{}')::int FROM jsonb_array_elements(dn->'reminder_days') x LOOP
    IF v_days >= d THEN PERFORM public._sub_event(s.id, 'dunning_reminder', jsonb_build_object('day', d, 'overdue_since', s.overdue_since),
      'dunning:' || s.overdue_since || ':' || d, true); END IF;
  END LOOP;
  IF v_days >= (dn->>'suspend_day')::int AND s.status = 'active' THEN
    UPDATE subscriptions SET status = 'suspended', suspended_at = now(), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'suspended', jsonb_build_object('overdue_since', s.overdue_since), 'suspended:' || s.overdue_since, true);
  END IF;
  IF v_days >= (dn->>'final_notice_day')::int THEN
    PERFORM public._sub_event(s.id, 'final_notice', jsonb_build_object('overdue_since', s.overdue_since), 'final:' || s.overdue_since, true);
  END IF;
  IF v_days >= (dn->>'accelerate_day')::int AND s.installments_paid < 12 AND s.ends_at >= v_today THEN
    UPDATE subscriptions SET status = 'defaulted', defaulted_at = now(), auto_renew = false, updated_at = now() WHERE id = s.id;
    INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
    VALUES (s.id, 'accelerated', (12 - s.installments_paid) * s.monthly_price,
            v_today + (dn->>'accelerated_due_days')::int, 'Zesplatnění zbytku období ' || s.period_no)
    ON CONFLICT DO NOTHING;
    PERFORM public._sub_event(s.id, 'accelerated', jsonb_build_object('amount', (12 - s.installments_paid) * s.monthly_price),
      'accelerated:' || s.period_no, true);
  END IF;
  PERFORM public._sub_codes_sync(s.id);
END $$;

-- Obnovení lze strhnout / vyžádat? (zapnuté, bez dluhu, prodej běží)
CREATE OR REPLACE FUNCTION public._sub_renewable(s subscriptions)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.status = 'active' AND s.auto_renew AND s.overdue_since IS NULL AND public._sub_sales_active(s.user_id)
     AND NOT EXISTS (SELECT 1 FROM subscription_debts d WHERE d.subscription_id = s.id AND d.status = 'open')
$$;

-- Rušení zdarma před začátkem (práh = cancel_booking_hours_before): dluh, nevyřešená kolize, nezaplacené obnovení
-- u výpůjčky za koncem období. R1-4: podmíněná výpůjčka se NEruší, dokud obnovení jde zaplatit a výzva / pokus
-- o stržení neběží aspoň 24 h (do té doby jen nedostane kódy — P13 C6).
CREATE OR REPLACE FUNCTION public._sub_tick_bookings(p_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; b record; n int := 0; v_hours int := (public._sub_cfg()->'dunning'->>'cancel_booking_hours_before')::int;
  v_tried boolean;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  v_tried := s.renewal_failed_at IS NOT NULL OR NOT public._sub_renewable(s)
    OR EXISTS (SELECT 1 FROM subscription_events e WHERE e.subscription_id = s.id AND e.type = 'renewal_charge'
                AND e.dedupe_key LIKE 'renewal_charge:' || s.period_no || ':%' AND e.created_at < now() - interval '24 hours');
  FOR b IN SELECT bk.id, bk.subscription_conflict, (bk.end_date AT TIME ZONE 'Europe/Prague')::date AS ed
             FROM bookings bk
            WHERE bk.subscription_id = s.id AND bk.status IN ('pending','reserved')
              AND ((bk.start_date AT TIME ZONE 'Europe/Prague')::date + COALESCE(bk.pickup_time, time '09:00')) AT TIME ZONE 'Europe/Prague'
                  < now() + make_interval(hours => v_hours) LOOP
    IF s.status IN ('suspended','defaulted','ended','cancelled') THEN PERFORM public._sub_cancel_booking(b.id, 'payment_overdue');
    ELSIF b.subscription_conflict IS NOT NULL THEN PERFORM public._sub_cancel_booking(b.id, 'conflict');
    ELSIF b.ed > s.ends_at AND s.renewal_paid_at IS NULL AND v_tried THEN PERFORM public._sub_cancel_booking(b.id, 'not_renewed');
    ELSE CONTINUE;
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Upozornění na konec období (vždy — i při vypnutém obnovení / prodeji), stržení / výzva k platbě dalšího období,
-- zastavení a obnovení Stripe (R1-6: renewal_stop jen v okně stržení, vratná událost renewal_unstop).
CREATE OR REPLACE FUNCTION public._sub_tick_renewal(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; c jsonb := public._sub_cfg(); v_today date := public._sub_today(); v_days int; d int; v_ok boolean;
  v_cd int := (c->>'renewal_charge_days_before')::int; v_first date; v_from date; v_bound boolean; v_np numeric;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status <> 'active' OR s.ends_at < v_today THEN RETURN; END IF;
  v_days := s.ends_at - v_today;
  v_ok := public._sub_renewable(s);
  v_np := COALESCE(s.next_price_monthly, (SELECT monthly_price FROM subscription_plans WHERE code = COALESCE(s.next_plan_code, s.plan_code)));
  FOR d IN SELECT (x #>> '{}')::int FROM jsonb_array_elements(c->'renewal_notice_days') x LOOP
    IF v_days <= d AND public._sub_event(s.id, 'renewal_notice', jsonb_build_object('day', d, 'will_renew', v_ok,
         'auto_renew', s.auto_renew, 'sales_active', public._sub_sales_active(s.user_id), 'renewal_paid', s.renewal_paid_at IS NOT NULL,
         'next_plan', COALESCE(s.next_plan_code, s.plan_code), 'next_billing', COALESCE(s.next_billing, s.billing),
         'next_pay_channel', s.next_pay_channel, 'next_price_monthly', v_np,
         'conditional_bookings', public._sub_conditional_bookings(s)), 'renewal_notice:' || s.period_no || ':' || d, true) THEN
      UPDATE subscriptions SET renewal_notice_1_at = COALESCE(renewal_notice_1_at, now()),
             renewal_notice_2_at = CASE WHEN renewal_notice_1_at IS NOT NULL THEN COALESCE(renewal_notice_2_at, now()) END,
             next_price_monthly = COALESCE(next_price_monthly, v_np)
       WHERE id = s.id;
    END IF;
  END LOOP;
  -- okno stržení: N dní před koncem období, nebo N dní před první výpůjčkou, která končí až za koncem období (R1-4)
  SELECT min((start_date AT TIME ZONE 'Europe/Prague')::date) INTO v_first FROM bookings
   WHERE subscription_id = s.id AND status IN ('pending','reserved') AND (end_date AT TIME ZONE 'Europe/Prague')::date > s.ends_at;
  v_from := LEAST(s.ends_at, COALESCE(v_first, s.ends_at)) - v_cd;
  v_bound := s.switch_bound_at IS NOT NULL AND COALESCE(s.next_billing, s.billing) = 'monthly';
  IF NOT v_ok THEN
    IF v_today >= v_from AND s.renewal_paid_at IS NULL AND s.renewal_stop_sent_at IS NULL THEN     -- edge: Stripe skončí koncem období
      UPDATE subscriptions SET renewal_stop_sent_at = now() WHERE id = s.id;
      PERFORM public._sub_event(s.id, 'renewal_stop', jsonb_build_object('ends_at', s.ends_at, 'stripe_subscription_id', s.stripe_subscription_id,
        'reason', CASE WHEN NOT s.auto_renew THEN 'off' WHEN s.overdue_since IS NOT NULL THEN 'overdue' ELSE 'sales' END), NULL, true);
    END IF;
    RETURN;
  END IF;
  IF s.renewal_stop_sent_at IS NOT NULL THEN        -- obnovení je zase možné → vzít pokyn zpět
    UPDATE subscriptions SET renewal_stop_sent_at = NULL WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'renewal_unstop', jsonb_build_object('ends_at', s.ends_at,
      'stripe_subscription_id', s.stripe_subscription_id, 'reason', 'renewable_again'), NULL, true);
  END IF;
  IF s.renewal_paid_at IS NOT NULL OR v_today < v_from OR v_bound THEN RETURN; END IF;   -- zadaná karta pro měsíční platbu: strhne Stripe sám
  -- zákazník má rozplacenou objednávku obnovení (převod / krypto) → kartu strhnout až poslední den
  IF s.pay_channel = 'card' AND v_days > 0 AND EXISTS (SELECT 1 FROM shop_orders WHERE subscription_id = s.id
       AND subscription_purpose = 'renewal' AND payment_status = 'pending' AND status NOT IN ('cancelled','refunded')) THEN RETURN; END IF;
  PERFORM public._sub_event(s.id, 'renewal_charge', jsonb_build_object('ends_at', s.ends_at, 'channel', s.pay_channel,
    'attempt_day', v_today, 'early', v_today < s.ends_at - v_cd, 'period_no', s.period_no + 1), 'renewal_charge:' || s.period_no || ':' || v_today, true);
END $$;

-- Konec období: zaplaceno → nové období; zadaná karta pro měsíční platbu → pár dní počkat na první splátku; jinak konec.
-- Dluh za nezaplacené splátky jen u měsíční platby (R1-9), zaplacené a nepoužitelné obnovení zpět, defaulted končí
-- také (dluh zůstává — R1-16). Pozdní platba pak předplatné obnoví (p10a _sub_revive).
CREATE OR REPLACE FUNCTION public._sub_tick_end(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; c jsonb := public._sub_cfg(); v_today date := public._sub_today(); b record; v_reason text; v_debt numeric := 0;
  v_ref uuid; v_paid numeric; v_m text;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF s.status NOT IN ('active','suspended','defaulted') OR s.ends_at IS NULL OR s.ends_at >= v_today THEN RETURN; END IF;
  IF s.status = 'active' AND s.renewal_paid_at IS NOT NULL THEN
    PERFORM public._sub_rollover(s.id);
    RETURN;
  END IF;
  -- F-edge FE8: další období kartou (zadaná karta / měsíční platba) → Stripe strhává první den po konci a pokus opakuje;
  -- předplatné proto neskončí dřív než po lhůtě (switch_grace_days), ani když první pokus selhal
  IF s.status = 'active' AND (s.switch_bound_at IS NOT NULL OR s.next_pay_channel = 'card') AND s.auto_renew AND s.overdue_since IS NULL
     AND v_today <= s.ends_at + (c->>'switch_grace_days')::int THEN RETURN; END IF;
  v_reason := CASE WHEN s.status = 'defaulted' THEN 'defaulted'
                   WHEN s.status = 'suspended' AND s.admin_suspended THEN 'suspended_by_staff'
                   WHEN s.status = 'suspended' OR s.overdue_since IS NOT NULL THEN 'payment_overdue'
                   WHEN s.renewal_failed_at IS NOT NULL THEN 'renewal_failed'
                   WHEN NOT s.auto_renew THEN 'auto_renew_off' ELSE 'not_renewed' END;
  UPDATE subscriptions SET status = 'ended', ended_at = now(), auto_renew = false, cancel_reason = v_reason, updated_at = now() WHERE id = s.id;
  IF s.status IN ('active','suspended') AND s.billing = 'monthly' AND s.installments_paid < 12 THEN
    v_debt := (12 - s.installments_paid) * s.monthly_price;
    INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
    VALUES (s.id, 'installments', v_debt, v_today + 15, 'Nezaplacené splátky období ' || s.period_no)
    ON CONFLICT DO NOTHING;
  END IF;
  IF s.renewal_paid_at IS NOT NULL THEN      -- zaplacené další období, které nenastane → zpět
    SELECT COALESCE(sum(amount), 0), max(method) INTO v_paid, v_m FROM subscription_payments
     WHERE subscription_id = s.id AND period_no = s.period_no + 1 AND kind = 'renewal' AND status = 'paid';
    v_ref := public._sub_refund_row(s.id, 'renewal_unused', v_paid, v_m, NULL, NULL, 'renewal_unused:' || (s.period_no + 1));
    UPDATE subscription_payments SET status = 'refunded', updated_at = now()
     WHERE subscription_id = s.id AND period_no = s.period_no + 1 AND kind = 'renewal' AND status = 'paid';
    UPDATE subscriptions SET renewal_paid_at = NULL WHERE id = s.id;
  END IF;
  FOR b IN SELECT id FROM bookings WHERE subscription_id = s.id AND status IN ('pending','reserved') LOOP
    PERFORM public._sub_cancel_booking(b.id, CASE WHEN s.status = 'active' THEN 'not_renewed' ELSE 'payment_overdue' END);
  END LOOP;
  PERFORM public._sub_event(s.id, 'ended', jsonb_build_object('reason', v_reason, 'debt', v_debt, 'refund_id', v_ref,
    'stripe_subscription_id', s.stripe_subscription_id), 'ended:' || s.period_no, true);
END $$;

-- Všechny kroky jednoho předplatného (volá subscription_tick pod zámkem zákazníka; chyba = jen toto předplatné)
CREATE OR REPLACE FUNCTION public._sub_tick_one(p_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; n int := 0;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF s.status = 'pending' THEN       -- nezaplacená koupě vyprší (pozdní platba ji přesto aktivuje — p10a)
    IF s.created_at < now() - make_interval(days => (public._sub_cfg()->>'pending_days')::int) THEN
      UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'pending_expired', ended_at = now(), updated_at = now() WHERE id = s.id;
      PERFORM public._sub_event(s.id, 'pending_expired', jsonb_build_object('order_id', s.order_id), 'pending_expired', true);
    END IF;
    RETURN 0;
  END IF;
  IF s.status NOT IN ('active','suspended','defaulted') THEN RETURN 0; END IF;
  PERFORM public._sub_tick_dunning(p_id);
  PERFORM public._sub_tick_renewal(p_id);
  n := public._sub_tick_bookings(p_id);
  PERFORM public._sub_tick_end(p_id);
  RETURN n;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_rollover(uuid)','_sub_tick_dunning(uuid)','_sub_renewable(subscriptions)','_sub_tick_bookings(uuid)',
                           '_sub_tick_renewal(uuid)','_sub_tick_end(uuid)','_sub_tick_one(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
