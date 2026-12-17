-- T450–T459: SOS náhradní motorka nese sjednaný odvoz + e-mail o přesunutém odvozu při výměně
-- (supabase/migrations/20261215b4_sos_swap_return_leg.sql, schváleno majitelem 2026-12-17). Bez b4 se zkoušky přeskočí.
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := CURRENT_DATE;
  u uuid := pg_temp.mku(150); u2 uuid := pg_temp.mku(151); u3 uuid := pg_temp.mku(152); u4 uuid := pg_temp.mku(153);
  m uuid := pg_temp.mkm(200); r uuid := pg_temp.mkm(201); m2 uuid := pg_temp.mkm(202); r2 uuid := pg_temp.mkm(203);
  m3 uuid := pg_temp.mkm(204); r3 uuid := pg_temp.mkm(205); m4 uuid := pg_temp.mkm(206); r4 uuid := pg_temp.mkm(207);
  b uuid; i uuid; v jsonb; v2 jsonb; o bookings; a bookings; n bookings; cnt int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'sos_swap_bookings' AND prosrc LIKE '%sos_return_leg_moved%') THEN RETURN; END IF;
  -- (1) obsluha, náhrada zdarma, odvoz na adresu (poplatek 1800 v delivery_fee), zaplaceno dokladem
  b := pg_temp.mkb(u, m, t - 2, t + 3, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6,
         return_time = '17:30', delivery_fee = 1800 WHERE id = b;
  INSERT INTO invoices (number, type, customer_id, booking_id, items, subtotal, tax_amount, total, issue_date, due_date, status, source)
  VALUES ('DP-T450', 'payment_receipt', u, b, '[]'::jsonb, 7800, 0, 7800, current_date, current_date, 'paid', 'test');
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  SELECT * INTO o FROM bookings WHERE id = b;
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u, b, 'breakdown_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.sos_swap_bookings(i, r, 'Náhradní R201', 0, 0, true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'replacement_booking_id')::uuid;
  PERFORM pg_temp.ok('T450 SOS náhrada zdarma (obsluha): původní rezervace ukončena a už nenese čekající odvoz; cena i poplatek na ní zůstávají',
    (v->>'success')::boolean AND (v->>'return_delivery_moved')::boolean AND (v->>'return_leg_cleared')::boolean
    AND a.status::text = 'completed' AND a.ended_by_sos AND a.return_method = 'store' AND a.return_address IS NULL AND a.return_lat IS NULL
    AND a.return_lng IS NULL AND a.total_price = o.total_price AND a.delivery_fee = 1800
    AND (SELECT e->>'from_return_address' = 'Brno, Testovací 7' AND (e->>'return_fee_kept')::numeric = 1800
           FROM jsonb_array_elements(a.modification_history) e WHERE e->>'type' = 'sos_return_leg_moved'), concat_ws(' ', v, a.return_method, a.total_price, a.delivery_fee));
  PERFORM pg_temp.ok('T451 náhradní rezervace nese sjednaný odvoz (způsob, adresa, souřadnice, čas) a nic za něj neúčtuje',
    n.sos_replacement AND n.return_method = 'delivery' AND n.return_address = o.return_address AND n.return_lat = o.return_lat
    AND n.return_lng = o.return_lng AND n.return_time = o.return_time AND n.total_price = 0 AND n.delivery_fee = 0
    AND n.payment_status::text = 'paid' AND n.status::text = 'active' AND n.end_date::date = t + 3
    AND (n.modification_history->0->>'type') = 'sos_return_leg_carried', concat_ws(' ', n.return_method, n.return_address, n.total_price, n.delivery_fee));
  PERFORM pg_temp.ok('T452 peníze a doklady: součet cen beze změny, konečná faktura původní rezervace s řádkem odvozu vychází na 0, žádný dobropis navíc; zákazník dostal zprávu',
    a.total_price + n.total_price = o.total_price
    AND (SELECT count(*) = 1 AND sum(total) = 0 FROM invoices WHERE booking_id = b AND type = 'final')
    AND (SELECT items::text LIKE '%Přistavení / odvoz motorky%' FROM invoices WHERE booking_id = b AND type = 'final')
    AND NOT EXISTS (SELECT 1 FROM invoices WHERE booking_id IN (b, n.id) AND type = 'credit_note')
    AND NOT EXISTS (SELECT 1 FROM invoices WHERE booking_id = n.id)
    AND EXISTS (SELECT 1 FROM admin_messages WHERE user_id = u AND title = 'Odvoz motorky platí dál' AND message LIKE '%Brno, Testovací 7%'),
    (SELECT string_agg(type || '=' || total, ' ') FROM invoices WHERE booking_id IN (b, n.id)));

  -- (2) obsluha, placená náhrada (zavinění zákazníka): 1000 Kč/den + přistavení náhradní 500
  b := pg_temp.mkb(u2, m2, t - 2, t + 3, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6, delivery_fee = 1800 WHERE id = b;
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u2, b, 'accident_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.sos_swap_bookings(i, r2, 'Náhradní', 500, 1000, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'replacement_booking_id')::uuid;
  PERFORM pg_temp.ok('T453 placená náhrada: cena náhradní = dny × denní cena + přistavení náhradní (jako dosud), poplatek za sjednaný odvoz se nepřičítá; odvoz přešel',
    (v->>'success')::boolean AND (v->>'total_price')::numeric = 4 * 1000 + 500 AND n.total_price = 4500 AND n.delivery_fee = 500
    AND n.payment_status::text = 'unpaid' AND n.return_method = 'delivery' AND n.return_address = 'Brno, Testovací 7' AND n.return_lat = 49.19
    AND a.return_method = 'store' AND a.return_address IS NULL AND a.total_price = 7800 AND a.delivery_fee = 1800, concat_ws(' ', v, n.total_price, n.delivery_fee));

  -- (3) zákazník z appky (vždy zdarma), tvar webu: poplatek v řádku booking_extras
  b := pg_temp.mkb(u3, m3, t - 2, t + 3, 'reserved', 'paid', 7500, '{"source":"web"}');
  UPDATE bookings SET return_address = 'Jihlava, Dlouhá 3', return_lat = 49.4, return_lng = 15.6, extras_price = 1500 WHERE id = b;
  INSERT INTO booking_extras (booking_id, name, quantity, unit_price) VALUES (b, 'Vrácení motorky na adresu', 1, 1500);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u3, b, 'breakdown_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(u3, 'authenticated');
  v := public.sos_swap_bookings(i, r3, 'Náhradní', 900, 900, false);
  v2 := public.sos_swap_bookings(i, r3, 'Náhradní', 900, 900, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'replacement_booking_id')::uuid;
  PERFORM pg_temp.ok('T454 zákazník z appky (zdarma), poplatek v booking_extras: odvoz přešel na náhradní, řádek i cena zůstávají na původní; opakované volání nic nezaloží',
    (v->>'success')::boolean AND n.total_price = 0 AND n.delivery_fee = 0 AND COALESCE(n.extras_price, 0) = 0
    AND n.return_address = 'Jihlava, Dlouhá 3' AND n.return_lat = 49.4 AND a.return_address IS NULL AND a.return_lat IS NULL
    AND a.extras_price = 1500 AND a.total_price = 7500 AND a.status::text = 'completed'
    AND (v2->>'already_existed')::boolean AND (SELECT count(*) FROM bookings WHERE user_id = u3) = 2
    AND (SELECT count(*) = 1 FROM booking_extras WHERE booking_id = b) AND NOT EXISTS (SELECT 1 FROM booking_extras WHERE booking_id = n.id)
    AND (SELECT (e->>'return_fee_kept')::numeric = 1500 FROM jsonb_array_elements(a.modification_history) e WHERE e->>'type' = 'sos_return_leg_moved'),
    concat_ws(' ', v, a.extras_price, a.total_price));

  -- (4) bez sjednaného odvozu: jako dosud
  b := pg_temp.mkb(u4, m4, t - 2, t + 3, 'reserved', 'paid', 6000, '{"source":"web"}');
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u4, b, 'breakdown_major') RETURNING id INTO i;
  SELECT count(*) INTO cnt FROM admin_messages WHERE user_id = u4;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.sos_swap_bookings(i, r4, 'Náhradní', 0, 0, true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'replacement_booking_id')::uuid;
  PERFORM pg_temp.ok('T455 bez sjednaného odvozu: nic nového (vrácení na pobočce, prázdná historie náhradní, žádná zpráva, výsledek bez nových klíčů)',
    (v->>'success')::boolean AND NOT v ? 'return_delivery_moved' AND n.return_method = 'store' AND n.return_address IS NULL AND n.return_time IS NULL
    AND n.modification_history = '[]'::jsonb AND a.return_method = 'store' AND a.total_price = 6000
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(a.modification_history) e WHERE e->>'type' = 'sos_return_leg_moved')
    AND (SELECT count(*) FROM admin_messages WHERE user_id = u4) = cnt, v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM public._sub_rpc(false); PERFORM pg_temp.ok('T450–T455 výjimka', false, SQLERRM);
END $$;

-- SOS u výpůjčky z předplatného s odvozem
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := public._sub_today(); u uuid := pg_temp.mku(154); s uuid;
  m uuid := pg_temp.mkm(208, 2000, true); r uuid := pg_temp.mkm(209, 2000, true); b uuid; i uuid; v jsonb; o bookings; a bookings; n bookings;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'sos_swap_bookings' AND prosrc LIKE '%sos_return_leg_moved%') THEN RETURN; END IF;
  IF t <> CURRENT_DATE THEN RETURN; END IF;
  s := pg_temp.mksub(u, 'premium', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  b := (public.admin_create_subscription_booking(u, m, t, t + 3, '{"return_method": "delivery", "return_address": "Praha 1, Odvozová 7",
        "return_lat": 50.08, "return_lng": 14.42, "delivery_fee": 3000, "delivery_paid": true, "payment_method": "cash"}')->>'booking_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now(), handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  SELECT * INTO o FROM bookings WHERE id = b;
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u, b, 'breakdown_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.sos_swap_bookings(i, r, 'Náhradní', 0, 0, true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'replacement_booking_id')::uuid;
  PERFORM pg_temp.ok('T456 SOS u výpůjčky z předplatného (zákazník): odvoz přešel na náhradní, poplatek zůstal na původní, náhradní patří do téhož předplatného',
    o.delivery_fee > 0 AND (v->>'success')::boolean AND (v->>'return_leg_cleared')::boolean AND a.return_method = 'store' AND a.return_address IS NULL
    AND a.delivery_fee = o.delivery_fee AND a.total_price = o.total_price AND n.subscription_id = s AND n.return_method = 'delivery'
    AND n.return_address = 'Praha 1, Odvozová 7' AND n.return_lat = 50.08 AND n.total_price = 0 AND n.delivery_fee = 0,
    concat_ws(' ', v, o.delivery_fee, a.delivery_fee, n.return_address));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM public._sub_rpc(false); PERFORM pg_temp.ok('T456 výjimka', false, SQLERRM);
END $$;

-- e-mail „rezervace upravena“ u výměny s přesunutým odvozem
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := public._sub_today(); u uuid := pg_temp.mku(155); u2 uuid := pg_temp.mku(156); u3 uuid := pg_temp.mku(157);
  m uuid := pg_temp.mkm(210); m2 uuid := pg_temp.mkm(211); m3 uuid := pg_temp.mkm(212); m4 uuid := pg_temp.mkm(213);
  m5 uuid := pg_temp.mkm(214, 2000, true); m6 uuid := pg_temp.mkm(215, 2000, true); s uuid; b uuid; v jsonb; p jsonb; fee numeric; msg text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_send_booking_modified_email' AND prosrc LIKE '%swap_moved_amount%') THEN RETURN; END IF;   -- b4 + b6
  -- běžná výměna rozdělením, odvoz 1800
  b := pg_temp.mkb(u, m, t + 3, t + 8, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6, delivery_fee = 1800 WHERE id = b;
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.split_booking_moto_swap(b, m2, t + 6, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  SELECT message INTO msg FROM admin_messages WHERE user_id = u AND title = 'Rezervace upravena' AND message LIKE '%Nový termín%' LIMIT 1;
  PERFORM pg_temp.ok('T457 běžná výměna s odvozem (stejná cena): mail k části A nese „odvoz přešel“ a „část ceny přešla“, žádná vratka (rozdíl 0)',
    (v->>'success')::boolean AND (p->>'return_moved')::boolean AND p->>'return_moved_address' = 'Brno, Testovací 7'
    AND p->>'return_moved_motorcycle' = (SELECT model FROM motorcycles WHERE id = m2) AND (p->>'return_moved_fee')::numeric = 1800
    AND (p->>'price_difference')::numeric = 0 AND (p->>'swap_split')::boolean AND (p->>'swap_moved_amount')::numeric = 4800
    AND (p->>'swap_net')::numeric = 0 AND p->>'swap_new_motorcycle' = (SELECT model FROM motorcycles WHERE id = m2)
    AND p->>'return_method' = 'store' AND p->>'original_return_address' = 'Brno, Testovací 7'
    AND msg LIKE '%Sjednaný odvoz motorky z vaší adresy platí dál%' AND msg NOT LIKE '%Vracíme%' AND msg NOT LIKE '%Doplatek%'
    AND msg LIKE '%část ceny 4800 Kč přešla tam, nejde o vratku%', concat_ws(' ', p, msg));
  -- běžná výměna bez odvozu: payload jako dosud
  b := pg_temp.mkb(u2, m3, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.split_booking_moto_swap(b, m4, t + 6, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  SELECT message INTO msg FROM admin_messages WHERE user_id = u2 AND title = 'Rezervace upravena' AND message LIKE '%Nový termín%' LIMIT 1;
  PERFORM pg_temp.ok('T458 běžná výměna bez odvozu (stejná cena): žádné klíče odvozu, přesunutá část ceny není vratka (rozdíl 0)',
    (v->>'success')::boolean AND p IS NOT NULL AND NOT p ? 'return_moved' AND NOT p ? 'return_moved_fee' AND (p->>'price_difference')::numeric = 0
    AND (p->>'swap_moved_amount')::numeric = 3000 AND msg NOT LIKE '%Sjednaný odvoz%' AND msg NOT LIKE '%Vracíme%', concat_ws(' ', p, msg));
  -- výměna u předplatného s odvozem: přesunutý poplatek není vratka → rozdíl 0
  s := pg_temp.mksub(u3, 'premium', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  b := (public.admin_create_subscription_booking(u3, m5, t, t + 3, '{"return_method": "delivery", "return_address": "Praha 1, Odvozová 7",
        "return_lat": 50.08, "return_lng": 14.42, "delivery_fee": 3000, "delivery_paid": true, "payment_method": "cash"}')->>'booking_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now(), handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  SELECT delivery_fee INTO fee FROM bookings WHERE id = b;
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(u3, 'authenticated');
  v := public.subscription_swap_moto(b, m6, t + 1, '10:00', false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  SELECT message INTO msg FROM admin_messages WHERE user_id = u3 AND title = 'Rezervace upravena' AND message LIKE '%Nový termín%' LIMIT 1;
  PERFORM pg_temp.ok('T459 výměna u předplatného s odvozem: mail nese přesunutý odvoz, rozdíl ceny 0 (žádná „vratka“ poplatku), zpráva bez „Vracíme“',
    fee > 0 AND (v->>'success')::boolean AND (p->>'return_moved')::boolean AND p->>'return_moved_address' = 'Praha 1, Odvozová 7'
    AND (p->>'return_moved_fee')::numeric = fee AND (p->>'price_difference')::numeric = 0
    AND msg LIKE '%Sjednaný odvoz%' AND msg NOT LIKE '%Vracíme%', concat_ws(' ', fee, p, msg));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM public._sub_rpc(false); PERFORM pg_temp.ok('T457–T459 výjimka', false, SQLERRM);
END $$;

-- výměna se skutečným doplatkem / vratkou a běžná úprava bez výměny (20261215b6)
DO $$
DECLARE t date := public._sub_today(); u uuid := pg_temp.mku(158); u2 uuid := pg_temp.mku(159); u3 uuid := pg_temp.mku(175);
  m uuid := pg_temp.mkm(216); m2 uuid := pg_temp.mkm(217, 1400); m3 uuid := pg_temp.mkm(218); m4 uuid := pg_temp.mkm(219, 600); m5 uuid := pg_temp.mkm(232);
  b uuid; v jsonb; p jsonb; msg text; a bookings; n bookings;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_send_booking_modified_email' AND prosrc LIKE '%swap_moved_amount%') THEN RETURN; END IF;
  -- dražší motorka: doplatek 1200 zaplacen před zápisem
  b := pg_temp.mkb(u, m, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.split_booking_moto_swap(b, m2, t + 6, NULL, false, false, 0, 1200, 'pi_T460');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  SELECT message INTO msg FROM admin_messages WHERE user_id = u AND title = 'Rezervace upravena' AND message LIKE '%Nový termín%' LIMIT 1;
  PERFORM pg_temp.ok('T460 výměna za dražší motorku: mail hlásí skutečný doplatek 1200 (→ doklad o platbě), přesunuté 3000 nejsou vratka',
    (v->>'success')::boolean AND (v->>'net')::numeric = 1200 AND (p->>'price_difference')::numeric = 1200 AND (p->>'swap_moved_amount')::numeric = 3000
    AND (p->>'swap_net')::numeric = 1200 AND msg LIKE '%Doplatek 1200 Kč%' AND msg NOT LIKE '%Vracíme%', concat_ws(' ', v, p, msg));
  -- levnější motorka: vratka 1200 (vypořádá RPC přes process-refund)
  b := pg_temp.mkb(u2, m3, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.split_booking_moto_swap(b, m4, t + 6, NULL, false, true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  SELECT message INTO msg FROM admin_messages WHERE user_id = u2 AND title = 'Rezervace upravena' AND message LIKE '%Nový termín%' LIMIT 1;
  SELECT * INTO a FROM bookings WHERE id = b; SELECT * INTO n FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T461 výměna za levnější motorku: mail hlásí skutečnou vratku 1200 (ne 3000), přesunutých 1800 není vratka; process-refund dostal 1200',
    (v->>'success')::boolean AND (v->>'net')::numeric = -1200 AND (v->>'refund_amount')::numeric = 1200 AND (p->>'price_difference')::numeric = -1200
    AND (p->>'swap_moved_amount')::numeric = 1800 AND a.total_price = 3000 AND n.total_price = 1800 AND msg LIKE '%Vracíme 1200 Kč%'
    AND (SELECT count(*) = 1 AND min((body->>'amount')::numeric) = 1200 FROM pg_temp.http_calls WHERE url LIKE '%process-refund%' AND body->>'booking_id' = b::text),
    concat_ws(' ', v, p, msg));
  -- běžná úprava bez výměny (zkrácení): payload jako dosud
  b := pg_temp.mkb(u3, m5, t + 3, t + 8, 'reserved', 'paid', 6000, '{"source":"web"}');
  DELETE FROM pg_temp.http_calls;
  UPDATE bookings SET end_date = (t + 6)::timestamptz, total_price = 4000 WHERE id = b;
  SELECT body INTO p FROM pg_temp.http_calls WHERE body->>'type' = 'booking_modified' AND body->>'booking_id' = b::text;
  PERFORM pg_temp.ok('T462 úprava bez výměny: rozdíl ceny = nová − původní cena jako dosud, žádné klíče výměny',
    (p->>'price_difference')::numeric = -2000 AND NOT p ? 'swap_split' AND NOT p ? 'swap_moved_amount' AND NOT p ? 'return_moved', p::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM pg_temp.ok('T460–T462 výjimka', false, SQLERRM);
END $$;

-- SOS náhradní s převzatým odvozem: zákazník později adresu přesune / odvoz zruší (20261215b6)
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := CURRENT_DATE; u uuid := pg_temp.mku(176); u2 uuid := pg_temp.mku(177);
  m uuid := pg_temp.mkm(233); r uuid := pg_temp.mkm(234); m2 uuid := pg_temp.mkm(235); r2 uuid := pg_temp.mkm(236);
  b uuid; i uuid; v jsonb; nb uuid; x jsonb; y jsonb; z jsonb; n bookings; o bookings; fl numeric; base jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_booking_extras_delivery' AND prosrc LIKE '%sos_return_leg_carried%') THEN RETURN; END IF;
  b := pg_temp.mkb(u, m, t - 2, t + 3, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6, delivery_fee = 1800 WHERE id = b;
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now() - interval '2 days', handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  INSERT INTO sos_incidents (user_id, booking_id, type) VALUES (u, b, 'breakdown_major') RETURNING id INTO i;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.sos_swap_bookings(i, r, 'Náhradní', 0, 0, true);
  nb := (v->>'replacement_booking_id')::uuid;
  fl := public._delivery_fee_floor(49.2, 16.61, 2);
  PERFORM pg_temp.as_(u, 'authenticated');
  x := public.apply_booking_changes(p_booking_id => nb, p_new_return_method => 'delivery', p_new_return_address => 'Brno, Jiná 9',
         p_new_return_lat => 49.2, p_new_return_lng => 16.61, p_dry_run => true);
  y := public.apply_booking_changes(p_booking_id => nb, p_new_return_method => 'store', p_dry_run => true);
  z := public.apply_booking_changes(p_booking_id => nb, p_new_return_method => 'store', p_dry_run => false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO n FROM bookings WHERE id = nb; SELECT * INTO o FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T463 SOS náhradní: přesun adresy odvozu doplácí jen rozdíl proti poplatku zaplacenému na původní rezervaci (ne celý poplatek znovu)',
    fl > 1800 AND (x->>'success')::boolean AND (x->>'net_diff')::numeric = fl - 1800 AND (x->>'new_delivery_fee')::numeric = fl - 1800
    AND (x->>'refund_amount')::numeric = 0, concat_ws(' ', fl, x->>'net_diff', x->>'new_delivery_fee'));
  PERFORM pg_temp.ok('T464 SOS náhradní: zrušení odvozu nic nevrací (náhradní poplatek nenesla), cena náhradní i původní beze změny',
    (y->>'success')::boolean AND (y->>'net_diff')::numeric = 0 AND (y->>'refund_amount')::numeric = 0 AND (z->>'success')::boolean
    AND n.return_method = 'store' AND n.return_address IS NULL AND n.total_price = 0 AND n.delivery_fee = 0
    AND CASE WHEN EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_sos_return_fee_credit')   -- od 20261215b8c: poplatek se vrací z původní (T504)
          THEN o.total_price = 6000 AND o.delivery_fee = 0
          ELSE o.total_price = 7800 AND o.delivery_fee = 1800
           AND NOT EXISTS (SELECT 1 FROM pg_temp.http_calls WHERE url LIKE '%process-refund%' AND body->>'booking_id' IN (b::text, nb::text)) END,
    concat_ws(' ', y->>'net_diff', z->>'net_diff', n.total_price, o.total_price));
  -- běžná rezervace s odvozem (ne SOS): přesun adresy počítá jako dosud (kredit SOS se neuplatní)
  b := pg_temp.mkb(u2, m2, t + 3, t + 8, 'reserved', 'paid', 7800, '{"source":"web"}');
  UPDATE bookings SET return_method = 'delivery', return_address = 'Brno, Testovací 7', return_lat = 49.19, return_lng = 16.6, delivery_fee = 1800 WHERE id = b;
  PERFORM pg_temp.as_(u2, 'authenticated');
  x := public.apply_booking_changes(p_booking_id => b, p_new_return_method => 'delivery', p_new_return_address => 'Brno, Jiná 9',
         p_new_return_lat => 49.2, p_new_return_lng => 16.61, p_dry_run => true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T465 běžná rezervace (ne SOS): přesun adresy odvozu jako dosud — doplatek rozdílu proti vlastnímu poplatku',
    (x->>'success')::boolean AND (x->>'net_diff')::numeric = fl - 1800 AND (x->>'new_delivery_fee')::numeric = fl
    AND public._booking_extras_delivery(b, 'return') = 0 AND public._booking_extras_delivery(nb, 'pickup') = 0, concat_ws(' ', fl, x->>'net_diff', x->>'new_delivery_fee'));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.as_(NULL, NULL); PERFORM public._sub_rpc(false); PERFORM pg_temp.ok('T463–T465 výjimka', false, SQLERRM);
END $$;
