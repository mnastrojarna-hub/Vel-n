-- T370–T389: rozhraní pro edge funkce (P13 F-edge FE1–FE9) — zaniklé Stripe předplatné, nová karta, vrácená /
-- reklamovaná platba, lhůta po konci období u platby kartou, fronta událostí a její vyhrazené klíče
DO $$
DECLARE u1 uuid := pg_temp.mku(110); u2 uuid := pg_temp.mku(111); u3 uuid := pg_temp.mku(112); u4 uuid := pg_temp.mku(113);
  u5 uuid := pg_temp.mku(114); s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid; t date := public._sub_today();
  v jsonb; v2 jsonb; v3 jsonb; r subscriptions; ok boolean := false;
BEGIN
  -- FE1: Stripe předplatné měsíční platby zaniklo mimo MotoGo24
  s1 := pg_temp.mksub(u1, 'start', 'monthly', 'card', t - 20, 'sub_M1');
  BEGIN
    PERFORM pg_temp.as_(u1, 'authenticated');
    PERFORM public.subscription_card_lost(s1, 'sub_M1', 'x');
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_card_lost(s1, 'sub_M1', 'payment_failed');
  v2 := public.subscription_card_lost(s1, 'sub_M1', 'payment_failed');
  PERFORM pg_temp.as_(u1, 'authenticated');
  v3 := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s1;
  PERFORM pg_temp.ok('T370 subscription_card_lost (jen server): vazba karty vynulována, předplatné běží dál do zaplaceného data, událost card_lost',
    ok AND (v->>'success')::boolean AND v->>'which' = 'current' AND (v->>'needs_card')::boolean AND r.stripe_subscription_id IS NULL
    AND r.status = 'active' AND r.paid_until = (t - 20 + interval '1 month')::date - 1
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s1 AND type = 'card_lost' AND notify) = 1
    AND (v3->>'needs_card')::boolean, v::text);
  PERFORM pg_temp.ok('T370b opakované doručení nic nemění (ignored / not_linked)',
    (v2->>'success')::boolean AND (v2->>'ignored')::boolean AND v2->>'reason' = 'not_linked', v2::text);
  -- FE3 / FE14: nová karta měsíčního předplatného (rebind_card), volání v libovolném pořadí a opakovaně
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_bind_card(s1, 'cus_M1', 'sub_M1b');
  v2 := public.subscription_bind_card(s1, 'cus_M1', 'sub_M1b');
  v3 := public.subscription_record_payment(s1, 'installment', 4490, 'card', 'in_M1b', NULL, now(), NULL);
  PERFORM pg_temp.as_(u1, 'authenticated');
  v3 := v3 || jsonb_build_object('needs_card', public.get_my_subscription('web')->'needs_card');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s1;
  PERFORM pg_temp.ok('T371 nová karta měsíčního předplatného: subscription_bind_card zapíše nové Stripe předplatné, opakování = already, splátka z něj projde',
    (v->>'success')::boolean AND (v->>'rebound')::boolean AND (v2->>'success')::boolean AND (v2->>'already')::boolean
    AND r.stripe_subscription_id = 'sub_M1b' AND r.stripe_customer_id = 'cus_M1' AND (v3->>'success')::boolean AND r.installments_paid = 2
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s1 AND type = 'card_bound') = 1
    AND v3->>'needs_card' = 'false', concat_ws(' ', v, v2, v3));

  -- FE3: zadání karty pro další období doručené znovu AŽ PO přetočení období nesmí být odmítnuto (edge by kartu zastavil)
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_bind_card(s2, 'cus_B2', 'sub_B2');
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET ends_at = t - 1, paid_until = t - 1 WHERE id = s2;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s2, 'installment', 4490, 'card', 'in_B2', NULL, now(), NULL);
  v2 := public.subscription_bind_card(s2, 'cus_B2', 'sub_B2');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T372 po přetočení na měsíční platbu je opakované subscription_bind_card stále already (ne not_annual)',
    (v->>'success')::boolean AND r.period_no = 2 AND r.billing = 'monthly' AND (v2->>'success')::boolean AND (v2->>'already')::boolean
    AND r.stripe_subscription_id = 'sub_B2', concat_ws(' ', v, v2));

  -- FE1: zanikla karta zadaná pro DALŠÍ období → stav jako před zadáním; původní Stripe předplatné smí zase strhnout obnovení
  s3 := pg_temp.mksub(u3, 'start', 'annual', 'card', t - 100, 'sub_OLD3');
  s4 := pg_temp.mksub(u4, 'start', 'annual', 'bank', t - 100);
  s5 := pg_temp.mksub(u5, 'start', 'annual', 'card', t - 100, 'sub_OLD5');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_bind_card(s3, 'c3', 'sub_NEW3');
  PERFORM public.subscription_bind_card(s4, 'c4', 'sub_NEW4');
  PERFORM public.subscription_bind_card(s5, 'c5', 'sub_NEW5');
  v := public.subscription_card_lost(s3, 'sub_NEW3', 'cancellation_requested');
  v2 := public.subscription_card_lost(s4, 'sub_NEW4', NULL);
  v3 := public.subscription_card_lost(s5, 'sub_OLD5', NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s3;
  PERFORM pg_temp.ok('T373 zaniklá karta pro další období (kartové roční): původní Stripe předplatné zpět + renewal_unstop pro edge',
    v->>'which' = 'next_period' AND r.stripe_subscription_id = 'sub_OLD3' AND r.prev_stripe_subscription_id IS NULL AND r.next_pay_channel IS NULL
    AND r.switch_bound_at IS NULL AND r.status = 'active'
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s3 AND type = 'renewal_unstop' AND notify AND data->>'reason' = 'card_lost') = 1, v::text);
  SELECT * INTO r FROM subscriptions WHERE id = s4;
  PERFORM pg_temp.as_(u4, 'authenticated');
  v := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T373b totéž u předplatného převodem: další období zůstává roční a přechod na měsíční platbu jde nabídnout znovu',
    v2->>'which' = 'next_period' AND r.stripe_subscription_id IS NULL AND r.next_billing IS NULL AND r.next_pay_channel IS NULL
    AND (v->>'can_switch_monthly')::boolean, v2::text);
  SELECT * INTO r FROM subscriptions WHERE id = s5;
  PERFORM pg_temp.ok('T373c zaniklo jen DOSAVADNÍ Stripe předplatné: zadaná karta pro další období platí dál',
    v3->>'which' = 'previous' AND r.stripe_subscription_id = 'sub_NEW5' AND r.prev_stripe_subscription_id IS NULL AND r.next_pay_channel = 'card'
    AND r.switch_bound_at IS NOT NULL, v3::text);
  UPDATE subscriptions SET status = 'ended', ended_at = now() WHERE id = s4;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_card_lost(s5, 'sub_UNKNOWN', NULL);
  v2 := public.subscription_card_lost(s4, 'sub_NEW4', NULL);
  PERFORM pg_temp.as_(u4, 'authenticated');
  v3 := public.get_my_subscription('web');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T373d cizí Stripe předplatné / předplatné, které už neběží → nic se nemění (not_linked / not_running)',
    v->>'reason' = 'not_linked' AND v2->>'reason' = 'not_running', concat_ws(' ', v, v2));
  PERFORM pg_temp.ok('T374 FE6: klíče can_switch_monthly a needs_card vrací get_my_subscription vždy — i bez běžícího předplatného (false)',
    NOT (v3->>'has_subscription')::boolean AND v3 ? 'can_switch_monthly' AND NOT (v3->>'can_switch_monthly')::boolean
    AND v3->>'needs_card' = 'false', v3::text);
END $$;

-- FE8: další období kartou → po konci období se čeká na první splátku i po neúspěšném pokusu (Stripe ho opakuje)
DO $$
DECLARE u uuid := pg_temp.mku(115); s uuid; t date := public._sub_today(); r subscriptions; v jsonb;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'card', t - 100, 'sub_G1');
  UPDATE subscriptions SET next_billing = 'monthly', next_pay_channel = 'card', ends_at = t - 1, paid_until = t - 1 WHERE id = s;
  PERFORM public._sub_tick_one(s);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_payment_failed(s, 'renewal', 4490, 'in_G1', NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_tick_one(s);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T375 next_pay_channel=card: den po konci období předplatné NEKONČÍ, ani když první pokus o stržení selhal',
    r.status = 'active' AND r.renewal_failed_at IS NOT NULL AND (v->>'renewal_failed')::boolean, r.status);
  UPDATE subscriptions SET ends_at = t - 4, paid_until = t - 4 WHERE id = s;
  PERFORM public._sub_tick_one(s);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T375b po lhůtě (3 dny) bez platby skončí (renewal_failed), bez dluhu',
    r.status = 'ended' AND r.cancel_reason = 'renewal_failed'
    AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s), concat_ws(' ', r.status, r.cancel_reason));
END $$;

-- FE2: platba vrácená / reklamovaná ve Stripe mimo MotoGo24
DO $$
DECLARE u1 uuid := pg_temp.mku(116); u2 uuid := pg_temp.mku(117); u3 uuid := pg_temp.mku(118); u4 uuid := pg_temp.mku(119);
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; t date := public._sub_today(); v jsonb; v2 jsonb; v3 jsonb; o jsonb; r subscriptions;
  a numeric := round(4490 * 12 * 0.92); ok boolean := false; f uuid;
BEGIN
  -- reklamace splátky běžícího období
  s1 := pg_temp.mksub(u1, 'start', 'monthly', 'card', t - 40, 'sub_R1');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_record_payment(s1, 'installment', 4490, 'card', 'in_R1b', NULL, now(), NULL);
  BEGIN
    PERFORM pg_temp.as_(u1, 'authenticated');
    PERFORM public.subscription_payment_reversed(s1, 'in_R1b', 'dispute', 4490, 'dp_R1');
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_payment_reversed(s1, 'in_R1b', 'dispute', 4490, 'dp_R1');
  v2 := public.subscription_payment_reversed(s1, 'in_R1b', 'dispute', 4490, 'dp_R1');
  v3 := public.subscription_payment_reversed(s1, 'in_R1b', 'chargeback', 4490, 'dp_R1');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s1;
  PERFORM pg_temp.ok('T376 reklamace splátky: splátka zase nezaplacená (paid_until zpět), po splatnosti → pozastaveno, platba vedená jako vrácená',
    ok AND v->>'action' = 'installment_unpaid' AND (v->>'suspended')::boolean AND r.status = 'suspended' AND NOT r.admin_suspended
    AND r.installments_paid = 1 AND r.paid_until = (t - 40 + interval '1 month')::date - 1 AND r.overdue_since = r.paid_until + 1
    AND (SELECT status FROM subscription_payments WHERE stripe_invoice_id = 'in_R1b') = 'refunded', v::text);
  PERFORM pg_temp.ok('T376b opakované doručení = already (nic podruhé); neznámý druh → invalid_input',
    (v2->>'already')::boolean AND r.installments_paid = 1 AND v3->>'error' = 'invalid_input'
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s1 AND type = 'payment_reversed') = 1, concat_ws(' ', v2, v3));
  PERFORM pg_temp.as_(u1, 'authenticated');
  o := public.subscription_create_order(s1, 'installments', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s1;
  PERFORM pg_temp.ok('T376c cesta ven: zákazník splátku doplatí převodem → předplatné se samo zase rozběhne',
    (o->>'amount')::numeric = 4490 AND r.status = 'active' AND r.installments_paid = 2 AND r.overdue_since IS NULL, o::text);

  -- vratka roční platby přímo ve Stripe → pohledávka + pozastavení; doplacením se rozběhne
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'card', t - 100, 'sub_R2');
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_payment_reversed(s2, 'in_first_' || s2, 'refund', a, 're_R2');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_recalc_overdue(s2);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.as_(u2, 'authenticated');
  v2 := public.get_my_subscription('web');
  o := public.subscription_create_order(s2, 'installments', NULL, 'crypto');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'crypto');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T377 vratka roční platby ve Stripe: pohledávka ve výši platby, pozastaveno (přepočet splatnosti ho s pohledávkou nerozběhne)',
    v->>'action' = 'debt' AND (v->>'suspended')::boolean AND r.status = 'suspended'
    AND (SELECT amount FROM subscription_debts WHERE id = (v->>'debt_id')::uuid AND status = 'paid') = a
    AND v2->>'status' = 'suspended' AND (v2->>'debt_open')::numeric = a AND (o->>'amount')::numeric = a, v::text);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T377b pohledávka doplacena (krypto) → předplatné zase běží, žádná otevřená pohledávka',
    r.status = 'active' AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s2 AND status = 'open'), r.status);

  -- naše vlastní čekající vratka kartou provedená ručně ve Stripe → jen se uzavře
  s3 := pg_temp.mksub(u3, 'start', 'annual', 'card', t - 100, 'sub_R3');
  f := public._sub_refund_row(s3, 'duplicate', 1000, 'card', NULL, 'in_dupR3', 'dvojí platba');
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_payment_reversed(s3, 'in_dupR3', 'refund', 1000, 're_R3');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s3;
  PERFORM pg_temp.ok('T378 vlastní čekající vratka provedená ručně ve Stripe: uzavřena (sent), žádná pohledávka, předplatné běží',
    v->>'action' = 'own_refund_settled' AND (SELECT status FROM subscription_refunds WHERE id = f) = 'sent' AND r.status = 'active'
    AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s3)
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s3 AND type = 'refund_sent' AND notify) = 1, v::text);

  -- reklamace zaplaceného DALŠÍHO období; předplatné, které už neběží
  s4 := pg_temp.mksub(u4, 'start', 'annual', 'card', t - 100, 'sub_R4');
  UPDATE subscriptions SET ends_at = t + 2, paid_until = t + 2 WHERE id = s4;
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_record_payment(s4, 'renewal', a, 'card', 'in_R4', NULL, now(), NULL);
  v := public.subscription_payment_reversed(s4, 'in_R4', 'dispute', a, 'dp_R4');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s4;
  PERFORM pg_temp.ok('T379 reklamace zaplaceného dalšího období: další období zase nezaplacené, obnovení vypnuté, běžící období beze změny',
    v->>'action' = 'renewal_unpaid' AND r.status = 'active' AND r.renewal_paid_at IS NULL AND NOT r.auto_renew
    AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s4), v::text);
  UPDATE subscriptions SET status = 'ended', ended_at = now() WHERE id = s4;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_payment_reversed(s4, NULL, 'refund', 500, 're_R4x');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T379b předplatné, které už neběží: jen záznam (recorded), žádná pohledávka',
    v->>'action' = 'recorded' AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s4), v::text);
END $$;

-- FE4, FE5, FE9: události pro edge a vyhrazené klíče fronty
DO $$
DECLARE u1 uuid := pg_temp.mku(120); u2 uuid := pg_temp.mku(121); s1 uuid; s2 uuid; t date := public._sub_today();
  v jsonb; o jsonb; e subscription_events; e2 bigint; e3 bigint; ids bigint[]; n int; b boolean; b2 boolean; ok boolean := false;
BEGIN
  -- obnova pozdní platbou (nové období): jedna událost pro e-mail, s částkou a objednávkou
  s1 := pg_temp.mksub(u1, 'start', 'annual', 'bank', t - 400);
  UPDATE subscriptions SET status = 'ended', ended_at = now(), cancel_reason = 'not_renewed', auto_renew = false WHERE id = s1;
  PERFORM pg_temp.as_(u1, 'authenticated');
  o := public.subscription_create_order(s1, 'renewal', NULL, 'card');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'card');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO e FROM subscription_events WHERE subscription_id = s1 AND type = 'revived';
  PERFORM pg_temp.ok('T380 událost revived (nové období): amount, new_period=true, order_id; žádná další událost platby s e-mailem',
    e.notify AND (e.data->>'amount')::numeric = round(4490 * 12 * 0.92) AND (e.data->>'new_period')::boolean
    AND e.data->>'order_id' = o->>'order_id'
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s1 AND notify AND type LIKE 'payment_%' AND created_at >= e.created_at) = 0,
    e.data::text);
  -- obnova doplacením zesplatnění (původní období pokračuje): revived s new_period=false, událost platby bez e-mailu
  s2 := pg_temp.mksub(u2, 'start', 'monthly', 'card', t - 150, 'sub_E2');
  UPDATE subscriptions SET installments_paid = 2, paid_until = (starts_at + interval '2 months')::date - 1,
         overdue_since = (starts_at + interval '2 months')::date WHERE id = s2;
  PERFORM public._sub_tick_one(s2);
  PERFORM pg_temp.as_(u2, 'authenticated');
  o := public.subscription_create_order(s2, 'accelerated', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO e FROM subscription_events WHERE subscription_id = s2 AND type = 'revived';
  PERFORM pg_temp.ok('T380b revived (původní období pokračuje): new_period=false, order_id; payment_accelerated bez e-mailu (jeden e-mail, ne dva)',
    e.notify AND NOT (e.data->>'new_period')::boolean AND e.data->>'order_id' = o->>'order_id' AND (e.data->>'amount')::numeric = 10 * 4490
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s2 AND type = 'payment_accelerated' AND NOT notify) = 1
    AND (SELECT status FROM subscriptions WHERE id = s2) = 'active', e.data::text);

  -- FE5: vyhrazené klíče v data (zapisuje edge) SQL nepřepíše ani nesmaže; odložené / zabrané události nikdo nevydá
  SELECT * INTO e FROM subscription_events WHERE subscription_id = s2 AND type = 'revived';
  PERFORM pg_temp.as_(NULL, 'service_role');
  UPDATE subscription_events SET data = data || jsonb_build_object('claimed_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'claimed_by', 'run-1', 'mailed', jsonb_build_array('subscription_revived')) WHERE id = e.id AND processed_at IS NULL AND data->>'claimed_at' IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM public.subscription_events_mark(ARRAY[e.id], 'smtp down');
  PERFORM public.subscription_events_mark(ARRAY[e.id], 'smtp down again');
  b := public._sub_event(s2, 'staff_alert', jsonb_build_object('subject', 'x', 'key', 'k1'), 'alert:k1', false, NULL);
  b2 := public._sub_event(s2, 'staff_alert', jsonb_build_object('subject', 'x', 'key', 'k1'), 'alert:k1', false, NULL);
  UPDATE subscription_refunds SET crypto_refund_id = NULL WHERE subscription_id = s2;
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO e FROM subscription_events WHERE id = e.id;
  PERFORM pg_temp.ok('T381 edge si událost zabere podmíněným zápisem (service role smí UPDATE); subscription_events_mark zachová claimed_*, mailed a počítá pokusy',
    n = 1 AND e.data->>'claimed_by' = 'run-1' AND e.data->'mailed' = '["subscription_revived"]'::jsonb AND (e.data->>'attempts')::int = 2
    AND e.data->>'last_error' = 'smtp down again' AND e.processed_at IS NULL AND (e.data->>'new_period') = 'false', e.data::text);
  PERFORM pg_temp.ok('T381b staff_alert přes _sub_event: jedno upozornění na klíč (druhé volání vrátí false)', b AND NOT b2, NULL);
  SELECT id INTO e2 FROM subscription_events WHERE subscription_id = s1 AND type = 'revived';
  SELECT min(id) INTO e3 FROM subscription_events WHERE subscription_id = s1 AND notify AND processed_at IS NULL AND id <> e2;
  UPDATE subscription_events SET data = data || jsonb_build_object('next_try_at', (now() + interval '5 minutes')::text) WHERE id = e2;
  UPDATE subscription_events SET data = data || jsonb_build_object('claimed_at', 'nesmysl') WHERE id = e3;
  PERFORM pg_temp.as_(NULL, 'service_role');
  SELECT array_agg(id) INTO ids FROM public.subscription_events_claim(500);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T382 zabraná (claimed_at) ani odložená (next_try_at) událost se nevydá; nečitelný čas nic neshodí a událost se vydá',
    NOT ids @> ARRAY[e.id] AND NOT ids @> ARRAY[e2] AND ids @> ARRAY[e3]
    AND (SELECT data->>'claimed_by' FROM subscription_events WHERE id = e3) = 'sql', cardinality(ids)::text);
  BEGIN
    PERFORM pg_temp.as_(u2, 'authenticated');
    UPDATE subscription_events SET processed_at = now() WHERE id = e.id;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T382b zákazník do fronty událostí nezapíše', ok OR n = 0, NULL);
END $$;
