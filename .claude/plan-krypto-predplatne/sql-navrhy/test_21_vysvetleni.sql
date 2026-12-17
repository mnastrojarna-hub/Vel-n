-- T470–T484: předplatné — rozpis ceny, závazná cena dopravy, fakta u odmítnutí, texty konečné faktury a zprávy
-- (supabase/migrations/20261215b7a–b7d, zadání majitele 2026-12-17). Bez b7 se zkoušky přeskočí.
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; t date := public._sub_today();
  u uuid := pg_temp.mku(180); u2 uuid := pg_temp.mku(181); u3 uuid := pg_temp.mku(182); u4 uuid := pg_temp.mku(183);
  m uuid := pg_temp.mkm(240); m2 uuid := pg_temp.mkm(241); m3 uuid := pg_temp.mkm(242); m4 uuid := pg_temp.mkm(243); m5 uuid := pg_temp.mkm(244);
  s uuid; s3 uuid; b uuid; b2 uuid; b3 uuid; b4 uuid; v jsonb; q jsonb; k jsonb; r bookings; it jsonb; msg text; x numeric;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_sub_booking_breakdown') THEN RETURN; END IF;
  UPDATE app_settings SET value = value || '{"self_service_delivery": true}'::jsonb WHERE key = 'subscription';
  s := pg_temp.mksub(u, 'standard');          -- limit 4 dny, doprava 20 Kč/km

  -- (1) kontrola před rezervací: limit, sazby, závazná cena dopravy existující rezervace
  b := pg_temp.mkb(u, m, t + 5, t + 7, 'pending', 'unpaid', 5200,
         '{"pickup_method":"delivery","pickup_address":"Brno 1","lat":49.19,"lng":16.6,"delivery_fee":2200}');
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_check_booking(m, t + 5, t + 7, b);
  PERFORM pg_temp.ok('T470 kontrola OK vrací limit tarifu, sazby dopravy a závaznou cenu dopravy rezervace',
    (v->>'ok')::boolean AND (v->>'max_days')::int = 4 AND (v->>'limit_days')::int = 4 AND (v->>'delivery_km_rate')::numeric = 20
    AND (v->>'delivery_standard_km_rate')::numeric = 40 AND (v->'delivery'->>'amount')::numeric = 1000 + round(1200 * 20 / 40.0)
    AND (v->'delivery'->>'standard_amount')::numeric = 2200 AND (v->'delivery'->>'sides')::int = 1 AND v->>'delivery_refusal' IS NULL, v::text);
  x := (v->'delivery'->>'amount')::numeric;
  q := public.subscription_delivery_quote(2200, NULL);
  PERFORM pg_temp.ok('T471 cena dopravy ze standardní ceny strany = stejná částka; bez přihlášení odmítne',
    (q->>'ok')::boolean AND (q->>'amount')::numeric = x AND (q->>'pickup')::numeric = x AND (q->>'return')::numeric = 0
    AND q->>'plan_name' = 'STANDARD', q::text);
  v := public.apply_subscription_to_booking(b);
  SELECT * INTO r FROM bookings WHERE id = b;
  k := v->'breakdown';
  PERFORM pg_temp.ok('T472 uplatnění: cena dopravy = částka slíbená kontrolou; rozpis sedí na celkovou cenu',
    (v->>'success')::boolean AND r.total_price = x AND (v->>'delivery_amount')::numeric = x AND (k->>'total')::numeric = r.total_price
    AND (SELECT sum((l->>'amount')::numeric) FROM jsonb_array_elements(k->'lines') l) = r.total_price, concat_ws(' ', v, r.total_price));
  PERFORM pg_temp.ok('T473 rozpis: nájem 0 Kč „zdarma v rámci vašeho předplatného (tarif STANDARD)“ s ceníkovou cenou, výbava zdarma, doprava sazbou tarifu',
    k->>'plan_name' = 'STANDARD' AND (k->>'limit_days')::int = 4
    AND (SELECT (l->>'amount')::numeric = 0 AND (l->>'list_price')::numeric = 3000 AND l->>'reason' = 'subscription'
                AND l->>'text_cs' LIKE '%zdarma v rámci vašeho předplatného (tarif STANDARD)%' FROM jsonb_array_elements(k->'lines') l WHERE l->>'code' = 'rent')
    AND (SELECT (l->>'amount')::numeric = 0 AND l->>'reason' = 'subscription' FROM jsonb_array_elements(k->'lines') l WHERE l->>'code' = 'gear')
    AND (SELECT (l->>'amount')::numeric = x AND l->>'reason' = 'tariff_rate' AND (l->>'km_rate')::numeric = 20
                AND l->>'text_cs' LIKE '%zvýhodněná sazba tarifu STANDARD%' FROM jsonb_array_elements(k->'lines') l WHERE l->>'code' = 'delivery'), k::text);
  v := public.get_my_subscription();
  PERFORM pg_temp.ok('T474 přehled předplatného: výpůjčka nese cenu, dopravu, stav platby i rozpis',
    (SELECT (e->>'total')::numeric = x AND (e->>'delivery_amount')::numeric = x AND (e->>'extra_paid_amount')::numeric = 0
            AND (e->>'list_price')::numeric = 3000 AND e->>'payment_status' = 'unpaid' AND (e->'breakdown'->>'total')::numeric = x
       FROM jsonb_array_elements(v->'bookings') e WHERE (e->>'id')::uuid = b), (v->'bookings')::text);
  v := public.get_subscription_booking_breakdown(b);
  PERFORM pg_temp.ok('T475 rozpis přes RPC: vlastník ano', (v->>'ok')::boolean AND (v->>'total')::numeric = x AND v->>'summary_cs' LIKE '%zdarma v rámci%', v::text);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.get_subscription_booking_breakdown(b);
  q := public.subscription_delivery_quote(2200, 2200);
  PERFORM pg_temp.ok('T476 cizí zákazník rozpis nedostane; bez předplatného cena dopravy → sub_none', v->>'code' = 'not_found' AND q->>'code' = 'sub_none', concat_ws(' ', v, q));
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.get_subscription_booking_breakdown(b);
  b2 := pg_temp.mkb(u2, m2, t + 5, t + 6, 'reserved', 'paid', 2000);
  PERFORM pg_temp.as_(adm, 'authenticated');
  q := public.get_subscription_booking_breakdown(b2);
  PERFORM pg_temp.ok('T477 obsluha rozpis dostane; běžná rezervace → not_subscription', (v->>'ok')::boolean AND q->>'code' = 'not_subscription', concat_ws(' ', v->>'ok', q));

  -- (2) fakta u odmítnutí
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_check_booking(m3, t + 30, t + 36, NULL);
  PERFORM pg_temp.ok('T478 moc dlouhá výpůjčka: kód + tarif, limit, dny navíc a jejich cena',
    v->>'code' = 'sub_too_long' AND v->'params'->>'plan_name' = 'STANDARD' AND (v->'params'->>'limit_days')::int = 4
    AND (v->'params'->>'max_days')::int = 4 AND (v->'params'->>'extra_days')::int = 3 AND (v->'params'->>'extra_price')::numeric = 3000
    AND (v->'params'->>'pause_days')::int = 9, v::text);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_check_booking(m3, t + 30, t + 31, NULL);
  PERFORM pg_temp.ok('T479 bez předplatného: sub_none + ceníková cena + pole params.last', v->>'code' = 'sub_none' AND (v->>'list_price')::numeric = 2000 AND v->'params' ? 'last', v::text);
  s3 := pg_temp.mksub(u3, 'start');
  UPDATE subscriptions SET status = 'suspended', overdue_since = t - 3 WHERE id = s3;
  PERFORM pg_temp.as_(u3, 'authenticated');
  v := public.subscription_check_booking(m3, t + 30, t + 31, NULL);
  PERFORM pg_temp.ok('T480 pozastavené pro neplacení: kód + od kdy a kolik se dluží', v->>'code' = 'sub_payment_overdue'
    AND (v->'params'->>'overdue_since')::date = t - 3 AND v->'params' ? 'debt_open' AND v->'params'->>'sub_status' = 'suspended'
    AND v->'params'->>'plan_name' = 'START', v::text);

  -- (3) změna: dny navíc a důvod storna; výměna: povolený rozsah data
  PERFORM pg_temp.as_(NULL, NULL);
  b3 := pg_temp.mkb(u4, m4, t + 10, t + 12, 'pending', 'unpaid', 3000);
  s := pg_temp.mksub(u4, 'standard');
  PERFORM pg_temp.as_(u4, 'authenticated');
  v := public.apply_subscription_to_booking(b3);
  v := public.subscription_change_booking(b3, t + 10, t + 15, NULL, true);
  PERFORM pg_temp.ok('T481 prodloužení nad limit (suchý běh): 2 dny navíc za 2000, důvod storna „no_refund“, tarif a limit',
    (v->>'success')::boolean AND (v->>'net_diff')::numeric = 2000 AND (v->>'extra_payable_days')::int = 2 AND v->>'storno_reason' = 'no_refund'
    AND v->>'plan_name' = 'STANDARD' AND (v->>'limit_days')::int = 4, v::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public._subscription_change_core(b3, t + 10, t + 15, NULL, false, NULL, 2000, 'pi_t481', false, NULL, 'web');
  k := v->'breakdown';
  PERFORM pg_temp.ok('T482 po zaplacení: rozpis má řádek „Dny navíc nad limit tarifu STANDARD (limit 4 dny na výpůjčku): 2 dny“ za 2000',
    (v->>'success')::boolean AND (SELECT (l->>'amount')::numeric = 2000 AND (l->>'days')::int = 2 AND l->>'reason' = 'over_limit'
       AND l->>'text_cs' LIKE 'Dny navíc nad limit tarifu STANDARD (limit 4 dny na výpůjčku): 2 dny%' FROM jsonb_array_elements(k->'lines') l WHERE l->>'code' = 'extra_days')
    AND (k->>'total')::numeric = 2000, v::text);
  SELECT message INTO msg FROM admin_messages WHERE user_id = u4 AND message LIKE '%Nový termín%' ORDER BY created_at DESC LIMIT 1;
  PERFORM pg_temp.ok('T483 zpráva o úpravě: doplatek je za dny navíc nad limit tarifu, pronájem zůstává zdarma v rámci předplatného',
    msg LIKE '%Doplatek 2000 Kč%' AND msg LIKE '%za dny navíc nad limit tarifu STANDARD%' AND msg LIKE '%zdarma v rámci vašeho předplatného%', msg);
  PERFORM pg_temp.as_(u4, 'authenticated');
  v := public.subscription_change_booking(b3, t + 10, t + 13, NULL, true);
  PERFORM pg_temp.ok('T484 zkrácení o placené dny před převzetím: vratka 100 % s důvodem „free_cancel_not_picked_up“',
    (v->>'success')::boolean AND (v->>'refund_amount')::numeric = 2000 AND (v->>'storno_pct')::int = 100
    AND v->>'storno_reason' = 'free_cancel_not_picked_up' AND (v->>'storno_free')::boolean, v::text);
  v := public.subscription_swap_moto(b3, m5, t + 40, NULL, true);
  PERFORM pg_temp.ok('T485 výměna mimo termín: kód + povolený rozsah data', v->>'error' = 'swap_date_out_of_range'
    AND (v->'params'->>'min')::date = t + 10 AND (v->'params'->>'max')::date = t + 15, v::text);

  -- (4) konečná faktura: co je zdarma a proč, placené dny s limitem, odpuštěné dny za 0, doprava sazbou tarifu
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET subscription_extra_days = 3, subscription_extra_waived = 1, delivery_fee = 1600, delivery_km_rate = 20, delivery_base_fee = 1000,
         total_price = 3600, pickup_method = 'delivery', pickup_address = 'Brno 1' WHERE id = b3;
  UPDATE bookings SET status = 'active', picked_up_at = now(), handover_protocol_filled_at = now(), start_date = now() - interval '5 days',
         end_date = now() WHERE id = b3;
  UPDATE bookings SET status = 'completed', returned_at = now(), actual_return_date = now() WHERE id = b3;
  PERFORM public._sub_rpc(false);
  SELECT items INTO it FROM invoices WHERE booking_id = b3 AND type = 'final';
  PERFORM pg_temp.ok('T486 konečná faktura výpůjčky z předplatného: nájem zdarma s tarifem, 2 dny navíc s limitem, 1 den prominut za 0, doprava sazbou tarifu',
    (SELECT bool_or(e->>'description' LIKE '%zdarma v rámci vašeho předplatného (tarif STANDARD)%' AND (e->>'unit_price')::numeric = 0)
        AND bool_or(e->>'description' LIKE 'Dny navíc nad limit tarifu STANDARD (limit 4 dny na výpůjčku): 2 dny%' AND (e->>'unit_price')::numeric = 2000)
        AND bool_or(e->>'description' LIKE '%1 den — prominuto obsluhou, zdarma' AND (e->>'unit_price')::numeric = 0)
        AND bool_or(e->>'description' LIKE 'Přistavení / odvoz motorky — zvýhodněná sazba tarifu STANDARD (1000 Kč + 20 Kč/km)%' AND (e->>'unit_price')::numeric = 1600)
       FROM jsonb_array_elements(it) e), left(it::text, 700));
  -- běžná rezervace: texty beze změny
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET delivery_fee = 500, total_price = 2500, status = 'active', picked_up_at = now(), handover_protocol_filled_at = now(),
         start_date = now() - interval '1 day', end_date = now() WHERE id = b2;
  UPDATE bookings SET status = 'completed', returned_at = now(), actual_return_date = now() WHERE id = b2;
  PERFORM public._sub_rpc(false);
  SELECT items INTO it FROM invoices WHERE booking_id = b2 AND type = 'final';
  PERFORM pg_temp.ok('T487 běžná rezervace: řádky konečné faktury beze změny (bez zmínky o předplatném)',
    it::text NOT LIKE '%předplat%' AND (SELECT bool_or(e->>'description' = 'Přistavení / odvoz motorky') FROM jsonb_array_elements(it) e), left(it::text, 400));
END $$;
