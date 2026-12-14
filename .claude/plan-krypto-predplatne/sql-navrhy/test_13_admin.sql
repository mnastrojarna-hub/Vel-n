-- T280–T299: obsluha ve Velínu (P13 C3, E3; R1-9, R1-12; R2-13) — ruční „zaplaceno“, výpůjčka založená obsluhou,
-- opětovné odeslání, validace tarifu a nastavení, pozastavení obsluhou
DO $$
DECLARE u uuid := pg_temp.mku(70); u2 uuid := pg_temp.mku(71); u3 uuid := pg_temp.mku(72); u4 uuid := pg_temp.mku(73);
  adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; s uuid; s2 uuid; s3 uuid; s4 uuid; t date := public._sub_today();
  v jsonb; v2 jsonb; v3 jsonb; v4 jsonb; r subscriptions; a numeric := round(4490 * 12 * 0.92); n int; n2 int; ok boolean := false; d uuid;
BEGIN
  -- koupě zaplacená hotově na pobočce
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{"early_start": true}');
  s := (v->>'subscription_id')::uuid;
  BEGIN
    PERFORM pg_temp.as_(u, 'authenticated');
    PERFORM public.admin_subscription_mark_paid(s, 'purchase', a, 'cash', 'x', NULL);
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_mark_paid(s, 'purchase', a, 'cash', ' ', 'k1');
  v2 := public.admin_subscription_mark_paid(s, 'purchase', a, 'cheque', 'pozn', 'k1');
  v3 := public.admin_subscription_mark_paid(s, 'purchase', a, 'cash', 'hotově na pobočce', 'k1');
  v4 := public.admin_subscription_mark_paid(s, 'purchase', a, 'cash', 'hotově na pobočce', 'k1');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  SELECT count(*) INTO n FROM subscription_payments WHERE subscription_id = s AND status = 'paid';
  PERFORM pg_temp.ok('T280 ruční „zaplaceno“ koupě: jen obsluha, poznámka povinná, neznámý způsob odmítnut; předplatné aktivní stejnou cestou jako platba',
    ok AND v->>'error' = 'note_required' AND v2->>'error' = 'invalid_input' AND (v3->>'success')::boolean AND (v3->>'saved')::boolean
    AND r.status = 'active' AND r.activated_at IS NOT NULL AND n = 1
    AND (SELECT payment_status = 'paid' AND subscription_meta->>'internal' = 'true' FROM shop_orders WHERE id = (v3->>'order_id')::uuid), v3::text);
  PERFORM pg_temp.ok('T280b dvojklik (stejný klíč pokusu) nic nezdvojí; audit admin_mark_paid',
    (v4->>'already')::boolean AND v4->>'order_id' = v3->>'order_id'
    AND (SELECT count(*) FROM shop_orders WHERE subscription_id = s AND payment_status = 'paid') = 1
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'admin_mark_paid') = 1, v4::text);
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_mark_paid(s, 'purchase', a, 'cash', 'podruhé', 'k2');
  v2 := public.admin_subscription_mark_paid(s, 'installment', 4490, 'cash', 'splátka', NULL);
  -- další období zaplacené převodem mimo systém; druhé zadání (jiný klíč) = odmítnuto a NIC se nezapíše
  v3 := public.admin_subscription_mark_paid(s, 'renewal', a, 'bank', 'převod mimo systém', NULL);
  v4 := public.admin_subscription_mark_paid(s, 'renewal', a, 'bank', 'převod mimo systém', NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T281 zaplacené další období ručně (renewal_paid_at); bez klíče se dvojklik pozná podle údajů a dne',
    v->>'error' = 'wrong_status' AND v2->>'error' = 'not_monthly' AND (v3->>'success')::boolean AND (v3->>'renewal_paid')::boolean
    AND r.renewal_paid_at IS NOT NULL AND (v4->>'already')::boolean, concat_ws(' ', v, v2, v3, v4));
  SELECT count(*) INTO n FROM shop_orders WHERE subscription_id = s;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_mark_paid(s, 'renewal', a, 'cash', 'omylem podruhé', 'k9');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n2 FROM shop_orders WHERE subscription_id = s;
  PERFORM pg_temp.ok('T281b platba, kterou nejde použít (další období už zaplacené) → důvod, nic se nezapíše (žádná objednávka, platba ani vratka)',
    NOT (v->>'success')::boolean AND NOT (v->>'saved')::boolean AND v->>'error' IS NOT NULL AND n2 = n
    AND NOT EXISTS (SELECT 1 FROM subscription_refunds WHERE subscription_id = s)
    AND (SELECT count(*) FROM subscription_payments WHERE subscription_id = s) = 2
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'admin_mark_paid_refused' AND NOT notify
           AND data->>'error' = v->>'error') = 1, v::text);

  -- splátka kartového měsíčního předplatného hotově: doklady Stripe se zneplatní, nic se nestrhne podruhé
  s2 := pg_temp.mksub(u2, 'start', 'monthly', 'card', t - 40, 'sub_T282');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_payment_failed(s2, 'installment', 4490, 'in_T282', NULL);
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_mark_paid(s2, 'installment', 4490, 'cash', 'hotově', 'k3');
  PERFORM pg_temp.as_(NULL, 'service_role');
  v2 := public.subscription_record_payment(s2, 'installment', 4490, 'card', 'in_T282', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T282 splátka hotově u kartového předplatného: splátka zapsaná, po splatnosti zrušeno, edge zneplatní doklad Stripe',
    (v->>'success')::boolean AND r.installments_paid = 2 AND r.overdue_since IS NULL AND r.status = 'active'
    AND (SELECT status FROM subscription_payments WHERE stripe_invoice_id = 'in_T282') IN ('void', 'refunded')
    AND (SELECT data->'invoice_ids' ? 'in_T282' AND (data->>'void_open')::boolean FROM subscription_events
          WHERE subscription_id = s2 AND type = 'stripe_void_invoice' AND notify ORDER BY id DESC LIMIT 1), v::text);
  PERFORM pg_temp.ok('T282b kdyby Stripe zneplatněný doklad přesto strhl → duplicitní platba celá do vratky, splátka se nepřičte',
    v2->>'error' = 'duplicate' AND r.installments_paid = 2
    AND (SELECT amount FROM subscription_refunds WHERE id = (v2->>'refund_id')::uuid AND reason = 'duplicate') = 4490, v2::text);

  -- dluh (zesplatnění): částečná úhrada hotově dluh sníží
  s3 := pg_temp.mksub(u3, 'start', 'monthly', 'card', t - 100, 'sub_T283');
  UPDATE subscriptions SET overdue_since = t - 61 WHERE id = s3;
  PERFORM public._sub_tick_one(s3);
  SELECT id INTO d FROM subscription_debts WHERE subscription_id = s3 AND status = 'open';
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_mark_paid(s3, 'debt:nesmysl', 1000, 'cash', 'x', NULL);
  v2 := public.admin_subscription_mark_paid(s3, 'debt:' || gen_random_uuid(), 1000, 'cash', 'x', NULL);
  v3 := public.admin_subscription_mark_paid(s3, 'debt:' || d, 10000, 'cash', 'část dluhu hotově', NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s3;
  PERFORM pg_temp.ok('T283 úhrada dluhu ručně: vadný / cizí dluh odmítnut, částečná úhrada dluh sníží (zesplatnění trvá)',
    v->>'error' = 'invalid_input' AND v2->>'error' = 'no_debt' AND (v3->>'success')::boolean AND r.status = 'defaulted'
    AND (SELECT amount FROM subscription_debts WHERE id = d AND status = 'open') = 11 * 4490 - 10000, concat_ws(' ', v, v2, v3));

  -- zpětná úhrada dalšího období u UKONČENÉHO předplatného (C2): ruční „zaplaceno“ předplatné obnoví
  PERFORM pg_temp.as_(NULL, NULL);
  s4 := pg_temp.mksub(pg_temp.mku(79), 'start', 'annual', 'bank', t - 400);
  PERFORM public._sub_tick_one(s4);
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_mark_paid(s4, 'renewal', a, 'cash', 'zaplatil hotově po termínu', 'k5');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s4;
  PERFORM pg_temp.ok('T283b ruční „zaplaceno“ dalšího období u ukončeného předplatného → obnoveno (revived:true), nové období ode dneška',
    (v->>'success')::boolean AND (v->>'revived')::boolean AND (v->>'saved')::boolean AND r.status = 'active' AND r.period_no = 2 AND r.starts_at = t, v::text);

  -- opětovné odeslání (E3)
  s4 := pg_temp.mksub(u4, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_resend(s4, 'contract');
  v2 := public.admin_subscription_resend(s4, 'payment_request');
  v3 := public.admin_subscription_resend(s3, 'payment_request');
  v4 := public.admin_subscription_resend(s4, 'cokoli');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T284 admin_subscription_resend: smlouva → událost resend_contract; výzva k platbě jen když je co platit (nese dluh)',
    (v->>'success')::boolean AND v2->>'error' = 'nothing_to_pay' AND (v3->>'success')::boolean AND v4->>'error' = 'invalid_input'
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s4 AND type = 'resend_contract' AND notify) = 1
    AND (SELECT (data->>'debt_open')::numeric FROM subscription_events WHERE subscription_id = s3 AND type = 'resend_payment_request') = 11 * 4490 - 10000,
    concat_ws(' ', v, v2, v3, v4));
END $$;

-- výpůjčka z předplatného založená obsluhou (C3): žádný mezistav, přebití pravidel jen s poznámkou, přistavení
DO $$
DECLARE u uuid := pg_temp.mku(74); u2 uuid := pg_temp.mku(75); u3 uuid := pg_temp.mku(76); adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; s uuid; s2 uuid;
  t date := public._sub_today(); m uuid := pg_temp.mkm(110); m2 uuid := pg_temp.mkm(111, 2000, true); v jsonb; v2 jsonb; v3 jsonb; v4 jsonb;
  b bookings; n int; n2 int; ok boolean := false; fl jsonb;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  s2 := pg_temp.mksub(u2, 'premium', 'annual', 'bank', t - 100);
  BEGIN
    PERFORM pg_temp.as_(u, 'authenticated');
    PERFORM public.admin_create_subscription_booking(u, m, t + 5, t + 6);
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_create_subscription_booking(u, m, t + 5, t + 6, '{"pickup_time": "10:00"}');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO b FROM bookings WHERE id = (v->>'booking_id')::uuid;
  PERFORM pg_temp.ok('T285 výpůjčka založená obsluhou: rovnou potvrzená z předplatného (žádná čekající nezaplacená)',
    ok AND (v->>'success')::boolean AND (v->>'saved')::boolean AND b.status::text = 'reserved' AND b.payment_status::text = 'paid'
    AND b.subscription_id = s AND b.total_price = 0 AND b.booking_source = 'velin' AND b.user_id = u
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'admin_booking_created') = 1, v::text);
  SELECT count(*) INTO n FROM bookings WHERE user_id IN (u, u3);
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_create_subscription_booking(u3, m, t + 5, t + 6);                        -- zákazník bez předplatného
  v2 := public.admin_create_subscription_booking(u, m, t + 9, t + 10);                       -- pauza mezi jízdami
  v3 := public.admin_create_subscription_booking(u, m, t + 9, t + 10, '{}', true, NULL);     -- přebití bez poznámky
  v4 := public.admin_create_subscription_booking(u, m, t + 30, t + 28);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n2 FROM bookings WHERE user_id IN (u, u3);
  PERFORM pg_temp.ok('T285b odmítnutí (bez předplatného, pravidlo tarifu, přebití bez poznámky, vadná data) → nic nezaloženo, saved=false',
    v->>'error' = 'sub_none' AND NOT (v2->>'success')::boolean AND NOT (v2->>'saved')::boolean AND v2->>'error' LIKE 'sub_%'
    AND v3->>'error' = 'note_required' AND v4->>'error' = 'invalid_input' AND n2 = n, concat_ws(' ', v, v2, v3, v4));
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_create_subscription_booking(u, m, t + 9, t + 10, '{}', true, 'výjimka schválená vedoucím');
  v2 := public.admin_create_subscription_booking(u2, m, t + 9, t + 10, '{}', true, 'obsazená motorka');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO b FROM bookings WHERE id = (v->>'booking_id')::uuid;
  PERFORM pg_temp.ok('T286 přebití pravidla tarifu s poznámkou projde a zapíše se (overridden); dostupnost motorky přebít NEJDE',
    (v->>'success')::boolean AND jsonb_array_length(v->'overridden') >= 1 AND b.status::text = 'reserved' AND b.subscription_id = s
    AND NOT (v2->>'success')::boolean AND v2->>'error' = 'booking_rejected' AND NOT (v2->>'saved')::boolean
    AND NOT EXISTS (SELECT 1 FROM bookings WHERE user_id = u2), concat_ws(' ', v, v2));
  -- přebití NIKDY nepustí chybějící řidičské oprávnění, ani když zároveň padá přebitelné pravidlo (pauza)
  UPDATE profiles SET license_group = '{B}' WHERE id = u;
  SELECT count(*) INTO n FROM bookings WHERE user_id = u;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_create_subscription_booking(u, m, t + 13, t + 14, '{}', true, 'výjimka');
  v2 := public.admin_subscription_change_booking(b.id, NULL, NULL, m2, false, true, 'jiná motorka');
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE profiles SET license_group = '{A}' WHERE id = u;
  PERFORM pg_temp.ok('T286b řidičské oprávnění obsluha nepřebije (založení ani výměna motorky při úpravě): sub_license, nic nezapsáno',
    v->>'error' = 'sub_license' AND NOT (v->>'saved')::boolean AND v2->>'error' = 'sub_license' AND NOT (v2->>'saved')::boolean
    AND (SELECT count(*) FROM bookings WHERE user_id = u) = n, concat_ws(' ', v, v2));
  -- přistavení (obslužná pobočka, tarif s obslužnými pobočkami): poplatek musí být vyřešený, jinak se nic nezaloží
  fl := '{"pickup_method": "delivery", "pickup_address": "Praha 1, Testovací 5", "pickup_lat": 50.08, "pickup_lng": 14.42, "delivery_fee": 3000}';
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_create_subscription_booking(u2, m2, t + 12, t + 14, fl);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n FROM bookings WHERE user_id = u2;
  PERFORM pg_temp.as_(adm, 'authenticated');
  v2 := public.admin_create_subscription_booking(u2, m2, t + 12, t + 14, fl || '{"delivery_paid": true, "payment_method": "cash"}');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO b FROM bookings WHERE id = (v2->>'booking_id')::uuid;
  PERFORM pg_temp.ok('T287 přistavení: bez vybraného poplatku se nic nezaloží (delivery_payment_required + částka za zvýhodněnou sazbu)',
    v->>'error' = 'delivery_payment_required' AND (v->>'amount')::numeric > 0 AND (v->>'amount')::numeric < 3000 AND NOT (v->>'saved')::boolean AND n = 0, v::text);
  PERFORM pg_temp.ok('T287b poplatek vybraný jinak (delivery_paid) → rezervace potvrzená a zaplacená, cena = jen přistavení',
    (v2->>'success')::boolean AND b.status::text = 'reserved' AND b.payment_status::text = 'paid' AND b.total_price = (v->>'amount')::numeric
    AND b.delivery_km_rate = 10 AND b.subscription_id = s2, v2::text);
END $$;

-- validace tarifu a nastavení (R2-13, R1-12), příznaky úpravy výpůjčky, pozastavení obsluhou (R1-9)
DO $$
DECLARE adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; v jsonb; v2 jsonb; v3 jsonb; v4 jsonb; v5 jsonb; old jsonb; c jsonb; ok boolean;
  u uuid := pg_temp.mku(77); u2 uuid := pg_temp.mku(78); s uuid; s2 uuid; t date := public._sub_today(); r subscriptions; m uuid := pg_temp.mkm(112);
  b uuid; a numeric := round(4490 * 12 * 0.92);
BEGIN
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_save_plan('tnew', '{"name": "Nový"}');
  v2 := public.admin_subscription_save_plan('tnew', '{"monthly_price": "abc", "max_rental_days": 2, "pause_days": 5, "delivery_km_rate": 20}');
  v3 := public.admin_subscription_save_plan('tnew', '{"monthly_price": -5, "max_rental_days": 2, "pause_days": 5, "delivery_km_rate": 20}');
  v4 := public.admin_subscription_save_plan('Špatný kód', '{"monthly_price": 100}');
  v5 := public.admin_subscription_save_plan('tnew', '{"monthly_price": 990, "max_rental_days": 2, "pause_days": 5, "delivery_km_rate": 20}');
  PERFORM pg_temp.ok('T288 uložení tarifu: chybějící / nečíselná / nesmyslná hodnota = čistý kód invalid_input + pole, nikdy chyba databáze',
    v->>'error' = 'invalid_input' AND v->>'field' = 'monthly_price' AND v->>'reason' = 'required'
    AND v2->>'error' = 'invalid_input' AND v2->>'reason' = 'not_a_number' AND v3->>'error' = 'invalid_input' AND v3->>'reason' = 'out_of_range'
    AND v4->>'field' = 'code' AND (v5->>'success')::boolean AND (v5->>'created')::boolean, concat_ws(' ', v, v2, v3, v4, v5));
  v := public.admin_subscription_save_plan('tnew', '{"name": "Nový 2"}');
  v2 := public.admin_subscription_save_plan('tnew', '{"monthly_price": null}');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T288b úprava existujícího tarifu: stačí měněná pole; smazat povinné pole nejde',
    (v->>'success')::boolean AND NOT (v->>'created')::boolean AND v2->>'error' = 'invalid_input'
    AND (SELECT name = 'Nový 2' AND monthly_price = 990 FROM subscription_plans WHERE code = 'tnew'), concat_ws(' ', v, v2));

  SELECT value INTO old FROM app_settings WHERE key = 'subscription';
  PERFORM pg_temp.as_(adm, 'authenticated');
  v := public.admin_subscription_save_settings('{"pending_days": "sedm"}');
  v2 := public.admin_subscription_save_settings('{"dunning": {"suspend_day": "x"}}');
  v3 := public.admin_subscription_save_settings('{"annual_discount_pct": 150}');
  v4 := public.admin_subscription_save_settings('{"dunning": {"suspend_day": 31}, "pending_days": 8}');
  PERFORM pg_temp.as_(NULL, NULL);
  c := public._sub_cfg();
  PERFORM pg_temp.ok('T289 nastavení (R1-12): špatný typ / rozsah odmítnut s polem; platná hodnota se sloučí (ostatní klíče dunning zůstanou)',
    v->>'field' = 'pending_days' AND v2->>'field' = 'dunning.suspend_day' AND v3->>'field' = 'annual_discount_pct' AND (v4->>'success')::boolean
    AND (c->>'pending_days')::int = 8 AND (c->'dunning'->>'suspend_day')::int = 31 AND (c->'dunning'->>'accelerate_day')::int = 60,
    concat_ws(' ', v, v2, v3, v4));
  -- nesmysl zapsaný do nastavení mimo Velín nesmí shodit ani výpočty, ani pojistky rezervací
  UPDATE app_settings SET value = '{"pending_days": "x", "dunning": "rozbito", "self_service_delivery": "ano", "renewal_notice_days": 5}' WHERE key = 'subscription';
  BEGIN
    c := public._sub_cfg();
    ok := (c->>'pending_days')::int = 7 AND (c->'dunning'->>'suspend_day')::int = 30 AND jsonb_typeof(c->'renewal_notice_days') = 'array'
          AND public._sub_sd_enabled() IS NOT NULL;
    PERFORM public.subscription_tick();
  EXCEPTION WHEN OTHERS THEN ok := false; v := to_jsonb(SQLERRM);
  END;
  PERFORM pg_temp.ok('T289b vadné hodnoty v nastavení: použijí se výchozí, nic nespadne (_sub_cfg, _sub_sd_enabled, hodinová úloha)', ok, c::text || COALESCE(v::text, ''));
  IF old IS NULL THEN DELETE FROM app_settings WHERE key = 'subscription'; ELSE UPDATE app_settings SET value = old WHERE key = 'subscription'; END IF;

  -- úprava výpůjčky obsluhou: výslovně, zda se zapsalo (R2-13)
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(adm, 'authenticated');
  b := (public.admin_create_subscription_booking(u, m, t + 5, t + 6)->>'booking_id')::uuid;
  v := public.admin_subscription_change_booking(b, t + 6, t + 7, NULL, true);
  v2 := public.admin_subscription_change_booking(b, t + 6, t + 7, NULL, false);
  v3 := public.admin_subscription_change_booking(b, t + 6, t + 9, NULL, false);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T290 admin_subscription_change_booking: suchý běh saved=false+dry_run; zápis saved=true; změna s doplatkem se NEzapíše (payment_required + amount)',
    (v->>'success')::boolean AND NOT (v->>'saved')::boolean AND (v->>'dry_run')::boolean AND (v2->>'saved')::boolean
    AND NOT (v3->>'saved')::boolean AND (v3->>'payment_required')::boolean AND (v3->>'amount')::numeric > 0
    AND (SELECT (end_date AT TIME ZONE 'Europe/Prague')::date FROM bookings WHERE id = b) = t + 7, concat_ws(' ', v, v2, v3));

  -- R1-9: pozastavení obsluhou platba nezruší; roční pozastavené předplatné končí bez dluhu a zaplacené obnovení se vrací
  s2 := pg_temp.mksub(u2, 'start', 'monthly', 'card', t - 20, 'sub_T291');
  PERFORM pg_temp.as_(adm, 'authenticated');
  PERFORM public.admin_subscription_action(s2, 'suspend', 'podezření na zneužití');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_record_payment(s2, 'installment', 4490, 'card', 'in_T291', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_tick_one(s2);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  ok := r.status = 'suspended' AND r.admin_suspended AND r.installments_paid = 2;
  PERFORM pg_temp.as_(adm, 'authenticated');
  PERFORM public.admin_subscription_action(s2, 'resume', NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T291 pozastavení obsluhou: přijatá splátka se zapíše, ale předplatné zůstane pozastavené, dokud ho obsluha neobnoví',
    ok AND r.status = 'active' AND NOT r.admin_suspended, row(r.status, r.admin_suspended, r.installments_paid)::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_record_payment(s, 'renewal', a, 'bank', NULL, NULL, now(), NULL);
  PERFORM pg_temp.as_(adm, 'authenticated');
  PERFORM public.admin_subscription_action(s, 'suspend', 'kontrola');
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET ends_at = t - 1, paid_until = t - 1 WHERE id = s;
  PERFORM public._sub_tick_one(s);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T292 roční předplatné pozastavené obsluhou skončí bez smyšleného dluhu; zaplacené další období, které nenastane, jde zpět (renewal_unused)',
    r.status = 'ended' AND r.cancel_reason = 'suspended_by_staff' AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s)
    AND (SELECT amount FROM subscription_refunds WHERE subscription_id = s AND reason = 'renewal_unused') = a
    AND (SELECT status FROM bookings WHERE id = b)::text = 'cancelled', row(r.status, r.cancel_reason)::text);
END $$;
