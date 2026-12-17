-- Platby: požadavky na převod (VS), krypto požadavky a vratka, doklady (i dřívějšího provozovatele), objednávky.
set session_replication_role = replica;

-- objednávka dárkového poukazu převodem (lhůta 7 dní) + doplatek úpravy rezervace převodem (lhůta 60 min)
insert into shop_orders(id, order_number, customer_id, customer_name, customer_email, status, payment_status, payment_method, subtotal, total, language)
values (agent_fx.id('order_voucher'), 'OBJ-T-0001', agent_fx.id('u_upcoming'), 'Jana Nováková', 'upcoming.agent-test@example.com', 'new', 'pending', 'bank_transfer', 3000, 3000, 'cs');
insert into bank_payment_requests(id, kind, vs, amount, booking_id, order_id, status, expires_at, language, created_at, change_kind) values
 (agent_fx.id('bank_voucher'), 'shop_order', '2612170051', 3000, null, agent_fx.id('order_voucher'), 'pending', now() + interval '6 days 20 hours', 'cs', now() - interval '4 hours', null),
 (agent_fx.id('bank_change'), 'booking_change', '2612170063', 600, agent_fx.id('b_upcoming'), null, 'pending', now() + interval '45 minutes', 'cs', now() - interval '15 minutes', 'extend');

-- krypto: čekající požadavek (BTC) a požadavek „zachyceno, čeká na potvrzení sítě“ (LTC) u úpravy
insert into crypto_payment_requests(id, kind, booking_id, asset, match_mode, address, amount_czk, rate_czk, amount_crypto, min_confirmations,
  status, created_at, expires_at, hold_until, watch_until, source, language, received_crypto, detected_at) values
 (agent_fx.id('crypto_pending'), 'booking', agent_fx.id('b_crypto'), 'btc', 'address', 'TEST-ONLY-BTC-fixture-address-000001', 8400, 2150000,
  0.00390698, 1, 'pending', now() - interval '40 minutes', now() + interval '140 minutes', now() + interval '140 minutes', now() + interval '7 days', 'web', 'cs', 0, null),
 (agent_fx.id('crypto_detected'), 'booking_change', agent_fx.id('b_german'), 'ltc', 'address', 'TEST-ONLY-LTC-fixture-address-000002', 1200, 2400,
  0.5, 3, 'detected', now() - interval '25 minutes', now() + interval '155 minutes', now() + interval '155 minutes', now() + interval '7 days', 'web', 'de', 0.5, now() - interval '5 minutes');

-- krypto vratka čekající na adresu zákazníka (odkaz platí 60 dní) + původní zaplacený požadavek
insert into crypto_payment_requests(id, kind, booking_id, asset, match_mode, address, amount_czk, rate_czk, amount_crypto, min_confirmations,
  status, created_at, expires_at, hold_until, watch_until, source, language, received_crypto, paid_at, txids) values
 (agent_fx.id('crypto_paid'), 'booking', agent_fx.id('b_refund_crypto'), 'btc', 'address', 'TEST-ONLY-BTC-fixture-address-000003', 5300, 2120000,
  0.0025, 1, 'paid', now() - interval '6 days', now() - interval '6 days' + interval '180 minutes', now() - interval '5 days', now() + interval '1 day', 'web', 'cs', 0.0025, now() - interval '6 days' + interval '30 minutes', '{fixture-txid-0001}');
insert into crypto_refunds(id, booking_id, request_id, asset, amount_czk, rate_czk, amount_crypto, status, due_at, token_expires_at, uncovered_czk)
values (agent_fx.id('crypto_refund'), agent_fx.id('b_refund_crypto'), agent_fx.id('crypto_paid'), 'btc', 5300, 2120000, 0.0025,
  'awaiting_address', now() + interval '28 days', now() + interval '58 days', 0);

-- doklady: dřívější provozovatel (před 29. 11. 2026) vs. MotoGo24 s.r.o.
insert into invoices(id, number, type, customer_id, booking_id, issue_date, due_date, paid_date, subtotal, tax_amount, total, status, variable_symbol, source, payment_method, issuer_snapshot, original_invoice_id) values
 (agent_fx.id('inv_old_adv'), 'ZF-T-2026-0101', 'advance', agent_fx.id('u_completed'), agent_fx.id('b_completed_old'), date '2026-10-01', date '2026-10-01', date '2026-10-01', 7500, 0, 7500, 'paid', '2610010101', 'booking', 'card',
  '{"name":"Bc. Petra Semorádová","ico":"21874263","address":"Mezná 9, 393 01 Pelhřimov","vat_payer":false,"bank_account":"000000-0000000000/0000"}', null),
 (agent_fx.id('inv_old_final'), 'KF-T-2026-0101', 'final', agent_fx.id('u_completed'), agent_fx.id('b_completed_old'), date '2026-10-12', date '2026-10-12', date '2026-10-12', 7500, 0, 7500, 'paid', '2610010101', 'booking', 'card',
  '{"name":"Bc. Petra Semorádová","ico":"21874263","address":"Mezná 9, 393 01 Pelhřimov","vat_payer":false,"bank_account":"000000-0000000000/0000"}', null),
 (agent_fx.id('inv_old_cn'), 'DB-T-2026-0007', 'credit_note', agent_fx.id('u_completed'), agent_fx.id('b_completed_old'), agent_fx.d(-5), agent_fx.d(-5), null, -500, 0, -500, 'issued', '2610010101', 'booking', 'card',
  '{"name":"Bc. Petra Semorádová","ico":"21874263","address":"Mezná 9, 393 01 Pelhřimov","vat_payer":false,"bank_account":"000000-0000000000/0000"}', agent_fx.id('inv_old_final')),
 (agent_fx.id('inv_new_final'), 'KF-T-2026-0202', 'final', agent_fx.id('u_completed'), agent_fx.id('b_completed_new'), agent_fx.d(-22), agent_fx.d(-22), agent_fx.d(-22), 9100, 0, 9100, 'paid', '2611200202', 'booking', 'card',
  (select value from app_settings where key = 'company_info'), null);
