-- =============================================================================
-- PŘEDPLATNÉ p11b: hodinová úloha (P2 §5 tick, P10 §3, P11b 5.2–5.6, 8.3). Každý krok jen jednou (dedupe_key);
-- e-maily a Stripe dělá edge `subscription-cron` podle subscription_events.notify (volá se na konci ticku).
-- =============================================================================

-- Přetočení období po zaplaceném obnovení: parametry a cena z tarifu dalšího období (nebo stávajícího z ceníku)
CREATE OR REPLACE FUNCTION public._sub_rollover(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; pl subscription_plans; v_bill text; v_disc numeric := (public._sub_cfg()->>'annual_discount_pct')::numeric;
  v_start date; v_end date; r record; v jsonb;
BEGIN
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  SELECT * INTO pl FROM subscription_plans WHERE code = COALESCE(s.next_plan_code, s.plan_code);
  v_bill := COALESCE(s.next_billing, s.billing);
  v_start := s.ends_at + 1;
  v_end := (v_start + make_interval(months => COALESCE((public._sub_cfg()->>'period_months')::int, 12)))::date - 1;
  UPDATE subscriptions SET period_no = period_no + 1, starts_at = v_start, ends_at = v_end,
    plan_code = pl.code, plan_name = pl.name, max_rental_days = pl.max_rental_days, pause_days = pl.pause_days,
    staffed_branches = pl.staffed_branches, max_future_bookings = pl.max_future_bookings,
    monthly_price = COALESCE(s.next_price_monthly, pl.monthly_price), annual_discount_pct = COALESCE(v_disc, annual_discount_pct),
    delivery_km_rate = pl.delivery_km_rate, delivery_base_fee = pl.delivery_base_fee, billing = v_bill,
    price_period = CASE WHEN v_bill = 'annual' THEN public._sub_annual_price(COALESCE(s.next_price_monthly, pl.monthly_price), v_disc)
                        ELSE COALESCE(s.next_price_monthly, pl.monthly_price) * 12 END,
    installments_paid = CASE WHEN v_bill = 'monthly' THEN 1 ELSE 0 END,
    paid_until = CASE WHEN v_bill = 'annual' THEN v_end ELSE (v_start + interval '1 month')::date - 1 END,
    renewal_paid_at = NULL, renewal_failed_at = NULL, renewal_notice_1_at = NULL, renewal_notice_2_at = NULL,
    next_plan_code = NULL, next_billing = NULL, next_price_monthly = NULL, updated_at = now()
  WHERE id = s.id RETURNING * INTO s;
  PERFORM public._sub_event(s.id, 'renewed', jsonb_build_object('period_no', s.period_no, 'starts_at', v_start, 'ends_at', v_end,
    'plan', s.plan_code), 'renewed:' || s.period_no, true);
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
END $$;

CREATE OR REPLACE FUNCTION public.subscription_tick()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c jsonb := public._sub_cfg(); dn jsonb := c->'dunning'; v_today date := public._sub_today(); s subscriptions; b record;
  v_days int; d int; v_n int := 0; v_hours int := COALESCE((dn->>'cancel_booking_hours_before')::int, 24);
  v_active boolean; v_url text; v_key text;
BEGIN
  -- a) nezaplacené pending vyprší
  FOR s IN SELECT * FROM subscriptions WHERE status = 'pending'
            AND created_at < now() - make_interval(days => COALESCE((c->>'pending_days')::int, 7)) FOR UPDATE SKIP LOCKED LOOP
    UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'pending_expired', ended_at = now(), updated_at = now() WHERE id = s.id;
    PERFORM public._sub_event(s.id, 'pending_expired', jsonb_build_object('order_id', s.order_id), 'pending_expired', true);
  END LOOP;
  -- b) neplacení splátek uvnitř období: upomínky, pozastavení, zesplatnění (P1 §7, P11b 5.6, 5.10)
  FOR s IN SELECT * FROM subscriptions WHERE status IN ('active','suspended') AND overdue_since IS NOT NULL FOR UPDATE SKIP LOCKED LOOP
    v_days := v_today - s.overdue_since;
    FOR d IN SELECT (x #>> '{}')::int FROM jsonb_array_elements(COALESCE(dn->'reminder_days', '[0,10,30]'::jsonb)) x LOOP
      IF v_days >= d THEN PERFORM public._sub_event(s.id, 'dunning_reminder', jsonb_build_object('day', d, 'overdue_since', s.overdue_since),
        'dunning:' || s.overdue_since || ':' || d, true); END IF;
    END LOOP;
    IF v_days >= COALESCE((dn->>'suspend_day')::int, 30) AND s.status = 'active' THEN
      UPDATE subscriptions SET status = 'suspended', suspended_at = now(), updated_at = now() WHERE id = s.id;
      PERFORM public._sub_event(s.id, 'suspended', jsonb_build_object('overdue_since', s.overdue_since), 'suspended:' || s.overdue_since, true);
    END IF;
    IF v_days >= COALESCE((dn->>'final_notice_day')::int, 53) THEN
      PERFORM public._sub_event(s.id, 'final_notice', jsonb_build_object('overdue_since', s.overdue_since), 'final:' || s.overdue_since, true);
    END IF;
    IF v_days >= COALESCE((dn->>'accelerate_day')::int, 60) THEN
      UPDATE subscriptions SET status = 'defaulted', defaulted_at = now(), auto_renew = false, updated_at = now() WHERE id = s.id;
      INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
      SELECT s.id, 'accelerated', (12 - s.installments_paid) * s.monthly_price,
             v_today + COALESCE((dn->>'accelerated_due_days')::int, 15), 'Zesplatnění zbytku období ' || s.period_no
       WHERE s.installments_paid < 12 ON CONFLICT DO NOTHING;
      PERFORM public._sub_event(s.id, 'accelerated', jsonb_build_object('amount', (12 - s.installments_paid) * s.monthly_price),
        'accelerated:' || s.period_no, true);
    END IF;
  END LOOP;
  -- c) d) h) rušení zdarma 24 h před začátkem: dluh, nevyřešená kolize, nezaplacené obnovení u rezervace za koncem období
  FOR b IN SELECT bk.id, s2.status AS sst, bk.subscription_conflict, s2.renewal_paid_at, s2.ends_at,
                  (bk.end_date AT TIME ZONE 'Europe/Prague')::date AS ed
             FROM bookings bk JOIN subscriptions s2 ON s2.id = bk.subscription_id
            WHERE bk.status IN ('pending','reserved')
              AND ((bk.start_date AT TIME ZONE 'Europe/Prague')::date + COALESCE(bk.pickup_time, time '09:00')) AT TIME ZONE 'Europe/Prague'
                  < now() + make_interval(hours => v_hours) LOOP
    IF b.sst IN ('suspended','defaulted','ended','cancelled') THEN PERFORM public._sub_cancel_booking(b.id, 'payment_overdue');
    ELSIF b.subscription_conflict IS NOT NULL THEN PERFORM public._sub_cancel_booking(b.id, 'conflict');
    ELSIF b.ed > b.ends_at AND b.renewal_paid_at IS NULL THEN PERFORM public._sub_cancel_booking(b.id, 'not_renewed');
    END IF;
    v_n := v_n + 1;
  END LOOP;
  -- e) f) upozornění na konec období (vždy — i při vypnutém obnovení / prodeji) a stržení 3 dny předem
  FOR s IN SELECT * FROM subscriptions WHERE status = 'active' AND ends_at >= v_today FOR UPDATE SKIP LOCKED LOOP
    v_days := s.ends_at - v_today;
    v_active := s.auto_renew AND s.overdue_since IS NULL AND public._sub_sales_active(s.user_id);
    FOR d IN SELECT (x #>> '{}')::int FROM jsonb_array_elements(COALESCE(c->'renewal_notice_days', '[30,7]'::jsonb)) x LOOP
      IF v_days <= d AND public._sub_event(s.id, 'renewal_notice', jsonb_build_object('day', d, 'will_renew', v_active,
           'auto_renew', s.auto_renew, 'sales_active', public._sub_sales_active(s.user_id), 'renewal_paid', s.renewal_paid_at IS NOT NULL,
           'next_plan', COALESCE(s.next_plan_code, s.plan_code), 'next_billing', COALESCE(s.next_billing, s.billing),
           'next_price_monthly', COALESCE(s.next_price_monthly, (SELECT monthly_price FROM subscription_plans WHERE code = COALESCE(s.next_plan_code, s.plan_code))),
           'conditional_bookings', public._sub_conditional_bookings(s)), 'renewal_notice:' || s.period_no || ':' || d, true) THEN
        UPDATE subscriptions SET renewal_notice_1_at = COALESCE(renewal_notice_1_at, now()),
               renewal_notice_2_at = CASE WHEN renewal_notice_1_at IS NOT NULL THEN COALESCE(renewal_notice_2_at, now()) END,
               next_price_monthly = COALESCE(next_price_monthly, (SELECT monthly_price FROM subscription_plans WHERE code = COALESCE(s.next_plan_code, s.plan_code)))
         WHERE id = s.id;
      END IF;
    END LOOP;
    IF NOT v_active THEN       -- edge: Stripe cancel_at = konec období, žádná výzva k platbě
      PERFORM public._sub_event(s.id, 'renewal_stop', jsonb_build_object('ends_at', s.ends_at), 'renewal_stop:' || s.period_no || ':' ||
        CASE WHEN s.auto_renew THEN 'sales' ELSE 'off' END, true);
    ELSIF s.renewal_paid_at IS NULL AND v_days <= COALESCE((c->>'renewal_charge_days_before')::int, 3) THEN
      PERFORM public._sub_event(s.id, 'renewal_charge', jsonb_build_object('ends_at', s.ends_at, 'channel', s.pay_channel,
        'attempt_day', v_today), 'renewal_charge:' || s.period_no || ':' || v_today, true);
    END IF;
  END LOOP;
  -- g) konec období: zaplaceno → nové období; jinak konec bez dluhu (suspended: nezaplacené splátky jako pohledávka)
  FOR s IN SELECT * FROM subscriptions WHERE status IN ('active','suspended') AND ends_at < v_today FOR UPDATE SKIP LOCKED LOOP
    IF s.status = 'active' AND s.renewal_paid_at IS NOT NULL THEN
      PERFORM public._sub_rollover(s.id);
    ELSE
      UPDATE subscriptions SET status = 'ended', ended_at = now(), auto_renew = false, updated_at = now() WHERE id = s.id;
      IF s.status = 'suspended' AND s.installments_paid < 12 THEN
        INSERT INTO subscription_debts (subscription_id, kind, amount, due_date, note)
        VALUES (s.id, 'installments', (12 - s.installments_paid) * s.monthly_price, v_today + 15, 'Nezaplacené splátky období ' || s.period_no)
        ON CONFLICT DO NOTHING;
      END IF;
      FOR b IN SELECT id FROM bookings WHERE subscription_id = s.id AND status IN ('pending','reserved') LOOP
        PERFORM public._sub_cancel_booking(b.id, 'not_renewed');
      END LOOP;
      PERFORM public._sub_event(s.id, 'ended', jsonb_build_object('reason', CASE WHEN s.renewal_failed_at IS NOT NULL THEN 'renewal_failed'
        WHEN NOT s.auto_renew THEN 'auto_renew_off' ELSE 'not_renewed' END), 'ended:' || s.period_no, true);
    END IF;
  END LOOP;
  -- edge subscription-cron zpracuje notify události (e-maily, Stripe) — jen když nějaké čekají
  IF EXISTS (SELECT 1 FROM subscription_events WHERE notify AND processed_at IS NULL) THEN
    SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
    SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
    IF COALESCE(v_url, '') <> '' AND COALESCE(v_key, '') <> '' THEN
      PERFORM net.http_post(url := v_url || '/functions/v1/subscription-cron',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
        body := '{}'::jsonb, timeout_milliseconds := 55000);
    END IF;
  END IF;
  RETURN jsonb_build_object('success', true, 'bookings_checked', v_n);
END $$;

-- Edge subscription-cron po zpracování události (ok / chyba k dalšímu pokusu)
CREATE OR REPLACE FUNCTION public.subscription_events_mark(p_ids bigint[], p_error text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF p_error IS NULL THEN
    UPDATE subscription_events SET processed_at = now() WHERE id = ANY(p_ids) AND processed_at IS NULL;
  ELSE
    UPDATE subscription_events SET data = data || jsonb_build_object('last_error', left(p_error, 500), 'attempts',
           COALESCE((data->>'attempts')::int, 0) + 1) WHERE id = ANY(p_ids) AND processed_at IS NULL;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_rollover(uuid)','subscription_tick()','subscription_events_mark(bigint[], text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- Hodinová úloha (pg_cron); nečinná, dokud neexistuje žádné předplatné
DO $$
BEGIN
  BEGIN PERFORM cron.unschedule('subscription-tick'); EXCEPTION WHEN OTHERS THEN NULL; END;
  PERFORM cron.schedule('subscription-tick', '17 * * * *', $cron$ SELECT public.subscription_tick(); $cron$);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'cron.schedule selhalo (pg_cron nedostupné?): %', SQLERRM;
END $$;
