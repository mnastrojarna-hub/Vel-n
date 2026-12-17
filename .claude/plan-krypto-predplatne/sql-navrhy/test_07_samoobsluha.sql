-- T80–T88: přistavení motorky ze samoobslužné pobočky předplatiteli (P9b, P11b §6, P11a 2.11) — přepínač SD zapnut
DO $$
DECLARE v jsonb; t date := public._sub_today(); b uuid; b3 uuid; m text; r bookings;
BEGIN
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  PERFORM public.admin_subscription_create('44444444-4444-4444-4444-444444444444', 'standard', 'annual', 'bank', true, NULL, 'bank', true, 't');
  -- SD vypnuto: přistavení ze samoobsluhy nejde (T15) → zapnout
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE app_settings SET value = value || '{"self_service_delivery": true}'::jsonb WHERE key = 'subscription';
  b := pg_temp.mkb('44444444-4444-4444-4444-444444444444', 'd0000000-0000-0000-0000-000000000004', t + 2, t + 3, 'pending', 'unpaid', 4600,
         '{"pickup_method":"delivery","pickup_address":"Brno 1","lat":49.19,"lng":16.6,"delivery_fee":2200}');
  PERFORM pg_temp.as_('44444444-4444-4444-4444-444444444444', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T80 SD zapnuto: přistavení ze samoobsluhy z předplatného, výchozí bod = pobočka motorky, platí jen dopravu',
    (v->>'success')::boolean AND r.delivery_origin_branch_id = 'b0000000-0000-0000-0000-000000000001'
    AND r.delivery_fee = 1000 + round((2200 - 1000) * 20 / 40.0) AND r.status = 'pending', v::text || ' fee=' || r.delivery_fee);
  PERFORM pg_temp.ok('T80b rezervace je „přistavení ze samoobsluhy“', public._is_self_service_delivery(b), NULL);
  -- nepředplatitel nesmí přidat přistavení k samoobslužné motorce (feature_flags.self_service_delivery chybí/vypnuto)
  b3 := pg_temp.mkb('33333333-3333-3333-3333-333333333333', 'd0000000-0000-0000-0000-000000000002', t + 30, t + 31);
  PERFORM pg_temp.as_('33333333-3333-3333-3333-333333333333', 'authenticated');
  BEGIN UPDATE bookings SET pickup_method = 'delivery', pickup_address = 'Brno 1' WHERE id = b3; m := 'prošlo';
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.ok('T81 nepředplatitel: přistavení ze samoobsluhy → self_service_no_delivery', m LIKE '%self_service_no_delivery%', m);
  -- zaplaceno (jako webhook): reserved; aktivace bez podpisu se nesmí stát
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET payment_status = 'paid', status = 'reserved', start_date = t, end_date = t + 1 WHERE id = b;
  PERFORM public._sub_rpc(false);
  UPDATE bookings SET status = 'active', picked_up_at = now() WHERE id = b;
  PERFORM pg_temp.ok('T82 SD se neaktivuje bez podpisu protokolu (drží se jako obslužná)', (SELECT status FROM bookings WHERE id = b) = 'reserved', NULL);
  PERFORM pg_temp.ok('T83 kiosk: motorka zatím není „přistavená“ (výdej obsluhou ≠ vrácení)',
    NOT COALESCE((public._kiosk_odometer(b, 'b0000000-0000-0000-0000-000000000001')->>'delivered')::boolean, true), NULL);
  PERFORM pg_temp.ok('T84 kiosk: před předvyplněním protokol vyžadován', (public._kiosk_protocol(b)->>'required')::boolean, NULL);
  UPDATE bookings SET handover_prefilled_at = now(), handover_prefill = '{"km": 1000}' WHERE id = b;
  PERFORM pg_temp.ok('T84b po předvyplnění obsluhou kóje bez dalšího protokolu', NOT (public._kiosk_protocol(b)->>'required')::boolean, NULL);
  PERFORM pg_temp.as_('44444444-4444-4444-4444-444444444444', 'authenticated');
  v := public.get_handover_protocol_state(b);
  PERFORM pg_temp.ok('T85 appka: podpis u obsluhy (staff_handover), sám podepsat nemůže', (v->>'staff_handover')::boolean
    AND NOT (v->>'can_fill')::boolean AND v->>'prefilled_at' IS NOT NULL, v::text);
  BEGIN UPDATE bookings SET handover_prefill = '{}' , handover_prefilled_at = NULL WHERE id = b; m := 'ok'; EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T85b zákazník předvyplnění nesmaže (chráněné sloupce)', (SELECT handover_prefilled_at FROM bookings WHERE id = b) IS NOT NULL, m);
  UPDATE bookings SET handover_protocol_filled_at = now() - interval '5 minutes' WHERE id = b;
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T86 podpis ve Velínu → aktivní hned, převzetí = čas podpisu', r.status = 'active'
    AND r.picked_up_at = r.handover_protocol_filled_at, r.status::text);
  PERFORM pg_temp.ok('T86b po podpisu kiosk bere motorku jako přistavenou',
    (public._kiosk_odometer(b, 'b0000000-0000-0000-0000-000000000001')->>'delivered')::boolean, NULL);
  -- noční pojistka: předvyplněno, nepodepsáno → auto_activate_reserved_bookings aktivuje
  b3 := pg_temp.mkb('44444444-4444-4444-4444-444444444444', 'd0000000-0000-0000-0000-000000000002', t - 1, t - 1, 'reserved', 'paid', 0,
          '{"pickup_method":"delivery","pickup_address":"Brno 1","lat":49.19,"lng":16.6}');
  UPDATE bookings SET handover_prefilled_at = now() - interval '1 day' WHERE id = b3;
  PERFORM public.auto_activate_reserved_bookings();
  PERFORM pg_temp.ok('T87 předvyplněno a do konce dne nepodepsáno → noční aktivace', (SELECT status FROM bookings WHERE id = b3) IN ('active', 'completed'),
    (SELECT status::text FROM bookings WHERE id = b3));
  UPDATE app_settings SET value = value || '{"self_service_delivery": false}'::jsonb WHERE key = 'subscription';
  PERFORM pg_temp.ok('T88 SD vypnuto → žádná rezervace není „přistavení ze samoobsluhy“ (dnešní chování)', NOT public._is_self_service_delivery(b), NULL);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T80–T88 výjimka', false, SQLERRM);
END $$;
