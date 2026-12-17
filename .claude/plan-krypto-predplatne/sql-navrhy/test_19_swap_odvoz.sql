-- T440–T446: běžná (nepředplatitelská) výměna motorky rozdělením — sjednaný odvoz přechází na část B
-- (20261215b2_swap_return_leg_to_new_part.sql, rozhodnutí majitele 2026-12-17). Na databázi bez b2 se zkoušky přeskočí.
DO $$
DECLARE u uuid := pg_temp.mku(130); u2 uuid := pg_temp.mku(131); u3 uuid := pg_temp.mku(132); u4 uuid := pg_temp.mku(133); u5 uuid := pg_temp.mku(134);
  t date := public._sub_today(); m uuid := pg_temp.mkm(160); m2 uuid := pg_temp.mkm(161); m3 uuid := pg_temp.mkm(162); m4 uuid := pg_temp.mkm(163);
  m5 uuid := pg_temp.mkm(164); m6 uuid := pg_temp.mkm(165); m7 uuid := pg_temp.mkm(166); m8 uuid := pg_temp.mkm(167); m9 uuid := pg_temp.mkm(168); m10 uuid := pg_temp.mkm(169);
  b uuid; nb uuid; a bookings; n bookings; o bookings; v jsonb; d jsonb; cnt int; fl numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'split_booking_moto_swap' AND prosrc LIKE '%return_delivery_moved%') THEN RETURN; END IF;  -- bez b2 se přeskočí
  -- (1) rezervace z webu, 6 dní, odvoz na adresu (poplatek v delivery_fee), vyzvednutí na pobočce
  b := pg_temp.mkb(u, m, t + 3, t + 8, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6,
         delivery_fee = 1800 WHERE id = b;
  SELECT * INTO o FROM bookings WHERE id = b;
  PERFORM pg_temp.as_(u, 'authenticated');
  d := public.split_booking_moto_swap(b, m2, t + 6, NULL, true);
  v := public.split_booking_moto_swap(b, m2, t + 6, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  nb := (v->>'new_booking_id')::uuid;
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = nb;
  PERFORM pg_temp.ok('T440 běžná výměna rozdělením: část A bez odvozu a bez poplatku (vrací se na pobočce), končí den před výměnou',
    (v->>'success')::boolean AND v->>'mode' = 'split' AND (d->>'return_delivery_moved')::boolean AND (d->>'return_fee_moved')::numeric = 1800
    AND a.return_method = 'store' AND a.return_address IS NULL AND a.return_lat IS NULL AND a.return_lng IS NULL
    AND a.delivery_fee = 0 AND a.total_price = 3000 AND a.end_date::date = t + 5, concat_ws(' ', d, v, a.total_price, a.delivery_fee));
  PERFORM pg_temp.ok('T440b část B nese sjednaný odvoz: stejný způsob, adresa, souřadnice i poplatek',
    n.return_method = 'delivery' AND n.return_address = o.return_address AND n.return_lat = o.return_lat AND n.return_lng = o.return_lng
    AND n.delivery_fee = 1800 AND n.total_price = 3000 + 1800 AND n.continues_booking_id = b AND n.start_date::date = t + 6
    AND n.end_date::date = t + 8, concat_ws(' ', n.return_method, n.return_address, n.delivery_fee, n.total_price));
  PERFORM pg_temp.ok('T440c součet cen A + B = cena před výměnou + doplatek výměny (poplatek se jen přesunul)',
    a.total_price + n.total_price = o.total_price + (v->>'net')::numeric AND (v->>'net')::numeric = 0
    AND COALESCE(a.delivery_fee, 0) + COALESCE(n.delivery_fee, 0) = o.delivery_fee
    AND (SELECT (e->>'return_delivery_moved')::boolean AND (e->>'return_fee_moved')::numeric = 1800
           FROM jsonb_array_elements(a.modification_history) e WHERE e->>'type' = 'moto_swap_shorten'), NULL);

  -- (2) přistavení i odvoz: přesouvá se jen podíl za odvoz, přistavení zůstává na A
  fl := public._delivery_fee_floor(50.08, 14.42, 2);   -- spodní mez poplatku jedné cesty; poplatek = přistavení + odvoz
  b := pg_temp.mkb(u2, m3, t + 3, t + 8, 'reserved', 'paid', 6000 + 2 * fl,
         '{"source":"web","pickup_method":"delivery","pickup_address":"Praha 1","lat":50.08,"lng":14.42}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Praha 1', return_lat = 50.08, return_lng = 14.42,
         delivery_fee = 2 * fl WHERE id = b;
  SELECT * INTO o FROM bookings WHERE id = b;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.split_booking_moto_swap(b, m4, t + 6, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T441 přistavení i odvoz: přistavení (adresa + jeho díl poplatku) zůstává na A, odvoz s dílem poplatku jde na B; součty sedí',
    (v->>'success')::boolean AND a.pickup_address = 'Praha 1' AND a.return_address IS NULL AND a.return_method = 'store'
    AND n.return_address = 'Praha 1' AND n.return_lat = 50.08 AND n.pickup_address IS NULL
    AND fl > 0 AND a.delivery_fee = fl AND n.delivery_fee = fl AND a.total_price = 3000 + fl AND n.total_price = 3000 + fl
    AND a.total_price + n.total_price = o.total_price + (v->>'net')::numeric, concat_ws(' ', v, a.delivery_fee, n.delivery_fee, a.total_price, n.total_price));

  -- (3) tvar webu: poplatek za odvoz v řádku booking_extras (delivery_fee = 0)
  b := pg_temp.mkb(u3, m5, t + 3, t + 8, 'reserved', 'paid', 7500, '{"source":"web"}');
  UPDATE bookings SET return_address = 'Jihlava, Dlouhá 3', return_lat = 49.4, return_lng = 15.6, extras_price = 1500 WHERE id = b;
  INSERT INTO booking_extras (booking_id, name, quantity, unit_price) VALUES (b, 'Vrácení motorky na adresu', 1, 1500);
  SELECT * INTO o FROM bookings WHERE id = b;
  PERFORM pg_temp.as_(u3, 'authenticated');
  v := public.split_booking_moto_swap(b, m6, t + 6, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T442 rezervace z webu (poplatek v booking_extras): řádek „Vrácení motorky…“ i jeho cena přejdou k části B',
    (v->>'success')::boolean AND a.extras_price = 0 AND n.extras_price = 1500 AND a.return_address IS NULL AND n.return_address = 'Jihlava, Dlouhá 3'
    AND NOT EXISTS (SELECT 1 FROM booking_extras WHERE booking_id = a.id)
    AND (SELECT count(*) = 1 AND sum(unit_price) = 1500 FROM booking_extras WHERE booking_id = n.id)
    AND a.total_price + n.total_price = o.total_price + (v->>'net')::numeric, concat_ws(' ', v, a.extras_price, n.extras_price));

  -- (4) bez odvozu: jako dosud
  b := pg_temp.mkb(u4, m7, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  SELECT * INTO o FROM bookings WHERE id = b;
  PERFORM pg_temp.as_(u4, 'authenticated');
  v := public.split_booking_moto_swap(b, m8, t + 6, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T443 rezervace bez odvozu: výměna jako dosud (A 3000, B 3000, vrácení na pobočce, žádný poplatek, nic se nepřesouvá)',
    (v->>'success')::boolean AND NOT (v->>'return_delivery_moved')::boolean AND (v->>'return_fee_moved')::numeric = 0
    AND a.total_price = 3000 AND n.total_price = 3000 AND COALESCE(a.delivery_fee, 0) = 0 AND n.delivery_fee = 0 AND COALESCE(n.extras_price, 0) = 0
    AND a.return_method = 'store' AND n.return_method = 'store' AND n.return_address IS NULL
    AND NOT (SELECT e ? 'return_delivery_moved' FROM jsonb_array_elements(a.modification_history) e WHERE e->>'type' = 'moto_swap_shorten'), v::text);

  -- (5) výměna celé nevyzvednuté rezervace (od prvního dne) = žádné dělení → odvoz zůstává, kde byl
  b := pg_temp.mkb(u5, m9, t + 3, t + 8, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6,
         delivery_fee = 1800 WHERE id = b;
  SELECT count(*) INTO cnt FROM bookings WHERE user_id = u5;
  PERFORM pg_temp.as_(u5, 'authenticated');
  v := public.split_booking_moto_swap(b, m10, t + 3, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T444 výměna před začátkem (bez dělení): tatáž rezervace, odvoz i poplatek beze změny, žádná nová rezervace',
    (v->>'success')::boolean AND v->>'mode' = 'replace' AND a.moto_id = m10 AND a.return_method = 'delivery'
    AND a.return_address = 'Brno, Testovací 7' AND a.delivery_fee = 1800 AND a.total_price = 7800
    AND (SELECT count(*) FROM bookings WHERE user_id = u5) = cnt AND NOT v ? 'return_delivery_moved', v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T440–T444 výjimka', false, SQLERRM);
END $$;

-- rozjetá (převzatá) rezervace s odvozem: výměna uprostřed
DO $$
DECLARE u uuid := pg_temp.mku(135); t date := public._sub_today(); m uuid := pg_temp.mkm(170); m2 uuid := pg_temp.mkm(171, 1400);
  b uuid; a bookings; n bookings; o bookings; v jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'split_booking_moto_swap' AND prosrc LIKE '%return_delivery_moved%') THEN RETURN; END IF;  -- bez b2 se přeskočí
  b := pg_temp.mkb(u, m, t - 2, t + 3, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6,
         delivery_fee = 1800 WHERE id = b;
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  SELECT * INTO o FROM bookings WHERE id = b;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.split_booking_moto_swap(b, m2, t + 1, NULL, false, false, 0, 1200, 'pi_T445');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T445 rozjetá rezervace, dražší motorka (doplatek 1200 zaplacen): odvoz na B, A + B = cena před + doplatek',
    (v->>'success')::boolean AND (v->>'net')::numeric = 1200 AND a.status::text = 'active' AND a.return_address IS NULL AND a.delivery_fee = 0
    AND n.return_method = 'delivery' AND n.return_address = o.return_address AND n.delivery_fee = 1800
    AND a.total_price + n.total_price = o.total_price + 1200, concat_ws(' ', v, a.total_price, n.total_price));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T445 výjimka', false, SQLERRM);
END $$;
