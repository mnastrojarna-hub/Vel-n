-- T300–T319: objednávky plateb předplatného (P13 A5, B5, F2–F4; R1-3, R1-17; R2-3) — platba kartou, oznámená cena
-- obnovení, vyšší tarif po zaplaceném obnovení, obnova ukončeného předplatného objednávkou, dluh ukončeného
DO $$
DECLARE u uuid := pg_temp.mku(80); u2 uuid := pg_temp.mku(81); s uuid; s2 uuid; t date := public._sub_today(); v jsonb; v2 jsonb; v3 jsonb; v4 jsonb;
  r subscriptions; a numeric := round(4490 * 12 * 0.92); n numeric := round(7790 * 12 * 0.92); q jsonb; o uuid; o2 uuid;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'card', t - 100, 'sub_T300');
  UPDATE subscriptions SET ends_at = t + 20, paid_until = t + 20 WHERE id = s;
  PERFORM public._sub_tick_one(s);                                    -- upozornění 30 dní předem zapíše oznámenou cenu
  UPDATE subscription_plans SET monthly_price = 4990 WHERE code = 'start';
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_create_order(s, 'renewal', NULL, 'paypal');
  v2 := public.subscription_create_order(s, 'renewal', NULL, 'card');
  v3 := public.subscription_create_order(s, 'renewal', NULL, 'crypto');
  v4 := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscription_plans SET monthly_price = 4490 WHERE code = 'start';
  o := (v2->>'order_id')::uuid;
  PERFORM pg_temp.ok('T300 objednávka obnovení i u kartového předplatného a i s platbou kartou (R2-3); neznámý způsob odmítnut',
    v->>'error' = 'invalid_input' AND (v2->>'success')::boolean AND v2->>'payment_method' = 'card' AND NOT (v2->>'reused')::boolean, concat_ws(' ', v, v2));
  PERFORM pg_temp.ok('T300b cena obnovení = cena oznámená v upozornění, ne dnešní ceník (R1-17)',
    (v2->>'amount')::numeric = a AND (SELECT next_price_monthly FROM subscriptions WHERE id = s) = 4490, v2::text);
  PERFORM pg_temp.ok('T301 změna způsobu platby použije TUTÉŽ objednávku (žádný druhý VS); open_orders ji ukazuje se způsobem platby',
    (v3->>'reused')::boolean AND v3->>'order_id' = v2->>'order_id' AND (SELECT payment_method FROM shop_orders WHERE id = o) = 'crypto'
    AND jsonb_array_length(v4->'open_orders') = 1 AND v4->'open_orders'->0->>'purpose' = 'renewal' AND v4->'open_orders'->0 ? 'payment_method', v3::text);
  -- rozplacená objednávka: karta se nestrhne dřív než poslední den (aby zákazník neplatil dvakrát)
  UPDATE subscriptions SET ends_at = t + 2, paid_until = t + 2 WHERE id = s;
  PERFORM public._sub_tick_one(s);
  PERFORM pg_temp.ok('T302 čeká-li objednávka obnovení na platbu, úloha kartu nestrhává (až poslední den)',
    NOT EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s AND type = 'renewal_charge'), NULL);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment(o, 'crypto');
  -- Stripe mezitím strhl kartu taky → druhá platba téhož období celá zpět
  v := public.subscription_record_payment(s, 'renewal', a, 'card', 'in_T303', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T303 zaplacená objednávka = zaplacené obnovení; edge dostane renewal_paid offline (kartu už nestrhávat)',
    r.renewal_paid_at IS NOT NULL AND (SELECT subscription_meta->>'applied' FROM shop_orders WHERE id = o) = 'true'
    AND (SELECT (data->>'offline')::boolean AND data->>'stripe_subscription_id' = 'sub_T300' FROM subscription_events
          WHERE subscription_id = s AND type = 'renewal_paid'), NULL);
  PERFORM pg_temp.ok('T303b dvojí platba téhož období (karta po zaplacené objednávce) → celá do vratky jako duplicitní',
    v->>'error' = 'renewal_already_paid' AND (SELECT reason = 'duplicate' AND amount = a FROM subscription_refunds WHERE id = (v->>'refund_id')::uuid), v::text);

  -- R1-3: vyšší tarif po zaplaceném obnovení — doplatek zahrne i rozdíl ceny dalšího období
  PERFORM pg_temp.as_(u, 'authenticated');
  q := public.subscription_upgrade_quote('standard');
  v := public.subscription_create_order(s, 'upgrade', 'standard', 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T304 nabídka vyššího tarifu po zaplaceném obnovení: část za zbytek období + rozdíl dalšího období, vždy přes objednávku',
    (q->>'success')::boolean AND q->>'via' = 'order' AND (q->>'renewal_paid')::boolean AND (q->>'amount_next')::numeric = n - a
    AND (q->>'amount')::numeric = (q->>'amount_current')::numeric + (n - a) AND (v->>'amount')::numeric = (q->>'amount')::numeric, q::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((v->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T304b zaplaceno → STANDARD hned; doplatek dalšího období zapsaný jako platba obnovení',
    r.plan_code = 'standard' AND r.monthly_price = 7790
    AND (SELECT sum(amount) FROM subscription_payments WHERE subscription_id = s AND period_no = 2 AND kind = 'renewal' AND status = 'paid') = n
    AND (SELECT amount FROM subscription_payments WHERE subscription_id = s AND kind = 'upgrade' AND status = 'paid') = (q->>'amount_current')::numeric,
    row(r.plan_code, r.monthly_price)::text);
  UPDATE subscriptions SET ends_at = t - 1, paid_until = t - 1 WHERE id = s;
  PERFORM public._sub_tick_one(s);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T304c další období běží ve vyšším tarifu za jeho cenu — bez dluhu i bez vratky z přetočení',
    r.period_no = 2 AND r.plan_code = 'standard' AND r.price_period = n AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s)
    AND NOT EXISTS (SELECT 1 FROM subscription_refunds WHERE subscription_id = s AND reason = 'overpayment'), row(r.period_no, r.plan_code, r.price_period)::text);

  -- objednávka vyššího tarifu založená PŘED zaplacením obnovení nepokryje další období → platba zpět, tarif beze změny
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_create_order(s2, 'upgrade', 'standard', 'bank');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_record_payment(s2, 'renewal', a, 'bank', NULL, NULL, now(), NULL);
  PERFORM public.confirm_shop_payment((v->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T305 objednávka nepokrývá doplatek dalšího období → upgrade_amount_mismatch: tarif beze změny, celá platba do vratky',
    r.plan_code = 'start' AND (SELECT subscription_meta->'result'->>'error' FROM shop_orders WHERE id = (v->>'order_id')::uuid) = 'upgrade_amount_mismatch'
    AND (SELECT amount FROM subscription_refunds WHERE subscription_id = s2 AND order_id = (v->>'order_id')::uuid) = (v->>'amount')::numeric, r.plan_code);
END $$;

-- ukončené předplatné: čím ho obnovit (F2), objednávka obnovy, odmítnutí (F3), dluh se jen uzavírá (R1-2)
DO $$
DECLARE u uuid := pg_temp.mku(82); u2 uuid := pg_temp.mku(83); u3 uuid := pg_temp.mku(84); s uuid; s2 uuid; s3 uuid; t date := public._sub_today();
  v jsonb; v2 jsonb; v3 jsonb; g jsonb; r subscriptions; a numeric := round(4490 * 12 * 0.92); o uuid; m uuid := pg_temp.mkm(120); d numeric;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 400);
  PERFORM public._sub_tick_one(s);
  PERFORM pg_temp.as_(u, 'authenticated');
  g := public.get_my_subscription('web');
  v := public.subscription_create_order((g->'last'->>'id')::uuid, g->'last'->'revive'->>'purpose', NULL, 'bank');
  v2 := public.subscription_create_order(s, 'renewal', NULL, 'bank');
  v3 := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  o := (v->>'order_id')::uuid;
  PERFORM pg_temp.ok('T306 ukončené předplatné: last.id, last.revive{purpose:renewal, amount = roční cena dnes} (P13 F2)',
    NOT (g->>'has_subscription')::boolean AND g->'last'->>'id' = s::text AND g->'last'->'revive'->>'purpose' = 'renewal'
    AND (g->'last'->'revive'->>'amount')::numeric = a AND jsonb_array_length(g->'last'->'open_orders') = 0 AND NOT g->'last' ? 'debt', g::text);
  PERFORM pg_temp.ok('T306b subscription_create_order přijme ukončené předplatné (objednávka obnovy); druhé volání tutéž objednávku; je v last.open_orders',
    (v->>'success')::boolean AND (v->>'amount')::numeric = a AND (v->>'revive')::boolean AND (v2->>'reused')::boolean AND v2->>'order_id' = v->>'order_id'
    AND v3->'last'->'open_orders'->0->>'order_id' = o::text AND (v3->'last'->'open_orders'->0->>'amount')::numeric = a, concat_ws(' ', v, v2));
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment(o, 'bank');
  PERFORM pg_temp.as_(u, 'authenticated');
  g := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T307 zaplacená objednávka obnovy → předplatné znovu běží (nové období ode dne platby, revived_at pro web)',
    r.status = 'active' AND r.period_no = 2 AND r.starts_at = t AND r.paid_until = r.ends_at AND (g->>'has_subscription')::boolean
    AND g->>'revived_at' IS NOT NULL AND jsonb_array_length(g->'open_orders') = 0, row(r.status, r.period_no)::text);

  -- obnovit nejde (zablokovaný účet): žádné last.revive, objednávka sub_not_revived + kód; pozdní platba → last.not_revived
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'card', t - 400, 'sub_T308');
  PERFORM public._sub_tick_one(s2);
  UPDATE profiles SET is_blocked = true WHERE id = u2;
  PERFORM pg_temp.as_(u2, 'authenticated');
  g := public.get_my_subscription('web');
  v := public.subscription_create_order(s2, 'renewal', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, 'service_role');
  v2 := public.subscription_record_payment(s2, 'renewal', a, 'card', 'in_T308', NULL, now(), NULL);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v3 := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T308 obnovit nejde: last.revive chybí, subscription_create_order vrací sub_not_revived + code (P13 F3), žádná objednávka',
    NOT g->'last' ? 'revive' AND v->>'error' = 'sub_not_revived' AND v->>'code' = 'blocked'
    AND NOT EXISTS (SELECT 1 FROM shop_orders WHERE subscription_id = s2), concat_ws(' ', g->'last', v));
  PERFORM pg_temp.ok('T308b pozdní platba, která obnovit nešla: last.not_revived{refund_amount, code} pro vysvětlení zákazníkovi',
    v2->>'error' = 'sub_not_revived' AND (v3->'last'->'not_revived'->>'refund_amount')::numeric = a AND v3->'last'->'not_revived'->>'code' = 'blocked'
    AND v3->'last'->'not_revived'->>'refund_status' = 'pending', (v3->'last')::text);
  -- k poznámce vratky se později připisuje (krypto vratka, Stripe, chyba vratky kartou) — kód důvodu musí zůstat čistý
  UPDATE subscription_refunds SET note = concat_ws(' · ', note, 'krypto vratka odeslána, zbývá 300 Kč vrátit převodem', 'Stripe re_T308: card_declined')
   WHERE subscription_id = s2 AND reason = 'late_payment';
  PERFORM pg_temp.as_(u2, 'authenticated');
  v3 := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T308c připsaný text za „ · “ v poznámce vratky kód neznečistí: not_revived.code = blocked, error = sub_not_revived',
    v3->'last'->'not_revived'->>'code' = 'blocked' AND v3->'last'->'not_revived'->>'error' = 'sub_not_revived'
    AND (SELECT note LIKE 'inv:in_T308 sub_not_revived:blocked · %' FROM subscription_refunds WHERE subscription_id = s2 AND reason = 'late_payment'),
    concat_ws(' ', v3->'last'->'not_revived', (SELECT note FROM subscription_refunds WHERE subscription_id = s2 AND reason = 'late_payment')));

  -- ukončené měsíční předplatné s dluhem: úhrada dluhu dluh JEN uzavře (nové období nezakládá), obnova až potom
  s3 := pg_temp.mksub(u3, 'start', 'monthly', 'card', t - 400, 'sub_T309');
  UPDATE subscriptions SET installments_paid = 10, paid_until = (starts_at + interval '10 months')::date - 1 WHERE id = s3;
  PERFORM public._sub_tick_one(s3);
  SELECT * INTO r FROM subscriptions WHERE id = s3;
  SELECT sum(amount) INTO d FROM subscription_debts WHERE subscription_id = s3 AND status = 'open';
  PERFORM pg_temp.as_(u3, 'authenticated');
  g := public.get_my_subscription('web');
  v := public.subscription_create_order(s3, 'renewal', NULL, 'bank');
  v2 := public.subscription_create_order(s3, g->'last'->'debt'->>'purpose', NULL, 'crypto');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T309 ukončené s dluhem: last.debt{purpose, amount}, žádné last.revive; objednávka obnovy odmítnuta, objednávka dluhu ano',
    r.status IN ('ended', 'defaulted') AND d > 0 AND (g->'last'->'debt'->>'amount')::numeric = d AND g->'last'->'debt'->>'purpose' IN ('installments', 'accelerated')
    AND NOT g->'last' ? 'revive' AND v->>'error' = 'sub_payment_overdue' AND (v2->>'success')::boolean AND (v2->>'amount')::numeric = d,
    concat_ws(' ', r.status, d, g->'last', v, v2));
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((v2->>'order_id')::uuid, 'crypto');
  PERFORM pg_temp.as_(u3, 'authenticated');
  g := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s3;
  PERFORM pg_temp.ok('T309b úhrada starého dluhu předplatné NEobnoví (R1-2): dluh uzavřen, stav ended, období beze změny; teprve teď jde obnovit',
    r.status = 'ended' AND r.period_no = 1 AND r.revived_at IS NULL AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s3 AND status = 'open')
    AND NOT (g->>'has_subscription')::boolean AND g->'last'->'revive'->>'purpose' = 'renewal' AND NOT g->'last' ? 'debt', concat_ws(' ', r.status, g->'last'));

  -- F4: sub_too_long nese max_days, extra_days i extra_price (web z nich staví „Doplatit n dní za cenu“)
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_check_booking(m, t + 5, t + 8);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T310 subscription_check_booking při sub_too_long: params{max_days, extra_days, extra_price} (P13 F4)',
    v->>'code' = 'sub_too_long' AND (v->'params'->>'max_days')::int = 2 AND (v->'params'->>'extra_days')::int = 2
    AND (v->'params'->>'extra_price')::numeric = 2000, v::text);
END $$;
