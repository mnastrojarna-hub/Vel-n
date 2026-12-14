-- T320–T349: hodinová úloha a fronta událostí (P13 C4, C6; R1-4, R1-6, R1-7, R1-11, R1-16, R1-23)
-- podmíněná výpůjčka a pokus o stržení, zastavení / obnovení Stripe, prošlá splátka bez zprávy Stripe
DO $$
DECLARE u uuid := pg_temp.mku(90); u2 uuid := pg_temp.mku(91); u3 uuid := pg_temp.mku(92); s uuid; s2 uuid; s3 uuid; t date := public._sub_today();
  m uuid := pg_temp.mkm(130); m2 uuid := pg_temp.mkm(131); b uuid; b2 uuid; v jsonb; r subscriptions; n int; n2 int;
BEGIN
  -- R1-4: výpůjčka končící až za koncem období (podmíněná) začíná DNES, obnovení se ještě nezkusilo strhnout
  s := pg_temp.mksub(u, 'standard', 'annual', 'card', t - 100, 'sub_T320');
  UPDATE subscriptions SET ends_at = t + 2, paid_until = t + 2 WHERE id = s;
  b := pg_temp.mkb(u, m, t, t + 3);
  v := public._sub_apply_to_booking(b);
  PERFORM pg_temp.ok('T320 příprava: výpůjčka přes konec období je podmíněná zaplacením dalšího období',
    (v->>'success')::boolean AND (v->>'conditional')::boolean, v::text);
  PERFORM public._sub_tick_one(s);
  PERFORM pg_temp.ok('T321 úloha podmíněnou výpůjčku NEruší dřív, než se obnovení pokusí strhnout (R1-4); pokus o stržení vznikne hned',
    (SELECT status::text FROM bookings WHERE id = b) = 'reserved'
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'renewal_charge' AND (data->>'period_no')::int = 2) = 1, NULL);
  -- pokus o stržení běží déle než 24 h a nic nepřišlo → teprve teď se výpůjčka ruší zdarma
  UPDATE subscription_events SET created_at = now() - interval '25 hours' WHERE subscription_id = s AND type = 'renewal_charge';
  PERFORM public._sub_tick_one(s);
  PERFORM pg_temp.ok('T321b po 24 h bez platby se podmíněná výpůjčka zruší zdarma (not_renewed)',
    (SELECT status::text FROM bookings WHERE id = b) = 'cancelled', NULL);

  -- okno stržení se posouvá před první podmíněnou výpůjčku (jinak by se strhávalo až po jejím začátku)
  s2 := pg_temp.mksub(u2, 'standard', 'annual', 'card', t - 100, 'sub_T322');
  s3 := pg_temp.mksub(u3, 'standard', 'annual', 'card', t - 100, 'sub_T322c');
  UPDATE subscriptions SET ends_at = t + 5, paid_until = t + 5 WHERE id IN (s2, s3);
  b2 := pg_temp.mkb(u2, m2, t + 3, t + 6);
  PERFORM public._sub_apply_to_booking(b2);
  PERFORM public._sub_tick_one(s2); PERFORM public._sub_tick_one(s3);
  PERFORM pg_temp.ok('T322 stržení obnovení s předstihem kvůli podmíněné výpůjčce (early); bez ní až 3 dny před koncem',
    (SELECT (data->>'early')::boolean FROM subscription_events WHERE subscription_id = s2 AND type = 'renewal_charge')
    AND NOT EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s3 AND type = 'renewal_charge'), NULL);
  -- neúspěšné stržení → výpůjčka do 24 h se ruší hned; platba po neúspěchu vše vrátí (R1-5 je v test_11)
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_payment_failed(s2, 'renewal', 86002, 'in_T323', NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE bookings SET start_date = t::timestamp AT TIME ZONE 'Europe/Prague' WHERE id = b2;
  PERFORM public._sub_tick_one(s2);
  PERFORM pg_temp.ok('T323 obnovení selhalo (renewal_failed) → podmíněná výpůjčka před začátkem zrušena zdarma',
    (SELECT status::text FROM bookings WHERE id = b2) = 'cancelled', NULL);

  -- R1-6: vypnuté obnovení → pokyn Stripe (renewal_stop) až v okně stržení, jednou; po zapnutí se bere zpět
  PERFORM pg_temp.as_(u3, 'authenticated');
  PERFORM public.subscription_set_auto_renew(false, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_tick_one(s3);
  SELECT count(*) INTO n FROM subscription_events WHERE subscription_id = s3 AND type = 'renewal_stop';
  UPDATE subscriptions SET ends_at = t + 2, paid_until = t + 2 WHERE id = s3;
  PERFORM public._sub_tick_one(s3); PERFORM public._sub_tick_one(s3);
  SELECT count(*) INTO n2 FROM subscription_events WHERE subscription_id = s3 AND type = 'renewal_stop' AND notify;
  PERFORM pg_temp.ok('T324 renewal_stop až v okně stržení (ne měsíc předem) a jen jednou', n = 0 AND n2 = 1, n || ' → ' || n2);
  PERFORM pg_temp.as_(u3, 'authenticated');
  PERFORM public.subscription_set_auto_renew(true, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_tick_one(s3);
  SELECT * INTO r FROM subscriptions WHERE id = s3;
  PERFORM pg_temp.ok('T324b zákazník obnovení zase zapnul → renewal_unstop (Stripe pokračuje) a pokus o stržení',
    r.renewal_stop_sent_at IS NULL
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s3 AND type = 'renewal_unstop' AND notify) = 1
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s3 AND type = 'renewal_charge'), NULL);
END $$;

-- R1-7 prošlá splátka bez zprávy Stripe, R1-16 zesplatněné předplatné na konci období, P13 C6 kódy dveří
DO $$
DECLARE u uuid := pg_temp.mku(93); u2 uuid := pg_temp.mku(94); u3 uuid := pg_temp.mku(95); u4 uuid := pg_temp.mku(96); s uuid; s2 uuid; s3 uuid; s4 uuid;
  t date := public._sub_today(); r subscriptions; v jsonb; m uuid := pg_temp.mkm(132); m2 uuid := pg_temp.mkm(133); b uuid; b2 uuid; c uuid; c2 uuid; c3 uuid;
  a numeric := round(4490 * 12 * 0.92); br uuid := 'b0000000-0000-0000-0000-000000000001'; ok boolean; ok2 boolean;
BEGIN
  s := pg_temp.mksub(u, 'start', 'monthly', 'card', t - 40, 'sub_T325');
  s2 := pg_temp.mksub(u2, 'start', 'monthly', 'card', t - 32, 'sub_T325b');
  UPDATE subscriptions SET paid_until = t - 2 WHERE id = s2;                      -- 2 dny po splatnosti = ještě v toleranci
  PERFORM public._sub_tick_one(s); PERFORM public._sub_tick_one(s); PERFORM public._sub_tick_one(s2);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T325 splátka nepřišla a Stripe nic neohlásil: úloha pozná prošlou splátku sama (overdue_since, payment_failed derived, upomínka)',
    r.overdue_since = r.paid_until + 1 AND r.status = 'active'
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'payment_failed' AND (data->>'derived')::boolean AND notify) = 1
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s AND type = 'dunning_reminder')
    AND (SELECT overdue_since IS NULL FROM subscriptions WHERE id = s2), row(r.overdue_since, r.paid_until)::text);

  -- R1-16: zesplatněné předplatné na konci období skončí (dluh zůstává) a nová koupě s dluhem nejde
  s3 := pg_temp.mksub(u3, 'start', 'monthly', 'card', t - 100, 'sub_T326');
  UPDATE subscriptions SET overdue_since = t - 61 WHERE id = s3;
  PERFORM public._sub_tick_one(s3);
  UPDATE subscriptions SET ends_at = t - 1 WHERE id = s3;
  PERFORM public._sub_tick_one(s3);
  SELECT * INTO r FROM subscriptions WHERE id = s3;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u3, 'start', 'annual', 'bank', 'web', 'cs', '{}');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T326 zesplatněné předplatné po konci období = ended (defaulted), dluh trvá; nová koupě s dluhem odmítnuta',
    r.status = 'ended' AND r.cancel_reason = 'defaulted'
    AND (SELECT sum(amount) FROM subscription_debts WHERE subscription_id = s3 AND status = 'open') = 11 * 4490
    AND v->>'error' = 'sub_payment_overdue', concat_ws(' ', r.status, r.cancel_reason, v));

  -- P13 C6: kódy dveří. Dětská skupina ŘP u motorky = brána dokladů nic nevyžaduje (test zkoumá jen pojistku předplatného).
  s4 := pg_temp.mksub(u4, 'standard', 'annual', 'bank', t - 100);
  UPDATE subscriptions SET ends_at = t + 10, paid_until = t + 10 WHERE id = s4;
  b := pg_temp.mkb(u4, m, t + 9, t + 11);                   -- přes konec období → podmíněná
  PERFORM public._sub_apply_to_booking(b);
  b2 := pg_temp.mkb(u4, m2, t + 1, t + 2);                  -- uvnitř zaplaceného období
  v := public._sub_apply_to_booking(b2, true);
  UPDATE motorcycles SET license_groups = '{N}' WHERE id IN (m, m2);
  INSERT INTO branch_door_codes (branch_id, booking_id, moto_id, code_type, door_code, is_active, sent_to_customer, sent_at)
  VALUES (br, b, m, 'motorcycle', '111111', true, true, now()) RETURNING id INTO c;
  INSERT INTO branch_door_codes (branch_id, booking_id, moto_id, code_type, door_code, is_active, sent_to_customer, sent_at)
  VALUES (br, b2, m2, 'motorcycle', '222222', true, true, now()) RETURNING id INTO c2;
  PERFORM pg_temp.ok('T327 podmíněná výpůjčka kódy nedostane (zadrženo: čeká na úhradu předplatného); výpůjčka v zaplaceném období ano',
    (v->>'success')::boolean AND public._sub_booking_codes_hold(b) AND NOT public._sub_booking_codes_hold(b2)
    AND (SELECT NOT sent_to_customer AND withheld_reason = 'Čeká na úhradu předplatného' FROM branch_door_codes WHERE id = c)
    AND (SELECT sent_to_customer FROM branch_door_codes WHERE id = c2), (SELECT row(sent_to_customer, withheld_reason)::text FROM branch_door_codes WHERE id = c));
  -- obsluha smí kód vědomě vydat
  PERFORM set_config('motogo.door_codes_admin_override', '1', true);
  INSERT INTO branch_door_codes (branch_id, booking_id, moto_id, code_type, door_code, is_active, sent_to_customer, sent_at)
  VALUES (br, b, m, 'accessories', '333333', true, true, now()) RETURNING id INTO c3;
  PERFORM set_config('motogo.door_codes_admin_override', '', true);
  ok := (SELECT sent_to_customer FROM branch_door_codes WHERE id = c3);
  UPDATE branch_door_codes SET sent_to_customer = false, withheld_reason = 'Čeká na úhradu předplatného' WHERE id = c3;
  -- zaplacené další období → podmínka pominula → kódy se uvolní samy
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_record_payment(s4, 'renewal', round(7790 * 12 * 0.92), 'bank', NULL, NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T328 obsluha smí kód vědomě vydat; po zaplacení dalšího období se zadržené kódy uvolní samy',
    ok AND NOT public._sub_booking_codes_hold(b)
    AND (SELECT bool_and(sent_to_customer AND withheld_reason IS NULL) FROM branch_door_codes WHERE booking_id = b),
    (SELECT string_agg(row(code_type, sent_to_customer, withheld_reason)::text, ' ') FROM branch_door_codes WHERE booking_id = b));
  -- předplatné přestane běžet (pozastavení obsluhou) → už vydané kódy nadcházejících výpůjček se zadrží; po obnovení zpět
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  PERFORM public.admin_subscription_action(s4, 'suspend', 'test');
  PERFORM pg_temp.as_(NULL, NULL);
  ok := (SELECT bool_and(NOT sent_to_customer AND withheld_reason = 'Čeká na úhradu předplatného') FROM branch_door_codes WHERE booking_id IN (b, b2));
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  PERFORM public.admin_subscription_action(s4, 'resume', NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  ok2 := (SELECT bool_and(sent_to_customer) FROM branch_door_codes WHERE booking_id IN (b, b2));
  PERFORM pg_temp.ok('T329 pozastavené předplatné: vydané kódy nadcházejících výpůjček se zadrží, po obnovení se vrátí', ok AND ok2, row(ok, ok2)::text);
END $$;

-- R1-11 jedno vadné předplatné nezastaví ostatní; R1-23 fronta událostí a buzení edge; dvojí běh nic nezdvojí
CREATE FUNCTION pg_temp.boom() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id::text = current_setting('motogo.test_boom', true) THEN RAISE EXCEPTION 'test boom'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_test_boom BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION pg_temp.boom();
DO $$
DECLARE u uuid := pg_temp.mku(97); u2 uuid := pg_temp.mku(98); s uuid; s2 uuid; t date := public._sub_today(); v jsonb; v2 jsonb; n int; n2 int; n3 int;
  ids bigint[]; ids2 bigint[]; ids3 bigint[]; o uuid; a numeric := round(4490 * 12 * 0.92);
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 400);
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'bank', t - 400);
  UPDATE subscriptions SET created_at = now() - interval '2 years' WHERE id = s;      -- vadné jde v pořadí první
  PERFORM set_config('motogo.test_boom', s::text, true);
  v := public.subscription_tick();
  PERFORM set_config('motogo.test_boom', '', true);
  PERFORM pg_temp.ok('T330 chyba jednoho předplatného nezastaví ostatní (R1-11): ostatní zpracována, chyba zapsaná (tick_error + debug_log)',
    (v->>'success')::boolean AND (v->>'errors')::int = 1 AND (SELECT status FROM subscriptions WHERE id = s) = 'active'
    AND (SELECT status FROM subscriptions WHERE id = s2) = 'ended'
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s AND type = 'tick_error' AND notify)
    AND EXISTS (SELECT 1 FROM debug_log WHERE source = 'subscription_tick' AND request_data->>'id' = s::text), v::text);
  v := public.subscription_tick();
  SELECT count(*) INTO n FROM subscription_events;
  SELECT count(*) INTO n2 FROM bookings WHERE status::text = 'cancelled';
  v2 := public.subscription_tick();
  PERFORM pg_temp.ok('T331 další běh vadné předplatné dožene; opakovaný běh nic nezdvojí (události ani rušení)',
    (SELECT status FROM subscriptions WHERE id = s) = 'ended' AND (v->>'errors')::int = 0
    AND (SELECT count(*) FROM subscription_events) = n AND (SELECT count(*) FROM bookings WHERE status::text = 'cancelled') = n2, v2::text);

  -- fronta: událost si vezme vždy jen jeden běh edge; nezpracovaná se po uplynutí lhůty vydá znovu
  PERFORM pg_temp.as_(NULL, 'service_role');
  SELECT array_agg(id) INTO ids FROM public.subscription_events_claim(5);
  SELECT array_agg(id) INTO ids2 FROM public.subscription_events_claim(5);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T332 subscription_events_claim: dva běhy nikdy nedostanou tutéž událost',
    cardinality(ids) = 5 AND cardinality(ids2) = 5 AND NOT ids && ids2, ids::text || ' ' || ids2::text);
  -- zábor (klíč data.claimed_at — stejný, jaký si píše edge) starší 10 minut propadá
  UPDATE subscription_events SET data = data || jsonb_build_object('claimed_at', (now() - interval '11 minutes')::text) WHERE id = ANY(ids);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_events_mark(ids[1:2], NULL);
  SELECT array_agg(id) INTO ids3 FROM public.subscription_events_claim(5);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T332b po uplynutí lhůty se nezpracované vydají znovu; zpracované už nikdy',
    ids3 @> ids[3:5] AND NOT ids3 && ids[1:2], ids3::text);

  -- buzení edge hned po události (ne až za hodinu) a rozdělovač
  DELETE FROM pg_temp.http_calls;
  PERFORM set_config('motogo.sub_kick', '', true);
  PERFORM pg_temp.mksub(pg_temp.mku(99), 'start', 'annual', 'bank', t - 10);
  SELECT count(*) INTO n FROM pg_temp.http_calls WHERE url LIKE '%/functions/v1/subscription-cron';
  DELETE FROM pg_temp.http_calls;
  PERFORM set_config('motogo.sub_kick', '', true);
  v := public.subscription_dispatch();
  SELECT count(*) INTO n2 FROM pg_temp.http_calls WHERE url LIKE '%/functions/v1/subscription-cron';
  UPDATE subscription_events SET processed_at = now() WHERE processed_at IS NULL;
  DELETE FROM pg_temp.http_calls;
  v2 := public.subscription_dispatch();
  SELECT count(*) INTO n3 FROM pg_temp.http_calls;
  PERFORM pg_temp.ok('T333 potvrzení koupě nečeká na hodinovou úlohu: edge se budí hned po události (1× za transakci); rozdělovač jen když něco čeká',
    n = 1 AND n2 = 1 AND (v->>'events_waiting')::int > 0 AND n3 = 0 AND (v2->>'events_waiting')::int = 0, row(n, n2, n3)::text || v::text);

  -- zaplacená objednávka, kterou se nepodařilo zapsat (chyba v okamžiku platby) → úloha ji zapíše dodatečně, jen jednou
  PERFORM pg_temp.as_(u2, 'authenticated');
  o := (public.subscription_create_order(s2, 'renewal', NULL, 'bank')->>'order_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM set_config('motogo.test_boom', s2::text, true);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment(o, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM set_config('motogo.test_boom', '', true);
  PERFORM pg_temp.ok('T334 zápis zaplacené objednávky selhal: platba objednávky zůstane zapsaná, předplatné beze změny, chyba je vidět (order_paid_failed)',
    (SELECT payment_status = 'paid' AND NOT COALESCE(subscription_meta, '{}'::jsonb) ? 'applied' FROM shop_orders WHERE id = o)
    AND (SELECT status FROM subscriptions WHERE id = s2) = 'ended'
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s2 AND type = 'order_paid_failed'), NULL);
  v := public.subscription_dispatch();
  v2 := public.subscription_tick();
  PERFORM pg_temp.ok('T334b rozdělovač objednávku zapíše dodatečně (předplatné obnoveno), další běh už nic nezdvojí',
    (v->>'orders_retried')::int = 1 AND (v2->>'orders_retried')::int = 0 AND (SELECT status = 'active' AND period_no = 2 FROM subscriptions WHERE id = s2)
    AND (SELECT count(*) FROM subscription_payments WHERE order_id = o AND status = 'paid') = 1, concat_ws(' ', v, v2));
END $$;
DROP TRIGGER trg_test_boom ON public.subscriptions;
