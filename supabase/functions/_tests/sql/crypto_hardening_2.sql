-- ===== _tests/sql/crypto_hardening_2.sql =====
-- SQL kontroly zpevnění krypto plateb (20261214d2–d7): H6 vratka se skutečnou částkou a zbytkem, M10 fronta
-- „ke kontrole“, M12 pozdní platba, M13 jedinečná částka napříč mincemi, L16 adresa se nepřiděluje znovu.
-- Jen proti pracovní kopii DB (viz crypto_prelude.sql). Před migracemi d* kontroly H6, M10, M12, M13 padají.
BEGIN;
\ir crypto_prelude.sql

DO $t$ DECLARE b uuid; cn uuid; r jsonb; f jsonb; l jsonb; x jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  -- rezervace za 30 000 Kč: 20 000 zaplaceno kryptem (0,01 BTC), zbytek jinak
  b := pg_temp.mk_booking('web', now() + interval '10 days', 30000);
  r := pg_temp.req('booking', 'btc', 20000, b);
  PERFORM pg_temp.tx('btc', 'a601', r->>'address', 0.01, 1);
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'paid', NULL, NULL, '{}'::jsonb);
  PERFORM pg_temp.set_booking(b, '{"status":"cancelled","payment_status":"refund_pending"}');
  cn := pg_temp.mk_credit_note(b, 30000);
  f := public.crypto_refund_open(b, NULL, cn, 30000);
  PERFORM pg_temp.ok((f->>'success')::boolean AND (f->>'amount_crypto')::numeric = 0.01, 'vrací se nejvýš přijaté mince: ' || f::text);
  PERFORM pg_temp.ok((f->>'amount_czk')::numeric = 20000, 'uložená částka v Kč = skutečně krytá (20 000), ne celý dobropis: ' || (f->>'amount_czk'));
  PERFORM pg_temp.ok((f->>'capped')::boolean AND (f->>'uncovered_czk')::numeric = 10000, 'odpověď hlásí nekrytý zbytek 10 000 Kč: ' || f::text);
  PERFORM pg_temp.as_admin();
  l := public.admin_open_refunds();
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM jsonb_array_elements(l) e WHERE e->>'kind' = 'manual_bank' AND e->>'booking_id' = b::text
    AND (e->>'amount_czk')::numeric = 10000), 'zbytek 10 000 Kč zůstává mezi vratkami na účet: ' || l::text);
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM jsonb_array_elements(l) e WHERE e->>'kind' = 'manual_crypto' AND (e->>'amount_czk')::numeric = 20000),
    'krypto část je v seznamu se svou částkou');
  -- odeslání krypto části nesmí rezervaci překlopit na „vráceno“, dokud zbytek převodem neodešel
  PERFORM public.admin_crypto_refund_set_address((f->>'id')::uuid, '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu');
  x := public.admin_crypto_refund_sent((f->>'id')::uuid, repeat('ab', 32), NULL, '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu');
  PERFORM pg_temp.ok((x->>'success')::boolean AND (x->>'remainder_open')::boolean
    AND (SELECT payment_status::text FROM bookings WHERE id = b) = 'refund_pending', 'stav zůstává „čeká na vrácení“: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H6a vratka nad přijaté mince: skutečná částka + zbytek';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H6a vratka nad přijaté mince: skutečná částka + zbytek: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; cn uuid; r1 jsonb; r2 jsonb; r3 jsonb; f jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx',
    'bc1qq5rqwzqfpg9scrgwpugpzysnzs23v9cc93ed3x']);
  b := pg_temp.mk_booking('web', now() + interval '10 days', 6000);
  -- 1. platba: rezervace 4 000 Kč při kurzu 2 000 000
  r1 := pg_temp.req('booking', 'btc', 4000, b);
  PERFORM pg_temp.tx('btc', 'b601', r1->>'address', 0.002, 1);
  PERFORM public.crypto_finish_request((r1->>'id')::uuid, 'paid', NULL, NULL, '{}'::jsonb);
  UPDATE crypto_payment_requests SET paid_at = now() - interval '2 days' WHERE id = (r1->>'id')::uuid;
  PERFORM pg_temp.set_booking(b, '{"status":"reserved","payment_status":"paid"}');
  -- 2. platba: doplatek 2 000 Kč při kurzu 1 000 000 (cena mince mezitím spadla)
  UPDATE crypto_rates SET czk = 1000000 WHERE asset = 'btc';
  UPDATE bookings SET mod_surcharge_due = 2000 WHERE id = b;
  r2 := pg_temp.req('surcharge', 'btc', 2000, b);
  PERFORM pg_temp.tx('btc', 'b602', r2->>'address', 0.002, 1);
  PERFORM public.crypto_finish_request((r2->>'id')::uuid, 'paid', NULL, NULL, '{}'::jsonb);
  -- 3. platba navíc, kterou obsluha vrací z fronty (požadavek „failed“ + vlastní vratka) — do stropu se nepočítá
  UPDATE bookings SET mod_surcharge_due = 500 WHERE id = b;
  r3 := pg_temp.req('surcharge', 'btc', 500, b);
  PERFORM pg_temp.tx('btc', 'b603', r3->>'address', 0.0005, 1);
  PERFORM public.crypto_finish_request((r3->>'id')::uuid, 'review', 'duplicate', NULL, '{}'::jsonb);
  PERFORM pg_temp.as_admin();
  PERFORM pg_temp.ok((public.admin_crypto_resolve_request((r3->>'id')::uuid, 'refund', NULL)->>'success')::boolean, 'vratka z fronty založena');
  PERFORM pg_temp.as_service();
  cn := pg_temp.mk_credit_note(b, 6000);
  f := public.crypto_refund_open(b, NULL, cn, 6000);
  PERFORM pg_temp.ok((f->>'success')::boolean AND NOT (f->>'capped')::boolean AND jsonb_array_length(f->'refunds') = 2,
    'plná vratka = dvě části, nic nekryto: ' || f::text);
  PERFORM pg_temp.ok((SELECT count(*) FROM crypto_refunds WHERE credit_note_id = cn AND amount_crypto = 0.002) = 2
    AND EXISTS (SELECT 1 FROM crypto_refunds WHERE credit_note_id = cn AND rate_czk = 1000000 AND amount_czk = 2000)
    AND EXISTS (SELECT 1 FROM crypto_refunds WHERE credit_note_id = cn AND rate_czk = 2000000 AND amount_czk = 4000),
    'každá platba se vrací svým kurzem (2× 0,002 BTC = 2 000 + 4 000 Kč)');
  PERFORM pg_temp.ok((public.crypto_refund_open(b, NULL, cn, 6000)->>'reused')::boolean
    AND (SELECT count(*) FROM crypto_refunds WHERE credit_note_id = cn) = 2, 'opakované volání nic nezdvojí');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H6b dvě platby, každá svým kurzem; cizí vratka strop nesnižuje';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H6b dvě platby, každá svým kurzem; cizí vratka strop nesnižuje: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; r2 jsonb; x jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  PERFORM pg_temp.coin('ltc', 2000, 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p');
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.tx('btc', 'c101', r->>'address', (r->>'amount_crypto')::numeric, 1);
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'review', 'amount_changed', NULL, '{}'::jsonb);
  -- zákazník mezitím založil nový požadavek jinou mincí (čeká, bez peněz)
  r2 := pg_temp.req('booking', 'ltc', 3000, b);
  PERFORM pg_temp.ok((r2->>'success')::boolean AND r2->>'status' = 'pending', 'druhý požadavek čeká');
  PERFORM pg_temp.as_admin();
  x := public.admin_crypto_resolve_request((r->>'id')::uuid, 'accept', 'cena odsouhlasena');
  PERFORM pg_temp.ok((x->>'success')::boolean AND (x->>'ready')::boolean, 'přijetí platby s důvodem „cena se změnila“ projde a je připravená: ' || x::text);
  PERFORM pg_temp.ok((pg_temp.st((r->>'id')::uuid)).status = 'detected' AND (pg_temp.st((r2->>'id')::uuid)).status = 'cancelled',
    'čekající požadavek jinou mincí se nejdřív zrušil');
  -- zpracovat znovu jde u každého důvodu; bez peněz čistá chyba
  PERFORM pg_temp.as_service();
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'review', 'confirm_failed', NULL, '{}'::jsonb);
  PERFORM pg_temp.as_admin();
  x := public.admin_crypto_resolve_request((r->>'id')::uuid, 'retry', NULL);
  PERFORM pg_temp.ok((x->>'success')::boolean AND (pg_temp.st((r->>'id')::uuid)).status = 'detected', '„zpracovat znovu“ u důvodu confirm_failed: ' || x::text);
  x := public.admin_crypto_resolve_request((r->>'id')::uuid, 'to_review', NULL);
  PERFORM pg_temp.ok((x->>'success')::boolean AND (pg_temp.st((r->>'id')::uuid)).reason = 'manual', 'zaseknuté „zachyceno“ jde předat obsluze');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS M10a přijmout / zpracovat znovu pro každý důvod';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL M10a přijmout / zpracovat znovu pro každý důvod: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; r2 jsonb; x jsonb; t bigint; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  PERFORM pg_temp.coin('ltc', 2000, 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p');
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.tx('btc', 'c201', r->>'address', (r->>'amount_crypto')::numeric, 1);
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'review', 'amount_changed', NULL, '{}'::jsonb);
  r2 := pg_temp.req('booking', 'ltc', 3000, b);
  PERFORM pg_temp.tx('ltc', 'c202', r2->>'address', (r2->>'amount_crypto')::numeric, 0, NULL);      -- i druhý požadavek má peníze
  PERFORM pg_temp.as_admin();
  x := public.admin_crypto_resolve_request((r->>'id')::uuid, 'accept', NULL);
  PERFORM pg_temp.ok(x->>'error' = 'other_request_has_money' AND x->>'other_request_id' = r2->>'id', 'srozumitelná chyba místo 23505: ' || x::text);
  -- převod jiné mince (LTC na adresu bez požadavku) k požadavku v BTC: bez potvrzení jen nabídka přepočtu
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.tx('ltc', 'c203', 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p', 0.7, 3);
  SELECT id INTO t FROM crypto_transactions WHERE txid = 'c203';
  PERFORM pg_temp.ok((SELECT status FROM crypto_transactions WHERE id = t) = 'unmatched', 'převod s jinou částkou je nespárovaný');
  PERFORM pg_temp.as_admin();
  x := public.admin_crypto_pair_transaction(t, (r->>'id')::uuid, false, NULL);
  PERFORM pg_temp.ok(x->>'error' = 'asset_mismatch' AND (x->>'credit_amount')::numeric = 0.0007 AND (x->>'value_czk')::numeric = 1400,
    'jiná mince: nabídka přepočtu 0,7 LTC = 1 400 Kč = 0,0007 BTC: ' || x::text);
  PERFORM pg_temp.ok(public.admin_crypto_pair_cross(t, (r->>'id')::uuid, false, false, NULL)->>'error' = 'confirm_required', 'bez výslovného potvrzení ne');
  PERFORM pg_temp.as_service();
  PERFORM public.crypto_finish_request((r2->>'id')::uuid, 'failed', 'test', NULL, '{}'::jsonb);
  PERFORM pg_temp.as_admin();
  x := public.admin_crypto_pair_cross(t, (r->>'id')::uuid, true, false, 'zákazník poslal LTC');
  PERFORM pg_temp.ok((x->>'success')::boolean AND (x->>'credit_amount')::numeric = 0.0007
    AND (pg_temp.st((r->>'id')::uuid)).received_crypto = (r->>'amount_crypto')::numeric + 0.0007, 'po potvrzení připsáno v minci požadavku: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS M10b kolize požadavků a párování jinou mincí';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL M10b kolize požadavků a párování jinou mincí: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; b2 uuid; b3 uuid; r jsonb; x jsonb; q crypto_payment_requests; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx',
    'bc1qq5rqwzqfpg9scrgwpugpzysnzs23v9cc93ed3x']);
  -- (1) platba 3 h po lhůtě, mince mezitím spadla o 20 % → nepotvrdit, k rozhodnutí
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  UPDATE crypto_payment_requests SET status = 'expired', expires_at = now() - interval '3 hours', hold_until = now() - interval '3 hours' WHERE id = (r->>'id')::uuid;
  UPDATE crypto_rates SET czk = 1600000 WHERE asset = 'btc';
  x := pg_temp.tx('btc', 'd201', r->>'address', (r->>'amount_crypto')::numeric, 1);
  q := pg_temp.st((r->>'id')::uuid);
  PERFORM pg_temp.ok((x->>'ready') = 'false' AND q.status = 'review' AND q.reason = 'late_rate', 'pozdní platba při horším kurzu jde k rozhodnutí: ' || x::text);
  -- (2) stejná situace při dnešním kurzu v toleranci a nezačaté rezervaci → potvrdit
  UPDATE crypto_rates SET czk = 1995000 WHERE asset = 'btc';
  b2 := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b2);
  UPDATE crypto_payment_requests SET status = 'expired', expires_at = now() - interval '3 hours', hold_until = now() - interval '3 hours' WHERE id = (r->>'id')::uuid;
  x := pg_temp.tx('btc', 'd202', r->>'address', (r->>'amount_crypto')::numeric, 1);
  PERFORM pg_temp.ok((x->>'ready') = 'true', 'pozdní platba při dnešním kurzu se potvrdí: ' || x::text);
  -- (3) rezervace už začala → k rozhodnutí
  b3 := pg_temp.mk_booking();
  UPDATE crypto_rates SET czk = 2000000, fetched_at = now() WHERE asset = 'btc';
  r := pg_temp.req('booking', 'btc', 3000, b3);
  PERFORM pg_temp.set_booking(b3, jsonb_build_object('start_date', now() - interval '1 day'));
  UPDATE crypto_payment_requests SET status = 'expired', expires_at = now() - interval '3 hours', hold_until = now() - interval '3 hours' WHERE id = (r->>'id')::uuid;
  x := pg_temp.tx('btc', 'd203', r->>'address', (r->>'amount_crypto')::numeric, 1);
  PERFORM pg_temp.ok((x->>'ready') = 'false' AND (pg_temp.st((r->>'id')::uuid)).reason = 'late_started', 'pozdní platba začaté rezervace jde k rozhodnutí: ' || x::text);
  -- obsluha ji může přijmout
  PERFORM pg_temp.as_admin();
  x := public.admin_crypto_resolve_request((r->>'id')::uuid, 'accept', NULL);
  PERFORM pg_temp.ok((x->>'ready')::boolean, 'po přijetí obsluhou je připravená: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS M12 pozdní platba';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL M12 pozdní platba: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; b2 uuid; b3 uuid; r jsonb; r2 jsonb; r3 jsonb; x jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  -- USDT a USDC na TÉŽE adrese Etherea (běžné: jedna peněženka), stejný kurz
  PERFORM pg_temp.coin('usdt_erc20', 23, '0x1111111111111111111111111111111111111111', NULL, 12);
  PERFORM pg_temp.coin('usdc_erc20', 23, '0x1111111111111111111111111111111111111111', NULL, 12);
  b := pg_temp.mk_booking(); b2 := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'usdt_erc20', 2300, b);
  r2 := pg_temp.req('booking', 'usdc_erc20', 2300, b2);
  PERFORM pg_temp.ok((r->>'success')::boolean AND (r2->>'success')::boolean AND (r->>'amount_crypto')::numeric <> (r2->>'amount_crypto')::numeric,
    'stejná částka v Kč na sdílené adrese dostane různé částky v mincích: ' || (r->>'amount_crypto') || ' / ' || (r2->>'amount_crypto'));
  -- převod bez času bloku starší než požadavek se nespáruje (rozhoduje první spatření)
  b3 := pg_temp.mk_booking();
  r3 := pg_temp.req('booking', 'usdt_erc20', 4600, b3);
  UPDATE crypto_payment_requests SET created_at = now() + interval '1 hour' WHERE id = (r3->>'id')::uuid;
  x := public.crypto_record_transfer('usdt_erc20', '0xe301', 1, '0x1111111111111111111111111111111111111111', NULL, (r3->>'amount_crypto')::numeric, 900, NULL, 20);
  PERFORM pg_temp.ok(x->>'status' = 'unmatched', 'převod viděný před vznikem požadavku se bez času bloku nepřipíše: ' || x::text);
  -- adresa od zdroje s jinou velikostí písmen se spáruje
  x := public.crypto_record_transfer('usdt_erc20', '0xe302', 1, '0x1111111111111111111111111111111111111111', NULL, (r->>'amount_crypto')::numeric, 901, now(), 20);
  PERFORM pg_temp.ok(x->>'request_id' = r->>'id' AND (x->>'ready')::boolean, 'správná částka se připíše správnému požadavku: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS M13 jedinečná částka napříč mincemi na téže adrese';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL M13 jedinečná částka napříč mincemi na téže adrese: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; b2 uuid; r jsonb; r2 jsonb; x jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  -- drobná platba na adresu, požadavek pak vyprší a přestane se sledovat
  PERFORM pg_temp.tx('btc', 'f601', r->>'address', 0.00001, 1);
  UPDATE crypto_payment_requests SET status = 'cancelled', watch_until = now() - interval '1 day', expires_at = now() - interval '40 days' WHERE id = (r->>'id')::uuid;
  UPDATE crypto_addresses SET funded = false WHERE asset = 'btc';              -- i kdyby se příznak ztratil (znovuuložení klíče)
  b2 := pg_temp.mk_booking();
  r2 := pg_temp.req('booking', 'btc', 3000, b2);
  PERFORM pg_temp.ok((r2->>'success')::boolean AND r2->>'address' <> r->>'address', 'adresa s jakýmkoli převodem se už nepřidělí: ' || (r2->>'address'));
  -- znovuuložení téhož klíče příznak obnoví z evidence převodů
  x := public.crypto_fill_addresses('btc', jsonb_build_array(jsonb_build_object('idx', 0, 'address', r->>'address')));
  PERFORM pg_temp.ok((SELECT funded FROM crypto_addresses WHERE asset = 'btc' AND address = r->>'address'), 'příznak „přišly peníze“ se obnovil: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS L16 adresa s převodem se nepřidělí znovu';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL L16 adresa s převodem se nepřidělí znovu: %', SQLERRM; END; END $t$;

ROLLBACK;
