-- Zkouška návrhů 20261219a–g na místní kopii DB (nic nezapisuje natrvalo: každý blok končí ROLLBACK).
-- Spuštění: psql -X -At -v ON_ERROR_STOP=1 -f zkouska_20261219.sql   (výstup = řádky „Tn … PASS/FAIL“)
\set W '''ee89a2cd-c87c-b543-9501-1b37aa8855bc'''
\set WU '''9d0f6ecd-9034-6c05-f4ff-7daf97c64f62'''
\set Q '''393fe900-28da-dc1d-a5ff-84f183a9c533'''
\set V '''69e37485-a988-3084-b0b3-6e6e0da091c2'''
CREATE OR REPLACE FUNCTION pg_temp.t(n text, ok boolean, d text DEFAULT '') RETURNS text LANGUAGE sql AS
$$ SELECT n || ' ' || CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END || CASE WHEN d <> '' THEN ' — ' || d ELSE '' END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
      PERFORM set_config('request.jwt.claim.sub', u::text, true); PERFORM set_config('role', 'authenticated', true); END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_srv() RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('role', 'postgres', true); PERFORM set_config('request.jwt.claims', '', true); PERFORM set_config('request.jwt.claim.sub', '', true); END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO PUBLIC;

-- T1 práva: interní funkce nesmí mít PUBLIC / anon / authenticated
SELECT pg_temp.t('T1 prava-interni', count(*) = 0, string_agg(proname, ','))
  FROM pg_proc p WHERE pronamespace = 'public'::regnamespace
   AND proname IN ('_pay_flag','_pay_hold_unified','_pay_hold_minutes','_pay_hold_label','_booking_pay_expires_at',
                   'set_booking_qr_payment','auto_cancel_expired_pending','send_abandoned_booking_emails',
                   'create_bank_payment_request','_shop_voucher_in_use','_shop_voucher_line','_shop_discount_eval',
                   'record_shop_promo_usage_on_paid','_guard_pay_hold_until')
   AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
SELECT pg_temp.t('T1 prava-anon', count(*) = 0, string_agg(proname, ','))
  FROM pg_proc p WHERE pronamespace = 'public'::regnamespace
   AND proname IN ('booking_pay_window','admin_set_payment_hold','get_my_billing_company','set_my_billing_company','cancel_bank_payment_request')
   AND has_function_privilege('anon', p.oid, 'EXECUTE');
SELECT pg_temp.t('T1 jedna-verze-qr', count(*) = 1) FROM pg_proc WHERE proname = 'set_booking_qr_payment';

-- T2 po nasazení nečinné
BEGIN;
SELECT pg_temp.t('T2 lhuty-dnesni', public._pay_hold_minutes('booking') = 240 AND public._pay_hold_minutes('change') = 60
   AND public._pay_hold_minutes('order') = 10080 AND public._pay_hold_minutes('booking_app') = 30 AND NOT public._pay_hold_unified());
SELECT pg_temp.t('T2 appka-vypnuto', (c->'bank_transfer'->>'enabled') = 'false' AND (c->>'abandoned_email') = 'false'
   AND (c->'hold'->>'booking_minutes') = '30' AND (c->'codes'->'gear'->>'promo') = 'false'
   AND (c->'company_invoice'->>'subscription') = 'false', c::text) FROM (SELECT public.get_payment_capabilities('app') c) x;
SELECT pg_temp.t('T2 web-dnes', (c->'bank_transfer'->>'enabled') = 'true' AND (c->'hold'->>'booking_minutes') = '240'
   AND (c->'hold'->>'order_minutes') = '10080' AND (c->'codes'->'shop'->>'promo') = 'false') FROM (SELECT public.get_payment_capabilities('web') c) x;
SELECT pg_temp.t('T2 nabidka-predplatneho', (o->>'company_invoice') = 'false' AND o ? 'pay_capabilities' AND o ? 'plans' AND (o->>'discount_codes') = 'true')
  FROM (SELECT public.get_subscription_offer('web') o) x;
-- QR pro rezervaci z appky bez nastavení odmítnuto i s p_app
UPDATE bookings SET booking_source = 'app', created_at = now() - interval '5 minutes' WHERE id = :W;
SELECT pg_temp.t('T2 qr-appka-odmitnuto', public.set_booking_qr_payment(:W, true)->>'error' = 'not_web_booking');
SELECT pg_temp.t('T2 okno-bez-prepinace', (r->>'claimed') = 'false' AND (r->>'window') = 'false'
   AND (r->>'expires_at')::timestamptz = (SELECT created_at + interval '30 minutes' FROM bookings WHERE id = :W), r::text)
  FROM (SELECT public.booking_pay_window(:W, 'app') r) x;
-- auto-cancel jako dnes: appka 31 min → zrušeno „do 30 minut“; web 3 h 59 zůstává, QR web 4 h 01 zrušeno „do 4 hodin“
UPDATE bookings SET created_at = now() - interval '31 minutes' WHERE id = :W;
UPDATE bookings SET created_at = now() - interval '6 hours', qr_requested_at = now() - interval '241 minutes', pay_hold_until = NULL WHERE id = :Q;
SELECT public.auto_cancel_expired_pending();
SELECT pg_temp.t('T2 cron-appka-30', status::text = 'cancelled' AND cancellation_reason = 'Automaticky zrušeno — nezaplaceno do 30 minut', cancellation_reason) FROM bookings WHERE id = :W;
SELECT pg_temp.t('T2 cron-web-4h', status::text = 'cancelled' AND cancellation_reason = 'Automaticky zrušeno — nezaplaceno do 4 hodin', cancellation_reason) FROM bookings WHERE id = :Q;
ROLLBACK;

-- T3 jednotná lhůta 180 + kanál appky zapnutý
BEGIN;
-- místní DB nemá adresu projektu ani pg_net: volání e-mailů zachytíme do dočasné tabulky
INSERT INTO app_settings (key, value) VALUES ('supabase_url', '"http://local.test"'), ('service_role_key', '"x"') ON CONFLICT (key) DO NOTHING;
CREATE TEMP TABLE _calls (url text, body jsonb) ON COMMIT DROP;
GRANT ALL ON _calls TO PUBLIC;
CREATE OR REPLACE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}'::jsonb, params jsonb DEFAULT '{}'::jsonb, headers jsonb DEFAULT '{}'::jsonb, timeout_milliseconds integer DEFAULT 5000)
RETURNS bigint LANGUAGE plpgsql AS $f$ BEGIN INSERT INTO _calls VALUES (url, body); RETURN 1; END $f$;
SELECT pg_temp.t('T3 nastaveni-mimo-rozsah', public.admin_set_payment_hold(10)->>'error' = 'out_of_range');
SELECT pg_temp.t('T3 nastaveni-180', (public.admin_set_payment_hold(180)->>'unified') = 'true');
SELECT pg_temp.t('T3 lhuty-180', public._pay_hold_minutes('order') = 180
   AND public._pay_hold_minutes('change') = 180 AND public._pay_hold_minutes('booking') = 180 AND public._pay_hold_minutes('booking_app') = 30);
SELECT pg_temp.t('T3 appka-jeste-vypnuto', (public.get_payment_capabilities('app')->'bank_transfer'->>'enabled') = 'false');
UPDATE feature_flags SET enabled = true WHERE key = 'bank_payments_app';
SELECT pg_temp.t('T3 appka-zapnuto-ios-ne', (public.get_payment_capabilities('app')->'bank_transfer'->>'enabled') = 'true'
   AND (public.get_payment_capabilities('app_ios')->'bank_transfer'->>'enabled') = 'false'
   AND (public.get_payment_capabilities('app')->'hold'->>'booking_minutes') = '180');
UPDATE bookings SET booking_source = 'app', created_at = now() - interval '40 minutes', pay_channel = NULL, abandoned_email_sent_at = NULL WHERE id = :W;
-- cizí zákazník okno nevyžádá; vlastník ano; zákazník si sloupec sám nepřepíše
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000dead');
SELECT pg_temp.t('T3 okno-cizi', public.booking_pay_window(:W, 'app')->>'error' = 'forbidden');
SELECT pg_temp.as_user(:WU);
SELECT pg_temp.t('T3 okno-vlastnik', (r->>'claimed') = 'true' AND (r->>'window') = 'true' AND (r->>'hold_minutes') = '180', r::text)
  FROM (SELECT public.booking_pay_window(:W, 'app') r) x;
UPDATE bookings SET pay_hold_until = now() + interval '30 days' WHERE id = :W;
SELECT pg_temp.as_srv();
SELECT pg_temp.t('T3 strazce-sloupce', pay_hold_until = created_at + interval '180 minutes', pay_hold_until::text) FROM bookings WHERE id = :W;
SELECT pg_temp.t('T3 ios-okno-nevyzada', (public.booking_pay_window(:Q, 'app')->>'claimed') = 'false');   -- web rezervace
-- cron: 40 min stará rezervace z appky s oknem zůstává; po okně se zruší „do 3 hodin“
SELECT public.auto_cancel_expired_pending();
SELECT pg_temp.t('T3 cron-drzi-okno', status::text = 'pending') FROM bookings WHERE id = :W;
-- nedokončená rezervace z appky: vybere se (15+ min, okno, ne QR); pg_net volání jen zařadí do fronty
SELECT pg_temp.t('T3 nedokoncena-beh', (public.send_abandoned_booking_emails()->>'sent_abandoned')::int >= 1);
SELECT pg_temp.t('T3 nedokoncena-appka', abandoned_email_sent_at IS NOT NULL) FROM bookings WHERE id = :W;
SELECT pg_temp.t('T3 nedokoncena-odkaz', count(*) = 1, max(body->>'pay_url') || ' · expires_at ' || max(body->>'expires_at'))
  FROM _calls WHERE url LIKE '%/send-booking-email' AND body->>'type' = 'booking_abandoned' AND body->>'source' = 'app'
   AND body->>'pay_url' = 'https://www.motogo24.cz/app/reservations?pay=ee89a2cd-c87c-b543-9501-1b37aa8855bc' AND body->>'expires_at' IS NOT NULL;
SELECT pg_temp.t('T3 nedokoncena-web-beze-zmeny', count(*) = 0) FROM _calls WHERE body->>'type' = 'booking_abandoned' AND body->>'source' = 'web' AND body->>'pay_url' LIKE '%/app/%';
-- QR pro appku: nové okno od volby QR, VS přidělen, kanál qr
SELECT pg_temp.t('T3 qr-appka', (r->>'success') = 'true' AND (r->>'hold_minutes') = '180' AND (r->>'due_hours') = '3' AND (r->>'vs') ~ '^[0-9]+$'
   AND abs(extract(epoch FROM (r->>'expires_at')::timestamptz - (now() + interval '180 minutes'))) < 5, r::text)
  FROM (SELECT public.set_booking_qr_payment(:W, true) r) x;
SELECT pg_temp.t('T3 qr-bez-p_app', public.set_booking_qr_payment(:W)->>'error' = 'not_web_booking');
UPDATE bookings SET created_at = now() - interval '5 hours', qr_requested_at = now() - interval '181 minutes', pay_hold_until = now() - interval '1 minute' WHERE id = :W;
SELECT public.auto_cancel_expired_pending();
SELECT pg_temp.t('T3 storno-mail-qr-appka', count(*) = 1) FROM _calls WHERE url LIKE '%/send-cancellation-email' AND body->>'booking_id' = 'ee89a2cd-c87c-b543-9501-1b37aa8855bc';
SELECT pg_temp.t('T3 cron-po-okne', status::text = 'cancelled' AND cancellation_reason = 'Automaticky zrušeno — nezaplaceno do 3 hodin', cancellation_reason) FROM bookings WHERE id = :W;
-- web QR: 181 min od volby → zrušeno (3 h místo 4 h)
UPDATE bookings SET created_at = now() - interval '6 hours', qr_requested_at = now() - interval '181 minutes', pay_hold_until = NULL WHERE id = :Q;
SELECT public.auto_cancel_expired_pending();
SELECT pg_temp.t('T3 cron-web-3h', status::text = 'cancelled' AND cancellation_reason LIKE '%do 3 hodin', cancellation_reason) FROM bookings WHERE id = :Q;
-- bank_payment_requests: s nastavením a bez zadané lhůty (NULL) → jednotných 180 min
SELECT pg_temp.t('T3 pozadavek-180', (r->>'hold_minutes') = '180' AND abs(extract(epoch FROM (r->>'expires_at')::timestamptz - (now() + interval '180 minutes'))) < 5, r::text)
  FROM (SELECT public.create_bank_payment_request('booking_change', 500, 'c051e82d-33af-afd3-b653-e727a9194229'::uuid, NULL, NULL, '{"x":1}') r) x;
ROLLBACK;

-- T4 bank_payment_requests bez nastavení: parametr jako dosud, bez parametru dnešní lhůta druhu
BEGIN;
SELECT pg_temp.t('T4 pozadavek-param', (public.create_bank_payment_request('booking_change', 500, 'c051e82d-33af-afd3-b653-e727a9194229'::uuid, NULL, 45, '{"x":1}')->>'hold_minutes') = '45');
SELECT pg_temp.t('T4 pozadavek-vychozi', (public.create_bank_payment_request('booking_change', 600, 'd3ff1caa-ad4e-e34b-30f6-b10124028a39'::uuid, NULL, NULL, '{"x":2}')->>'hold_minutes') = '60');
ROLLBACK;

-- T5 firemní údaje
BEGIN;
SELECT pg_temp.as_user(:WU);
SELECT pg_temp.t('T5 firma-spatne-ico', public.set_my_billing_company('Firma s.r.o.', 'x')->>'error' = 'bad_ico');
SELECT pg_temp.t('T5 firma-zapis', (r->>'success') = 'true' AND r->>'ico' = '12345678' AND r->>'dic' = 'CZ12345678' AND (r->>'has_company') = 'true', r::text)
  FROM (SELECT public.set_my_billing_company('Firma s.r.o.', '123 45 678', 'cz12345678', 'Dlouhá 1, Praha') r) x;
SELECT pg_temp.t('T5 firma-prazdne-dic-smaze', (SELECT r->>'dic' IS NULL AND r->>'company_address' = 'Krátká 2' AND r->>'company_name' = 'Firma s.r.o.'
  FROM (SELECT public.set_my_billing_company('Firma s.r.o.', '12345678', NULL, 'Krátká 2') r) x));
SELECT pg_temp.t('T5 firma-smazat', (public.set_my_billing_company(p_clear => true)->>'cleared') = 'true');
SELECT pg_temp.t('T5 firma-po-smazani', (public.get_my_billing_company()->>'has_company') = 'false');
SELECT pg_temp.as_srv();
SELECT pg_temp.t('T5 firma-neprihlasen', public.get_my_billing_company()->>'error' = 'login_required');
UPDATE feature_flags SET enabled = true WHERE key = 'checkout_parity_web';
SELECT pg_temp.t('T5 nabidka-web-zapnuta', (public.get_subscription_offer('web')->>'company_invoice') = 'true' AND (public.get_subscription_offer('app')->>'company_invoice') = 'false');
ROLLBACK;

-- T6 kódy a poukazy v e-shopu
BEGIN;
INSERT INTO products (id, name, price, is_active, stock_quantity) VALUES ('11111111-1111-4111-8111-111111111111', 'Tričko test', 500, true, 10);
SELECT pg_temp.as_user(:WU);
-- bez přepínače: dnešní chování (poukaz v e-shopu ne, kód u koupě poukazu ne)
SELECT pg_temp.t('T6 dnes-poukaz-ne', r->>'error' = 'voucher_not_allowed' AND r->>'message' LIKE 'Dárkový poukaz ani poukaz ze Slevomatu%', r::text)
  FROM (SELECT public.create_shop_order('[{"id":"11111111-1111-4111-8111-111111111111","qty":1}]'::jsonb, 'pickup', NULL, 'card', 'DAREK-TEST-2000') r) x;
SELECT pg_temp.t('T6 dnes-kod-u-poukazu-ne', public.create_shop_order('[{"id":"voucher_1000_d_1","qty":1}]'::jsonb, 'pickup', NULL, 'card', 'JARO10')->>'error' = 'code_not_allowed_for_voucher');
SELECT pg_temp.t('T6 dnes-kod-ok', (r->>'success') = 'true' AND (r->>'discount')::numeric = 50 AND (r->>'total')::numeric = 450, r::text)
  FROM (SELECT public.create_shop_order('[{"id":"11111111-1111-4111-8111-111111111111","qty":1}]'::jsonb, 'pickup', NULL, 'card', 'JARO10') r) x;
SELECT pg_temp.t('T6 web-kody-vypnuto', public.quote_shop_discount(500, ARRAY['JARO10'])->>'error' = 'codes_not_available');
SELECT pg_temp.as_srv();
UPDATE feature_flags SET enabled = true WHERE key IN ('checkout_parity_app', 'checkout_parity_web');
SELECT pg_temp.as_user(:WU);
SELECT pg_temp.t('T6 poukazem-poukaz-ne', r->>'error' = 'voucher_not_allowed' AND r->>'message' LIKE 'Dárkovým poukazem se jiný%', r::text)
  FROM (SELECT public.create_shop_order('[{"id":"voucher_1000_d_1","qty":1}]'::jsonb, 'pickup', NULL, 'card', 'DAREK-TEST-2000') r) x;
SELECT pg_temp.t('T6 kod-u-poukazu', (r->>'success') = 'true' AND (r->>'discount')::numeric = 100 AND (r->>'total')::numeric = 900, r::text)
  FROM (SELECT public.create_shop_order('[{"id":"voucher_1000_d_1","qty":1}]'::jsonb, 'pickup', NULL, 'card', 'JARO10') r) x;
SELECT pg_temp.t('T6 uplatneny-poukaz-ne', public.create_shop_order('[{"id":"11111111-1111-4111-8111-111111111111","qty":1}]'::jsonb, 'pickup', NULL, 'card', 'DAREK-TEST-USED')->>'error' IN ('code_invalid', 'rate_limited'));
-- poukaz 2000 na tričko 500 + kód 10 %: sleva 50 + 450, celé zdarma → potvrzeno hned, poukaz uplatněn
CREATE TEMP TABLE _o ON COMMIT DROP AS SELECT public.create_shop_order('[{"id":"11111111-1111-4111-8111-111111111111","qty":1}]'::jsonb, 'pickup', NULL, 'card', 'JARO10,DAREK-TEST-2000') r;
SELECT pg_temp.t('T6 poukaz-v-eshopu', (r->>'success') = 'true' AND (r->>'total')::numeric = 0 AND (r->>'auto_confirmed') = 'true', r::text) FROM _o;
SELECT pg_temp.as_srv();
SELECT pg_temp.t('T6 poukaz-uplatnen', v.status = 'redeemed' AND v.redeemed_order_id = (SELECT (r->>'order_id')::uuid FROM _o) AND v.redeemed_for LIKE 'Objednávka %', v.status || ' ' || COALESCE(v.redeemed_for, ''))
  FROM vouchers v WHERE v.id = :V;
SELECT pg_temp.t('T6 kod-zapocitan', count(*) = 1) FROM promo_code_usage WHERE shop_order_id = (SELECT (r->>'order_id')::uuid FROM _o);
ROLLBACK;

-- T7 web: kódy na objednávce zboží (set_shop_order_codes) + poukaz držený nezaplacenou objednávkou
BEGIN;
UPDATE feature_flags SET enabled = true WHERE key = 'checkout_parity_web';
INSERT INTO products (id, name, price, is_active, stock_quantity) VALUES ('11111111-1111-4111-8111-111111111111', 'Tričko test', 100, true, 10);
INSERT INTO shop_orders (id, customer_name, customer_email, status, payment_status, subtotal, shipping_cost, total)
VALUES ('22222222-2222-4222-8222-222222222222', 'Test', 't@example.com', 'new', 'pending', 2500, 99, 2599),
       ('33333333-3333-4333-8333-333333333333', 'Test2', 't2@example.com', 'new', 'pending', 300, 0, 300);
INSERT INTO shop_order_items (order_id, product_name, quantity, unit_price, total_price, product_id)
SELECT o, 'Tričko', 1, 100, 100, (SELECT id FROM products LIMIT 1) FROM (VALUES ('22222222-2222-4222-8222-222222222222'::uuid), ('33333333-3333-4333-8333-333333333333'::uuid)) v(o);
SELECT pg_temp.t('T7 nabidka', (q->>'success') = 'true' AND (q->>'discount')::numeric = 2260 AND (q->>'total')::numeric = 339, q::text)
  FROM (SELECT public.quote_shop_discount(2599, ARRAY['jaro10', 'DAREK-TEST-2000']) q) x;
SELECT pg_temp.t('T7 zapis', (r->>'success') = 'true' AND (r->>'total')::numeric = 339 AND (r->>'auto_confirmed') = 'false', r::text)
  FROM (SELECT public.set_shop_order_codes('22222222-2222-4222-8222-222222222222', ARRAY['JARO10', 'DAREK-TEST-2000']) r) x;
SELECT pg_temp.t('T7 radek', total = 339 AND discount = 2260 AND jsonb_array_length(discount_codes) = 2 AND promo_code_id IS NOT NULL) FROM shop_orders WHERE id = '22222222-2222-4222-8222-222222222222';
SELECT pg_temp.t('T7 poukaz-drzen', r->>'error' = 'bad_code' AND r->'invalid'->0->>'error' = 'voucher_in_use', r::text)
  FROM (SELECT public.set_shop_order_codes('33333333-3333-4333-8333-333333333333', ARRAY['DAREK-TEST-2000']) r) x;
SELECT pg_temp.t('T7 poukaz-stale-aktivni', status = 'active') FROM vouchers WHERE id = :V;
UPDATE shop_orders SET payment_status = 'paid' WHERE id = '22222222-2222-4222-8222-222222222222';
SELECT pg_temp.t('T7 po-zaplaceni-uplatnen', status = 'redeemed' AND redeemed_order_id = '22222222-2222-4222-8222-222222222222') FROM vouchers WHERE id = :V;
SELECT pg_temp.t('T7 zaplacena-nejde-menit', public.set_shop_order_codes('22222222-2222-4222-8222-222222222222', ARRAY[]::text[])->>'error' = 'wrong_status');
-- firemní údaje na objednávce (nepřihlášený web do 2 h)
SELECT pg_temp.t('T7 firma-objednavka', (public.set_shop_order_company('33333333-3333-4333-8333-333333333333', 'Firma s.r.o.', '12345678', 'CZ12345678')->>'success') = 'true'
  AND (SELECT customer_ico FROM shop_orders WHERE id = '33333333-3333-4333-8333-333333333333') IS NULL);
SELECT pg_temp.t('T7 firma-zapsana', customer_company = 'Firma s.r.o.' AND customer_ico = '12345678') FROM shop_orders WHERE id = '33333333-3333-4333-8333-333333333333';
ROLLBACK;

-- T8 krypto (20261219h): bez jednotné lhůty hodnoty krypta, s ní jednotná lhůta
BEGIN;
DELETE FROM app_settings WHERE key = 'payment_hold';
SELECT pg_temp.t('T8 krypto-bez-nastaveni', public._crypto_setting('quote_minutes_other', 1440) = COALESCE((SELECT (value->>'quote_minutes_other')::numeric FROM app_settings WHERE key = 'crypto_payments'), 1440));
INSERT INTO app_settings (key, value, updated_at) VALUES ('payment_hold', '{"hold_minutes": 180}', now());
SELECT pg_temp.t('T8 krypto-jednotne', public._crypto_setting('quote_minutes_other', 1440) = 180 AND public._crypto_setting('quote_minutes_booking', 999) = 180);
SELECT pg_temp.t('T8 krypto-ostatni-klice', public._crypto_setting('underpay_tolerance_pct', 7) = COALESCE((SELECT (value->>'underpay_tolerance_pct')::numeric FROM app_settings WHERE key = 'crypto_payments'), 7));
SELECT pg_temp.t('T8 krypto-prava', NOT has_function_privilege('anon', 'public._crypto_setting(text,numeric)', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.create_crypto_payment_request(text,text,numeric,uuid,uuid,integer,text,text,text,text,text,uuid)', 'EXECUTE'));
ROLLBACK;

-- T9 e-shop: automatické zrušení nezaplacené objednávky + vrácení zboží (20261219k)
BEGIN;
INSERT INTO products (id, name, price, is_active, stock_quantity, size_stock) VALUES
  ('22222222-2222-4222-8222-222222222222', 'Bunda test', 1000, true, 5, '{"M": 2, "L": 3}');
INSERT INTO shop_orders (id, customer_id, customer_name, customer_email, status, payment_status, payment_method, subtotal, total, created_at) VALUES
  ('aaaaaaa1-0000-4000-8000-000000000001', :WU, 'T', 't@example.com', 'new', 'pending', 'bank_transfer', 2000, 2000, now() - interval '2 days'),
  ('aaaaaaa1-0000-4000-8000-000000000002', :WU, 'T', 't@example.com', 'new', 'pending', 'bank_transfer', 1000, 1000, now() - interval '2 days'),
  ('aaaaaaa1-0000-4000-8000-000000000003', :WU, 'T', 't@example.com', 'new', 'pending', 'card', 1000, 1000, now() - interval '1 hour');
INSERT INTO shop_order_items (order_id, product_id, product_name, size, quantity, unit_price, total_price) VALUES
  ('aaaaaaa1-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'Bunda test', 'M', 2, 1000, 2000),
  ('aaaaaaa1-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'Bunda test', 'L', 1, 1000, 1000),
  ('aaaaaaa1-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222', 'Bunda test', 'L', 1, 1000, 1000);
-- objednávka 2 má ještě platný požadavek na převod → nerušit
INSERT INTO bank_payment_requests (kind, vs, amount, order_id, status, expires_at)
  VALUES ('shop_order', '9919990002', 1000, 'aaaaaaa1-0000-4000-8000-000000000002', 'pending', now() + interval '1 hour');
INSERT INTO app_settings (key, value, updated_at) VALUES ('payment_hold', '{"hold_minutes": 180}', now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
DELETE FROM app_settings WHERE key = 'shop_auto_cancel';
SELECT pg_temp.t('T9 vypnuto-nic', (public.auto_cancel_unpaid_shop_orders()->>'cancelled')::int = 0
  AND (SELECT status FROM shop_orders WHERE id = 'aaaaaaa1-0000-4000-8000-000000000001') = 'new');
SELECT pg_temp.t('T9 rezerva-mimo-rozsah', public.admin_set_shop_auto_cancel(true, 5)->>'error' = 'out_of_range');
SELECT pg_temp.t('T9 zapnuto', (public.admin_set_shop_auto_cancel(true, 24)->>'success')::boolean);
SELECT pg_temp.t('T9 zruseno-1', (public.auto_cancel_unpaid_shop_orders()->>'cancelled')::int = 1);
SELECT pg_temp.t('T9 stav', status = 'cancelled' AND cancelled_at IS NOT NULL AND notes LIKE 'Automaticky zrušeno — nezaplaceno do 3 hodin%', notes)
  FROM shop_orders WHERE id = 'aaaaaaa1-0000-4000-8000-000000000001';
SELECT pg_temp.t('T9 sklad-vracen', stock_quantity = 7 AND (size_stock->>'M')::int = 4 AND (size_stock->>'L')::int = 3, stock_quantity || ' ' || size_stock::text)
  FROM products WHERE id = '22222222-2222-4222-8222-222222222222';
SELECT pg_temp.t('T9 s-platnym-prevodem-ne', (SELECT status FROM shop_orders WHERE id = 'aaaaaaa1-0000-4000-8000-000000000002') = 'new');
SELECT pg_temp.t('T9 cerstva-ne', (SELECT status FROM shop_orders WHERE id = 'aaaaaaa1-0000-4000-8000-000000000003') = 'new');
SELECT pg_temp.t('T9 opakovane-nic', (public.auto_cancel_unpaid_shop_orders()->>'cancelled')::int = 0);
SELECT pg_temp.as_user(:WU);
SELECT pg_temp.t('T9 zakaznik-nesmi', public.admin_set_shop_auto_cancel(true, 24)->>'error' = 'forbidden');
SELECT pg_temp.as_srv();
SELECT pg_temp.t('T9 prava', NOT has_function_privilege('authenticated', 'public.auto_cancel_unpaid_shop_orders()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.admin_set_shop_auto_cancel(boolean,integer)', 'EXECUTE'));
ROLLBACK;
