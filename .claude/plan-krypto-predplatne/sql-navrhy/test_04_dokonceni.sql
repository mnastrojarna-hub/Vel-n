-- T50–T56: dokončení výpůjčky — konečná faktura, poděkování, kód VRACENI jen za 1.–3. jízdu, věrnost (P-V, P11b 4.1, 8.2, P1 R7)
DO $$
DECLARE b2 uuid := NULLIF(current_setting('test.b2', true), '')::uuid; t date := public._sub_today(); b uuid; i int; s5 uuid;
  v_items jsonb; v_codes int[] := '{}'; n int;
BEGIN
  PERFORM pg_temp.as_(NULL, NULL);
  -- b2 (u2) dokončena v test_03 s cenou 0
  PERFORM pg_temp.ok('T50 výpůjčka z předplatného za 0 Kč: žádná KF na 0 Kč',
    NOT EXISTS (SELECT 1 FROM invoices WHERE booking_id = b2 AND type = 'final'), NULL);
  PERFORM pg_temp.ok('T50b … ale poděkování booking_completed bez slevového kódu (subscription = true)',
    EXISTS (SELECT 1 FROM pg_temp.http_calls WHERE url LIKE '%send-booking-email' AND body->>'booking_id' = b2::text
            AND body->>'type' = 'booking_completed' AND body->>'discount_code' = '' AND (body->>'subscription')::boolean), NULL);
  PERFORM pg_temp.ok('T50c … a žádný kód VRACENI', NOT EXISTS (SELECT 1 FROM promo_codes
    WHERE code = 'VRACENI-' || upper(right(replace(b2::text, '-', ''), 8))), NULL);
  -- placené dny navíc → KF se dvěma řádky (nájem hrazený předplatným za 0 + dny navíc)
  SELECT id INTO s5 FROM subscriptions WHERE user_id = '55555555-5555-5555-5555-555555555555' AND status = 'active';
  INSERT INTO bookings (user_id, moto_id, start_date, end_date, status, payment_status, payment_method, total_price, pickup_time,
                        subscription_id, subscription_list_price, subscription_extra_days, subscription_extra_paid, picked_up_at)
  VALUES ('55555555-5555-5555-5555-555555555555', 'd0000000-0000-0000-0000-000000000003', t - 20, t - 12, 'active', 'paid',
          'subscription', 4000, '09:00', s5, 18000, 2, 4000, now() - interval '20 days') RETURNING id INTO b;
  UPDATE bookings SET status = 'completed', returned_at = now() - interval '12 days' WHERE id = b;
  SELECT items INTO v_items FROM invoices WHERE booking_id = b AND type = 'final';
  PERFORM pg_temp.ok('T51 KF předplatného: řádek „hrazeno předplatným“ za 0 + „Dny navíc nad limit tarifu (2)“',
    (v_items::text LIKE '%hrazeno předplatným%' AND v_items::text LIKE '%Dny navíc nad limit tarifu (2)%')
    OR (v_items::text LIKE '%zdarma v rámci vašeho předplatného (tarif%' AND v_items::text LIKE '%Dny navíc nad limit tarifu%: 2 dny%'),   -- od 20261215b7d
    left(COALESCE(v_items::text, 'bez KF'), 160));
  PERFORM pg_temp.ok('T51b ani placená výpůjčka z předplatného nedává VRACENI', NOT EXISTS (SELECT 1 FROM promo_codes
    WHERE code = 'VRACENI-' || upper(right(replace(b::text, '-', ''), 8))), NULL);
  PERFORM pg_temp.ok('T52 výpůjčky z předplatného bez věrnostních bodů', public._loyalty_raw_points('55555555-5555-5555-5555-555555555555') = 0,
    public._loyalty_raw_points('55555555-5555-5555-5555-555555555555')::text);
  -- běžný zákazník u4: 4 dokončené jízdy → VRACENI jen za první 3
  FOR i IN 1..4 LOOP
    INSERT INTO bookings (user_id, moto_id, start_date, end_date, status, payment_status, total_price, pickup_time, picked_up_at)
    VALUES ('44444444-4444-4444-4444-444444444444', 'd0000000-0000-0000-0000-000000000004', t - 100 + i * 10, t - 99 + i * 10,
            'active', 'paid', 2400, '09:00', now() - interval '90 days') RETURNING id INTO b;
    UPDATE bookings SET status = 'completed', returned_at = now() - interval '80 days' WHERE id = b;
    SELECT count(*) INTO n FROM promo_codes WHERE code = 'VRACENI-' || upper(right(replace(b::text, '-', ''), 8));
    v_codes := v_codes || n;
  END LOOP;
  PERFORM pg_temp.ok('T53 kód VRACENI za 1., 2. a 3. jízdu, za 4. už ne (P-V)', v_codes = ARRAY[1, 1, 1, 0], v_codes::text);
  PERFORM pg_temp.ok('T53b KF běžné jízdy vzniká dál', (SELECT count(*) FROM invoices i JOIN bookings bk ON bk.id = i.booking_id
    WHERE bk.user_id = '44444444-4444-4444-4444-444444444444' AND i.type = 'final') = 4, NULL);
  PERFORM pg_temp.ok('T54 věrnostní body běžných jízd beze změny', public._loyalty_raw_points('44444444-4444-4444-4444-444444444444') = 4,
    public._loyalty_raw_points('44444444-4444-4444-4444-444444444444')::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T50–T54 výjimka', false, SQLERRM);
END $$;
