-- ===== _tests/sql/crypto_prelude.sql =====
-- Společný základ SQL kontrol krypta (vkládají ho crypto_hardening_*.sql přes \ir). Spouští se JEN proti pracovní
-- kopii databáze, nikdy proti ostré:  psql -d <kopie> -v ON_ERROR_STOP=1 -f crypto_hardening_1.sql
-- Každý soubor běží v jedné transakci, která se na konci vrací (ROLLBACK); každá kontrola má vlastní podtransakci
-- a vypíše řádek „PASS <id>“ / „FAIL <id>: důvod“.
SET client_min_messages = notice;
CREATE TEMP TABLE http_log (id serial, url text, body jsonb) ON COMMIT DROP;
-- e-maily a volání edge ze SQL se jen zapisují (pg_net se v testu nevolá)
CREATE OR REPLACE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}'::jsonb, params jsonb DEFAULT '{}'::jsonb,
  headers jsonb DEFAULT '{}'::jsonb, timeout_milliseconds integer DEFAULT 5000)
RETURNS bigint LANGUAGE plpgsql AS $$ BEGIN INSERT INTO http_log (url, body) VALUES (url, body); RETURN 1; END $$;
INSERT INTO app_settings (key, value) VALUES ('supabase_url', '"http://test.local"'), ('service_role_key', '"svc"'),
  ('company_info', '{"email":"majitel@test.local"}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

CREATE FUNCTION pg_temp.ok(p boolean, p_msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF p IS NOT TRUE THEN RAISE EXCEPTION 'čekáno: %', p_msg; END IF; END $$;
CREATE FUNCTION pg_temp.as_service() RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;
-- přihlášený admin (p_super = superadmin); vrací jeho id
CREATE FUNCTION pg_temp.as_admin(p_super boolean DEFAULT true) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid := CASE WHEN p_super THEN '00000000-0000-4000-8000-0000000000a1' ELSE '00000000-0000-4000-8000-0000000000a2' END;
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO admin_users (id, role, name, email, active) VALUES (v, CASE WHEN p_super THEN 'superadmin' ELSE 'viewer' END::admin_role,
    'Test', CASE WHEN p_super THEN 'super@test.local' ELSE 'admin@test.local' END, true) ON CONFLICT (id) DO NOTHING;
  PERFORM set_config('session_replication_role', 'origin', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', v)::text, true);
  RETURN v;
END $$;
-- rezervace bez vazeb (triggery a cizí klíče se při vkládání vypínají)
CREATE FUNCTION pg_temp.mk_booking(p_source text DEFAULT 'web', p_start timestamptz DEFAULT now() + interval '10 days',
  p_price numeric DEFAULT 3000, p_created timestamptz DEFAULT now()) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid := gen_random_uuid();
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO bookings (id, start_date, end_date, status, payment_status, booking_source, total_price, created_at)
  VALUES (v, p_start, p_start + interval '2 days', 'pending', 'unpaid', p_source, p_price, p_created);
  PERFORM set_config('session_replication_role', 'origin', true);
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.set_booking(p_id uuid, p_patch jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  UPDATE bookings b SET status = COALESCE((p_patch->>'status')::booking_status, b.status),
    payment_status = COALESCE((p_patch->>'payment_status')::payment_status, b.payment_status),
    start_date = COALESCE((p_patch->>'start_date')::timestamptz, b.start_date),
    end_date = COALESCE((p_patch->>'start_date')::timestamptz + interval '2 days', b.end_date) WHERE id = p_id;
  PERFORM set_config('session_replication_role', 'origin', true);
END $$;
-- ruční dobropis k rezervaci
CREATE FUNCTION pg_temp.mk_credit_note(p_booking uuid, p_total numeric) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid := gen_random_uuid();
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO invoices (id, number, type, booking_id, issue_date, due_date, subtotal, tax_amount, total, status)
  VALUES (v, 'DB-T-' || left(v::text, 8), 'credit_note', p_booking, current_date, current_date, -p_total, 0, -p_total, 'issued');
  PERFORM set_config('session_replication_role', 'origin', true);
  RETURN v;
END $$;
-- mince: zapnutá peněženka + čerstvý kurz. p_addr NULL = adresy z klíče (zásoba p_pool)
CREATE FUNCTION pg_temp.coin(p_asset text, p_rate numeric, p_addr text DEFAULT NULL, p_pool text[] DEFAULT NULL, p_min_conf integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE i integer;
BEGIN
  UPDATE crypto_wallets SET mode = CASE WHEN p_addr IS NULL THEN 'xpub' ELSE 'static' END, address = p_addr,
         xpub = CASE WHEN p_addr IS NULL THEN 'xpub-test' END, verified_at = now(), enabled = true, min_confirmations = p_min_conf
   WHERE asset = p_asset;
  INSERT INTO crypto_rates (asset, czk, sources, fetched_at) VALUES (p_asset, p_rate, jsonb_build_object('coingecko', p_rate, 'coinpaprika', p_rate), now())
  ON CONFLICT (asset) DO UPDATE SET czk = EXCLUDED.czk, sources = EXCLUDED.sources, fetched_at = now();
  FOR i IN 1..COALESCE(array_length(p_pool, 1), 0) LOOP
    INSERT INTO crypto_addresses (asset, idx, address) VALUES (p_asset, i - 1, p_pool[i]) ON CONFLICT DO NOTHING;
  END LOOP;
END $$;
-- krypto požadavek (jako server); vrací celou odpověď
CREATE FUNCTION pg_temp.req(p_kind text, p_asset text, p_czk numeric, p_booking uuid, p_source text DEFAULT 'web') RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.create_crypto_payment_request(p_kind, p_asset, p_czk, p_booking, NULL, NULL, NULL, NULL, NULL, 'cs', p_source, NULL) $$;
-- příchozí převod (jako crypto-sync)
CREATE FUNCTION pg_temp.tx(p_asset text, p_txid text, p_addr text, p_amount numeric, p_conf integer, p_time timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.crypto_record_transfer(p_asset, p_txid, 0, p_addr, NULL, p_amount, CASE WHEN p_conf > 0 THEN 100 END, p_time, p_conf) $$;
CREATE FUNCTION pg_temp.st(p_id uuid) RETURNS crypto_payment_requests LANGUAGE sql AS $$ SELECT * FROM crypto_payment_requests WHERE id = p_id $$;
