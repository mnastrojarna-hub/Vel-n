-- T260–T279: přechod z roční na měsíční platbu (P13 A4, B1, B3, E1) — zadání karty, zrušení, hodinová úloha,
-- první splátka po konci období, obsluha (admin_subscription_set_billing)
DO $$
DECLARE u uuid := pg_temp.mku(60); s uuid; t date := public._sub_today(); v jsonb; v2 jsonb; v3 jsonb; r subscriptions; o uuid; n int;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.get_my_subscription('web');
  v2 := public.subscription_set_next_plan('start', 'monthly', true);
  v3 := public.subscription_create_order(s, 'renewal', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  o := (v3->>'order_id')::uuid;
  PERFORM pg_temp.ok('T260 roční předplatné převodem: can_switch_monthly, ale měsíční platba bez karty nejde (monthly_card_only + needs_card)',
    (v->>'can_switch_monthly')::boolean AND v->>'next_pay_channel' IS NULL AND v2->>'error' = 'monthly_card_only' AND (v2->>'needs_card')::boolean
    AND (v3->>'success')::boolean, v2::text);
  BEGIN      -- zákazník funkci volat nesmí vůbec (grant jen service_role)
    PERFORM pg_temp.as_(u, 'authenticated');
    v := public.subscription_bind_card(s, 'cus_T260', 'sub_T260');
  EXCEPTION WHEN insufficient_privilege THEN v := '{"error": "forbidden"}';
  END;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v2 := public.subscription_bind_card(s, '', '');
  v := public.subscription_bind_card(s, 'cus_T260', 'sub_T260') || jsonb_build_object('customer_call', v->>'error');
  v3 := public.subscription_bind_card(s, 'cus_T260', 'sub_T260');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T261 subscription_bind_card (jen server): další období měsíčně kartou, obnovení zapnuté, Stripe předplatné zapsané',
    v->>'customer_call' = 'forbidden' AND v2->>'error' = 'invalid_input' AND (v->>'success')::boolean AND v->>'next_pay_channel' = 'card'
    AND r.next_billing = 'monthly' AND r.next_pay_channel = 'card' AND r.switch_bound_at IS NOT NULL AND r.auto_renew
    AND r.stripe_subscription_id = 'sub_T260' AND r.stripe_customer_id = 'cus_T260' AND r.prev_stripe_subscription_id IS NULL
    AND r.billing = 'annual' AND r.pay_channel = 'bank' AND r.next_price_monthly = 4490, v::text);
  SELECT count(*) INTO n FROM subscription_events WHERE subscription_id = s AND type = 'switch_bound';
  PERFORM pg_temp.ok('T261b opakované doručení téhož Checkoutu nic nezdvojí (already), jedna událost switch_bound',
    (v3->>'already')::boolean AND n = 1, v3::text);
  PERFORM pg_temp.ok('T262 čekající objednávka ročního obnovení se zadáním karty zavře',
    (SELECT status FROM shop_orders WHERE id = o) = 'cancelled', NULL);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_bind_card(s, 'cus_T260', 'sub_T260_other');
  PERFORM pg_temp.as_(u, 'authenticated');
  v2 := public.get_my_subscription('web');
  v3 := public.subscription_create_order(s, 'renewal', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T262b druhá karta → already_monthly; nabídka přechodu zmizí; roční objednávka obnovení už nejde (monthly_card_only)',
    v->>'error' = 'already_monthly' AND NOT (v2->>'can_switch_monthly')::boolean AND v2->>'next_pay_channel' = 'card'
    AND v2->>'next_billing' = 'monthly' AND v3->>'error' = 'monthly_card_only', v3::text);

  -- hodinová úloha před koncem období: upozornění ano, pokus o stržení ročního obnovení NE (strhne Stripe sám první den)
  UPDATE subscriptions SET ends_at = t + 2, paid_until = t + 2 WHERE id = s;
  PERFORM public._sub_tick_one(s); PERFORM public._sub_tick_one(s);
  PERFORM pg_temp.ok('T263 se zadanou kartou úloha obnovení nestrhává (žádné renewal_charge), upozornění nese next_pay_channel=card',
    NOT EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s AND type = 'renewal_charge')
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s AND type = 'renewal_notice' AND data->>'next_pay_channel' = 'card'
          AND data->>'next_billing' = 'monthly' AND (data->>'will_renew')::boolean) = 2, NULL);
  -- období skončilo včera, první splátka ještě nedorazila → pár dní se čeká (switch_grace_days)
  UPDATE subscriptions SET ends_at = t - 1, paid_until = t - 1 WHERE id = s;
  PERFORM public._sub_tick_one(s);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T264 po konci období se na první splátku čeká (předplatné neskončí hned)', r.status = 'active' AND r.period_no = 1, r.status);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s, 'installment', 4490, 'card', 'in_T264', NULL, now(), NULL);
  v2 := public.subscription_record_payment(s, 'installment', 4490, 'card', 'in_T264', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T264b první splátka nového Stripe předplatného → nové období s měsíční platbou kartou',
    (v->>'success')::boolean AND (v->>'rolled_over')::boolean AND r.status = 'active' AND r.period_no = 2 AND r.billing = 'monthly'
    AND r.pay_channel = 'card' AND r.installments_paid = 1 AND r.starts_at = t AND r.ends_at = (t + interval '12 months')::date - 1
    AND r.paid_until = (t + interval '1 month')::date - 1 AND r.price_period = 4490 * 12 AND r.next_billing IS NULL
    AND r.next_pay_channel IS NULL AND r.switch_bound_at IS NULL AND r.stripe_subscription_id = 'sub_T260' AND (v2->>'already')::boolean, v::text);
  PERFORM pg_temp.ok('T264c bez dluhu a bez vratky; událost renewed říká switched_to_monthly',
    NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s) AND NOT EXISTS (SELECT 1 FROM subscription_refunds WHERE subscription_id = s)
    AND (SELECT (data->>'switched_to_monthly')::boolean FROM subscription_events WHERE subscription_id = s AND type = 'renewed'), NULL);
  -- další splátka uvnitř období jde běžnou cestou
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_record_payment(s, 'installment', 4490, 'card', 'in_T264d', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T264d druhá splátka = splátka uvnitř období', (v->>'success')::boolean AND r.installments_paid = 2 AND r.period_no = 2, v::text);
END $$;

-- zadaná karta, první splátka nikdy nepřišla → po lhůtě konec bez dluhu; zrušení volbou roční platby
DO $$
DECLARE u uuid := pg_temp.mku(61); u2 uuid := pg_temp.mku(62); s uuid; s2 uuid; t date := public._sub_today(); v jsonb; r subscriptions;
BEGIN
  s := pg_temp.mksub(u, 'start', 'annual', 'bank', t - 100);
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'card', t - 100, 'sub_OLD42');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_bind_card(s, 'cus_41', 'sub_NEW41');
  v := public.subscription_bind_card(s2, 'cus_42', 'sub_NEW42');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T265 roční předplatné kartou: původní Stripe předplatné se uloží (prev) a nahradí novým',
    (v->>'success')::boolean AND r.stripe_subscription_id = 'sub_NEW42' AND r.prev_stripe_subscription_id = 'sub_OLD42', v::text);
  UPDATE subscriptions SET ends_at = t - 5, paid_until = t - 5 WHERE id = s;
  PERFORM public._sub_tick_one(s);
  SELECT * INTO r FROM subscriptions WHERE id = s;
  PERFORM pg_temp.ok('T266 první splátka nepřišla ani po lhůtě → předplatné skončí bez dluhu (not_renewed)',
    r.status = 'ended' AND r.cancel_reason = 'not_renewed' AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s), row(r.status, r.cancel_reason)::text);
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_set_next_plan('start', 'annual', true);
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T267 návrat k roční platbě: karta pro měsíční platbu se zruší, původní Stripe předplatné se vrátí, edge dostane switch_unbound',
    (v->>'success')::boolean AND r.next_billing = 'annual' AND r.next_pay_channel IS NULL AND r.switch_bound_at IS NULL
    AND r.stripe_subscription_id = 'sub_OLD42' AND r.prev_stripe_subscription_id IS NULL
    AND (SELECT data->>'stripe_subscription_id' FROM subscription_events WHERE subscription_id = s2 AND type = 'switch_unbound' AND notify) = 'sub_NEW42', v::text);
  -- kartové roční předplatné smí zvolit měsíční platbu i bez nového zadání karty (kartu už má)
  PERFORM pg_temp.as_(u2, 'authenticated');
  v := public.subscription_set_next_plan('start', 'monthly', true);
  PERFORM pg_temp.as_(NULL, 'service_role');
  -- Stripe strhne ROČNÍ částku, i když další období má být měsíční → přeplatek zpět, nic tiše
  PERFORM public.subscription_record_payment(s2, 'renewal', 49570, 'card', 'in_T268', NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET ends_at = t - 1, paid_until = t - 1 WHERE id = s2;
  PERFORM public._sub_tick_one(s2);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T268 kartové roční → měsíční bez nové karty; zaplaceno víc než první splátka → přeplatek do vratky',
    (v->>'success')::boolean AND v->>'next_pay_channel' = 'card' AND r.period_no = 2 AND r.billing = 'monthly' AND r.pay_channel = 'card'
    AND r.installments_paid = 1 AND (SELECT amount FROM subscription_refunds WHERE subscription_id = s2 AND reason = 'overpayment') = 49570 - 4490,
    row(r.period_no, r.billing, r.installments_paid)::text);
END $$;

-- chybové stavy zadání karty; obsluha; pojistka přetočení bez karty
DO $$
DECLARE u uuid := pg_temp.mku(63); u2 uuid := pg_temp.mku(64); u3 uuid := pg_temp.mku(65); u4 uuid := pg_temp.mku(66);
  s uuid; s2 uuid; s3 uuid; s4 uuid; t date := public._sub_today(); v jsonb; v2 jsonb; v3 jsonb; v4 jsonb; r subscriptions; ok boolean := false;
  a numeric := round(4490 * 12 * 0.92);
BEGIN
  s := pg_temp.mksub(u, 'start', 'monthly', 'card', t - 20, 'sub_43');
  s2 := pg_temp.mksub(u2, 'start', 'annual', 'bank', t - 100);
  s3 := pg_temp.mksub(u3, 'start', 'annual', 'bank', t - 100);
  UPDATE subscriptions SET overdue_since = t - 1 WHERE id = s2;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_bind_card(s, 'c', 'sub_x1');
  v2 := public.subscription_bind_card(s2, 'c', 'sub_x2');
  PERFORM public.subscription_record_payment(s3, 'renewal', a, 'bank', NULL, NULL, now(), NULL);
  v3 := public.subscription_bind_card(s3, 'c', 'sub_x3');
  v4 := public.subscription_bind_card(gen_random_uuid(), 'c', 'sub_x4');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T269 zadání karty: měsíční = nová karta (rebound), po splatnosti → sub_payment_overdue, zaplacené další období → wrong_status, neznámé → sub_none',
    (v->>'rebound')::boolean AND v2->>'error' = 'sub_payment_overdue' AND v3->>'error' = 'wrong_status' AND v4->>'error' = 'sub_none',
    concat_ws(' ', v, v2, v3, v4));
  PERFORM pg_temp.as_(u3, 'authenticated');
  v := public.get_my_subscription('web');
  v2 := public.subscription_set_next_plan('standard', NULL, true);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T269b zaplacené další období: přechod ani změna tarifu dalšího období se nenabízí (renewal_already_paid)',
    NOT (v->>'can_switch_monthly')::boolean AND NOT (v->>'can_change_next_plan')::boolean AND v2->>'error' = 'renewal_already_paid', v2::text);

  -- obsluha (P13 C3): bez karty jen e-mail s odkazem; poznámka povinná; návrat k roční platbě ruší zadanou kartu
  s4 := pg_temp.mksub(u4, 'start', 'annual', 'bank', t - 100);
  BEGIN
    PERFORM pg_temp.as_(u4, 'authenticated');
    PERFORM public.admin_subscription_set_billing(s4, 'monthly', 'x');
  EXCEPTION WHEN insufficient_privilege THEN ok := true;
  END;
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v := public.admin_subscription_set_billing(s4, 'monthly', '  ');
  v2 := public.admin_subscription_set_billing(s4, 'monthly', 'zákazník volal');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s4;
  PERFORM pg_temp.ok('T270 admin_subscription_set_billing: jen obsluha, poznámka povinná; bez karty needs_card + e-mail s odkazem, nic se nezmění',
    ok AND v->>'error' = 'note_required' AND (v2->>'success')::boolean AND (v2->>'needs_card')::boolean AND v2->>'next_billing' = 'annual'
    AND r.next_billing IS NULL AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s4 AND type = 'switch_monthly_request' AND notify) = 1, v2::text);
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v3 := public.admin_subscription_set_billing(s4, 'annual', 'už je roční');
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_bind_card(s4, 'cus_46', 'sub_NEW46');
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v4 := public.admin_subscription_set_billing(s4, 'monthly', 'už je měsíční');
  v := public.admin_subscription_set_billing(s4, 'annual', 'zpět na roční');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s4;
  PERFORM pg_temp.ok('T270b už nastavený způsob → already_annual / already_monthly; obsluha vrátí roční platbu: zadaná karta zrušena (switch_unbound + billing_set pro edge), next_billing=annual',
    v3->>'error' = 'already_annual' AND v4->>'error' = 'already_monthly'
    AND (v->>'success')::boolean AND NOT (v->>'needs_card')::boolean AND r.next_billing = 'annual' AND r.next_pay_channel IS NULL AND r.switch_bound_at IS NULL
    AND r.stripe_subscription_id IS NULL AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s4 AND type = 'switch_unbound')
    AND (SELECT count(*) FROM subscription_events WHERE subscription_id = s4 AND type = 'billing_set' AND notify AND data->>'needs_card' = 'false') = 1, v::text);
  -- pojistka: „měsíčně“ bez karty (stará data) se při přetočení vrátí k roční platbě — nikdy měsíční platba bez karty
  UPDATE subscriptions SET next_billing = 'monthly', next_pay_channel = NULL WHERE id = s4;
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_record_payment(s4, 'renewal', a, 'bank', NULL, NULL, now(), NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET ends_at = t - 1, paid_until = t - 1 WHERE id = s4;
  PERFORM public._sub_tick_one(s4);
  SELECT * INTO r FROM subscriptions WHERE id = s4;
  PERFORM pg_temp.ok('T271 přetočení: měsíční platba bez karty neexistuje → období zůstane roční převodem',
    r.period_no = 2 AND r.billing = 'annual' AND r.pay_channel = 'bank' AND r.paid_until = r.ends_at
    AND NOT EXISTS (SELECT 1 FROM subscription_debts WHERE subscription_id = s4), row(r.period_no, r.billing, r.pay_channel)::text);
END $$;
