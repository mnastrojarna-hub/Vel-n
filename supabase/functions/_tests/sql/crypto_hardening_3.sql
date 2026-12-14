-- ===== _tests/sql/crypto_hardening_3.sql =====
-- SQL kontroly zpevnění krypto plateb (20261214d1, d5–d7): H7 e-mail o změně peněženky + čekací doba, H8 kontrola
-- adres, L19 klíč jen pro superadmina, M11 rozestup adres, M14 / M15 vratky (adresa, „odesláno“, zrušení, platnost
-- odkazu), L21 upozornění na stojící synchronizaci, L22 nepodporovaný typ klíče, vypnuté přepínače = nic se neděje.
-- Jen proti pracovní kopii DB (viz crypto_prelude.sql).
BEGIN;
\ir crypto_prelude.sql

DO $t$ DECLARE x jsonb; n integer; BEGIN BEGIN
  PERFORM pg_temp.as_admin();
  -- první nastavení: e-mail majiteli, žádná čekací doba
  x := public.admin_crypto_wallet_save('btc', 'static', NULL, 'bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'p2wpkh', NULL);
  PERFORM pg_temp.ok((x->>'success')::boolean AND x->>'enable_after' IS NULL, 'první nastavení bez čekací doby: ' || x::text);
  SELECT count(*) INTO n FROM http_log WHERE url LIKE '%/send-email' AND body->>'to' = 'majitel@test.local' AND body->>'subject' LIKE '%nastavena%BTC%';
  PERFORM pg_temp.ok(n = 1, 'e-mail o nastavení peněženky šel na adresu firmy');
  PERFORM pg_temp.ok((SELECT body->>'raw_html' FROM http_log ORDER BY id DESC LIMIT 1) LIKE '%bc1qqypq…%' AND
    (SELECT body->>'raw_html' FROM http_log ORDER BY id DESC LIMIT 1) NOT LIKE '%bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3%', 'adresa v e-mailu jen zkráceně');
  UPDATE crypto_wallets SET verified_at = now() WHERE asset = 'btc';
  x := public.admin_crypto_wallet_enable('btc', true);
  PERFORM pg_temp.ok((x->>'success')::boolean, 'první zapnutí hned: ' || x::text);
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM http_log WHERE body->>'subject' LIKE '%příjem BTC ZAPNUT%'), 'e-mail o zapnutí');
  -- změna adresy: mince se vypne, e-mail „ZMĚNĚNA“, zapnout jde až za 24 h
  x := public.admin_crypto_wallet_save('btc', 'static', NULL, 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx', 'p2wpkh', NULL);
  PERFORM pg_temp.ok((x->>'success')::boolean AND (x->>'key_changed')::boolean AND x->>'enable_after' IS NOT NULL, 'změna hlásí čekací dobu: ' || x::text);
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM http_log WHERE body->>'subject' LIKE '%ZMĚNĚNA%'), 'e-mail o změně');
  UPDATE crypto_wallets SET verified_at = now() WHERE asset = 'btc';
  x := public.admin_crypto_wallet_enable('btc', true);
  PERFORM pg_temp.ok(x->>'error' = 'cooldown' AND NOT (SELECT enabled FROM crypto_wallets WHERE asset = 'btc'), 'změněnou peněženku nejde hned zapnout: ' || x::text);
  UPDATE crypto_wallets SET key_changed_at = now() - interval '25 hours' WHERE asset = 'btc';
  PERFORM pg_temp.ok((public.admin_crypto_wallet_enable('btc', true)->>'success')::boolean, 'po 24 h zapnout jde');
  -- uložení beze změny klíče (jen počet potvrzení) čekací dobu nespouští a e-mail neposílá
  SELECT count(*) INTO n FROM http_log;
  x := public.admin_crypto_wallet_save('btc', 'static', NULL, 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx', 'p2wpkh', 2);
  PERFORM pg_temp.ok((x->>'success')::boolean AND NOT (x->>'key_changed')::boolean AND (SELECT count(*) FROM http_log) = n
    AND (SELECT enabled FROM crypto_wallets WHERE asset = 'btc'), 'beze změny klíče zůstává zapnuto, bez e-mailu: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H7 e-mail o změně peněženky a čekací doba 24 h';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H7 e-mail o změně peněženky a čekací doba 24 h: %', SQLERRM; END; END $t$;

DO $t$ DECLARE x jsonb; BEGIN BEGIN
  -- platné adresy (vypočtené nezávisle) a jejich normalizace
  PERFORM pg_temp.ok(public._crypto_address_norm('btc', 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4') IS NOT NULL, 'BTC bech32 (vzor BIP-173)');
  PERFORM pg_temp.ok(public._crypto_address_norm('btc', 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4') = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', 'velká písmena → malá');
  PERFORM pg_temp.ok(public._crypto_address_norm('btc', 'bc1pqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5z5tpwxqergd3c8g7rusqwk0jyn') IS NOT NULL, 'BTC taproot (bech32m)');
  PERFORM pg_temp.ok(public._crypto_address_norm('btc', '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2') IS NOT NULL
    AND public._crypto_address_norm('btc', '31nM1WuowNDzocNxPPW9NQWJEtwWpjfcLj') IS NOT NULL, 'BTC 1… a 3…');
  PERFORM pg_temp.ok(public._crypto_address_norm('ltc', 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p') IS NOT NULL
    AND public._crypto_address_norm('ltc', 'LKKHMBjCU89fyFNgSRprDoD8Jb25N8uWvd') IS NOT NULL
    AND public._crypto_address_norm('ltc', 'M7zVKQKmtV5Rc7erVGVVC3khZbXxsS5HEX') IS NOT NULL, 'LTC ltc1…, L…, M…');
  PERFORM pg_temp.ok(public._crypto_address_norm('dgb', 'dgb1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc57rkd6l') IS NOT NULL
    AND public._crypto_address_norm('dgb', 'D5ERdEN1gsouFSs7zsq7VYJxyWP6dP28H1') IS NOT NULL
    AND public._crypto_address_norm('dgb', 'SMPL7pCX7q6pEkTyoipdVgHvk9tE5D6XNW') IS NOT NULL, 'DGB dgb1…, D…, S…');
  PERFORM pg_temp.ok(public._crypto_address_norm('usdt_trc20', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t') IS NOT NULL, 'Tron T…');
  PERFORM pg_temp.ok(public._crypto_address_norm('usdt_erc20', '0xdAC17F958D2ee523a2206206994597C13D831ec7') = '0xdac17f958d2ee523a2206206994597c13d831ec7', 'Ethereum → malá písmena');
  -- neplatné: překlep v kontrolním součtu, cizí síť, stará verze „3…“ u LTC / DGB, hex Tron
  PERFORM pg_temp.ok(public._crypto_address_norm('btc', 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5') IS NULL, 'překlep v bech32');
  PERFORM pg_temp.ok(public._crypto_address_norm('btc', '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN3') IS NULL, 'překlep v base58');
  PERFORM pg_temp.ok(public._crypto_address_norm('btc', 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p') IS NULL
    AND public._crypto_address_norm('ltc', 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4') IS NULL, 'adresa jiné sítě');
  PERFORM pg_temp.ok(public._crypto_address_norm('ltc', '31nM1WuowNDzocNxPPW9NQWJEtwWpjfcLj') IS NULL
    AND public._crypto_address_norm('dgb', '31nM1WuowNDzocNxPPW9NQWJEtwWpjfcLj') IS NULL, 'LTC / DGB nepřijme „3…“ (k nerozeznání od Bitcoinu)');
  PERFORM pg_temp.ok(public._crypto_address_norm('usdt_trc20', '0xdAC17F958D2ee523a2206206994597C13D831ec7') IS NULL
    AND public._crypto_address_norm('usdt_erc20', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t') IS NULL
    AND public._crypto_address_norm('usdt_trc20', '41a614f803b6fd780986a42c78ec9c7f77e6ded13c') IS NULL, 'Tron × Ethereum, Tron v hex');
  -- uložení peněženky: neplatná adresa odmítnuta, platná uložena v normalizovaném tvaru
  PERFORM pg_temp.as_admin();
  PERFORM pg_temp.ok(public.admin_crypto_wallet_save('usdt_erc20', 'static', NULL, '0x1234', 'p2wpkh', NULL)->>'error' = 'bad_address', 'krátká adresa');
  PERFORM pg_temp.ok(public.admin_crypto_wallet_save('ltc', 'static', NULL, 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', 'p2wpkh', NULL)->>'error' = 'bad_address', 'adresa Bitcoinu u Litecoinu');
  x := public.admin_crypto_wallet_save('usdt_erc20', 'static', NULL, ' 0xdAC17F958D2ee523a2206206994597C13D831ec7 ', 'p2wpkh', NULL);
  PERFORM pg_temp.ok((x->>'success')::boolean AND (SELECT address FROM crypto_wallets WHERE asset = 'usdt_erc20') = '0xdac17f958d2ee523a2206206994597c13d831ec7',
    'adresa Etherea se uloží malými písmeny: ' || x::text);
  -- L22: klíč typu ypub (adresy „3…“) systém neumí odvodit → srozumitelná chyba; poškozený klíč také
  PERFORM pg_temp.ok(public.admin_crypto_wallet_save('btc', 'xpub', 'ypub6QqdH2c5z7967BioGSfAWFHM1EHzHPBZK7wrND3ZpEWFtzmCqvsD1bgpaE6pSAPkiSKhkuWPCJV6mZTSNMd2tK8xYTcJ48585pZecmSUzWp', NULL, 'p2wpkh', NULL)->>'error'
    = 'xpub_type_unsupported', 'ypub odmítnut');
  PERFORM pg_temp.ok(public.admin_crypto_wallet_save('btc', 'xpub', 'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet9', NULL, 'p2wpkh', NULL)->>'error'
    = 'bad_xpub', 'klíč s překlepem odmítnut');
  x := public.admin_crypto_wallet_save('btc', 'xpub', 'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8', NULL, 'p2wpkh', NULL);
  PERFORM pg_temp.ok((x->>'success')::boolean, 'platný veřejný klíč (vzor BIP-32) přijat: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS H8 kontrola a normalizace adres (+ L22 typ klíče)';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL H8 kontrola a normalizace adres (+ L22 typ klíče): %', SQLERRM; END; END $t$;

DO $t$ DECLARE x jsonb; b uuid; r jsonb; i integer; BEGIN BEGIN
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx',
    'bc1qq5rqwzqfpg9scrgwpugpzysnzs23v9cc93ed3x']);
  UPDATE crypto_wallets SET xpub = 'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8' WHERE asset = 'btc';
  -- běžný admin: klíč jen zkráceně; tabulku přímo nečte
  PERFORM pg_temp.as_admin(false);
  x := public.admin_crypto_wallets();
  PERFORM pg_temp.ok((SELECT e->>'xpub' FROM jsonb_array_elements(x) e WHERE e->>'asset' = 'btc') = 'xpub661M…GMcet8', 'běžný admin vidí klíč jen zkráceně: ' || x::text);
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'crypto_wallets' AND cmd = 'SELECT' AND qual LIKE '%is_superadmin%')
    AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'crypto_wallets' AND qual LIKE '%is_admin()%'), 'tabulku peněženek čte jen superadmin');
  PERFORM pg_temp.as_admin(true);
  x := public.admin_crypto_wallets();
  PERFORM pg_temp.ok((SELECT length(e->>'xpub') FROM jsonb_array_elements(x) e WHERE e->>'asset' = 'btc') = 111, 'superadmin vidí celý klíč');
  -- M11: vydány adresy 0, 1, 2; zaplacená jen 0 → rozestup 2
  PERFORM pg_temp.as_service();
  FOR i IN 1..3 LOOP
    b := pg_temp.mk_booking();
    r := pg_temp.req('booking', 'btc', 3000, b);
    IF i = 1 THEN PERFORM pg_temp.tx('btc', 'ab11', r->>'address', (r->>'amount_crypto')::numeric, 1); END IF;
  END LOOP;
  PERFORM pg_temp.as_admin();
  x := (SELECT e FROM jsonb_array_elements(public.admin_crypto_overview()->'assets') e WHERE e->>'asset' = 'btc');
  PERFORM pg_temp.ok((x->>'max_issued_idx')::integer = 2 AND (x->>'max_funded_idx')::integer = 0 AND (x->>'gap')::integer = 2
    AND NOT (x->>'gap_warning')::boolean, 'přehled ukazuje rozestup adres: ' || x::text);
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS L19 + M11 klíč jen pro superadmina, rozestup adres v přehledu';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL L19 + M11 klíč jen pro superadmina, rozestup adres v přehledu: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; cn uuid; r jsonb; f jsonb; x jsonb; n integer; tok uuid; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3']);
  b := pg_temp.mk_booking('web', now() + interval '10 days', 4000);
  r := pg_temp.req('booking', 'btc', 4000, b);
  PERFORM pg_temp.tx('btc', 'e401', r->>'address', 0.002, 1);
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'paid', NULL, NULL, '{}'::jsonb);
  PERFORM pg_temp.set_booking(b, '{"status":"cancelled","payment_status":"refund_pending"}');
  cn := pg_temp.mk_credit_note(b, 4000);
  f := public.crypto_refund_open(b, NULL, cn, 4000);
  tok := (f->>'address_token')::uuid;
  -- zákazník: špatná síť / překlep / naše vlastní adresa odmítnuty
  PERFORM pg_temp.ok(public.crypto_refund_set_address(tok, 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p')->>'error' = 'bad_address', 'adresa jiné sítě');
  PERFORM pg_temp.ok(public.crypto_refund_set_address(tok, r->>'address')->>'error' = 'own_address', 'naše příjmová adresa');
  SELECT count(*) INTO n FROM http_log;
  x := public.crypto_refund_set_address(tok, '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu');
  PERFORM pg_temp.ok((x->>'success')::boolean AND NOT (x->>'changed')::boolean AND (x->>'mail_queued')::boolean, 'první adresa: ' || x::text);
  x := public.crypto_refund_set_address(tok, '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2');
  PERFORM pg_temp.ok((x->>'changed')::boolean AND (SELECT count(*) FROM http_log WHERE url LIKE '%/crypto-sync' AND body->>'action' = 'refund_addr_notice') = 2,
    'každé nastavení / změna adresy pošle zákazníkovi upozornění: ' || x::text);
  -- obsluha: „odesláno“ musí nést adresu, na kterou posílala; zákazník ji mezitím změnil → odmítnout
  PERFORM pg_temp.as_admin();
  PERFORM pg_temp.ok(public.admin_crypto_refund_sent((f->>'id')::uuid, repeat('cd', 32), NULL, NULL)->>'error' = 'address_required', 'bez adresy ne');
  x := public.admin_crypto_refund_sent((f->>'id')::uuid, repeat('cd', 32), NULL, '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu');
  PERFORM pg_temp.ok(x->>'error' = 'address_changed' AND x->>'address' = '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2', 'adresa se mezitím změnila: ' || x::text);
  PERFORM pg_temp.ok(public.admin_crypto_refund_sent((f->>'id')::uuid, 'neni-to-txid-neni-to-txid-123', NULL, '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2')->>'error' = 'bad_txid', 'ID transakce musí být 64 hex');
  PERFORM pg_temp.ok(public.admin_crypto_refund_sent((f->>'id')::uuid, 'e401', NULL, '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2')->>'error' = 'bad_txid', 'krátké ID');
  x := public.admin_crypto_refund_sent((f->>'id')::uuid, upper(repeat('cd', 32)), 'odesláno z Trezoru', '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2');
  PERFORM pg_temp.ok((x->>'success')::boolean AND x->>'payment_status' = 'refunded' AND x->>'txid' = repeat('cd', 32) AND (x->>'mail_queued')::boolean,
    'odesláno: rezervace „vráceno“, e-mail zákazníkovi ve frontě: ' || x::text);
  PERFORM pg_temp.ok(public.admin_crypto_refund_set_address((f->>'id')::uuid, '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu')->>'error' = 'wrong_status', 'po odeslání adresu měnit nejde');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS M15 adresa vratky a „odesláno“ s kontrolou adresy';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL M15 adresa vratky a „odesláno“ s kontrolou adresy: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; r2 jsonb; x jsonb; f1 uuid; f2 uuid; l jsonb; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('btc', 2000000, NULL, ARRAY['bc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fcj4z3', 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx']);
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.tx('btc', 'e501', r->>'address', (r->>'amount_crypto')::numeric, 1);
  PERFORM public.crypto_finish_request((r->>'id')::uuid, 'review', 'duplicate', NULL, '{}'::jsonb);
  PERFORM pg_temp.as_admin();
  -- vratka z fronty: e-mail s odkazem jde ze serveru (ne z prohlížeče)
  x := public.admin_crypto_resolve_request((r->>'id')::uuid, 'refund', NULL);
  f1 := (x->>'refund_id')::uuid;
  PERFORM pg_temp.ok((x->>'mail_queued')::boolean AND EXISTS (SELECT 1 FROM http_log WHERE url LIKE '%/crypto-sync'
    AND body->>'action' = 'refund_mail' AND body->>'refund_id' = f1::text), 'žádost o adresu zařazena k odeslání: ' || x::text);
  PERFORM pg_temp.ok(public.admin_crypto_resolve_request((r->>'id')::uuid, 'refund', NULL)->>'error' IN ('refund_exists', 'not_allowed'), 'druhá vratka téže platby ne');
  -- zrušení vratky (omyl) → platbu jde zase přijmout
  x := public.admin_crypto_refund_cancel(f1, 'omyl');
  PERFORM pg_temp.ok((x->>'success')::boolean AND (SELECT status FROM crypto_refunds WHERE id = f1) = 'cancelled', 'vratka zrušena: ' || x::text);
  PERFORM pg_temp.ok(public.admin_crypto_refund_cancel(f1, NULL)->>'error' = 'wrong_status', 'zrušit dvakrát nejde');
  x := public.admin_crypto_resolve_request((r->>'id')::uuid, 'accept', NULL);
  PERFORM pg_temp.ok((x->>'success')::boolean AND (x->>'ready')::boolean, 'po zrušení vratky jde platbu přijmout: ' || x::text);
  -- platnost odkazu: po vypršení zákazník adresu nezadá, obsluha odkaz obnoví
  PERFORM public.admin_crypto_resolve_request((r->>'id')::uuid, 'to_review', NULL);
  f2 := (public.admin_crypto_resolve_request((r->>'id')::uuid, 'refund', NULL)->>'refund_id')::uuid;
  PERFORM pg_temp.ok((SELECT token_expires_at FROM crypto_refunds WHERE id = f2) BETWEEN now() + interval '59 days' AND now() + interval '61 days', 'odkaz platí 60 dnů');
  UPDATE crypto_refunds SET token_expires_at = now() - interval '1 day' WHERE id = f2;
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.ok(public.crypto_refund_set_address((SELECT address_token FROM crypto_refunds WHERE id = f2), '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu')->>'error'
    = 'token_expired', 'prošlý odkaz adresu nepřijme');
  PERFORM pg_temp.as_admin();
  l := public.admin_open_refunds();
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM jsonb_array_elements(l) e WHERE e->>'refund_id' = f2::text AND (e->>'token_expired')::boolean), 'seznam ukazuje prošlý odkaz');
  x := public.admin_crypto_refund_renew_token(f2);
  PERFORM pg_temp.ok((x->>'success')::boolean AND (x->>'mail_queued')::boolean, 'obnovení odkazu + nový e-mail: ' || x::text);
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.ok((public.crypto_refund_set_address((SELECT address_token FROM crypto_refunds WHERE id = f2), '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu')->>'success')::boolean, 'po obnovení adresu zadat jde');
  -- jedno ID odeslané transakce nejde použít u dvou vratek; ID příchozí platby také ne
  PERFORM pg_temp.as_admin();
  INSERT INTO crypto_refunds (booking_id, request_id, asset, amount_czk, rate_czk, amount_crypto, due_at, status, sent_txid, address)
  VALUES (b, NULL, 'btc', 10, 2000000, 0.000005, now(), 'sent', repeat('ef', 32), '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2');
  PERFORM pg_temp.ok(public.admin_crypto_refund_sent(f2, repeat('ef', 32), NULL, '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu')->>'error' = 'txid_used', 'ID transakce už použité');
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.tx('btc', repeat('12', 32), 'bc1qqvzq2ps8pqys5zcvp58q7yq3zgf3g9gkx8ktzx', 0.0001, 1);
  PERFORM pg_temp.as_admin();
  PERFORM pg_temp.ok(public.admin_crypto_refund_sent(f2, repeat('12', 32), NULL, '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu')->>'error' = 'txid_is_incoming', 'ID příchozí platby');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS M14 vratka z fronty, zrušení, platnost odkazu, jedinečné ID transakce';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL M14 vratka z fronty, zrušení, platnost odkazu, jedinečné ID transakce: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; n integer; BEGIN BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.coin('ltc', 2000, 'ltc1qqypqxpq9qcrsszg2pvxq6rs0zqg3yyc5dyg36p');
  b := pg_temp.mk_booking();
  r := pg_temp.req('booking', 'ltc', 3000, b);
  UPDATE crypto_payment_requests SET created_at = now() - interval '20 minutes' WHERE id = (r->>'id')::uuid;
  UPDATE crypto_sync_state SET last_ok_at = now() - interval '40 minutes', alerts = '{}'::jsonb WHERE id = 1;
  PERFORM public.crypto_sync_tick();
  PERFORM public.crypto_sync_tick();
  SELECT count(*) INTO n FROM http_log WHERE url LIKE '%/send-email' AND body->>'subject' LIKE '%synchronizace plateb neběží%';
  PERFORM pg_temp.ok(n = 1, 'upozornění na stojící synchronizaci odešlo právě jednou (za 24 h): ' || n);
  PERFORM pg_temp.ok((SELECT count(*) FROM http_log WHERE url LIKE '%/crypto-sync' AND body->>'action' = 'sync') = 2, 'synchronizace se dál spouští');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS L21 upozornění na stojící synchronizaci';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL L21 upozornění na stojící synchronizaci: %', SQLERRM; END; END $t$;

DO $t$ DECLARE b uuid; r jsonb; n integer; BEGIN BEGIN
  -- všechny mince vypnuté (výchozí stav po nasazení): požadavek nejde založit, cron nic nevolá, nic se neruší jinak
  PERFORM pg_temp.as_service();
  UPDATE crypto_wallets SET enabled = false;
  INSERT INTO crypto_rates (asset, czk, sources) VALUES ('btc', 2000000, '{}') ON CONFLICT (asset) DO UPDATE SET fetched_at = now();
  b := pg_temp.mk_booking('web', now() + interval '10 days', 3000, now() - interval '5 hours');
  r := pg_temp.req('booking', 'btc', 3000, b);
  PERFORM pg_temp.ok(r->>'error' = 'asset_disabled', 'vypnutá mince: ' || r::text);
  SELECT count(*) INTO n FROM http_log;
  PERFORM public.crypto_sync_tick();
  PERFORM pg_temp.ok((SELECT count(*) FROM http_log) = n, 'cron s vypnutými mincemi a bez požadavků nic nevolá');
  PERFORM public.auto_cancel_expired_pending();
  PERFORM pg_temp.ok((SELECT status::text FROM bookings WHERE id = b) = 'cancelled', 'nezaplacená webová rezervace se po 4 h ruší jako dnes');
  PERFORM pg_temp.ok(jsonb_array_length(public.crypto_claim_notifications()->'requests') = 0, 'žádná upozornění');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS OFF vypnuté přepínače = chování jako dnes';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL OFF vypnuté přepínače = chování jako dnes: %', SQLERRM; END; END $t$;

ROLLBACK;
