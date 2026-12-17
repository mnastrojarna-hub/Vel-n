-- ===== _tests/sql/crypto_refund_link_expired.sql =====
-- SQL kontroly upozornění „odkaz pro zadání adresy vratky vypršel“ (20261215b1): crypto_claim_expired_refund_links
-- vydá vypršelou vratku jednou, po obnovení odkazu a dalším vypršení znovu; nevydá vratku s adresou, zrušenou,
-- s platným odkazem; volat ji smí jen service_role. Jen proti pracovní kopii DB (viz crypto_prelude.sql).
BEGIN;
\ir crypto_prelude.sql

DO $t$ DECLARE b uuid; u uuid := gen_random_uuid(); f uuid; f_ok uuid; f_addr uuid; f_canc uuid; x jsonb; r jsonb; BEGIN BEGIN
  b := pg_temp.mk_booking();
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO profiles (id, full_name, email) VALUES (u, 'Jan Zákazník', 'jan@test.local');
  UPDATE bookings SET user_id = u WHERE id = b;
  PERFORM set_config('session_replication_role', 'origin', true);
  INSERT INTO crypto_refunds (booking_id, asset, amount_czk, rate_czk, amount_crypto, due_at, token_expires_at)
    VALUES (b, 'btc', 3000, 2000000, 0.0015, now() + interval '30 days', now() - interval '1 day') RETURNING id INTO f;
  INSERT INTO crypto_refunds (booking_id, asset, amount_czk, rate_czk, amount_crypto, due_at, token_expires_at)
    VALUES (b, 'btc', 100, 2000000, 0.00005, now() + interval '30 days', now() + interval '5 days') RETURNING id INTO f_ok;
  INSERT INTO crypto_refunds (booking_id, asset, amount_czk, rate_czk, amount_crypto, due_at, token_expires_at, status, address)
    VALUES (b, 'btc', 100, 2000000, 0.00005, now() + interval '30 days', now() - interval '1 day', 'ready', '16L5yRNPTuciSgXGHqYwn9N6NeoKqopAu') RETURNING id INTO f_addr;
  INSERT INTO crypto_refunds (booking_id, asset, amount_czk, rate_czk, amount_crypto, due_at, token_expires_at, status)
    VALUES (b, 'btc', 100, 2000000, 0.00005, now() + interval '30 days', now() - interval '1 day', 'cancelled') RETURNING id INTO f_canc;
  PERFORM pg_temp.as_service();
  x := public.crypto_claim_expired_refund_links();
  PERFORM pg_temp.ok(jsonb_array_length(x->'refunds') = 1, 'vydána právě vypršelá vratka: ' || x::text);
  r := x->'refunds'->0;
  PERFORM pg_temp.ok(r->>'id' = f::text AND r->>'booking_id' = b::text AND r->>'customer_name' = 'Jan Zákazník'
    AND r->>'customer_email' = 'jan@test.local' AND (r->>'amount_czk')::numeric = 3000 AND r->>'asset' = 'btc', 'řádek nese cíl, zákazníka a částku: ' || r::text);
  PERFORM pg_temp.ok(jsonb_array_length(public.crypto_claim_expired_refund_links()->'refunds') = 0, 'podruhé už nic');
  -- obsluha pošle nový odkaz → nic; po dalším vypršení (posun času) znovu
  PERFORM pg_temp.as_admin();
  PERFORM pg_temp.ok((public.admin_crypto_refund_renew_token(f)->>'success')::boolean, 'odkaz obnoven');
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.ok(jsonb_array_length(public.crypto_claim_expired_refund_links()->'refunds') = 0, 'platný obnovený odkaz se nehlásí');
  UPDATE crypto_refunds SET link_expired_notified_at = now() - interval '62 days', token_expires_at = now() - interval '1 hour' WHERE id = f;
  x := public.crypto_claim_expired_refund_links();
  PERFORM pg_temp.ok(jsonb_array_length(x->'refunds') = 1 AND x->'refunds'->0->>'id' = f::text, 'druhé vypršení se hlásí znovu: ' || x::text);
  PERFORM pg_temp.ok(jsonb_array_length(public.crypto_claim_expired_refund_links()->'refunds') = 0, 'a zase jen jednou');
  PERFORM pg_temp.ok((SELECT count(*) FROM crypto_refunds WHERE id IN (f_ok, f_addr, f_canc) AND link_expired_notified_at IS NOT NULL) = 0, 'ostatní vratky nedotčeny');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS LNK1 vypršelý odkaz: jednou za každé vypršení, jen čekající vratky bez adresy';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL LNK1 vypršelý odkaz: %', SQLERRM; END; END $t$;

DO $t$ BEGIN BEGIN
  PERFORM pg_temp.ok(NOT has_function_privilege('anon', 'public.crypto_claim_expired_refund_links()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.crypto_claim_expired_refund_links()', 'EXECUTE')
    AND has_function_privilege('service_role', 'public.crypto_claim_expired_refund_links()', 'EXECUTE'), 'jen service_role');
  RAISE EXCEPTION USING ERRCODE = 'ZZ001';
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RAISE NOTICE 'PASS LNK2 funkci smí volat jen service_role';
  WHEN OTHERS THEN RAISE NOTICE 'FAIL LNK2 oprávnění: %', SQLERRM; END; END $t$;

ROLLBACK;
