-- T10–T22: výpůjčka z předplatného, kontroly tarifu, doprava předplatitele, pojistka (P2 §2, P9 §2, P11a 2.x, P11b 3.7, 8.1)
-- u1 = START (2 dny, pauza 9, jen samoobslužné) z test_01; u5 = PREMIUM (Velín, zaplaceno, čerpá hned)
DO $$
DECLARE v jsonb; b uuid; b2 uuid; t date := public._sub_today(); r bookings;
BEGIN
  b := pg_temp.mkb('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', t + 2, t + 3, 'pending', 'unpaid', 2800);
  INSERT INTO booking_extras (booking_id, name, unit_price) VALUES (b, 'Vozík na motorku', 500), (b, 'Helma', 300);
  PERFORM set_config('test.b1', b::text, false);
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T10 výpůjčka z předplatného: 0 Kč, potvrzená, vozík i výbava zdarma (P11b 8.1)',
    (v->>'success')::boolean AND r.total_price = 0 AND r.status = 'reserved' AND r.payment_status = 'paid'
    AND r.payment_method = 'subscription' AND r.subscription_list_price = 2000
    AND NOT EXISTS (SELECT 1 FROM booking_extras WHERE booking_id = b AND unit_price <> 0), v::text);
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.ok('T10b opakované uplatnění = idempotentní', (v->>'already')::boolean, v::text);
  v := public.subscription_check_booking('d0000000-0000-0000-0000-000000000001', t + 30, t + 33, NULL);
  PERFORM pg_temp.ok('T11 4 dny na START → sub_too_long + cena dnů navíc', v->>'code' = 'sub_too_long'
    AND (v->'params'->>'extra_days')::int = 2 AND (v->'params'->>'extra_price')::numeric = 2000, v::text);
  v := public.subscription_check_booking('d0000000-0000-0000-0000-000000000001', t + 6, t + 7, NULL);
  PERFORM pg_temp.ok('T12 pauza 9 dní po výpůjčce → sub_pause + nejbližší možný den', v->>'code' IN ('sub_pause', 'sub_pause_between')
    AND (v->>'next_possible_date')::date >= t + 13, v::text);
  v := public.subscription_check_booking('d0000000-0000-0000-0000-000000000003', t + 40, t + 41, NULL);
  PERFORM pg_temp.ok('T13 START na obslužné pobočce → sub_branch', v->>'code' = 'sub_branch', v::text);
  -- rozjetá platba jinou záložkou
  b2 := pg_temp.mkb('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000004', t + 50, t + 51);
  UPDATE bookings SET checkout_started_at = now() WHERE id = b2;
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.apply_subscription_to_booking(b2);
  PERFORM pg_temp.ok('T14 rozjetá platba → payment_in_progress (P11a 2.5)', v->>'error' = 'payment_in_progress', v::text);
  -- doprava ze samoobsluhy při vypnutém SD
  b2 := pg_temp.mkb('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000004', t + 70, t + 71, 'pending', 'unpaid', 3200,
         '{"pickup_method":"delivery","pickup_address":"Brno 1","lat":49.19,"lng":16.6,"delivery_fee":2200}');
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.apply_subscription_to_booking(b2);
  PERFORM pg_temp.ok('T15 přistavení ze samoobslužné pobočky (SD vypnuto) → self_service_no_delivery', v->>'error' = 'self_service_no_delivery', v::text);
  v := public.apply_subscriber_delivery(b2);
  PERFORM pg_temp.ok('T15b apply_subscriber_delivery totéž jen jako důvod', v->>'reason' = 'self_service_no_delivery', v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T10–T15 výjimka', false, SQLERRM);
END $$;

DO $$
DECLARE v jsonb; b uuid; t date := public._sub_today(); r bookings;
BEGIN
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v := public.admin_subscription_create('55555555-5555-5555-5555-555555555555', 'premium', 'annual', 'bank', true, NULL, 'bank', true, 'test');
  PERFORM pg_temp.ok('T16 Velín založí PREMIUM zaplacené, čerpat hned', (v->>'success')::boolean
    AND (SELECT usable_from FROM subscriptions WHERE user_id = '55555555-5555-5555-5555-555555555555' AND status = 'active') = t, v::text);
  -- doprava z obslužné pobočky: 1 strana, běžně 3000 (1000 + 50 km × 40) → PREMIUM 10 Kč/km = 1000 + 2000 × 10/40 = 1500
  b := pg_temp.mkb('55555555-5555-5555-5555-555555555555', 'd0000000-0000-0000-0000-000000000003', t + 3, t + 5, 'pending', 'unpaid', 9000,
         '{"pickup_method":"delivery","pickup_address":"Praha 1","lat":50.08,"lng":14.42,"delivery_fee":3000}');
  PERFORM set_config('test.b5', b::text, false);
  PERFORM pg_temp.as_('55555555-5555-5555-5555-555555555555', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T17 PREMIUM s přistavením: platí jen dopravu sazbou tarifu, zůstává k zaplacení',
    (v->>'success')::boolean AND r.delivery_fee = 1500 AND r.total_price = 1500 AND r.status = 'pending'
    AND r.payment_status = 'unpaid' AND r.delivery_km_rate = 10, v::text || ' fee=' || r.delivery_fee);
  -- nepředplatitel: nic
  b := pg_temp.mkb('22222222-2222-2222-2222-222222222222', 'd0000000-0000-0000-0000-000000000003', t + 20, t + 22, 'pending', 'unpaid', 9000,
         '{"pickup_method":"delivery","pickup_address":"Praha 1","lat":50.08,"lng":14.42,"delivery_fee":3000}');
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.apply_subscriber_delivery(b);
  PERFORM pg_temp.ok('T18 bez předplatného: apply_subscriber_delivery → no_subscription', v->>'reason' = 'no_subscription', v::text);
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.ok('T18b bez předplatného: apply_subscription_to_booking → sub_none', v->>'error' = 'sub_none', v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T16–T18 výjimka', false, SQLERRM);
END $$;

-- Pojistka trg_zzy_subscription_guard (P11a 3.x): přímé zápisy mimo RPC
DO $$
DECLARE b uuid := NULLIF(current_setting('test.b1', true), '')::uuid; b5 uuid := NULLIF(current_setting('test.b5', true), '')::uuid; m text; n int;
BEGIN
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  BEGIN UPDATE bookings SET total_price = 100 WHERE id = b; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T19 zákazník mění cenu výpůjčky z předplatného → zamítnuto', m LIKE '%subscription_change_only_via_rpc%', m);
  PERFORM pg_temp.as_(NULL, 'service_role');
  BEGIN UPDATE bookings SET subscription_id = NULL WHERE id = b; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T19b service_role nesmí odpojit předplatné → subscription_forbidden', m LIKE '%subscription_forbidden%', m);
  BEGIN UPDATE bookings SET end_date = end_date + interval '1 day' WHERE id = b; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T19c ani service_role neprodlouží mimo RPC', m LIKE '%subscription_change_only_via_rpc%', m);
  BEGIN UPDATE bookings SET notes = 'pozn' WHERE id = b; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T19d nesouvisející sloupec (notes) projde', m = 'prošlo', m);
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  BEGIN
    INSERT INTO bookings (user_id, moto_id, start_date, end_date, total_price, subscription_id)
    VALUES ('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', current_date + 90, current_date + 91, 0,
            (SELECT subscription_id FROM bookings WHERE id = b));
    m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T19e INSERT rovnou se subscription_id → subscription_forbidden', m LIKE '%subscription_forbidden%', m);
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  BEGIN UPDATE bookings SET end_date = end_date + interval '1 day' WHERE id = b; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  SELECT count(*) INTO n FROM subscription_events WHERE booking_id = b AND type = 'admin_change';
  PERFORM pg_temp.ok('T19f admin smí změnit termín přímo → událost admin_change', m = 'prošlo' AND n = 1, m || ' / ' || n);
  UPDATE bookings SET end_date = end_date - interval '1 day' WHERE id = b;
  -- výjimka „jen doprava“ (P11b 3.7): stejná rezervace, mění se jen doprava a cena o tentýž rozdíl
  PERFORM pg_temp.as_(NULL, 'service_role');
  BEGIN UPDATE bookings SET delivery_fee = delivery_fee + 200, total_price = total_price + 200 WHERE id = b5; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T20 změna jen dopravy (Δcena = Δdoprava) projde', m = 'prošlo', m);
  BEGIN UPDATE bookings SET delivery_fee = delivery_fee + 200, total_price = total_price + 300 WHERE id = b5; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T20b Δcena ≠ Δdoprava → zamítnuto', m LIKE '%subscription_change_only_via_rpc%', m);
  UPDATE bookings SET delivery_fee = delivery_fee - 200, total_price = total_price - 200 WHERE id = b5;
END $$;
