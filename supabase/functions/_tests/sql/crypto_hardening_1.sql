-- ===== _tests/sql/crypto_hardening_1.sql =====
-- SQL kontroly zpevnění krypto plateb (20261214d1–d3): H1 zmizelý nepotvrzený převod, H2 stropy zakládání,
-- H3 upozornění + držení termínu u plateb k rozhodnutí, H4 kurzy, H5 držení termínu od prvního požadavku.
-- Jen proti pracovní kopii DB (viz crypto_prelude.sql). Před migracemi d* kontroly H1, H3, H4, H5 padají.
BEGIN;
\ir crypto_prelude.sql

DO $t$ DECLARE b uuid; r jsonb; q crypto_payment_requests; x jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.ok((r->>'success')::boolean, 'požadavek založen: ' || r::text);
  -- nepotvrzený převod: zachyceno, ale nic „přijato“
  x := pg_temp.tx('btc', 'aa01', r->>'address', (r->>'amount_crypto')::numeric, 0, NULL);
  q := pg_temp.st((r->>'id')::uuid);
  PERFORM pg_temp.ok(q.status = 'detected' AND q.received_crypto = 0 AND q.pending_crypto = q.amount_crypto AND (x->>'ready') = 'false',
    'nepotvrzený převod se nepočítá do přijatého: ' || x::text);
  -- hodinu ho zdroj neukázal → vyřadit, požadavek zpět do čekání
  UPDATE crypto_transactions SET last_seen_at = now() - interval '61 minutes' WHERE txid = 'aa01';
  x := public.crypto_retire_unseen('btc', r->>'address', now(), NULL, NULL);
  q := pg_temp.st((r->>'id')::uuid);
  PERFORM pg_temp.ok((x->>'dropped')::integer = 1 AND q.status = 'pending' AND q.pending_crypto = 0 AND q.detected_at IS NULL,
    'zmizelý převod vyřazen a požadavek zpět v čekání: ' || x::text || ' / ' || q.status);
  PERFORM pg_temp.ok((SELECT status FROM crypto_transactions WHERE txid = 'aa01') = 'dropped', 'převod má stav dropped');
  -- náhradní transakce (vyšší poplatek) s potvrzením → připraveno, zmizelá nic neblokuje a nepočítá se dvakrát
  x := pg_temp.tx('btc', 'aa02', r->>'address', (r->>'amount_crypto')::numeric, 1);
  q := pg_temp.st((r->>'id')::uuid);
  PERFORM pg_temp.ok((x->>'ready') = 'true' AND q.received_crypto = q.amount_crypto AND q.txids = ARRAY['aa02'],
    'náhradní transakce potvrdí požadavek, přijato = jedna částka: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H1a nahrazená nepotvrzená transakce';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H1a nahrazená nepotvrzená transakce: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; q crypto_payment_requests; x jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3']);
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.tx('btc', 'bb01', r->>'address', (r->>'amount_crypto')::numeric, 0, NULL);
  UPDATE crypto_transactions SET last_seen_at = now() - interval '2 hours' WHERE txid = 'bb01';
  PERFORM public.crypto_retire_unseen('btc', r->>'address', now(), NULL, NULL);
  -- potvrzený převod se nevyřazuje nikdy, ani když ho zdroj hodinu neukázal
  x := pg_temp.tx('btc', 'bb01', r->>'address', (r->>'amount_crypto')::numeric, 2);
  q := pg_temp.st((r->>'id')::uuid);
  PERFORM pg_temp.ok((SELECT status FROM crypto_transactions WHERE txid = 'bb01') = 'matched' AND (x->>'ready') = 'true'
    AND q.received_crypto = q.amount_crypto, 'vyřazený převod po návratu ožije a spáruje se: ' || x::text);
  UPDATE crypto_transactions SET last_seen_at = now() - interval '2 hours' WHERE txid = 'bb01';
  x := public.crypto_retire_unseen('btc', r->>'address', now(), NULL, NULL);
  PERFORM pg_temp.ok((x->>'dropped')::integer = 0, 'potvrzený převod se bez důkazu reorganizace nevyřazuje');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H1b vyřazený převod ožije';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H1b vyřazený převod ožije: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; x jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('usdt_erc20', 23, '0x1111111111111111111111111111111111111111', NULL, 12);
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'usdt_erc20', 3000, b);
  PERFORM public.crypto_record_transfer('usdt_erc20', '0xcc01', 7, '0x1111111111111111111111111111111111111111', NULL, (r->>'amount_crypto')::numeric, 500, now(), 2);
  UPDATE crypto_transactions SET last_seen_at = now() - interval '5 minutes' WHERE txid = '0xcc01';
  -- bloky 495–510 právě znovu prohledány a log v nich není (reorganizace) → vyřadit
  x := public.crypto_retire_unseen('usdt_erc20', '0x1111111111111111111111111111111111111111', now(), 495, 510);
  PERFORM pg_temp.ok((x->>'dropped')::integer = 1 AND (pg_temp.st((r->>'id')::uuid)).status = 'pending',
    'log zmizelý po reorganizaci je vyřazen: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H1c log ERC-20 po reorganizaci';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H1c log ERC-20 po reorganizaci: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; x jsonb; n integer; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3']);
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.tx('btc', 'dd01', r->>'address', (r->>'amount_crypto')::numeric, 1);
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'review', 'amount_changed', NULL, '{}'::jsonb);
  PERFORM pg_temp.tx('btc', 'dd02', 'bc1qq5rqwzqfpg9scrgwpugpzysnzs23v9cc93ed3x', 0.001, 1);     -- na adresu bez požadavku
  x := public.crypto_claim_notifications();
  PERFORM pg_temp.ok(jsonb_array_length(x->'requests') = 1 AND (x->'requests'->0->>'reason') = 'amount_changed'
    AND jsonb_array_length(x->'transfers') = 1, 'jedno upozornění na požadavek a jedno na nespárovaný převod: ' || x::text);
  x := public.crypto_claim_notifications();
  PERFORM pg_temp.ok(jsonb_array_length(x->'requests') = 0 AND jsonb_array_length(x->'transfers') = 0, 'podruhé už nic');
  -- edge, která e-mail poslala sama, to zapíše a upozornění se neopakuje
  PERFORM public.admin_crypto_resolve_request((r->>'id')::uuid, 'retry', NULL) FROM (SELECT pg_temp.as_admin()) a;
  PERFORM pg_temp.as_service();
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'review', 'duplicate', NULL, '{"ops_mail":true}'::jsonb);
  x := public.crypto_claim_notifications();
  PERFORM pg_temp.ok(jsonb_array_length(x->'requests') = 0, 'e-mail poslala edge → žádné druhé upozornění: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H3a upozornění obsluze jednou';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H3a upozornění obsluze jednou: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; b2 uuid; r jsonb; r2 jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  b := pg_temp.mk_booking('web', now() + interval '10 days', 3000, now() - interval '5 hours');
  b2 := pg_temp.mk_booking('web', now() + interval '12 days', 3000, now() - interval '5 hours');
  r := pg_temp.req('booking', 'btc', 3000, b);
  r2 := pg_temp.req('booking', 'btc', 3000, b2);
  PERFORM pg_temp.tx('btc', 'ee01', r->>'address', (r->>'amount_crypto')::numeric, 1);
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'review', 'amount_changed', NULL, '{}'::jsonb);
  -- druhá rezervace: požadavek k rozhodnutí BEZ peněz termín nedrží
  UPDATE crypto_payment_requests SET status = 'review', reason = 'manual', hold_until = now() - interval '1 minute' WHERE id = (r2->>'id')::uuid;
  UPDATE crypto_payment_requests SET hold_until = now() - interval '1 minute' WHERE id = (r->>'id')::uuid;
  PERFORM public.auto_cancel_expired_pending();
  PERFORM pg_temp.ok((SELECT status::text FROM bookings WHERE id = b) = 'pending', 'rezervace s penězi u obsluhy se 48 h neruší');
  PERFORM pg_temp.ok((SELECT status::text FROM bookings WHERE id = b2) = 'cancelled', 'rezervace bez peněz se ruší jako dnes');
  UPDATE crypto_payment_requests SET review_at = now() - interval '49 hours' WHERE id = (r->>'id')::uuid;
  PERFORM public.auto_cancel_expired_pending();
  PERFORM pg_temp.ok((SELECT status::text FROM bookings WHERE id = b) = 'cancelled', 'po 48 h bez rozhodnutí se rezervace uvolní');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H3b platba k rozhodnutí drží termín 48 h';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H3b platba k rozhodnutí drží termín 48 h: %', SQLERRM; END; END $t$;

DO $t$ DECLARE n integer; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  DELETE FROM crypto_rates;
  n := public.crypto_upsert_rates('[{"asset":"btc","czk":2000000,"sources":{"coingecko":2000000}}]');
  PERFORM pg_temp.ok(n = 0, 'první kurz jen z jednoho zdroje se neuloží');
  n := public.crypto_upsert_rates('[{"asset":"btc","czk":2100000,"sources":{"coingecko":2000000,"coinpaprika":2200000}}]');
  PERFORM pg_temp.ok(n = 0, 'dva zdroje 10 % od sebe se neuloží');
  n := public.crypto_upsert_rates('[{"asset":"btc","czk":2010000,"sources":{"coingecko":2000000,"coinpaprika":2020000}}]');
  PERFORM pg_temp.ok(n = 1 AND (SELECT czk FROM crypto_rates WHERE asset = 'btc') = 2010000, 'dva zdroje do 5 % se uloží');
  n := public.crypto_upsert_rates('[{"asset":"btc","czk":400,"sources":{"coingecko":400}}]');
  PERFORM pg_temp.ok(n = 0 AND (SELECT czk FROM crypto_rates WHERE asset = 'btc') = 2010000, 'jeden zdroj s nesmyslným kurzem se neuloží');
  n := public.crypto_upsert_rates('[{"asset":"btc","czk":2100000,"sources":{"coinpaprika":2100000}}]');
  PERFORM pg_temp.ok(n = 1, 'jeden zdroj do 10 % od čerstvého kurzu se uloží');
  UPDATE crypto_rates SET fetched_at = now() - interval '2 hours' WHERE asset = 'btc';
  n := public.crypto_upsert_rates('[{"asset":"btc","czk":2100000,"sources":{"coinpaprika":2100000}}]');
  PERFORM pg_temp.ok(n = 0, 'jeden zdroj proti kurzu staršímu 1 h se neuloží');
  n := public.crypto_upsert_rates('[{"asset":"usdt_trc20","czk":230,"sources":{"coingecko":230,"coinpaprika":231}}]');
  PERFORM pg_temp.ok(n = 0, 'stablecoin mimo pásmo se neuloží');
  n := public.crypto_upsert_rates('[{"asset":"usdt_trc20","czk":23.1,"sources":{"coingecko":23.0,"coinpaprika":23.2}}]');
  PERFORM pg_temp.ok(n = 1, 'stablecoin v pásmu se uloží');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H4 kontrola kurzů';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H4 kontrola kurzů: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; a uuid; r jsonb; r2 jsonb; r3 jsonb; q crypto_payment_requests; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  PERFORM pg_temp.coin('ltc', 2000, 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p');
  b := pg_temp.mk_booking('web');
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.ok((r->>'hold_until')::timestamptz BETWEEN now() + interval '179 minutes' AND now() + interval '181 minutes', 'první požadavek drží 180 min');
  -- o 170 minut později zákazník zvolí jinou minci: termín NEdostane dalších 180 minut
  UPDATE crypto_payment_requests SET created_at = now() - interval '170 minutes', expires_at = now() + interval '10 minutes',
         hold_until = now() + interval '10 minutes' WHERE id = (r->>'id')::uuid;
  r2 := pg_temp.req('booking', 'ltc', 3000, b);
  PERFORM pg_temp.ok((r2->>'success')::boolean AND (r2->>'hold_until')::timestamptz <= now() + interval '10 minutes 5 seconds',
    'druhý požadavek nedrží termín déle než lhůta prvního: ' || (r2->>'hold_until'));
  PERFORM pg_temp.ok((r2->>'expires_at')::timestamptz <= now() + interval '11 minutes', 'lhůta pro zákazníka odpovídá držení termínu');
  -- appka: 30 minut od prvního požadavku, ne 180
  a := pg_temp.mk_booking('app');
  r3 := pg_temp.req('booking', 'btc', 3000, a, 'app');
  PERFORM pg_temp.ok((r3->>'hold_until')::timestamptz <= now() + interval '31 minutes', 'rezervace z appky drží 30 min: ' || (r3->>'hold_until'));
  -- zachycené peníze (aspoň polovina) termín prodlouží jednou o 6 h; drobná částka ne
  PERFORM pg_temp.tx('btc', 'ff01', r3->>'address', 0.00001, 0, NULL);
  q := pg_temp.st((r3->>'id')::uuid);
  PERFORM pg_temp.ok(q.status = 'detected' AND q.hold_until <= now() + interval '31 minutes', 'drobná částka termín neprodlouží');
  PERFORM pg_temp.tx('btc', 'ff02', r3->>'address', (r3->>'amount_crypto')::numeric, 0, NULL);
  q := pg_temp.st((r3->>'id')::uuid);
  PERFORM pg_temp.ok(q.hold_until BETWEEN now() + interval '5 hours 59 minutes' AND now() + interval '6 hours 1 minute', 'peníze na cestě drží 6 h: ' || q.hold_until);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H5 držení termínu od prvního požadavku';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H5 držení termínu od prvního požadavku: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; i integer; g jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('ltc', 2000, 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p');
  PERFORM pg_temp.coin('dgb', 0.2, 'dgb1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc57rkd6l');
  b := pg_temp.mk_booking();
  FOR i IN 1..12 LOOP                                 -- střídání mincí = pokaždé nový požadavek
    r := pg_temp.req('booking', CASE WHEN i % 2 = 0 THEN 'ltc' ELSE 'dgb' END, 3000, b);
    PERFORM pg_temp.ok((r->>'success')::boolean, i || '. požadavek: ' || r::text);
  END LOOP;
  r := pg_temp.req('booking', 'dgb', 3000, b);
  PERFORM pg_temp.ok(r->>'error' = 'too_many_requests' AND r->>'scope' = 'target', '13. požadavek téhož cíle za den odmítnut: ' || r::text);
  PERFORM pg_temp.ok((SELECT count(*) FROM crypto_payment_requests WHERE booking_id = b AND status = 'pending') = 1, 'otevřený požadavek zůstal');
  r := pg_temp.req('booking', 'dgb', 3000, b, 'velin');
  PERFORM pg_temp.ok((r->>'success')::boolean, 'obsluha z Velínu strop nemá: ' || r::text);
  FOR i IN 1..8 LOOP
    g := public.crypto_request_guard('btc', '203.0.113.7', NULL, 'voucher');
    PERFORM pg_temp.ok((g->>'allowed')::boolean, i || '. pokus z jedné IP');
  END LOOP;
  g := public.crypto_request_guard('btc', '203.0.113.7', NULL, 'voucher');
  PERFORM pg_temp.ok(g->>'error' = 'too_many_requests' AND g->>'scope' = 'ip', '9. pokus z jedné IP za hodinu odmítnut: ' || g::text);
  PERFORM pg_temp.ok((public.crypto_request_guard('btc', '203.0.113.8', NULL, 'voucher')->>'allowed')::boolean, 'jiná IP projde');
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM crypto_request_log WHERE ip_hash LIKE '203%'), 'IP se ukládá jen jako otisk');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H2 stropy zakládání';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H2 stropy zakládání: %', SQLERRM; END; END $t$;

ROLLBACK;
