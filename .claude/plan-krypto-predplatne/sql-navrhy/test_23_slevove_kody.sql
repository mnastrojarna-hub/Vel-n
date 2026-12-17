-- T600–T629: slevové kódy a dárkové poukazy při koupi předplatného (návrhy 20261218a–d; zadání majitele 2026-12-17).
-- Sleva jen na první období: roční platba = z roční ceny, měsíční = procento z každé splátky / pevná částka postupně
-- po splátkách; Slevomat se odmítá; použití kódu až při zaplacení; obnovení za plnou cenu; vyšší tarif slevu nepřenáší;
-- odstoupení počítá s cenou po slevě. START = 4 490 Kč / měs., ročně round(4490 × 12 × 0,92) = 49 570 Kč.
DO $$
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO promo_codes (code, type, value, active, source, max_uses, valid_to, applicable_motos) VALUES
    ('SUBPCT10', 'percent', 10, true, 'ostatni', NULL, NULL, NULL), ('SUBPCT5', 'percent', 5, true, 'ostatni', NULL, NULL, NULL),
    ('SUBFIX2000', 'fixed', 2000, true, 'ostatni', NULL, NULL, NULL), ('SUBFIX6000', 'fixed', 6000, true, 'ostatni', NULL, NULL, NULL),
    ('SUBFIX4480', 'fixed', 4480, true, 'ostatni', NULL, NULL, NULL), ('SUBFREE', 'percent', 100, true, 'spoluprace', NULL, NULL, NULL),
    ('SUBSLEVO', 'fixed', 500, true, 'slevomat', NULL, NULL, NULL), ('SUBEXH', 'percent', 5, true, 'ostatni', 1, NULL, NULL),
    ('SUBOLD', 'percent', 5, true, 'ostatni', NULL, CURRENT_DATE - 1, NULL), ('SUBMOTO', 'percent', 5, true, 'ostatni', NULL, NULL, 'd0000000-0000-0000-0000-000000000001');
  UPDATE promo_codes SET source = 'slevomat' WHERE code = 'SUBSLEVO';
  INSERT INTO promo_code_usage (promo_code_id, discount_applied) SELECT id, 10 FROM promo_codes WHERE code = 'SUBEXH';
  INSERT INTO vouchers (code, amount, status, source) VALUES ('DPSUB5000', 5000, 'active', 'eshop'), ('DPSUB10000', 10000, 'active', 'eshop'),
    ('DPSUB3000', 3000, 'active', 'eshop'), ('DPSUBHOLD', 1000, 'active', 'eshop'), ('DPSUBSLEVO', 1000, 'active', 'slevomat'),
    ('DPSUBUSED', 1000, 'redeemed', 'eshop');
END $$;

DO $$
DECLARE v jsonb; u uuid := pg_temp.mku(601); c numeric[];
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, 'anon');
  PERFORM pg_temp.ok('T600 nabídka říká klientům, že koupě přijímá kódy', (public.get_subscription_offer('web')->>'discount_codes')::boolean, NULL);
  BEGIN v := public.subscription_quote('start', 'annual', 'bank', ARRAY['SUBPCT10']);
  EXCEPTION WHEN insufficient_privilege THEN v := jsonb_build_object('denied', true); END;
  PERFORM pg_temp.ok('T600b nepřihlášený nabídku s kódem nezavolá', (v->>'denied')::boolean, v::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY[' subpct10 ']);
  PERFORM pg_temp.ok('T601 ročně + procentní kód: 10 % z roční ceny (navíc k roční slevě)',
    (v->>'success')::boolean AND (v->>'list_price')::numeric = 49570 AND (v->>'discount')::numeric = 4957
    AND (v->>'total')::numeric = 44613 AND (v->>'first_amount')::numeric = 44613 AND v->'codes'->0->>'code' = 'SUBPCT10', v::text);
  v := public.subscription_quote('start', 'annual', 'card', ARRAY['SUBFIX2000']);
  PERFORM pg_temp.ok('T602 ročně + pevná částka: odečte se z roční ceny', (v->>'total')::numeric = 47570 AND (v->>'discount')::numeric = 2000, v::text);
  v := public.subscription_quote('start', 'monthly', 'card', ARRAY['SUBPCT10']);
  SELECT array_agg((e->>'amount')::numeric ORDER BY (e->>'seq')::int) INTO c FROM jsonb_array_elements(v->'schedule') e;
  PERFORM pg_temp.ok('T603 měsíčně + procentní kód: každá z 12 splátek o 10 % nižší',
    c = array_fill(4041::numeric, ARRAY[12]) AND (v->>'discount')::numeric = 5388 AND (v->>'first_amount')::numeric = 4041, v::text);
  v := public.subscription_quote('start', 'monthly', 'card', ARRAY['SUBFIX6000']);
  SELECT array_agg((e->>'amount')::numeric ORDER BY (e->>'seq')::int) INTO c FROM jsonb_array_elements(v->'schedule') e;
  PERFORM pg_temp.ok('T604 měsíčně + pevná částka přes dvě splátky: první 0, druhá zbytek, další plné',
    c[1] = 0 AND c[2] = 2980 AND c[3] = 4490 AND c[12] = 4490 AND (v->>'discount')::numeric = 6000 AND (v->>'first_amount')::numeric = 0, v::text);
  v := public.subscription_quote('start', 'monthly', 'card', ARRAY['DPSUB5000']);
  SELECT array_agg((e->>'amount')::numeric ORDER BY (e->>'seq')::int) INTO c FROM jsonb_array_elements(v->'schedule') e;
  PERFORM pg_temp.ok('T605 dárkový poukaz větší než první splátka: první 0, z druhé zbytek 510 Kč',
    c[1] = 0 AND c[2] = 3980 AND c[3] = 4490 AND v->'codes'->0->>'kind' = 'voucher', v::text);
  v := public.subscription_quote('start', 'monthly', 'card', ARRAY['SUBPCT10', 'SUBFIX6000']);
  SELECT array_agg((e->>'amount')::numeric ORDER BY (e->>'seq')::int) INTO c FROM jsonb_array_elements(v->'schedule') e;
  PERFORM pg_temp.ok('T605b procentní + pevný kód: procento z každé splátky, pevná částka na zbytek od první',
    c[1] = 0 AND c[2] = 2082 AND c[3] = 4041 AND (v->>'discount')::numeric = 5388 + 6000, v::text);
  v := public.subscription_quote('start', 'monthly', 'card', ARRAY['SUBFIX4480']);
  PERFORM pg_temp.ok('T605c zbytek splátky 10 Kč kartou → dorovnání na 15 Kč (pravidlo minimální platby kartou)',
    (v->'schedule'->0->>'amount')::numeric = 15 AND (v->'schedule'->0->>'rounding')::numeric = 5, v->'schedule'->>0);
END $$;

DO $$
DECLARE v jsonb; v2 jsonb; u uuid := pg_temp.mku(602);
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(u, 'authenticated');
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY['SUBSLEVO']);
  v2 := public.subscription_quote('start', 'annual', 'bank', ARRAY['DPSUBSLEVO']);
  PERFORM pg_temp.ok('T606 kód i poukaz ze Slevomatu → slevomat_not_allowed, cena bez slevy',
    v->>'error' = 'slevomat_not_allowed' AND v->>'bad_code' = 'SUBSLEVO' AND (v->>'total')::numeric = 49570
    AND v2->>'error' = 'slevomat_not_allowed' AND (v2->>'discount')::numeric = 0, v::text || v2::text);
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY['SUBEXH']);
  PERFORM pg_temp.ok('T607 vyčerpaný kód → code_exhausted', v->>'error' = 'code_exhausted' AND NOT (v->>'success')::boolean, v::text);
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY['SUBOLD']);
  PERFORM pg_temp.ok('T607b prošlý kód → code_expired', v->>'error' = 'code_expired', v::text);
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY['NEEXISTUJE-XYZ']);
  PERFORM pg_temp.ok('T607c neznámý kód → code_invalid', v->>'error' = 'code_invalid', v::text);
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY['DPSUBUSED']);
  PERFORM pg_temp.ok('T607d už uplatněný poukaz → voucher_used', v->>'error' = 'voucher_used', v::text);
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY['SUBMOTO']);
  PERFORM pg_temp.ok('T607e kód jen na vybrané motorky → not_applicable', v->>'error' = 'not_applicable', v::text);
  v := public.subscription_quote('start', 'annual', 'bank', ARRAY['SUBPCT10', 'SUBPCT5']);
  PERFORM pg_temp.ok('T607f dva procentní kódy → multiple_percent, platný první zůstává ve výpočtu',
    v->>'error' = 'multiple_percent' AND v->>'bad_code' = 'SUBPCT5' AND (v->>'total')::numeric = 44613, v::text);
END $$;

-- T610–T611: ročně převodem s kódem — použití až při zaplacení, objednávka a doklad nesou slevu; opuštěná koupě nic nespotřebuje
DO $$
DECLARE v jsonb; v2 jsonb; o jsonb; u uuid := pg_temp.mku(603); sid uuid; n int; ord shop_orders; m jsonb;
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{}', ARRAY['DPSUBHOLD']);
  v2 := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{}', ARRAY['SUBOLD']);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T610 koupě s neplatným kódem se nezaloží a rozpracovaná zůstává',
    v2->>'error' = 'code_expired' AND (SELECT status FROM subscriptions WHERE id = (v->>'subscription_id')::uuid) = 'pending', v2::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v2 := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{}', ARRAY['SUBPCT10']);
  sid := (v2->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T610b nová koupě nahradí starou; poukaz z opuštěné koupě zůstává platný (nic se nespotřebovalo)',
    (SELECT status FROM vouchers WHERE code = 'DPSUBHOLD') = 'active'
    AND (SELECT status FROM subscriptions WHERE id = (v->>'subscription_id')::uuid) = 'cancelled', v2::text);
  SELECT count(*) INTO n FROM promo_code_usage WHERE subscription_id = sid;
  PERFORM pg_temp.ok('T610c první platba po slevě; kód před zaplacením NENÍ zapsaný jako použitý',
    (v2->>'first_amount')::numeric = 44613 AND (v2->>'price_period')::numeric = 49570 AND (v2->>'discount')::numeric = 4957 AND n = 0, v2::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  o := public.subscription_create_order(sid, 'annual', NULL, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO ord FROM shop_orders WHERE id = (o->>'order_id')::uuid;
  PERFORM pg_temp.ok('T611 objednávka: běžná cena, sleva a k úhradě cena po slevě',
    (o->>'amount')::numeric = 44613 AND ord.total = 44613 AND ord.subtotal = 49570 AND ord.discount = 4957
    AND ord.subscription_meta->'discount_codes'->0->>'code' = 'SUBPCT10'
    AND (SELECT unit_price FROM shop_order_items WHERE order_id = ord.id) = 49570, row(ord.subtotal, ord.discount, ord.total)::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment(ord.id, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT count(*) INTO n FROM promo_code_usage pu JOIN promo_codes pc ON pc.id = pu.promo_code_id
   WHERE pu.subscription_id = sid AND pc.code = 'SUBPCT10' AND pu.discount_applied = 4957 AND pu.customer_id = u;
  PERFORM pg_temp.ok('T611b zaplaceno → aktivní, použití kódu zapsáno právě jednou, platba 44 613 Kč',
    (SELECT status FROM subscriptions WHERE id = sid) = 'active' AND n = 1
    AND (SELECT amount FROM subscription_payments WHERE subscription_id = sid AND status = 'paid') = 44613
    AND (SELECT discount_consumed_at FROM subscriptions WHERE id = sid) IS NOT NULL, n::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  m := public.get_my_subscription('web');
  PERFORM pg_temp.ok('T611c Moje předplatné ukazuje kód a slevu',
    m->'discount'->'codes'->0->>'code' = 'SUBPCT10' AND (m->'discount'->>'total')::numeric = 4957
    AND (m->'discount'->>'price_after')::numeric = 44613 AND (m->>'price_period')::numeric = 49570, (m->'discount')::text);
  -- T615 obnovení: další období za plnou cenu
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET ends_at = public._sub_today() + 20 WHERE id = sid;
  PERFORM pg_temp.as_(u, 'authenticated');
  o := public.subscription_create_order(sid, 'renewal', NULL, 'bank');
  PERFORM pg_temp.ok('T615 obnovení ročního předplatného s kódem = plná roční cena', (o->>'amount')::numeric = 49570, o::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T610–T615 výjimka', false, SQLERRM);
END $$;

-- T612: měsíčně kartou + procentní kód — splátky po slevě, stržení nad rozpis se vrací, obnovené období plná cena
DO $$
DECLARE v jsonb; r jsonb; u uuid := pg_temp.mku(604); sid uuid; s subscriptions; o jsonb; m jsonb; t date := public._sub_today();
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'monthly', 'card', 'web', 'cs', '{"early_start": true}', ARRAY['SUBPCT10']);
  sid := (v->>'subscription_id')::uuid;
  r := public.subscription_activate(sid, 'card', 4041, 'in_t612_1', NULL, 'sub_t612', now());
  PERFORM pg_temp.ok('T612 měsíčně + 10 %: první splátka 4 041 Kč, aktivní, cena období zůstává běžná',
    (v->>'first_amount')::numeric = 4041 AND (r->>'success')::boolean
    AND (SELECT price_period FROM subscriptions WHERE id = sid) = 53880, v::text || r::text);
  r := public.subscription_record_payment(sid, 'installment', 4041, 'card', 'in_t612_2', NULL, now(), 'pi_t612_2');
  PERFORM pg_temp.ok('T612b druhá splátka 4 041 Kč přijata bez vratky',
    (r->>'success')::boolean AND r->>'refund_id' IS NULL AND (SELECT installments_paid FROM subscriptions WHERE id = sid) = 2, r::text);
  r := public.subscription_record_payment(sid, 'installment', 4490, 'card', 'in_t612_3', NULL, now(), 'pi_t612_3');
  PERFORM pg_temp.ok('T612c Stripe strhl plnou splátku (kupón se nenastavil) → splátka platí, rozdíl 449 Kč jde do vratky',
    (r->>'success')::boolean AND (SELECT amount FROM subscription_refunds WHERE id = (r->>'refund_id')::uuid) = 449
    AND (SELECT amount FROM subscription_payments WHERE stripe_invoice_id = 'in_t612_3') = 4041, r::text);
  PERFORM pg_temp.as_(u, 'authenticated');
  m := public.get_my_subscription('web');
  PERFORM pg_temp.ok('T612d Moje předplatné: další splátka 4 041 Kč, zbývá sleva na 9 splátkách',
    (m->>'next_installment_amount')::numeric = 4041 AND (m->'discount'->>'remaining')::numeric = 9 * 449, (m->'discount')::text);
  -- dlužné splátky přes objednávku: součet podle rozpisu
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET starts_at = t - 130, ends_at = (t - 130 + interval '12 months')::date - 1, paid_until = (t - 130 + interval '3 months')::date - 1,
         overdue_since = (t - 130 + interval '3 months')::date WHERE id = sid;
  PERFORM pg_temp.as_(u, 'authenticated');
  o := public.subscription_create_order(sid, 'installments', NULL, 'bank');
  PERFORM pg_temp.ok('T612e dlužné splátky převodem = počet × splátka po slevě',
    (o->>'amount')::numeric = (o->>'installments')::int * 4041 AND (o->>'installments')::int >= 2, o::text);
  -- T615b další období: plná splátka
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET installments_paid = 12, paid_until = ends_at, overdue_since = NULL, ends_at = t - 1, renewal_paid_at = now() WHERE id = sid;
  PERFORM public._sub_rollover(sid);
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  PERFORM pg_temp.ok('T615b další období měsíčního předplatného: splátka zase plná, sleva už neplatí',
    s.period_no = 2 AND public._sub_inst_amount(s, 2) = 4490 AND NOT public._sub_discount_on(s)
    AND NOT (public._sub_discount_info(s)->>'active')::boolean, public._sub_inst_amount(s, 2)::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T612 výjimka', false, SQLERRM);
END $$;

-- T613–T614: měsíčně + pevná částka / poukaz přes víc splátek; splátky za 0 Kč jsou hned zaplacené
DO $$
DECLARE v jsonb; r jsonb; u uuid := pg_temp.mku(605); u2 uuid := pg_temp.mku(606); sid uuid; s subscriptions; n int;
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'monthly', 'card', 'web', 'cs', '{"early_start": true}', ARRAY['SUBFIX6000']);
  sid := (v->>'subscription_id')::uuid;
  r := public.subscription_activate(sid, 'card', 0, 'in_t613_1', NULL, 'sub_t613', now());
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  PERFORM pg_temp.ok('T613 pevná částka 6 000 Kč: první splátka 0 Kč aktivuje, druhá 2 980 Kč čeká',
    (v->>'first_amount')::numeric = 0 AND (r->>'success')::boolean AND s.installments_paid = 1
    AND public._sub_inst_amount(s, 2) = 2980 AND public._sub_inst_amount(s, 3) = 4490, r::text);
  r := public.subscription_record_payment(sid, 'installment', 2980, 'card', 'in_t613_2', NULL, now(), NULL);
  PERFORM pg_temp.ok('T613b druhá splátka 2 980 Kč přijata bez vratky, použití kódu zapsáno',
    (r->>'success')::boolean AND r->>'refund_id' IS NULL
    AND (SELECT count(*) FROM promo_code_usage WHERE subscription_id = sid AND discount_applied = 6000) = 1, r::text);
  v := public.subscription_create_pending(u2, 'start', 'monthly', 'card', 'web', 'cs', '{"early_start": true}', ARRAY['DPSUB10000']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM pg_temp.ok('T614 poukaz před zaplacením zůstává platný', (SELECT status FROM vouchers WHERE code = 'DPSUB10000') = 'active', NULL);
  r := public.subscription_activate(sid, 'card', 0, 'in_t614_1', NULL, 'sub_t614', now());
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  SELECT count(*) INTO n FROM subscription_payments WHERE subscription_id = sid AND status = 'paid' AND amount = 0;
  PERFORM pg_temp.ok('T614b poukaz 10 000 Kč: dvě splátky za 0 Kč zaplacené hned, třetí 3 470 Kč, zaplaceno do konce 2. měsíce',
    s.installments_paid = 2 AND n = 2 AND public._sub_inst_amount(s, 3) = 3470 AND s.paid_until = (s.starts_at + interval '2 months')::date - 1
    AND s.overdue_since IS NULL, row(s.installments_paid, n, s.paid_until)::text);
  PERFORM pg_temp.ok('T614c poukaz je po zaplacení uplatněný a nese vazbu na předplatné',
    (SELECT status = 'redeemed' AND subscription_id = sid AND redeemed_by = u2 FROM vouchers WHERE code = 'DPSUB10000'), NULL);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T613–T614 výjimka', false, SQLERRM);
END $$;

-- T616: vyšší tarif — doplatek z běžných cen, zbývající sleva zaniká
DO $$
DECLARE v jsonb; r jsonb; q jsonb; q0 jsonb; u uuid := pg_temp.mku(607); u0 uuid := pg_temp.mku(608); ua uuid := pg_temp.mku(609);
  sid uuid; s0 uuid; sa uuid; s subscriptions; t date := public._sub_today();
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'monthly', 'card', 'web', 'cs', '{"early_start": true}', ARRAY['SUBPCT10']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(sid, 'card', 4041, 'in_t616_1', NULL, 'sub_t616', now());
  v := public.subscription_create_pending(u0, 'start', 'monthly', 'card', 'web', 'cs', '{"early_start": true}');
  s0 := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(s0, 'card', 4490, 'in_t616_0', NULL, 'sub_t616_0', now());
  PERFORM pg_temp.as_(u, 'authenticated');
  q := public.subscription_upgrade_quote('standard');
  PERFORM pg_temp.as_(u0, 'authenticated');
  q0 := public.subscription_upgrade_quote('standard');
  PERFORM pg_temp.ok('T616 doplatek vyššího tarifu se slevovým kódem = stejný jako bez kódu (běžné ceny); nabídka hlásí zanikající slevu',
    (q->>'amount')::numeric = (q0->>'amount')::numeric AND (q->>'amount')::numeric > 0
    AND (q->>'discount_lost')::numeric = 11 * 449 AND (q0->>'discount_lost')::numeric = 0, q::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  r := public.subscription_apply_upgrade(sid, 'standard', (q->>'amount')::numeric, 'card', 'in_t616_up', NULL);
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  PERFORM pg_temp.ok('T616b po přechodu: další splátky za běžnou cenu STANDARD, sleva se nepřenesla',
    (r->>'success')::boolean AND (r->>'discount_lost')::numeric = 4939 AND s.plan_code = 'standard'
    AND public._sub_inst_amount(s, 2) = 7790 AND public._sub_inst_amount(s, 12) = 7790 AND s.discount_total = 449
    AND (public._sub_discount_info(s)->>'ended_by_upgrade')::boolean, row(public._sub_inst_amount(s, 2), s.discount_total)::text);
  -- roční: doplatek z běžné roční ceny, ne z ceny po slevě
  v := public.subscription_create_pending(ua, 'start', 'annual', 'bank', 'web', 'cs', '{"early_start": true}', ARRAY['SUBFIX2000']);
  sa := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(sa, 'bank', 47570, NULL, NULL, NULL, now());
  PERFORM pg_temp.as_(ua, 'authenticated');
  q := public.subscription_upgrade_quote('standard');
  PERFORM pg_temp.ok('T616c roční: doplatek = (běžná roční cena nového − běžná roční cena starého) × zbytek období',
    (q->>'price_period')::numeric = 86002 AND (q->>'days_left')::int > 0
    AND (q->>'amount_current')::numeric = round((86002 - 49570) * (q->>'days_left')::numeric / (q->>'days_period')::numeric), q::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T616 výjimka', false, SQLERRM);
END $$;

-- T617: odstoupení — vratka z ceny po slevě; bez čerpání se vrací i dárkový poukaz
DO $$
DECLARE v jsonb; q jsonb; w jsonb; u uuid := pg_temp.mku(610); u2 uuid := pg_temp.mku(611); u3 uuid := pg_temp.mku(612); sid uuid; s subscriptions;
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  -- a) ročně + poukaz, bez souhlasu s čerpáním → vše zpět + poukaz znovu platný
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'card', 'web', 'cs', '{}', ARRAY['DPSUB5000']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(sid, 'card', 44570, 'in_t617_1', NULL, 'sub_t617', now());
  PERFORM pg_temp.as_(u, 'authenticated');
  q := public.subscription_withdraw_quote();
  w := public.subscription_withdraw(NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T617 odstoupení bez čerpání: vrací se zaplacených 44 570 Kč (ne běžná cena) a poukaz je znovu platný',
    (q->>'refund')::numeric = 44570 AND (w->>'refund')::numeric = 44570 AND q->'vouchers_restored' = '["DPSUB5000"]'::jsonb
    AND (SELECT status = 'active' AND subscription_id IS NULL FROM vouchers WHERE code = 'DPSUB5000'), q::text || w::text);
  -- b) ročně + procentní kód, čerpání hned → poměr ze zaplacené částky po slevě
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u2, 'start', 'annual', 'bank', 'web', 'cs', '{"early_start": true}', ARRAY['SUBPCT10']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(sid, 'bank', 44613, NULL, NULL, NULL, now());
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  PERFORM pg_temp.as_(u2, 'authenticated');
  q := public.subscription_withdraw_quote();
  PERFORM pg_temp.ok('T617b odstoupení po začátku čerpání (ročně): vratka = zaplaceno po slevě − poměrná část z téže částky',
    (q->>'paid')::numeric = 44613 AND (q->>'used_days')::int = 1
    AND (q->>'refund')::numeric = 44613 - round(44613::numeric / (s.ends_at - s.starts_at + 1)), q::text);
  -- c) měsíčně + procentní kód, čerpání hned → poměr z ceny období PO SLEVĚ (ne z 12 × plná splátka)
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u3, 'start', 'monthly', 'card', 'web', 'cs', '{"early_start": true}', ARRAY['SUBPCT10']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(sid, 'card', 4041, 'in_t617_3', NULL, 'sub_t617_3', now());
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  PERFORM pg_temp.as_(u3, 'authenticated');
  q := public.subscription_withdraw_quote();
  PERFORM pg_temp.ok('T617c odstoupení (měsíčně): poměrná část z ceny období po slevě 48 492 Kč',
    (q->>'used_part')::numeric = round((53880 - 5388)::numeric / (s.ends_at - s.starts_at + 1))
    AND (q->>'refund')::numeric = 4041 - (q->>'used_part')::numeric AND (q->>'discount')::numeric = 5388, q::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T617 výjimka', false, SQLERRM);
END $$;

-- T618–T622: koupě celá pokrytá slevou, obsluha, poukaz uplatněný jinde
DO $$
DECLARE v jsonb; r jsonb; o jsonb; u uuid := pg_temp.mku(613); u2 uuid := pg_temp.mku(614); u3 uuid := pg_temp.mku(615); u4 uuid := pg_temp.mku(616);
  sid uuid; s subscriptions;
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'card', 'web', 'cs', '{}', ARRAY['SUBFREE']);
  sid := (v->>'subscription_id')::uuid;
  o := public.subscription_create_order(sid, 'annual', NULL, 'bank');
  r := public.subscription_activate_free(sid);
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  PERFORM pg_temp.ok('T618 kód na 100 %: k úhradě 0 Kč, objednávka se nezakládá, aktivace bez platby; další období se platí objednávkou',
    (v->>'first_amount')::numeric = 0 AND o->>'error' = 'nothing_to_pay' AND (o->>'free')::boolean AND (r->>'success')::boolean
    AND s.status = 'active' AND s.pay_channel = 'bank' AND s.discount_consumed_at IS NOT NULL
    AND (SELECT amount FROM subscription_payments WHERE subscription_id = sid) = 0, o::text || r::text);
  v := public.subscription_create_pending(u2, 'start', 'annual', 'bank', 'web', 'cs', '{}');
  r := public.subscription_activate_free((v->>'subscription_id')::uuid);
  PERFORM pg_temp.ok('T618b koupě bez slevy bez platby aktivovat nejde', r->>'error' = 'not_free', r::text);
  -- obsluha zakládá s kódem a rovnou zaplacené
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v := public.admin_subscription_create(u3, 'start', 'annual', 'bank', true, NULL, 'bank', false, 'test', ARRAY['SUBFIX2000']);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T621 obsluha založí předplatné s kódem: první platba po slevě, použití kódu zapsáno',
    (v->>'first_amount')::numeric = 47570 AND (v->'activation'->>'success')::boolean
    AND (SELECT amount FROM subscription_payments WHERE subscription_id = (v->>'subscription_id')::uuid) = 47570
    AND (SELECT count(*) FROM promo_code_usage WHERE subscription_id = (v->>'subscription_id')::uuid) = 1, v::text);
  -- poukaz mezitím uplatněný jinde → aktivace projde, obsluha dostane upozornění
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u4, 'start', 'annual', 'bank', 'web', 'cs', '{}', ARRAY['DPSUB3000']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE vouchers SET status = 'redeemed', redeemed_at = now() WHERE code = 'DPSUB3000';
  PERFORM pg_temp.as_(NULL, 'service_role');
  r := public.subscription_activate(sid, 'bank', 46570, NULL, NULL, NULL, now());
  PERFORM pg_temp.ok('T622 poukaz uplatněný jinde před zaplacením: předplatné běží, obsluha má upozornění discount_conflict',
    (r->>'success')::boolean AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = sid AND type = 'discount_conflict' AND notify), r::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T618–T622 výjimka', false, SQLERRM);
END $$;

-- T623–T625: pozdní platba vypršelé koupě s kódem, zesplatnění podle rozpisu, práva
DO $$
DECLARE v jsonb; r jsonb; u uuid := pg_temp.mku(617); u2 uuid := pg_temp.mku(618); sid uuid; s subscriptions; t date := public._sub_today(); x jsonb;
BEGIN
  IF to_regproc('public.subscription_quote') IS NULL THEN RETURN; END IF;  -- bez 20261218a–e se přeskočí
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(u, 'start', 'annual', 'bank', 'web', 'cs', '{}', ARRAY['SUBFIX2000']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET status = 'cancelled', cancel_reason = 'expired', ended_at = now() WHERE id = sid;
  PERFORM pg_temp.as_(NULL, 'service_role');
  r := public.subscription_activate(sid, 'bank', 47570, NULL, NULL, NULL, now());
  PERFORM pg_temp.ok('T623 platba vypršelé koupě s kódem ji aktivuje za cenu po slevě (žádný dluh), kód se zapíše',
    (r->>'success')::boolean AND (r->>'debt')::numeric = 0 AND r->>'refund_id' IS NULL
    AND (SELECT count(*) FROM promo_code_usage WHERE subscription_id = sid) = 1, r::text);
  -- zesplatnění: zbytek období podle rozpisu slevy
  v := public.subscription_create_pending(u2, 'start', 'monthly', 'card', 'web', 'cs', '{"early_start": true}', ARRAY['SUBPCT10']);
  sid := (v->>'subscription_id')::uuid;
  PERFORM public.subscription_activate(sid, 'card', 4041, 'in_t624_1', NULL, 'sub_t624', now());
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET starts_at = t - 100, ends_at = (t - 100 + interval '12 months')::date - 1, paid_until = (t - 100 + interval '1 month')::date - 1,
         overdue_since = (t - 100 + interval '1 month')::date WHERE id = sid;
  PERFORM public._sub_tick_dunning(sid);
  SELECT * INTO s FROM subscriptions WHERE id = sid;
  PERFORM pg_temp.ok('T624 zesplatnění měsíčního předplatného s kódem = 11 zbývajících splátek po slevě',
    s.status = 'defaulted' AND (SELECT amount FROM subscription_debts WHERE subscription_id = sid AND kind = 'accelerated' AND status = 'open') = 11 * 4041,
    (SELECT amount::text FROM subscription_debts WHERE subscription_id = sid AND status = 'open'));
  PERFORM pg_temp.as_(u2, 'authenticated');
  BEGIN x := public.subscription_activate_free(sid); EXCEPTION WHEN insufficient_privilege THEN x := jsonb_build_object('error', 'forbidden'); END;
  PERFORM pg_temp.ok('T625 zákazník aktivaci bez platby nezavolá', x->>'error' = 'forbidden', x::text);
  BEGIN UPDATE subscriptions SET discount_total = 99999 WHERE id = sid; x := jsonb_build_object('updated', true);
  EXCEPTION WHEN insufficient_privilege THEN x := jsonb_build_object('denied', true); END;
  PERFORM pg_temp.ok('T625b sloupce slevy zapisuje jen server', (x->>'denied')::boolean, x::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T623–T625 výjimka', false, SQLERRM);
END $$;
