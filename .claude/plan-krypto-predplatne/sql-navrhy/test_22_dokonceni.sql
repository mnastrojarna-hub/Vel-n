-- T490–T509: brána platby u výměny motorky, doklad na strženou částku, SOS — vratka / opětovné přidání odvozu,
-- opakované volání obsluhy, kontrola dopravy předplatitele před rezervací (supabase/migrations/20261215b8a–b8c).
-- Bez b8 se zkoušky přeskočí.
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := public._sub_today();
  u uuid := pg_temp.mku(190); u2 uuid := pg_temp.mku(191); u3 uuid := pg_temp.mku(192); u4 uuid := pg_temp.mku(193); u5 uuid := pg_temp.mku(194);
  m uuid := pg_temp.mkm(250); md uuid := pg_temp.mkm(251, 1400); m2 uuid := pg_temp.mkm(252); m3 uuid := pg_temp.mkm(253);
  m4 uuid := pg_temp.mkm(254); mc uuid := pg_temp.mkm(255, 1003); m5 uuid := pg_temp.mkm(256); m6 uuid := pg_temp.mkm(257); m7 uuid := pg_temp.mkm(258, 1000.3); md2 uuid := pg_temp.mkm(259, 1400);
  b uuid; v jsonb; p jsonb; a bookings; a0 bookings; n bookings; cnt int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'split_booking_moto_swap' AND prosrc LIKE '%payment_required%') THEN RETURN; END IF;
  -- (1) zákazník, dražší motorka, ostrý běh bez platby → odmítnuto, nic se nezmění
  b := pg_temp.mkb(u, m, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  SELECT * INTO a0 FROM bookings WHERE id = b;
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.split_booking_moto_swap(b, md, t + 6, NULL, true);
  PERFORM pg_temp.ok('T490 zákazník, suchý běh: doplatek 1200 se spočítá jako dosud', (v->>'success')::boolean AND (v->>'net')::numeric = 1200, v::text);
  v := public.split_booking_moto_swap(b, md, t + 6, NULL, false, true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T491 zákazník, ostrý běh s doplatkem bez platby → payment_required s částkou; rezervace beze změny, žádná navazující',
    v->>'success' = 'false' AND v->>'error' = 'payment_required' AND (v->>'net')::numeric = 1200 AND (v->>'threshold')::numeric = 1
    AND to_jsonb(a) = to_jsonb(a0) AND NOT EXISTS (SELECT 1 FROM bookings WHERE continues_booking_id = b), v::text);
  -- zákazník si nepomůže ani podvrženou „platbou“ (p_paid / p_payment_ref od zákazníka nic neznamená)
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.split_booking_moto_swap(b, md, t + 6, NULL, false, false, 0, 1200, 'pi_fake');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T492 zákazník s vlastním p_paid / p_payment_ref → stále payment_required',
    v->>'error' = 'payment_required' AND NOT EXISTS (SELECT 1 FROM bookings WHERE continues_booking_id = b), v::text);
  -- server po platbě
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.split_booking_moto_swap(b, md, t + 6, NULL, false, false, 0, 1200, 'pi_T493');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T493 server po platbě (service_role, p_paid, p_payment_ref) výměnu zapíše: A 3000 + B 4200',
    (v->>'success')::boolean AND a.total_price = 3000 AND n.total_price = 4200 AND n.payment_status::text = 'paid', v::text);
  -- obsluha bez platby (jako dosud)
  b := pg_temp.mkb(u2, m2, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.split_booking_moto_swap(b, mc, t + 6, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T494 obsluha: výměna s doplatkem se zapíše jako dosud', (v->>'success')::boolean AND (v->>'net')::numeric = 9
    AND EXISTS (SELECT 1 FROM bookings WHERE continues_booking_id = b), v::text);
  -- zákazník: stejná cena → projde; levnější s vratkou → projde
  b := pg_temp.mkb(u3, m3, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  PERFORM pg_temp.as_(u3, 'authenticated');
  v := public.split_booking_moto_swap(b, m4, t + 6, NULL, false, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T495 zákazník, stejně drahá motorka (doplatek 0) → zapíše se bez platby jako dosud', (v->>'success')::boolean AND (v->>'net')::numeric = 0, v::text);
  b := pg_temp.mkb(u4, md2, t + 3, t + 8, 'reserved', 'paid', 8400, '{"source":"web"}');
  PERFORM pg_temp.as_(u4, 'authenticated');
  v := public.split_booking_moto_swap(b, m5, t + 6, NULL, false, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T496 zákazník, levnější motorka s vratkou → zapíše se jako dosud', (v->>'success')::boolean AND (v->>'net')::numeric = -1200
    AND (v->>'refund_amount')::numeric = 1200, v::text);
  -- doplatek do 1 Kč (D1: neúčtuje se) → zákazník projde
  b := pg_temp.mkb(u5, m6, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  PERFORM pg_temp.as_(u5, 'authenticated');
  v := public.split_booking_moto_swap(b, m7, t + 6, NULL, false, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T497 zákazník, doplatek do 1 Kč (neúčtuje se) → zapíše se, cena se o nezaplacené haléře nezvýší a mail nehlásí doplatek',
    (v->>'success')::boolean AND (v->>'net')::numeric BETWEEN 0.01 AND 1
    AND (SELECT sum(total_price) = 6000 FROM bookings WHERE id IN (b, (v->>'new_booking_id')::uuid))
    AND (SELECT (body->>'price_difference')::numeric = 0 FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text
          ORDER BY 1 LIMIT 1), v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T490–T497 výjimka', false, SQLERRM);
END $$;

-- doklad na skutečně strženou částku (dorovnání na 15 Kč) a odpuštěný doplatek
DO $$
DECLARE t date := public._sub_today(); u uuid := pg_temp.mku(195); u2 uuid := pg_temp.mku(196);
  m uuid := pg_temp.mkm(260); mc uuid := pg_temp.mkm(261, 1003); m2 uuid := pg_temp.mkm(262); m7 uuid := pg_temp.mkm(263, 1000.3);
  b uuid; v jsonb; p jsonb; a bookings; n bookings; e jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'split_booking_moto_swap' AND prosrc LIKE '%payment_required%') THEN RETURN; END IF;
  b := pg_temp.mkb(u, m, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.split_booking_moto_swap(b, mc, t + 6, NULL, false, false, 0, 15, 'pi_T498');   -- doplatek 9 Kč, kartou strženo 15
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  e := a.modification_history -> -1;
  PERFORM pg_temp.ok('T498 doplatek 9 Kč stržený jako 15 Kč: mail nese 15 (→ doklad o platbě na celou strženou částku), záznam výměny nese dorovnání 6',
    (v->>'success')::boolean AND (v->>'net')::numeric = 9 AND (p->>'price_difference')::numeric = 15 AND (e->>'card_rounding')::numeric = 6
    AND (e->>'price_diff')::numeric = 15 AND a.total_price + n.total_price = 6000 + 15 AND n.card_rounding = 6, concat_ws(' ', v, p->>'price_difference', e));
  b := pg_temp.mkb(u2, m2, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.split_booking_moto_swap(b, m7, t + 6, NULL, false, false, 0, 0, 'free_T499');     -- doplatek 0,90 Kč odpuštěn
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  PERFORM pg_temp.ok('T499 odpuštěný doplatek do 1 Kč: mail nese rozdíl 0 (žádný doklad na nezaplacenou částku), součet cen beze změny',
    (v->>'success')::boolean AND (p->>'price_difference')::numeric = 0 AND a.total_price + n.total_price = 6000, concat_ws(' ', v, p->>'price_difference', a.total_price, n.total_price));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T498–T499 výjimka', false, SQLERRM);
END $$;

-- SOS: zrušení odvozu vrací poplatek z původní (jednou), opětovné přidání, opakované volání obsluhy
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := CURRENT_DATE; u uuid := pg_temp.mku(197); u2 uuid := pg_temp.mku(198); u3 uuid := pg_temp.mku(199);
  m uuid := pg_temp.mkm(264); r uuid := pg_temp.mkm(265); r2 uuid := pg_temp.mkm(266); m2 uuid := pg_temp.mkm(267); r3 uuid := pg_temp.mkm(268);
  m3 uuid := pg_temp.mkm(269); r4 uuid := pg_temp.mkm(270); r5 uuid := pg_temp.mkm(271);
  b uuid; nb uuid; i uuid; i2 uuid; v jsonb; v2 jsonb; x jsonb; y jsonb; z jsonb; n bookings; o bookings; fl numeric; msg text; cnt int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_sos_return_fee_credit') THEN RETURN; END IF;
  -- původní: odvoz 1800 v delivery_fee, zaplaceno dokladem 7800
  b := pg_temp.mkb(u, m, t - 2, t + 3, 'reserved', 'paid', 7800, '{"source":"app"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6, delivery_fee = 1800 WHERE id = b;
  INSERT INTO invoices (number, type, customer_id, booking_id, items, subtotal, tax_amount, total, issue_date, due_date, status, source)
  VALUES ('DP-T500', 'payment_receipt', u, b, '[]'::jsonb, 7800, 0, 7800, current_date, current_date, 'paid', 'test');
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u, b, 'breakdown_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.sos_swap_bookings(i, r, 'Náhradní', 0, 0, true);
  nb := (v->>'replacement_booking_id')::uuid;
  v2 := public.sos_swap_bookings(i, r2, 'Náhradní 2', 0, 0, true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO cnt FROM bookings WHERE user_id = u AND sos_replacement;
  PERFORM pg_temp.ok('T500 obsluha zavolá SOS výměnu pro tentýž incident podruhé → vrátí se existující náhradní, žádná náhrada náhrady',
    (v->>'success')::boolean AND (v2->>'success')::boolean AND (v2->>'already_existed')::boolean AND (v2->>'replacement_booking_id')::uuid = nb AND cnt = 1, concat_ws(' ', v2, cnt));
  fl := public._delivery_fee_floor(49.2, 16.61, 2);
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(u, 'authenticated');
  z := public.apply_booking_changes(p_booking_id => nb, p_new_return_method => 'store', p_dry_run => false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO n FROM bookings WHERE id = nb; SELECT * INTO o FROM bookings WHERE id = b;
  SELECT message INTO msg FROM admin_messages WHERE user_id = u AND title = 'Odvoz motorky zrušen' LIMIT 1;
  PERFORM pg_temp.ok('T501 zrušení odvozu na náhradní: poplatek 1800 se vrací z původní rezervace (jako u běžné rezervace) — cena 7800 → 6000, vratka 1800 jednou, zpráva zákazníkovi',
    (z->>'success')::boolean AND n.return_method = 'store' AND n.total_price = 0 AND o.total_price = 6000 AND o.delivery_fee = 0
    AND (SELECT count(*) = 1 AND min((body->>'amount')::numeric) = 1800 FROM pg_temp.http_calls WHERE url LIKE '%process-refund%' AND body->>'booking_id' = b::text)
    AND NOT EXISTS (SELECT 1 FROM pg_temp.http_calls WHERE url LIKE '%process-refund%' AND body->>'booking_id' = nb::text)
    AND public._sos_return_fee_credit(nb) = 0 AND msg LIKE '%1800 Kč%', concat_ws(' ', z->>'success', n.total_price, o.total_price, o.delivery_fee, msg));
  -- znovu přidat: kredit je po vratce 0 → platí se celá cena; znovu zrušit → vrací se jen to, co náhradní sama zaplatila
  PERFORM pg_temp.as_(u, 'authenticated');
  x := public.apply_booking_changes(p_booking_id => nb, p_new_return_method => 'delivery', p_new_return_address => 'Brno, Jiná 9',
         p_new_return_lat => 49.2, p_new_return_lng => 16.61, p_dry_run => true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T502 po vratce: opětovné přidání odvozu stojí celou cenu (nic není zdarma podruhé), původní rezervace už nic nevrací',
    (x->>'success')::boolean AND (x->>'net_diff')::numeric = fl AND o.total_price = 6000, concat_ws(' ', fl, x->>'net_diff'));

  -- (2) poplatek ve webové položce (booking_extras): zrušení nevrací (jako běžná webová rezervace), opětovné přidání doplácí jen rozdíl
  b := pg_temp.mkb(u2, m2, t - 2, t + 3, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6, extras_price = 1800 WHERE id = b;
  INSERT INTO booking_extras (booking_id, name, unit_price, quantity) VALUES (b, 'Vrácení motorky na adresu', 1800, 1);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u2, b, 'breakdown_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.sos_swap_bookings(i, r3, 'Náhradní', 0, 0, true);
  nb := (v->>'replacement_booking_id')::uuid;
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(u2, 'authenticated');
  z := public.apply_booking_changes(p_booking_id => nb, p_new_return_method => 'store', p_dry_run => false);
  x := public.apply_booking_changes(p_booking_id => nb, p_new_return_method => 'delivery', p_new_return_address => 'Brno, Jiná 9',
         p_new_return_lat => 49.2, p_new_return_lng => 16.61, p_dry_run => true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO o FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T503 poplatek ve webové položce: zrušení nic nevrací (jako běžná webová rezervace), opětovné přidání doplácí jen rozdíl proti zaplacenému poplatku',
    (z->>'success')::boolean AND o.total_price = 7800 AND NOT EXISTS (SELECT 1 FROM pg_temp.http_calls WHERE url LIKE '%process-refund%')
    AND public._sos_return_fee_credit(nb) = 1800 AND (x->>'success')::boolean AND (x->>'net_diff')::numeric = fl - 1800,
    concat_ws(' ', o.total_price, public._sos_return_fee_credit(nb), fl, x->>'net_diff'));

  -- (3) nový incident na náhradní rezervaci funguje dál
  b := pg_temp.mkb(u3, m3, t - 2, t + 3, 'reserved', 'paid', 6000, '{"source":"app"}');
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u3, b, 'breakdown_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.sos_swap_bookings(i, r4, 'Náhradní', 0, 0, true);
  nb := (v->>'replacement_booking_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u3, nb, 'breakdown_major') RETURNING id INTO i2;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v2 := public.sos_swap_bookings(i2, r5, 'Náhradní druhá', 0, 0, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T504 nový incident na náhradní motorce: založí se další náhradní (jiný incident ≠ opakované volání)',
    (v2->>'success')::boolean AND (v2->>'replacement_booking_id')::uuid <> nb AND NOT COALESCE((v2->>'already_existed')::boolean, false)
    AND (SELECT moto_id = r5 AND replacement_for_booking_id = nb FROM bookings WHERE id = (v2->>'replacement_booking_id')::uuid), v2::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM public._sub_rpc(false); PERFORM pg_temp.ok('T500–T504 výjimka', false, SQLERRM);
END $$;

-- kontrola dopravy předplatitele před založením rezervace
DO $$
DECLARE t date := public._sub_today(); u uuid := pg_temp.mku(200); u2 uuid := pg_temp.mku(201); m uuid := pg_temp.mkm(272); ms uuid := pg_temp.mkm(273, 1000, true);
  s uuid; v jsonb; q jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'subscription_delivery_check') THEN RETURN; END IF;
  s := pg_temp.mksub(u, 'premium');
  UPDATE app_settings SET value = value || '{"self_service_delivery": false}'::jsonb WHERE key = 'subscription';
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_delivery_check(p_moto_id => m, p_pickup_delivery => true, p_pickup_lat => 49.19, p_pickup_lng => 16.6, p_pickup_fee => 2200);
  PERFORM pg_temp.ok('T505 samoobslužná pobočka, přistavení vypnuté → self_service_no_delivery ještě před rezervací',
    v->>'ok' = 'false' AND v->>'code' = 'self_service_no_delivery' AND v->>'delivery_refusal' = 'self_service_no_delivery'
    AND v->'params'->>'branch_type' = 'samoobslužná' AND v->'params'->>'plan_name' = 'PREMIUM', v::text);
  v := public.subscription_delivery_check(p_moto_id => ms, p_pickup_delivery => true, p_pickup_lat => 49.19, p_pickup_lng => 16.6, p_pickup_fee => 2200,
         p_return_delivery => true, p_return_lat => 49.19, p_return_lng => 16.6, p_return_fee => 2200);
  q := public.subscription_delivery_quote(2200, 2200);
  PERFORM pg_temp.ok('T506 obslužná pobočka v ČR → projde, cena obou stran = subscription_delivery_quote',
    (v->>'ok')::boolean AND v->>'delivery_refusal' IS NULL AND (v->>'amount')::numeric = (q->>'amount')::numeric AND (v->>'amount')::numeric > 0, concat_ws(' ', v, q));
  v := public.subscription_delivery_check(p_moto_id => ms, p_return_delivery => true, p_return_lat => 48.2, p_return_lng => 16.37);
  PERFORM pg_temp.ok('T507 odvoz mimo ČR → outside_cz', v->>'code' = 'outside_cz' AND v->>'delivery_refusal' = 'outside_cz', v::text);
  v := public.subscription_delivery_check(p_moto_id => m);
  PERFORM pg_temp.ok('T508 bez dopravy → ok, žádné odmítnutí', (v->>'ok')::boolean AND v->>'delivery_refusal' IS NULL, v::text);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_delivery_check(p_moto_id => m, p_pickup_delivery => true);
  PERFORM pg_temp.as_(NULL, 'anon');
  q := NULL; BEGIN q := public.subscription_delivery_check(p_moto_id => m); EXCEPTION WHEN insufficient_privilege THEN q := '{"denied":true}'::jsonb; END;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T509 bez předplatného → sub_none; nepřihlášený funkci nezavolá', v->>'code' = 'sub_none' AND (q->>'denied')::boolean, concat_ws(' ', v, q));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T505–T509 výjimka', false, SQLERRM);
END $$;
