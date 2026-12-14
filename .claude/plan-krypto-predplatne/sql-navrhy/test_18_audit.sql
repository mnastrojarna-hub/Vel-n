-- T400–T430: nálezy nezávislé kontroly (2026-12-14) — dny navíc odpuštěné obsluhou se nechtějí podruhé,
-- „pokračovat za běžnou cenu“ jen u skutečné kolize, validace admin_subscription_update
DO $$
DECLARE u uuid := pg_temp.mku(122); u2 uuid := pg_temp.mku(123); u3 uuid := pg_temp.mku(124); u4 uuid := pg_temp.mku(125);
  adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := public._sub_today();
  m uuid := pg_temp.mkm(150); m2 uuid := pg_temp.mkm(151, 1500); m3 uuid := pg_temp.mkm(152); m4 uuid := pg_temp.mkm(153);
  s uuid; s2 uuid; s3 uuid; s4 uuid; b uuid; b2 uuid; b3 uuid; b4 uuid; r bookings; sr subscriptions;
  v jsonb; v2 jsonb; v3 jsonb; v4 jsonb; v5 jsonb; v6 jsonb; v7 jsonb;
BEGIN
  -- (1a) obsluha prodlouží výpůjčku nad limit tarifu s výjimkou → 2 dny navíc za 0 Kč
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  b := (public.admin_create_subscription_booking(u, m, t + 5, t + 6)->>'booking_id')::uuid;
  v := public.admin_subscription_change_booking(b, NULL, t + 8, NULL, false, true, 'dva dny navíc zdarma — reklamace');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T400 výjimka obsluhy: dny nad limit zapsané jako odpuštěné (extra_days 2, waived 2), nic se neplatí',
    (v->>'saved')::boolean AND r.subscription_extra_days = 2 AND r.subscription_extra_waived = 2 AND r.subscription_extra_paid = 0
    AND r.total_price = 0 AND (r.end_date AT TIME ZONE 'Europe/Prague')::date = t + 8, v::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_change_booking(b, NULL, NULL, NULL, false, time '11:30');
  PERFORM pg_temp.as_(adm, 'authenticated');
  v2 := public.admin_subscription_change_booking(b, NULL, NULL, NULL, false, false, NULL, time '12:15');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T401 pozdější změna jen času (zákazník i obsluha bez výjimky): žádné payment_required, zapsáno, odpuštěné dny zůstávají',
    (v->>'success')::boolean AND NOT (v->>'payment_required')::boolean AND (v->>'net_diff')::numeric = 0
    AND (v2->>'saved')::boolean AND NOT COALESCE((v2->>'payment_required')::boolean, false)
    AND r.pickup_time = time '12:15' AND r.subscription_extra_days = 2 AND r.subscription_extra_waived = 2 AND r.total_price = 0,
    concat_ws(' ', v, v2));
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_change_booking(b, NULL, t + 9, NULL, true);
  v2 := public.subscription_change_booking(b, NULL, t + 9, NULL, false);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v3 := public.subscription_change_booking(b, NULL, t + 9, NULL, false, NULL, 1000, 'pi_T402');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T402 další den navíc: platí se JEN ten jeden den (1000), ne i dva odpuštěné',
    (v->>'payment_required')::boolean AND (v->>'net_diff')::numeric = 1000 AND (v->>'extra_days')::int = 3
    AND (v->>'extra_waived')::int = 2 AND (v->>'extra_payable_days')::int = 1
    AND (v2->>'payment_required')::boolean AND (v3->>'success')::boolean AND NOT (v3->>'payment_required')::boolean
    AND r.subscription_extra_days = 3 AND r.subscription_extra_waived = 2 AND r.subscription_extra_paid = 1000 AND r.total_price = 1000,
    concat_ws(' ', v, v2, v3));
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_change_booking(b, NULL, NULL, NULL, false, time '09:45');
  v2 := public.subscription_change_booking(b, NULL, t + 8, NULL, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T402b po zaplacení: změna času nic nechce; zkrácení o zaplacený den vrací právě ten den (odpuštěné zůstanou)',
    (v->>'success')::boolean AND NOT (v->>'payment_required')::boolean
    AND (SELECT subscription_extra_paid = 1000 AND total_price = 1000 FROM bookings WHERE id = b)
    AND (v2->>'refund_amount')::numeric = 1000 AND (v2->>'extra_waived')::int = 2 AND (v2->>'extra_payable_days')::int = 0,
    concat_ws(' ', v, v2));

  -- (1b) výpůjčka nad limit založená obsluhou s výjimkou
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_create_subscription_booking(u2, m2, t + 5, t + 8, '{}', true, 'čtyři dny na výjimku');
  b2 := (v->>'booking_id')::uuid;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v2 := public.subscription_change_booking(b2, NULL, NULL, NULL, false, time '14:00');
  v3 := public.subscription_change_booking(b2, NULL, t + 9, NULL, true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b2;
  SELECT * INTO sr FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T403 založení s výjimkou nad limit: odpuštěné dny zapsané; změna času zákazníkem bez platby; +1 den = cena jednoho dne (1500)',
    (v->>'success')::boolean AND v->'overridden' ? 'sub_too_long' AND (v->>'extra_waived')::int = 2
    AND r.subscription_extra_days = 2 AND r.subscription_extra_waived = 2 AND r.total_price = 0 AND r.pickup_time = time '14:00'
    AND (v2->>'success')::boolean AND NOT (v2->>'payment_required')::boolean
    AND (v3->>'payment_required')::boolean AND (v3->>'net_diff')::numeric = 1500, concat_ws(' ', v, v2, v3));
  PERFORM pg_temp.ok('T403b _sub_extra_need počítá stejně jako pravidlo délky v _sub_rules',
    public._sub_extra_need(sr, t + 5, t + 9, b2, NULL) = 3
    AND (public._sub_rules(sr, m2, t + 5, t + 9, b2, NULL, 0)->'params'->>'extra_days')::int = 3
    AND public._sub_extra_need(sr, t + 5, t + 6, b2, NULL) = 0, NULL);

  -- (1c) zaplacené dny navíc se neúčtují znovu ani po změně ceníku
  s3 := pg_temp.mksub(u3, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  b3 := (public.admin_create_subscription_booking(u3, m3, t + 5, t + 6)->>'booking_id')::uuid;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_change_booking(b3, NULL, t + 7, NULL, false, NULL, 1000, 'pi_T404');
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE motorcycles SET price_weekday = 2000, price_weekend = 2000, price_mon = 2000, price_tue = 2000, price_wed = 2000,
         price_thu = 2000, price_fri = 2000, price_sat = 2000, price_sun = 2000 WHERE id = m3;
  PERFORM pg_temp.as_(u3, 'authenticated');
  v2 := public.subscription_change_booking(b3, NULL, NULL, NULL, false, time '15:00');
  v3 := public.subscription_change_booking(b3, NULL, t + 8, NULL, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T404 zaplacený den navíc + zdražení: změna času nic nechce; další den = jen cena nového dne (2000), ne přecenění zaplaceného',
    (v->>'success')::boolean AND (v2->>'success')::boolean AND NOT (v2->>'payment_required')::boolean
    AND (SELECT subscription_extra_paid = 1000 AND subscription_extra_waived = 0 FROM bookings WHERE id = b3)
    AND (v3->>'net_diff')::numeric = 2000 AND (v3->>'extra_days')::int = 2, concat_ws(' ', v, v2, v3));

  -- (1d) jiné přebité pravidlo (pauza): změna jen času projde, změna termínu se posuzuje znovu
  s4 := pg_temp.mksub(u4, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  PERFORM public.admin_create_subscription_booking(u4, m4, t + 5, t + 6);
  v := public.admin_create_subscription_booking(u4, m4, t + 9, t + 10, '{}', true, 'pauza prominuta');
  b4 := (v->>'booking_id')::uuid;
  PERFORM pg_temp.as_(u4, 'authenticated');
  v2 := public.subscription_change_booking(b4, NULL, NULL, NULL, false, time '16:00');
  v3 := public.subscription_change_booking(b4, t + 10, t + 11, NULL, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T405 výpůjčka s prominutou pauzou: čas zákazník změní, posun termínu se posuzuje znovu (pauza)',
    (v->>'success')::boolean AND (v2->>'success')::boolean AND (SELECT pickup_time = time '16:00' FROM bookings WHERE id = b4)
    AND NOT (v3->>'success')::boolean AND v3->>'error' LIKE 'sub_pause%', concat_ws(' ', v, v2, v3));
  -- (1e) zákazník sám sloupec odpuštěných dnů nezapíše
  BEGIN
    PERFORM pg_temp.as_(u4, 'authenticated');
    UPDATE bookings SET subscription_extra_waived = 5 WHERE id = b4;
    PERFORM pg_temp.as_(NULL, NULL);
    PERFORM pg_temp.ok('T406 zákazník odpuštěné dny sám nezapíše', (SELECT subscription_extra_waived = 0 FROM bookings WHERE id = b4), NULL);
  EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.as_(NULL, NULL);
    PERFORM pg_temp.ok('T406 zákazník odpuštěné dny sám nezapíše', SQLERRM LIKE '%subscription_forbidden%' OR SQLSTATE = '42501', SQLERRM);
  END;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T400–T406 výjimka', false, SQLERRM);
END $$;

DO $$
DECLARE u uuid := pg_temp.mku(126); u2 uuid := pg_temp.mku(127); adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  t date := public._sub_today(); m uuid := pg_temp.mkm(154); s uuid; b uuid; v jsonb; v2 jsonb; v3 jsonb; v4 jsonb; n int;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  b := (public.admin_create_subscription_booking(u, m, t + 5, t + 6)->>'booking_id')::uuid;
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_conflict_to_commercial(b);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T410 „pokračovat za běžnou cenu“ u výpůjčky BEZ kolize: not_in_conflict, výpůjčka beze změny',
    NOT (v->>'success')::boolean AND v->>'error' = 'not_in_conflict'
    AND (SELECT status::text = 'reserved' AND subscription_id = s FROM bookings WHERE id = b)
    AND NOT EXISTS (SELECT 1 FROM booking_cancellations WHERE booking_id = b), v::text);
  UPDATE bookings SET subscription_conflict = 'pause' WHERE id = b;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_conflict_to_commercial(b);
  PERFORM pg_temp.as_(u, 'authenticated');
  v2 := public.subscription_conflict_to_commercial(b);
  v3 := public.subscription_conflict_to_commercial(b);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n FROM booking_cancellations WHERE booking_id = b;
  PERFORM pg_temp.ok('T411 se skutečnou kolizí: cizí not_found; vlastník → zrušeno + předvyplnění; opakování = already, nic podruhé',
    v->>'error' = 'not_found' AND (v2->>'success')::boolean AND NOT (v2->>'already')::boolean
    AND v2->'prefill'->>'moto_id' = m::text AND (v3->>'success')::boolean AND (v3->>'already')::boolean
    AND v3->'prefill' = v2->'prefill' AND n = 1 AND (SELECT status::text = 'cancelled' FROM bookings WHERE id = b),
    concat_ws(' ', v, v2, v3, n));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T410–T411 výjimka', false, SQLERRM);
END $$;

DO $$
DECLARE u uuid := pg_temp.mku(128); adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := public._sub_today(); s uuid;
  o subscriptions; r subscriptions; v jsonb; v2 jsonb; v3 jsonb; v4 jsonb; v5 jsonb; v6 jsonb; v7 jsonb; v8 jsonb; v9 jsonb; n int;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  SELECT * INTO o FROM subscriptions WHERE id = s;
  SELECT count(*) INTO n FROM subscription_events WHERE subscription_id = s AND type = 'admin_update';
  PERFORM pg_temp.as_(adm, 'authenticated');
  v  := public.admin_subscription_update(s, '{"max_rental_days": -3, "pause_days": -1}');
  v2 := public.admin_subscription_update(s, '{"max_rental_days": 2.5}');
  v3 := public.admin_subscription_update(s, '{"pause_days": "abc"}');
  v4 := public.admin_subscription_update(s, '{"pause_days": 5, "max_future_bookings": 0}');
  v5 := public.admin_subscription_update(s, '{"delivery_km_rate": -1}');
  v6 := public.admin_subscription_update(s, '{"ends_at": "neco"}');
  v7 := public.admin_subscription_update(s, '{"auto_renew": "mozna"}');
  v8 := public.admin_subscription_update(s, '{"max_rental_days": 61}');
  v9 := public.admin_subscription_update(s, '[1, 2]');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T420 admin_subscription_update: záporné / mimo rozsah / necelé / nečíselné / vadné datum → invalid_input + field + reason, žádná syrová chyba',
    v->>'error' = 'invalid_input' AND v->>'field' = 'max_rental_days' AND v->>'reason' = 'out_of_range'
    AND v2->>'error' = 'invalid_input' AND v2->>'field' = 'max_rental_days' AND v2->>'reason' = 'not_an_integer'
    AND v3->>'field' = 'pause_days' AND v3->>'reason' = 'not_a_number'
    AND v4->>'field' = 'max_future_bookings' AND v4->>'reason' = 'out_of_range'
    AND v5->>'field' = 'delivery_km_rate' AND v5->>'reason' = 'out_of_range'
    AND v6->>'field' = 'ends_at' AND v6->>'reason' = 'not_a_date'
    AND v7->>'field' = 'auto_renew' AND v7->>'reason' = 'not_a_boolean'
    AND v8->>'reason' = 'out_of_range' AND v9->>'error' = 'invalid_input', concat_ws(' ', v, v2, v3, v4, v5, v6, v7, v8, v9));
  PERFORM pg_temp.ok('T420b při odmítnutí se nezapíše NIC (ani platná pole téhož volání), žádná událost admin_update',
    r.max_rental_days = o.max_rental_days AND r.pause_days = o.pause_days AND r.max_future_bookings = o.max_future_bookings
    AND r.delivery_km_rate = o.delivery_km_rate AND r.ends_at = o.ends_at AND r.auto_renew = o.auto_renew
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'admin_update') = n, NULL);
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_update(s, jsonb_build_object('max_rental_days', 5, 'pause_days', '3', 'max_future_bookings', null,
         'delivery_base_fee', null, 'delivery_km_rate', 12.5, 'auto_renew', false, 'ends_at', (o.ends_at + 30)::text), 'prodloužení');
  v2 := public.admin_subscription_save_plan('start', '{"max_rental_days": 2.5}');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T421 platné hodnoty se uloží (číslo i číslo v textu), null = beze změny; tarif: necelé dny odmítnuty stejně',
    (v->>'success')::boolean AND r.max_rental_days = 5 AND r.pause_days = 3 AND r.max_future_bookings = o.max_future_bookings
    AND r.delivery_km_rate = 12.5 AND r.delivery_base_fee IS NULL AND NOT r.auto_renew AND r.ends_at = o.ends_at + 30
    AND r.paid_until = o.ends_at + 30
    AND v2->>'error' = 'invalid_input' AND v2->>'field' = 'max_rental_days' AND v2->>'reason' = 'not_an_integer'
    AND (SELECT max_rental_days = 2 FROM subscription_plans WHERE code = 'start'), concat_ws(' ', v, v2));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T420–T421 výjimka', false, SQLERRM);
END $$;

-- Rezervace s přistavením, u které „použít předplatné“ zrušilo rozpracovanou platbu převodem (R1-1): zbývá zaplatit
-- přistavení → zůstává čekající; nezaplatí-li zákazník, běžný úklid nezaplacených ji zruší jako každou jinou.
DO $$
DECLARE u uuid := pg_temp.mku(129); t date := public._sub_today(); m uuid := pg_temp.mkm(155, 1000, true); s uuid; b uuid; bk uuid;
  v jsonb; r bookings; r2 bookings;
BEGIN
  s := pg_temp.mksub(u, 'premium', 'annual', 'bank', t - 100);
  b := pg_temp.mkb(u, m, t + 5, t + 6, 'pending', 'unpaid', 5000,
         '{"source":"web","pickup_method":"delivery","pickup_address":"Praha 1","lat":50.08,"lng":14.42,"delivery_fee":3000}');
  UPDATE bookings SET payment_vs = '9912345690', pay_channel = 'qr', qr_requested_at = now() WHERE id = b;
  INSERT INTO bank_payment_requests (kind, vs, amount, booking_id, expires_at) VALUES ('booking_change', '9912345691', 5000, b, now() + interval '1 day')
  RETURNING id INTO bk;
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b;
  UPDATE bookings SET created_at = now() - interval '5 hours', qr_requested_at = now() - interval '5 hours' WHERE id = b;
  PERFORM public.auto_cancel_expired_pending();
  SELECT * INTO r2 FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T430 po „použít předplatné“ zbývá zaplatit přistavení → čekající; nezaplacenou zruší běžný úklid (nezůstane viset)',
    (v->>'success')::boolean AND r.status::text = 'pending' AND r.payment_status::text = 'unpaid' AND r.total_price > 0
    AND r.subscription_id = s AND r.payment_vs IS NULL AND (SELECT status FROM bank_payment_requests WHERE id = bk) = 'cancelled'
    AND r2.status::text = 'cancelled', concat_ws(' ', v, r.status, r.total_price, r2.status, r2.cancellation_reason));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T430 výjimka', false, SQLERRM);
END $$;
