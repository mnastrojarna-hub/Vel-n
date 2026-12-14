-- T350–T379: ostatní nálezy a rozhraní klientů — R1-1 / R2-10 (rozpracovaná platba), R1-8 (odstoupení a nová koupě),
-- R1-10 (smazání účtu), R1-20, R1-21, R1-22, R1-24, R2-1 (krypto vratka), P13 C5 (odvoz při výměně), F-APP
DO $$
DECLARE u uuid := pg_temp.mku(100); s uuid; t date := public._sub_today(); m uuid := pg_temp.mkm(140); m2 uuid := pg_temp.mkm(141);
  b uuid; b2 uuid; v jsonb; v2 jsonb; r bookings; cr uuid; bk uuid;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  b := pg_temp.mkb(u, m, t + 5, t + 6);
  b2 := pg_temp.mkb(u, m2, t + 20, t + 21);
  UPDATE bookings SET payment_vs = '9912345678', pay_channel = 'bank' WHERE id = b;
  INSERT INTO bank_payment_requests (kind, vs, amount, booking_id, expires_at) VALUES ('booking_change', '9912345679', 500, b, now() + interval '1 day')
  RETURNING id INTO bk;
  INSERT INTO crypto_payment_requests (kind, booking_id, asset, match_mode, address, amount_czk, rate_czk, amount_crypto, min_confirmations,
    expires_at, hold_until, watch_until)
  VALUES ('booking', b, 'ltc', 'address', 'ltc1qtestaddress', 2000, 2000, 1, 2, now() + interval '1 hour', now() + interval '2 hours', now() + interval '1 day')
  RETURNING id INTO cr;
  INSERT INTO crypto_payment_requests (kind, booking_id, asset, match_mode, address, amount_czk, rate_czk, amount_crypto, min_confirmations,
    status, expires_at, hold_until, watch_until)
  VALUES ('booking', b2, 'ltc', 'address', 'ltc1qtestaddress2', 2000, 2000, 1, 2, 'detected', now() + interval '1 hour', now() + interval '2 hours', now() + interval '1 day');
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.apply_subscription_to_booking(b);
  v2 := public.apply_subscription_to_booking(b2);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T350 použití předplatného ukončí rozpracovanou platbu rezervace: VS pryč, požadavky převodem i kryptem zrušené (R1-1, R2-10)',
    (v->>'success')::boolean AND r.payment_vs IS NULL AND r.pay_channel IS NULL AND r.payment_status::text = 'paid'
    AND (SELECT status FROM bank_payment_requests WHERE id = bk) = 'cancelled' AND (SELECT status FROM crypto_payment_requests WHERE id = cr) = 'cancelled', v::text);
  PERFORM pg_temp.ok('T350b zachycená (ještě nepotvrzená) krypto platba → předplatné se nepoužije, dokud platba doběhne (payment_in_progress)',
    v2->>'error' = 'payment_in_progress' AND (SELECT subscription_id IS NULL FROM bookings WHERE id = b2), v2::text);
END $$;

-- R1-8 odstoupení a nová koupě; R1-20 značka kolize; R1-21 rozjetá výpůjčka po konci předplatného; R1-22 kontext dopravy
DO $$
DECLARE u uuid := pg_temp.mku(101); u2 uuid := pg_temp.mku(102); s uuid; s2 uuid; s3 uuid; t date := public._sub_today();
  m uuid := pg_temp.mkm(142); m2 uuid := pg_temp.mkm(143); m3 uuid := pg_temp.mkm(144); b uuid; b2 uuid; b3 uuid; v jsonb; v2 jsonb; v3 jsonb; r subscriptions;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 20);
  b := pg_temp.mkb(u, m, t - 4, t - 3);
  PERFORM public._sub_apply_to_booking(b, true);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'completed', picked_up_at = now() - interval '4 days', returned_at = now() - interval '3 days',
         actual_return_date = now() - interval '3 days' WHERE id = b;
  PERFORM public._sub_rpc(false);
  UPDATE subscriptions SET status = 'cancelled', withdrawn_at = now() - interval '1 day', cancel_reason = 'withdrawal', ended_at = now() WHERE id = s;
  -- nová koupě den po odstoupení se souhlasem „čerpat hned“
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{"early_start": true}');
  s2 := (v->>'subscription_id')::uuid;
  v := public.subscription_activate(s2, 'bank', (v->>'first_amount')::numeric, NULL, NULL, NULL, now());
  PERFORM pg_temp.as_(u, 'authenticated');
  v2 := public.subscription_start_now();
  v3 := public.subscription_check_booking(m, t + 16, t + 16);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T351 kdo do roka odstoupil, s novou koupí nejezdí hned (R1-8): čerpání až po lhůtě, „čerpat hned“ odmítnuto',
    (v->>'success')::boolean AND r.usable_from > t AND r.early_start_at IS NULL AND v2->>'error' = 'early_start_blocked', concat_ws(' ', r.usable_from, v2));
  UPDATE subscriptions SET usable_from = t, valid_from = t WHERE id = s2;
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_check_booking(m, t + 1, t + 1);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T351b pauza se počítá i z jízdy na předchozím (odstoupeném) předplatném — nová koupě ji nenuluje',
    v->>'code' IN ('sub_pause', 'sub_pause_between'), v::text);

  -- R1-20: po vrácení se maže / nastavuje jen značka pauzy; kolize jiného druhu (např. po změně tarifu) zůstane
  s3 := pg_temp.mksub(u2, 'standard', 'annual', 'bank', t - 100);
  b := pg_temp.mkb(u2, m2, t, t + 1);
  PERFORM public._sub_apply_to_booking(b, true);
  b2 := pg_temp.mkb(u2, m3, t + 30, t + 31);
  PERFORM public._sub_apply_to_booking(b2, true);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET subscription_conflict = 'sub_too_long' WHERE id = b2;
  UPDATE bookings SET status = 'active', picked_up_at = now(), handover_protocol_filled_at = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  -- R1-21: předplatné mezitím skončilo, motorka je venku → zkrátit jde vždy, prodloužit za běžnou cenu
  UPDATE subscriptions SET status = 'ended', ended_at = now(), cancel_reason = 'not_renewed' WHERE id = s3;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_change_booking(b, NULL, t + 3, NULL, true);
  v2 := public.subscription_change_booking(b, NULL, t, NULL, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T352 rozjetá výpůjčka po konci předplatného (R1-21): prodloužení za běžnou cenu (doplatek), zkrácení bez překážek',
    (v->>'success')::boolean AND (v->>'payment_required')::boolean AND (v->>'net_diff')::numeric = 2000 AND (v2->>'success')::boolean
    AND NOT COALESCE((v2->>'payment_required')::boolean, false), concat_ws(' ', v, v2));
  UPDATE subscriptions SET status = 'active', ended_at = NULL, cancel_reason = NULL WHERE id = s3;
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'completed', returned_at = now(), actual_return_date = now() WHERE id = b;
  PERFORM public._sub_rpc(false);
  PERFORM pg_temp.ok('T353 vrácení jiné výpůjčky značku kolize jiného druhu nesmaže (R1-20)',
    (SELECT subscription_conflict FROM bookings WHERE id = b2) = 'sub_too_long', (SELECT subscription_conflict FROM bookings WHERE id = b2));

  -- R1-22: kontext zvýhodněné dopravy nepřežije zápis řádku (další rezervace v téže transakci nezdědí sazbu)
  PERFORM public._delivery_ctx_set(10, 0, NULL);
  UPDATE bookings SET notes = 'x' WHERE id = b2;
  PERFORM pg_temp.ok('T354 kontext sazby dopravy se po zápisu rezervace vynuluje (R1-22)',
    COALESCE(current_setting('motogo.dlv_rate', true), '') = '' AND COALESCE(current_setting('motogo.dlv_base', true), '') = '',
    current_setting('motogo.dlv_rate', true));
END $$;

-- P13 C5: výměna motorky rozdělením — odvoz na konci výpůjčky patří části B (appka i web); R1-24 vlastník bez účtu
DO $$
DECLARE u uuid := pg_temp.mku(103); u2 uuid := pg_temp.mku(104); adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; s uuid; s2 uuid; t date := public._sub_today();
  m uuid := pg_temp.mkm(145, 2000, true); m2 uuid := pg_temp.mkm(146, 2000, true); m3 uuid := pg_temp.mkm(147, 2000, true); m4 uuid := pg_temp.mkm(148, 2000, true);
  b uuid; b2 uuid; v jsonb; v2 jsonb; a bookings; bb bookings; fee numeric; fl jsonb; ok boolean;
BEGIN
  s := pg_temp.mksub(u, 'premium', 'annual', 'bank', t - 100);
  s2 := pg_temp.mksub(u2, 'premium', 'annual', 'bank', t - 100);
  fl := '{"return_method": "delivery", "return_address": "Praha 1, Odvozová 7", "return_lat": 50.08, "return_lng": 14.42, "delivery_fee": 3000,
          "delivery_paid": true, "payment_method": "cash"}';
  PERFORM pg_temp.as_(adm, 'authenticated');
  b := (public.admin_create_subscription_booking(u, m, t, t + 3, fl)->>'booking_id')::uuid;
  b2 := (public.admin_create_subscription_booking(u2, m3, t, t + 3, fl)->>'booking_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'active', picked_up_at = now(), handover_protocol_filled_at = now() WHERE id IN (b, b2);
  PERFORM public._sub_rpc(false);
  SELECT delivery_fee INTO fee FROM bookings WHERE id = b;
  -- druhá výpůjčka ve tvaru webu: poplatek v řádku booking_extras, delivery_fee = 0
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET delivery_fee = 0, extras_price = fee, booking_source = 'web' WHERE id = b2;
  PERFORM public._sub_rpc(false);
  INSERT INTO booking_extras (booking_id, name, quantity, unit_price) VALUES (b2, 'Vrácení motorky na adresu', 1, fee);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_swap_moto(b, m2, t + 1, '10:00', false);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v2 := public.subscription_swap_moto(b2, m4, t + 1, '10:00', false);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO a FROM bookings WHERE id = b;
  SELECT * INTO bb FROM bookings WHERE id = (v->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T355 výměna rozdělením (appka): odvoz na adresu i jeho poplatek přejdou na část B, část A se vrací na pobočce; součet cen beze změny',
    fee > 0 AND (v->>'success')::boolean AND (v->>'return_delivery_moved')::boolean AND (v->>'return_fee_moved')::numeric = fee
    AND a.return_method = 'store' AND a.return_address IS NULL AND a.return_lat IS NULL AND a.delivery_fee = 0 AND a.total_price = 0
    AND bb.return_method = 'delivery' AND bb.return_address = 'Praha 1, Odvozová 7' AND bb.return_lat = 50.08 AND bb.delivery_fee = fee
    AND bb.total_price = fee AND bb.continues_booking_id = b AND bb.delivery_km_rate = a.delivery_km_rate,
    concat_ws(' ', fee, v, row(a.return_method, a.delivery_fee, a.total_price), row(bb.return_method, bb.delivery_fee, bb.total_price)));
  SELECT * INTO a FROM bookings WHERE id = b2;
  SELECT * INTO bb FROM bookings WHERE id = (v2->>'new_booking_id')::uuid;
  PERFORM pg_temp.ok('T355b totéž u rezervace z webu: řádek „Vrácení motorky…“ se přesune k části B',
    (v2->>'success')::boolean AND (v2->>'return_fee_moved')::numeric = fee AND a.return_method = 'store' AND a.extras_price = 0 AND a.total_price = 0
    AND bb.return_method = 'delivery' AND bb.extras_price = fee AND bb.total_price = fee
    AND (SELECT count(*) FROM booking_extras WHERE booking_id = bb.id AND name LIKE 'Vrácení motorky%') = 1
    AND NOT EXISTS (SELECT 1 FROM booking_extras WHERE booking_id = b2), concat_ws(' ', v2, row(a.extras_price, a.total_price), row(bb.extras_price, bb.total_price)));
  -- R1-24: výpůjčka bez vazby na účet (smazaný zákazník) není „moje“ pro nikoho
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET user_id = NULL WHERE id = bb.id;
  PERFORM public._sub_rpc(false);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_swap_moto(bb.id, m3, t + 2, '10:00', true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T356 výpůjčku bez vazby na účet zákazník neovládá (NULL-bezpečná kontrola vlastníka, R1-24)', v->>'error' = 'not_found', v::text);
END $$;

-- R1-10 smazání účtu; R2-1 krypto vratka; F-APP (nabídka, odstoupení, datum narození)
DO $$
DECLARE u uuid := pg_temp.mku(105); u2 uuid := pg_temp.mku(106); u3 uuid := pg_temp.mku(107); u4 uuid := pg_temp.mku(108); adm uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  s uuid; s2 uuid; s3 uuid; s4 uuid; t date := public._sub_today(); v jsonb; v2 jsonb; v3 jsonb; a numeric := round(4490 * 12 * 0.92); rf uuid; cf uuid; cf2 uuid; ok boolean; j jsonb;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 5);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.delete_customer_account(u);
  v2 := public.subscription_withdraw_quote();
  v3 := public.get_subscription_offer('app');
  UPDATE profiles SET date_of_birth = '1991-02-03' WHERE id = u;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T357 smazání účtu s běžícím předplatným: {success:false, error:active_subscription} (žádná výjimka), účet zůstává',
    v->>'success' = 'false' AND v->>'error' = 'active_subscription' AND EXISTS (SELECT 1 FROM auth.users WHERE id = u), v::text);
  PERFORM pg_temp.ok('T357b rozhraní appky: náhled odstoupení (paid, used_part, used_days, refund, cancel_bookings, needs_bank_account, needs_crypto_address), nabídka free_cancel, vlastní datum narození jde zapsat',
    (v2->>'success')::boolean AND v2 ?& ARRAY['paid', 'used_part', 'used_days', 'refund', 'cancel_bookings', 'needs_bank_account', 'needs_crypto_address']
    AND (v2->>'paid')::numeric = a AND (v3->>'free_cancel')::boolean AND (SELECT date_of_birth = '1991-02-03' FROM profiles WHERE id = u), v2::text);

  -- ukončené zaplacené předplatné se od účtu odpojí (doklady zůstávají); nezaplacená koupě bez stopy se smaže
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'bank', t - 400);
  PERFORM public._sub_tick_one(s2);
  PERFORM pg_temp.as_(NULL, 'service_role');
  s3 := (public.subscription_create_pending(u3, 'start', 'monthly', 'card', 'web', 'cs', '{}')->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.delete_customer_account(u2);
  PERFORM pg_temp.as_(u3, 'authenticated');
  v2 := public.delete_customer_account(u3);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T358 smazání účtu s ukončeným předplatným projde (R1-10): předplatné odpojeno a anonymizováno, platby zůstávají',
    (v->>'success')::boolean AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = u2)
    AND (SELECT user_id IS NULL AND anonymized_at IS NOT NULL AND status = 'ended' FROM subscriptions WHERE id = s2)
    AND EXISTS (SELECT 1 FROM subscription_payments WHERE subscription_id = s2), v::text);
  PERFORM pg_temp.ok('T358b nezaplacená rozpracovaná koupě účet neblokuje — smaže se s ním',
    (v2->>'success')::boolean AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = u3) AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE id = s3), v2::text);
  -- pozdní platba na odpojené předplatné: nic se neobnoví, peníze jdou do vratky
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s2, 'renewal', a, 'bank', NULL, NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T358c platba na předplatné smazaného účtu → sub_not_revived (blocked) + vratka',
    v->>'error' = 'sub_not_revived' AND v->>'code' = 'blocked' AND v->>'refund_id' IS NOT NULL, v::text);

  -- R2-1: vratka předplatného placeného kryptem ↔ krypto vratka
  s4 := pg_temp.mksub(u4, 'start', 'annual', 'crypto', t - 400);
  PERFORM public._sub_tick_one(s4);
  UPDATE profiles SET is_blocked = true WHERE id = u4;
  PERFORM pg_temp.as_(NULL, 'service_role');
  rf := (public.subscription_record_payment(s4, 'renewal', a, 'crypto', NULL, NULL, now(), NULL)->>'refund_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO crypto_refunds (asset, amount_czk, rate_czk, amount_crypto, due_at) VALUES ('ltc', a, 2000, a / 2000, now() + interval '14 days') RETURNING id INTO cf;
  BEGIN
    PERFORM pg_temp.as_(u4, 'authenticated');
    PERFORM public.subscription_refund_set_crypto(rf, cf);
    ok := false;
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_refund_set_crypto(rf, cf);
  v2 := public.subscription_refund_set_crypto(rf, cf);
  v3 := public.subscription_refund_set_crypto(rf, gen_random_uuid());
  PERFORM pg_temp.as_(adm, 'authenticated');
  j := public.admin_open_refunds();
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T359 subscription_refund_set_crypto (jen server / obsluha): vazba zapsaná, opakování nic nezdvojí, neznámá krypto vratka odmítnuta',
    ok AND (v->>'success')::boolean AND (v2->>'already')::boolean AND v3->>'error' = 'crypto_refund_not_found'
    AND (SELECT crypto_refund_id = cf AND method = 'crypto' AND status = 'pending' FROM subscription_refunds WHERE id = rf), concat_ws(' ', v, v2, v3));
  PERFORM pg_temp.ok('T359b přehled vratek: krypto řádek nese odkaz na vratku předplatného, vratka se nepočítá dvakrát',
    EXISTS (SELECT 1 FROM jsonb_array_elements(j) e WHERE e->>'subscription_refund_id' = rf::text AND e->>'subscription_id' = s4::text)
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(j) e WHERE e->>'refund_id' = rf::text AND e->>'kind' = 'subscription'),
    (SELECT string_agg(e::text, ' ') FROM jsonb_array_elements(j) e WHERE e::text LIKE '%' || rf::text || '%'));
  UPDATE crypto_refunds SET status = 'sent', sent_at = now(), sent_txid = 'tx1' WHERE id = cf;
  PERFORM pg_temp.ok('T359c odeslaná krypto vratka uzavře i vratku předplatného (refund_sent)',
    (SELECT status = 'sent' AND sent_at IS NOT NULL FROM subscription_refunds WHERE id = rf)
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s4 AND type = 'refund_sent'), NULL);
  -- krypto zpevnění d6: jedna vratka = víc řádků (víc plateb) / nekrytý zbytek převodem
  rf := public._sub_refund_row(s4, 'admin', 1000, 'crypto', NULL, NULL, 'dva řádky');
  INSERT INTO crypto_refunds (asset, amount_czk, rate_czk, amount_crypto, due_at, created_at)
  VALUES ('ltc', 600, 2000, 0.3, now() + interval '14 days', now() - interval '1 hour') RETURNING id INTO cf;
  INSERT INTO crypto_refunds (asset, amount_czk, rate_czk, amount_crypto, due_at, created_at)
  VALUES ('btc', 400, 2000000, 0.0002, now() + interval '14 days', now() - interval '1 hour') RETURNING id INTO cf2;
  UPDATE subscription_refunds SET crypto_refund_id = cf WHERE id = rf;
  UPDATE crypto_refunds SET status = 'sent', sent_at = now() WHERE id = cf;
  ok := (SELECT status = 'pending' FROM subscription_refunds WHERE id = rf);
  PERFORM pg_temp.as_(adm, 'authenticated');
  j := public.admin_open_refunds();
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T359g jeden řádek krypto vratky odeslán, druhý čeká: v přehledu jen čekající krypto řádek (s odkazem na vratku předplatného), vratka předplatného se nezdvojí',
    EXISTS (SELECT 1 FROM jsonb_array_elements(j) e WHERE e->>'kind' = 'manual_crypto' AND e->>'refund_id' = cf2::text
              AND e->>'subscription_refund_id' = rf::text)
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(j) e WHERE e->>'kind' = 'subscription' AND e->>'refund_id' = rf::text), NULL);
  UPDATE crypto_refunds SET status = 'sent', sent_at = now() WHERE id = cf2;
  PERFORM pg_temp.ok('T359d krypto vratka o dvou řádcích: vratka předplatného se uzavře až po odeslání OBOU',
    ok AND (SELECT status = 'sent' FROM subscription_refunds WHERE id = rf), NULL);
  rf := public._sub_refund_row(s4, 'admin', 2000, 'crypto', NULL, NULL, 'část převodem');
  INSERT INTO crypto_refunds (asset, amount_czk, rate_czk, amount_crypto, due_at, created_at, uncovered_czk)
  VALUES ('ltc', 1700, 2000, 0.85, now() + interval '14 days', now() - interval '2 hours', 300) RETURNING id INTO cf;
  UPDATE subscription_refunds SET crypto_refund_id = cf WHERE id = rf;
  UPDATE crypto_refunds SET status = 'sent', sent_at = now() WHERE id = cf;
  PERFORM pg_temp.as_(adm, 'authenticated');
  j := public.admin_open_refunds();
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T359e krypto vratka kryje jen část (uncovered_czk): vratka předplatného zůstává otevřená v přehledu s poznámkou o zbytku',
    (SELECT status = 'pending' AND note LIKE '%300%převodem%' FROM subscription_refunds WHERE id = rf)
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(j) e WHERE e->>'refund_id' = rf::text AND e->>'kind' = 'subscription')
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s4 AND type = 'refund_crypto_partial' AND notify
                  AND (data->>'uncovered_czk')::numeric = 300 AND (data->>'covered_czk')::numeric > 0),
    (SELECT note FROM subscription_refunds WHERE id = rf));
  PERFORM pg_temp.ok('T359f řádek vratky předplatného v přehledu nese skutečné částky: celá vratka, část kryptem, odesláno, zbytek převodem (FK4)',
    (SELECT (e->>'amount_czk')::numeric = 2000 AND (e->>'crypto_part_czk')::numeric = 1700 AND (e->>'crypto_sent_czk')::numeric = 1700
            AND (e->>'remainder_czk')::numeric = 300 AND (e->>'uncovered_czk')::numeric = 300 AND e->>'crypto_refund_id' = cf::text
            AND e->>'status' = 'pending' AND e->>'method' = 'crypto' AND e->>'subscription_id' = s4::text AND e ? 'note'
       FROM jsonb_array_elements(j) e WHERE e->>'refund_id' = rf::text AND e->>'kind' = 'subscription'),
    (SELECT e::text FROM jsonb_array_elements(j) e WHERE e->>'refund_id' = rf::text));
  -- vratka bez krypto části: zbytek = celá částka
  rf := public._sub_refund_row(s4, 'admin', 500, 'bank', NULL, NULL, 'převodem');
  PERFORM pg_temp.as_(adm, 'authenticated');
  j := public.admin_open_refunds();
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T359h vratka předplatného bez krypto části: crypto_part_czk 0, remainder_czk = celá částka',
    (SELECT (e->>'amount_czk')::numeric = 500 AND (e->>'crypto_part_czk')::numeric = 0 AND (e->>'remainder_czk')::numeric = 500
            AND e->>'crypto_refund_id' IS NULL FROM jsonb_array_elements(j) e WHERE e->>'refund_id' = rf::text AND e->>'kind' = 'subscription'),
    (SELECT e::text FROM jsonb_array_elements(j) e WHERE e->>'refund_id' = rf::text));
END $$;
