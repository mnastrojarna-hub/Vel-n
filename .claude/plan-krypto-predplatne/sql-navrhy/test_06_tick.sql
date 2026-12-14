-- T70–T78: hodinová úloha subscription_tick (P2 §5, P10 §3, P11b 5.2–5.6, 5.10) + obnovení přes objednávku
DO $$
DECLARE v jsonb; t date := public._sub_today(); s2 uuid; s5 uuid; s6 uuid; p4 uuid; b6 uuid; b5 uuid := NULLIF(current_setting('test.b5', true), '')::uuid;
  o jsonb; n1 int; n2 int; r subscriptions; ids bigint[];
BEGIN
  SELECT id INTO s2 FROM subscriptions WHERE user_id = '22222222-2222-2222-2222-222222222222' AND status = 'active';
  SELECT id INTO s5 FROM subscriptions WHERE user_id = '55555555-5555-5555-5555-555555555555' AND status = 'active';
  SELECT id INTO s6 FROM subscriptions WHERE user_id = '66666666-6666-6666-6666-666666666666' AND status = 'active';
  -- A) nezaplacené pending po 7 dnech vyprší
  UPDATE profiles SET date_of_birth = '1991-01-01' WHERE id = '44444444-4444-4444-4444-444444444444';
  PERFORM pg_temp.as_(NULL, 'service_role');
  p4 := (public.subscription_create_pending('44444444-4444-4444-4444-444444444444', 'start', 'annual', 'bank', 'web')->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET created_at = now() - interval '8 days' WHERE id = p4;
  -- B) měsíční START u6: 60 dní po splatnosti, 3 zaplacené splátky; dnešní rezervace (vyzvednutí 23:59)
  UPDATE subscriptions SET billing = 'monthly', pay_channel = 'card', overdue_since = t - 60, installments_paid = 3 WHERE id = s6;
  INSERT INTO bookings (user_id, moto_id, start_date, end_date, status, payment_status, payment_method, total_price, pickup_time, subscription_id)
  VALUES ('66666666-6666-6666-6666-666666666666', 'd0000000-0000-0000-0000-000000000001', t, t, 'reserved', 'paid', 'subscription', 0, '23:59', s6)
  RETURNING id INTO b6;
  -- C) u2: období končí za 2 dny, obnovení zapnuté
  UPDATE subscriptions SET ends_at = t + 2 WHERE id = s2;
  -- D) u5: obnovení vypnuté, období skončilo včera
  UPDATE subscriptions SET auto_renew = false, ends_at = t - 1 WHERE id = s5;
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_tick();
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T70 pending po 7 dnech → cancelled + pending_expired', (SELECT status FROM subscriptions WHERE id = p4) = 'cancelled'
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = p4 AND type = 'pending_expired'), v::text);
  SELECT * INTO r FROM subscriptions WHERE id = s6;
  PERFORM pg_temp.ok('T71 60 dní po splatnosti: upomínky 0/10/30, pozastavení, výzva 53, zesplatnění (9 × 4490)',
    r.status = 'defaulted' AND NOT r.auto_renew
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s6 AND type = 'dunning_reminder') = 3
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s6 AND type = 'suspended')
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s6 AND type = 'final_notice')
    AND (SELECT amount FROM subscription_debts WHERE subscription_id = s6 AND kind = 'accelerated') = 9 * 4490, r.status);
  PERFORM pg_temp.ok('T71b výpůjčka do 24 h u dlužníka zrušena systémem (100 %, bez pauzy)',
    (SELECT status::text || '/' || cancelled_by_source FROM bookings WHERE id = b6) = 'cancelled/system', NULL);
  PERFORM pg_temp.ok('T72 2 dny před koncem: upozornění 30 i 7 dní + stržení obnovení (renewal_charge)',
    (SELECT count(*) FROM subscription_events WHERE subscription_id = s2 AND type = 'renewal_notice') = 2
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s2 AND type = 'renewal_charge'), NULL);
  PERFORM pg_temp.ok('T73 obnovení vypnuté + konec období → ended bez dluhu, rezervace zrušeny systémem',
    (SELECT status FROM subscriptions WHERE id = s5) = 'ended' AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s5)
    AND (SELECT status::text || '/' || cancelled_by_source FROM bookings WHERE id = b5) = 'cancelled/system'
    AND (SELECT data->>'reason' FROM subscription_events WHERE subscription_id = s5 AND type = 'ended') = 'auto_renew_off', NULL);
  PERFORM pg_temp.ok('T74 tick zavolá edge subscription-cron (čekají e-maily) jednou',
    (SELECT count(*) FROM pg_temp.http_calls WHERE url LIKE '%subscription-cron') = 1, NULL);
  SELECT count(*) INTO n1 FROM subscription_events;
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_tick();
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n2 FROM subscription_events;
  PERFORM pg_temp.ok('T75 druhý tick nic nezdvojí (dedupe)', n1 = n2, n1 || ' → ' || n2);
  -- obnovení u2 převodem: objednávka „další období“ → zaplaceno → přetočení po konci
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  o := public.subscription_create_order(s2, 'renewal', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T76 objednávka obnovení zaplacena → renewal_paid_at, částka = roční START (další tarif)',
    (SELECT renewal_paid_at FROM subscriptions WHERE id = s2) IS NOT NULL AND (o->>'amount')::numeric = round(4490 * 12 * 0.92), o::text);
  UPDATE subscriptions SET ends_at = t - 1 WHERE id = s2;
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_tick();
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T77 po konci období přetočení: 2. období od dneška, parametry nového tarifu START',
    r.status = 'active' AND r.period_no = 2 AND r.starts_at = t AND r.plan_code = 'start' AND r.max_rental_days = 2
    AND r.renewal_paid_at IS NULL AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s2 AND type = 'renewed'),
    row(r.status, r.period_no, r.starts_at, r.plan_code)::text);
  SELECT array_agg(id) INTO ids FROM subscription_events WHERE notify AND processed_at IS NULL;
  PERFORM pg_temp.as_(NULL, 'service_role');
  n1 := public.subscription_events_mark(ids, 'timeout');
  n2 := public.subscription_events_mark(ids);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T78 subscription_events_mark: chyba = pokus +1, potom zpracováno',
    n1 = cardinality(ids) AND n2 = cardinality(ids) AND NOT EXISTS (SELECT 1 FROM subscription_events WHERE notify AND processed_at IS NULL),
    n1 || '/' || n2);
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  BEGIN PERFORM public.subscription_tick(); PERFORM pg_temp.ok('T78b zákazník tick nespustí', false, 'prošlo');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.ok('T78b zákazník tick nespustí', true, SQLERRM); END;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T70–T78 výjimka', false, SQLERRM);
END $$;
