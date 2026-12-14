-- T220–T259: pozdní platba ukončeného předplatného = obnova (P13 A2, C2, E2), dluh (R1-2, R1-15, R1-16),
-- pořadí zpráv Stripe (R1-5), dvojí platba proti Stripe (B5)
DO $$
DECLARE u uuid := pg_temp.mku(20); s uuid; t date := public._sub_today(); v jsonb; v2 jsonb; r subscriptions; a numeric := round(4490 * 12 * 0.92); n int;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'card', t - 400, 'sub_T220');
  PERFORM public._sub_tick_one(s);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T220 příprava: období skončilo bez platby → ended (not_renewed), bez dluhu',
    r.status = 'ended' AND r.cancel_reason = 'not_renewed' AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s), row(r.status, r.cancel_reason)::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s, 'renewal', a, 'card', 'in_T221', NULL, now(), NULL);
  v2 := public.subscription_record_payment(s, 'renewal', a, 'card', 'in_T221', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T221 pozdní platba ukončeného předplatného → obnoveno (revived), nové 12měsíční období ode dne platby',
    (v->>'success')::boolean AND (v->>'revived')::boolean AND r.status = 'active' AND r.period_no = 2 AND r.starts_at = t
    AND r.ends_at = (t + interval '12 months')::date - 1 AND r.paid_until = r.ends_at AND r.revived_at IS NOT NULL AND r.auto_renew
    AND r.cancel_reason IS NULL AND r.ended_at IS NULL, v::text);
  PERFORM pg_temp.ok('T221b žádná vratka, žádný dluh; událost revived pro e-mail (notify)',
    NOT EXISTS (SELECT 1 FROM subscription_refunds WHERE subscription_id = s) AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s)
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'revived' AND notify) = 1, NULL);
  SELECT count(*) INTO n FROM subscription_payments WHERE subscription_id = s AND stripe_invoice_id = 'in_T221';
  PERFORM pg_temp.ok('T221c opakované doručení téhož dokladu nic nezdvojí', (v2->>'already')::boolean AND n = 1 AND r.period_no = 2, v2::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T221d get_my_subscription: revived_at (P13 F1), free_cancel, can_switch_monthly, next_pay_channel (B1)',
    v->>'revived_at' IS NOT NULL AND (v->>'free_cancel')::boolean AND v ? 'can_switch_monthly' AND v ? 'next_pay_channel'
    AND v ? 'can_change_next_plan' AND v ? 'next_possible_date' AND v ? 'open_orders' AND v ? 'bookings' AND v ? 'payments' AND v ? 'usage', left(v::text, 200));
END $$;

-- cena tarifu se mezitím změnila: rozdíl = pohledávka / přeplatek do vratky, nikdy tiše
DO $$
DECLARE u uuid := pg_temp.mku(21); u2 uuid := pg_temp.mku(22); s uuid; s2 uuid; t date := public._sub_today(); v jsonb; r subscriptions;
BEGIN
  INSERT INTO subscription_plans (code, name, monthly_price, max_rental_days, pause_days, delivery_km_rate, sort_order)
  VALUES ('tplanb', 'TPLANB', 1000, 2, 9, 30, 99);
  s := pg_temp.mksub(u, 'tplanb', 'annual', 'bank', t - 400);
  s2 := pg_temp.mksub(u2, 'tplanb', 'annual', 'bank', t - 400);
  PERFORM public._sub_tick_one(s); PERFORM public._sub_tick_one(s2);
  UPDATE subscription_plans SET monthly_price = 1100 WHERE code = 'tplanb';
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s, 'renewal', 11040, 'card', 'in_T222', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T222 obnova za AKTUÁLNÍ cenu tarifu: zaplaceno méně → pohledávka na rozdíl',
    (v->>'revived')::boolean AND r.monthly_price = 1100 AND r.price_period = 12144 AND (v->>'debt')::numeric = 1104
    AND (SELECT amount FROM subscription_debts WHERE subscription_id = s AND status = 'open') = 1104, v::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s2, 'renewal', 13000, 'card', 'in_T223', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T223 zaplaceno víc → obnoveno a přeplatek do vratky (overpayment)',
    (v->>'revived')::boolean AND (SELECT amount FROM subscription_refunds WHERE id = (v->>'refund_id')::uuid AND reason = 'overpayment') = 856, v::text);
END $$;

-- kdy se NEobnovuje (P13 C2 + R1-15): platba jde do vratky, kód důvodu až ke klientovi, opakované doručení nic nezdvojí
DO $$
DECLARE t date := public._sub_today(); a numeric := round(4490 * 12 * 0.92); v jsonb; v2 jsonb; s uuid; u uuid; i int; codes text[] := '{}'; n int;
  k text;
BEGIN
  FOR i IN 1..5 LOOP
    u := pg_temp.mku(30 + i);
    s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 400);
    IF i = 4 THEN        -- zákazník sám vypnul obnovení
      UPDATE subscriptions SET ends_at = t + 5, paid_until = t + 5 WHERE id = s;
      PERFORM pg_temp.as_(u, 'authenticated');
      PERFORM public.subscription_set_auto_renew(false, true);
      PERFORM pg_temp.as_(NULL, NULL);
      UPDATE subscriptions SET ends_at = t - 35, paid_until = t - 35 WHERE id = s;
    END IF;
    IF i = 3 THEN        -- zrušila obsluha
      PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
      PERFORM public.admin_subscription_action(s, 'cancel', 'test');
      PERFORM pg_temp.as_(NULL, NULL);
    ELSE
      PERFORM public._sub_tick_one(s);
    END IF;
    IF i = 1 THEN UPDATE profiles SET is_blocked = true WHERE id = u; END IF;
    IF i = 2 THEN UPDATE subscriptions SET withdrawn_at = now() - interval '300 days', cancel_reason = 'withdrawal', status = 'cancelled' WHERE id = s; END IF;
    IF i = 5 THEN
      INSERT INTO subscription_plans (code, name, monthly_price, max_rental_days, pause_days, delivery_km_rate, is_active) VALUES ('tgone', 'TGONE', 900, 2, 9, 30, false);
      UPDATE subscriptions SET plan_code = 'tgone' WHERE id = s;
    END IF;
    PERFORM pg_temp.as_(NULL, 'service_role');
    v := public.subscription_record_payment(s, 'renewal', a, 'card', 'in_T23' || i, NULL, now(), NULL);
    v2 := public.subscription_record_payment(s, 'renewal', a, 'card', 'in_T23' || i, NULL, now(), NULL);
    PERFORM pg_temp.as_(NULL, NULL);
    SELECT count(*) INTO n FROM subscription_refunds WHERE subscription_id = s AND reason = 'late_payment' AND amount = a;
    k := v->>'code';
    IF v->>'error' = 'sub_not_revived' AND v->>'refund_id' IS NOT NULL AND n = 1 AND v2->>'error' = 'already_rejected'
       AND v2->>'refund_id' = v->>'refund_id' AND (SELECT status FROM subscriptions WHERE id = s) IN ('ended','cancelled') THEN
      codes := codes || k;
    ELSE codes := codes || ('!' || COALESCE(k, v::text) || '/' || n || '/' || v2::text);
    END IF;
  END LOOP;
  PERFORM pg_temp.ok('T230 neobnovuje se: blokovaný, odstoupil, zrušila obsluha, sám vypnul obnovení, tarif neexistuje → sub_not_revived + JEDNA vratka',
    codes = ARRAY['blocked','withdrawn','cancelled_by_staff','auto_renew_off','plan_gone'], array_to_string(codes, ' | '));
END $$;

-- R1-2 / R1-15 / R1-16: dluh
DO $$
DECLARE u uuid := pg_temp.mku(40); u2 uuid := pg_temp.mku(41); s uuid; s2 uuid; t date := public._sub_today(); v jsonb; o jsonb; r subscriptions;
  d subscription_debts;
BEGIN
  -- měsíční, 3 splátky z 12, pozastavené pro neplacení, období skončilo → ended + dluh 9 splátek
  s := pg_temp.mksub(u, 'start', 'monthly', 'card', t - 400, 'sub_T240');
  UPDATE subscriptions SET installments_paid = 3, paid_until = (starts_at + interval '3 months')::date - 1,
         overdue_since = (starts_at + interval '3 months')::date, status = 'suspended', suspended_at = now() WHERE id = s;
  PERFORM public._sub_tick_one(s);
  SELECT * INTO d FROM subscription_debts WHERE subscription_id = s AND status = 'open';
  PERFORM pg_temp.ok('T240 příprava: ended + pohledávka 9 nezaplacených splátek',
    (SELECT status FROM subscriptions WHERE id = s) = 'ended' AND d.kind = 'installments' AND d.amount = 9 * 4490, d.amount::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  o := public.subscription_create_order(s, 'installments', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T241 (R1-2) dluh zaplacený k ukončenému předplatnému se PŘIJME: dluh uzavřen, žádná vratka, nové období se nezakládá',
    (o->>'amount')::numeric = 9 * 4490 AND (SELECT status FROM subscription_debts WHERE id = d.id) = 'paid' AND r.status = 'ended' AND r.period_no = 1
    AND NOT EXISTS (SELECT 1 FROM subscription_refunds WHERE subscription_id = s)
    AND (SELECT (subscription_meta->>'applied')::boolean FROM shop_orders WHERE id = (o->>'order_id')::uuid), o::text || ' ' || r.status);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T241b po doplacení dluhu lze ukončené obnovit: last.id, last.revive {purpose renewal, amount} (P13 F2)',
    NOT (v->>'has_subscription')::boolean AND (v->'last'->>'id')::uuid = s AND v->'last'->'revive'->>'purpose' = 'renewal'
    AND (v->'last'->'revive'->>'amount')::numeric = round(4490 * 12 * 0.92) AND jsonb_array_length(v->'last'->'open_orders') = 0, (v->'last')::text);

  -- zesplatněno, období ještě běží: částečná úhrada sníží dluh, doplatek uzavře a předplatné pokračuje
  s2 := pg_temp.mksub(u2, 'start', 'monthly', 'card', t - 150, 'sub_T242');
  UPDATE subscriptions SET installments_paid = 2, paid_until = (starts_at + interval '2 months')::date - 1,
         overdue_since = (starts_at + interval '2 months')::date WHERE id = s2;
  PERFORM public._sub_tick_one(s2);
  SELECT * INTO d FROM subscription_debts WHERE subscription_id = s2 AND status = 'open';
  PERFORM pg_temp.ok('T242 příprava: 60+ dní po splatnosti → defaulted + zesplatnění 10 splátek',
    (SELECT status FROM subscriptions WHERE id = s2) = 'defaulted' AND d.kind = 'accelerated' AND d.amount = 10 * 4490, d.amount::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s2, 'accelerated', 20000, 'bank', 'in_T243a', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T243 (R1-15) částečná úhrada dluh jen SNÍŽÍ (nezavře ho, nenastaví 12 splátek)',
    (v->>'success')::boolean AND (v->>'debt_open')::numeric = 24900 AND (SELECT status FROM subscriptions WHERE id = s2) = 'defaulted'
    AND (SELECT installments_paid FROM subscriptions WHERE id = s2) = 2, v::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s2, 'accelerated', 25000, 'bank', 'in_T243b', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T244 doplatek (s přeplatkem 100 Kč): dluh uzavřen, předplatné pokračuje v původním období (revived), přeplatek do vratky',
    (v->>'revived')::boolean AND r.status = 'active' AND r.installments_paid = 12 AND r.paid_until = r.ends_at AND r.overdue_since IS NULL
    AND r.period_no = 1 AND (SELECT amount FROM subscription_refunds WHERE id = (v->>'refund_id')::uuid AND reason = 'overpayment') = 100
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s2 AND type = 'revived' AND data->>'mode' = 'continued'), v::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s2, 'debt', 500, 'bank', 'in_T245', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T245 platba „dluhu“, když žádný dluh není → odmítnuto no_debt + vratka (nic se tiše nepřipíše)',
    v->>'error' = 'no_debt' AND (SELECT amount FROM subscription_refunds WHERE id = (v->>'refund_id')::uuid) = 500, v::text);
END $$;

-- R1-5: zpráva o neúspěchu doručená po zaplacení; B5: kartové předplatné zaplacené převodem a doklad Stripe stržený potom
DO $$
DECLARE u uuid := pg_temp.mku(42); s uuid; t date := public._sub_today(); v jsonb; o jsonb; r subscriptions; n int;
BEGIN
  s := pg_temp.mksub(u, 'start', 'monthly', 'card', t - 40, 'sub_T250');
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s, 'installment', 4490, 'card', 'in_T250', NULL, now(), NULL);
  v := public.subscription_payment_failed(s, 'installment', 4490, 'in_T250', t - 9);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T250 (R1-5) „platba selhala“ doručená PO zaplacení téhož dokladu nic nezmění',
    (v->>'ignored')::boolean AND r.overdue_since IS NULL AND r.installments_paid = 2
    AND (SELECT status FROM subscription_payments WHERE stripe_invoice_id = 'in_T250') = 'paid', v::text);
  -- třetí splátka selže (skutečně), zákazník ji doplatí převodem přes objednávku
  UPDATE subscriptions SET starts_at = t - 70, paid_until = t - 10 WHERE id = s;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_payment_failed(s, 'installment', 4490, 'in_T251', t - 9);
  PERFORM pg_temp.as_(u, 'authenticated');
  o := public.subscription_create_order(s, 'installments', NULL, 'bank');
  PERFORM pg_temp.ok('T251 (P13 A5, B5) dlužná splátka kartového předplatného jde zaplatit převodem: objednávka na splatné splátky',
    (o->>'success')::boolean AND (o->>'amount')::numeric = 4490 AND (o->>'installments')::int = 1, o::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T252 zaplaceno převodem: splátka připsána, dluh pryč, neúspěšný doklad Stripe zneplatněn (void + událost stripe_void_invoice)',
    r.installments_paid = 3 AND r.overdue_since IS NULL AND (SELECT status FROM subscription_payments WHERE stripe_invoice_id = 'in_T251') = 'void'
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s AND type = 'stripe_void_invoice' AND notify
                 AND data->'invoice_ids' ? 'in_T251'), row(r.installments_paid, r.overdue_since)::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s, 'installment', 4490, 'card', 'in_T251', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n FROM subscription_refunds WHERE subscription_id = s AND reason = 'duplicate' AND amount = 4490;
  PERFORM pg_temp.ok('T253 Stripe tentýž doklad přesto strhne → žádná dvojí platba: duplicate + vratka na kartu, splátky beze změny',
    v->>'error' = 'duplicate' AND v->>'refund_id' IS NOT NULL AND n = 1
    AND (SELECT installments_paid FROM subscriptions WHERE id = s) = 3, v::text);
END $$;

-- nezaplacená koupě vypršela, platba objednávky dorazí potom → první aktivace (ne vratka); splátka k ukončenému měsíčnímu → obnova měsíčně
DO $$
DECLARE u uuid := pg_temp.mku(43); u2 uuid := pg_temp.mku(44); s uuid; s2 uuid; t date := public._sub_today(); v jsonb; o jsonb; r subscriptions;
BEGIN
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{}');
  s := (v->>'subscription_id')::uuid;
  o := public.subscription_create_order(s, 'annual', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET created_at = now() - interval '9 days' WHERE id = s;
  PERFORM public._sub_tick_one(s);
  PERFORM pg_temp.ok('T255 příprava: nezaplacená koupě po 7 dnech vypršela', (SELECT status || '/' || cancel_reason FROM subscriptions WHERE id = s) = 'cancelled/pending_expired', NULL);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T256 převod dorazil po vypršení → předplatné se aktivuje (období 1 ode dne platby), žádná vratka',
    r.status = 'active' AND r.period_no = 1 AND r.starts_at = t AND r.contract_at IS NOT NULL AND r.usable_from = t + 15
    AND NOT EXISTS (SELECT 1 FROM subscription_refunds WHERE subscription_id = s)
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s AND type = 'activated' AND notify), row(r.status, r.starts_at, r.usable_from)::text);
  s2 := pg_temp.mksub(u2, 'start', 'monthly', 'card', t - 400, 'sub_T257');
  UPDATE subscriptions SET installments_paid = 12, paid_until = ends_at WHERE id = s2;
  PERFORM public._sub_tick_one(s2);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s2, 'installment', 4490, 'card', 'in_T257', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T257 splátka kartou k ukončenému měsíčnímu → obnoveno měsíčně (1. splátka nového období, karta)',
    (v->>'revived')::boolean AND r.status = 'active' AND r.billing = 'monthly' AND r.pay_channel = 'card' AND r.installments_paid = 1
    AND r.paid_until = (t + interval '1 month')::date - 1 AND r.period_no = 2, v::text);
END $$;
