-- T640–T649: zákazník sám zruší nezaplacenou koupi předplatného (návrh 20261218d + příznaky v 20261218e).
-- Stejný výsledek jako vypršení (status cancelled), objednávka s VS a čekající požadavek na převod se zavřou hned,
-- rozjetá platba zrušení odmítne, pozdní platba po zrušení jde cestou „zaplaceno po vypršení“ (aktivace / vratka).
DO $$
DECLARE v jsonb; o jsonb; m jsonb; c jsonb; u uuid := pg_temp.mku(641); sid uuid; oid uuid; rid uuid;
BEGIN
  IF to_regproc('public.subscription_cancel_pending') IS NULL THEN RETURN; END IF;  -- bez 20261218d se přeskočí
  PERFORM pg_temp.as_(NULL, 'anon');
  PERFORM pg_temp.ok('T640 nabídka říká klientům, že zrušení koupě existuje', (public.get_subscription_offer('web')->>'cancel_pending')::boolean, NULL);
  BEGIN c := public.subscription_cancel_pending(); EXCEPTION WHEN insufficient_privilege THEN c := jsonb_build_object('denied', true); END;
  PERFORM pg_temp.ok('T640b nepřihlášený zrušení nezavolá', (c->>'denied')::boolean, c::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'standard', 'annual', 'bank', 'web', 'cs', '{}');
  sid := (v->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(u, 'authenticated');
  o := public.subscription_create_order(sid, 'annual', NULL, 'bank');
  oid := (o->>'order_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO bank_payment_requests (kind, vs, amount, order_id, expires_at) VALUES ('shop_order', '9990000641', (o->>'amount')::numeric, oid, now() + interval '5 days')
    RETURNING id INTO rid;
  PERFORM pg_temp.as_(u, 'authenticated');
  m := public.get_my_subscription('web');
  PERFORM pg_temp.ok('T641 nezaplacená koupě: Moje předplatné nabízí zrušení', m->>'status' = 'pending' AND (m->>'can_cancel_pending')::boolean, m->>'can_cancel_pending');
  c := public.subscription_cancel_pending(sid);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T641b zrušení: koupě zrušena zákazníkem, objednávka i požadavek na převod (VS) zavřené, událost pro úklid ve Stripe',
    (c->>'success')::boolean AND (c->>'cancelled_orders')::int = 1
    AND (SELECT status = 'cancelled' AND cancel_reason = 'cancelled_by_customer' AND ended_at IS NOT NULL FROM subscriptions WHERE id = sid)
    AND (SELECT status FROM shop_orders WHERE id = oid) = 'cancelled' AND (SELECT status FROM bank_payment_requests WHERE id = rid) = 'cancelled'
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = sid AND type = 'pending_cancelled' AND notify), c::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  m := public.get_my_subscription('web');
  c := public.subscription_cancel_pending(sid);
  PERFORM pg_temp.ok('T641c po zrušení žádné předplatné nevisí; opakované zrušení je v klidu (already)',
    NOT (m->>'has_subscription')::boolean AND (c->>'success')::boolean AND (c->>'already')::boolean, m::text || c::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'monthly', 'card', 'web', 'cs', '{}');
  PERFORM pg_temp.ok('T641d hned po zrušení jde založit nová koupě (jiný tarif)', (v->>'success')::boolean AND v->>'plan_code' = 'start', v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T640–T641 výjimka', false, SQLERRM);
END $$;

-- T642–T644: cizí koupě, běžící předplatné, rozjetá platba
DO $$
DECLARE v jsonb; c jsonb; u uuid := pg_temp.mku(642); u2 uuid := pg_temp.mku(643); u3 uuid := pg_temp.mku(644); sid uuid; s2 uuid; m jsonb;
BEGIN
  IF to_regproc('public.subscription_cancel_pending') IS NULL THEN RETURN; END IF;  -- bez 20261218d se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'monthly', 'card', 'web', 'cs', '{}');
  sid := (v->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(u2, 'authenticated');
  c := public.subscription_cancel_pending(sid);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T642 cizí koupi zrušit nejde (no_pending) a zůstává', c->>'error' = 'no_pending'
    AND (SELECT status FROM subscriptions WHERE id = sid) = 'pending', c::text);
  -- Stripe Checkout otevřený před chvílí: přímé volání RPC počká, edge (ověřeno ve Stripe) zruší hned
  PERFORM public._sub_event(sid, 'checkout_created', jsonb_build_object('session_id', 'cs_test_t643'), 'checkout:cs_test_t643', false);
  PERFORM pg_temp.as_(u, 'authenticated');
  c := public.subscription_cancel_pending();
  m := public.get_my_subscription('web');
  PERFORM pg_temp.ok('T643 karta: Checkout otevřený před chvílí → přímé RPC odmítne payment_in_progress (minuty, kanál); tlačítko se dál nabízí',
    c->>'error' = 'payment_in_progress' AND (c->'params'->>'minutes')::int = 10 AND c->'params'->>'channel' = 'card'
    AND (m->>'can_cancel_pending')::boolean, c::text);
  c := public.subscription_cancel_pending(sid, NULL, true);
  PERFORM pg_temp.ok('T643b zákazník si ověření karty sám přiznat nemůže (p_card_checked platí jen pro službu)', c->>'error' = 'payment_in_progress', c::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  c := public.subscription_cancel_pending(sid, u, true);
  PERFORM pg_temp.ok('T643c služba po ověření ve Stripe zruší hned', (c->>'success')::boolean, c::text);
  c := public.subscription_cancel_pending(NULL, NULL, true);
  PERFORM pg_temp.ok('T643d služba bez zákazníka → invalid_input', c->>'error' = 'invalid_input', c::text);
  -- běžící předplatné zrušit touto cestou nejde
  v := public.subscription_create_pending(u3, 'start', 'annual', 'bank', 'web', 'cs', '{}');
  s2 := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(s2, 'bank', 49570, NULL, NULL, NULL, now());
  PERFORM pg_temp.as_(u3, 'authenticated');
  c := public.subscription_cancel_pending(s2);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T644 zaplacené předplatné → already_paid, zůstává aktivní', c->>'error' = 'already_paid'
    AND (SELECT status FROM subscriptions WHERE id = s2) = 'active', c::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T642–T644 výjimka', false, SQLERRM);
END $$;

-- T645: krypto platba zachycená v síti → zrušení odmítnuto i službě
DO $$
DECLARE v jsonb; o jsonb; c jsonb; m jsonb; u uuid := pg_temp.mku(645); sid uuid; oid uuid;
BEGIN
  IF to_regproc('public.subscription_cancel_pending') IS NULL THEN RETURN; END IF;  -- bez 20261218d se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'crypto', 'web', 'cs', '{}');
  sid := (v->>'subscription_id')::uuid;
  o := public.subscription_create_order(sid, 'annual', NULL, 'crypto');
  oid := (o->>'order_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO crypto_payment_requests (kind, order_id, asset, match_mode, address, amount_czk, rate_czk, amount_crypto, min_confirmations,
      status, expires_at, hold_until, watch_until, detected_at)
    VALUES ('shop_order', oid, 'ltc', 'address', 'ltc1qtestaddress645', (o->>'amount')::numeric, 2000, 20, 2,
      'detected', now() + interval '1 hour', now() + interval '2 hours', now() + interval '1 day', now());
  PERFORM pg_temp.as_(NULL, 'service_role');
  c := public.subscription_cancel_pending(sid, u, true);
  PERFORM pg_temp.as_(u, 'authenticated');
  m := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T645 krypto platba zachycená v síti → payment_in_progress (kanál crypto), koupě zůstává, tlačítko se nenabízí',
    c->>'error' = 'payment_in_progress' AND c->'params'->>'channel' = 'crypto' AND NOT (m->>'can_cancel_pending')::boolean
    AND (SELECT status FROM subscriptions WHERE id = sid) = 'pending', c::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T645 výjimka', false, SQLERRM);
END $$;

-- T646–T648: pozdní platba po zrušení = stejná cesta jako po vypršení; kód z opuštěné koupě zůstává volný
DO $$
DECLARE v jsonb; v2 jsonb; c jsonb; r jsonb; u uuid := pg_temp.mku(646); u2 uuid := pg_temp.mku(647); sid uuid; s2 uuid; n int;
BEGIN
  IF to_regproc('public.subscription_cancel_pending') IS NULL THEN RETURN; END IF;  -- bez 20261218d se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{}', ARRAY['DPSUBHOLD']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(u, 'authenticated');
  c := public.subscription_cancel_pending(sid);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n FROM promo_code_usage WHERE subscription_id = sid;
  PERFORM pg_temp.ok('T646 zrušení koupě s poukazem: poukaz zůstává platný a volný (nic se nespotřebovalo)',
    (c->>'success')::boolean AND (SELECT status = 'active' AND subscription_id IS NULL FROM vouchers WHERE code = 'DPSUBHOLD') AND n = 0, c::text);
  -- platba dorazí až po zrušení a nic jí nebrání → koupě se aktivuje (stejně jako po vypršení), poukaz se uplatní
  PERFORM pg_temp.as_(NULL, 'service_role');
  r := public.subscription_activate(sid, 'bank', 48570, NULL, NULL, NULL, now());
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T647 platba připsaná po zrušení: nebrání-li nic, předplatné se aktivuje (cesta „zaplaceno po vypršení“)',
    (r->>'success')::boolean AND (SELECT status FROM subscriptions WHERE id = sid) = 'active'
    AND (SELECT status FROM vouchers WHERE code = 'DPSUBHOLD') = 'redeemed', r::text);
  -- zákazník mezitím koupil a zaplatil jiné předplatné → pozdní platba zrušené koupě se vrací
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u2, 'start', 'annual', 'bank', 'web', 'cs', '{}');
  sid := (v->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(u2, 'authenticated');
  c := public.subscription_cancel_pending(sid);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v2 := public.subscription_create_pending(u2, 'standard', 'annual', 'bank', 'web', 'cs', '{}');
  s2 := (v2->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(s2, 'bank', 86002, NULL, NULL, NULL, now());
  r := public.subscription_activate(sid, 'bank', 49570, NULL, NULL, NULL, now());
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T648 platba po zrušení, když už běží jiné předplatné → nepřijme se a vrací se (vratka late_payment)',
    NOT (r->>'success')::boolean AND r->>'refund_id' IS NOT NULL
    AND (SELECT amount FROM subscription_refunds WHERE id = (r->>'refund_id')::uuid) = 49570
    AND (SELECT status FROM subscriptions WHERE id = sid) = 'cancelled', r::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T646–T648 výjimka', false, SQLERRM);
END $$;
