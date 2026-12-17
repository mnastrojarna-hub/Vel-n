-- Testy předplatného — společné fixtures (spouští test_run.sh v JEDNÉ transakci zakončené ROLLBACK).
-- Lokální PG16 se živým schématem + krypto migracemi + návrhy p01–p15. Nic nezůstane v DB.
\set QUIET on
SET client_min_messages = warning;
CREATE TEMP TABLE tr (id serial, name text, ok boolean, detail text);
CREATE TEMP TABLE http_calls (url text, body jsonb);
GRANT ALL ON pg_temp.tr, pg_temp.http_calls TO PUBLIC;
GRANT USAGE ON SEQUENCE pg_temp.tr_id_seq TO PUBLIC;
-- počítání volání edge (stub net.http_post se po ROLLBACK vrátí)
CREATE OR REPLACE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}'::jsonb, params jsonb DEFAULT '{}'::jsonb,
  headers jsonb DEFAULT '{}'::jsonb, timeout_milliseconds integer DEFAULT 5000)
RETURNS bigint LANGUAGE sql AS $$ INSERT INTO pg_temp.http_calls VALUES (url, body); SELECT 1::bigint $$;

CREATE FUNCTION pg_temp.ok(p_name text, p_ok boolean, p_detail text DEFAULT NULL) RETURNS void LANGUAGE sql AS
$$ INSERT INTO pg_temp.tr (name, ok, detail) VALUES (p_name, COALESCE(p_ok, false), p_detail) $$;
-- přihlášení: role v JWT (auth.uid/auth.role/is_admin čtou claims); NULL = bez JWT (server, cron)
-- + skutečná role DB (SET LOCAL ROLE) → platí granty, RLS i _rpc_caller_is_staff jako u PostgREST
CREATE FUNCTION pg_temp.as_(p_uid uuid, p_role text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('role', 'none', true);
  SELECT set_config('request.jwt.claims', CASE WHEN p_role IS NULL THEN '' ELSE
    json_build_object('sub', p_uid, 'role', p_role)::text END, true);
  SELECT set_config('role', COALESCE(p_role, 'none'), true) $$;
CREATE FUNCTION pg_temp.mkb(p_user uuid, p_moto uuid, p_s date, p_e date, p_status text DEFAULT 'pending',
  p_pay text DEFAULT 'unpaid', p_total numeric DEFAULT 1000, p_extra jsonb DEFAULT '{}'::jsonb) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid;
BEGIN
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO bookings (user_id, moto_id, start_date, end_date, status, payment_status, total_price, booking_source, pickup_time,
                        pickup_method, pickup_address, pickup_lat, pickup_lng, delivery_fee, extras_price)
  VALUES (p_user, p_moto, p_s, p_e, p_status::booking_status, p_pay::payment_status, p_total, COALESCE(p_extra->>'source', 'app'),
          COALESCE((p_extra->>'pickup_time')::time, '09:00'), COALESCE(p_extra->>'pickup_method', 'store'), p_extra->>'pickup_address',
          (p_extra->>'lat')::float8, (p_extra->>'lng')::float8, COALESCE((p_extra->>'delivery_fee')::numeric, 0), 0)
  RETURNING id INTO v;
  RETURN v;
END $$;

INSERT INTO app_settings (key, value) VALUES ('supabase_url', '"https://x.example"'), ('service_role_key', '"k"')
ON CONFLICT (key) DO NOTHING;
INSERT INTO branches (id, name, address, city, type, gps_lat, gps_lng, active, is_open) VALUES
  ('b0000000-0000-0000-0000-000000000001', 'T Samo', 'A 1', 'Jihlava', 'samoobslužná', 49.3961, 15.5912, true, true),
  ('b0000000-0000-0000-0000-000000000002', 'T Obsl', 'A 2', 'Mezná', 'obslužná', 49.3464, 15.2119, true, true);
INSERT INTO motorcycles (id, model, category, branch_id, status, mileage, license_required, license_groups, price_weekday, price_weekend, spz) VALUES
  ('d0000000-0000-0000-0000-000000000001', 'T Moto 1', 'naked', 'b0000000-0000-0000-0000-000000000001', 'active', 1000, 'A2', '{A2}', 1000, 1000, '1T1'),
  ('d0000000-0000-0000-0000-000000000002', 'T Moto 2', 'naked', 'b0000000-0000-0000-0000-000000000001', 'active', 1000, 'A2', '{A2}', 1500, 1500, '1T2'),
  ('d0000000-0000-0000-0000-000000000003', 'T Moto 3', 'touring', 'b0000000-0000-0000-0000-000000000002', 'active', 1000, 'A', '{A}', 2000, 2000, '1T3'),
  ('d0000000-0000-0000-0000-000000000004', 'T Moto 4', 'naked', 'b0000000-0000-0000-0000-000000000001', 'active', 1000, 'A2', '{A2}', 1200, 1200, '1T4');
UPDATE motorcycles SET price_mon = price_weekday, price_tue = price_weekday, price_wed = price_weekday, price_thu = price_weekday,
  price_fri = price_weekday, price_sat = price_weekend, price_sun = price_weekend WHERE id::text LIKE 'd0000000-%';
INSERT INTO auth.users (id) SELECT u::uuid FROM unnest(ARRAY['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333','44444444-4444-4444-4444-444444444444','55555555-5555-5555-5555-555555555555',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','66666666-6666-6666-6666-666666666666']) u;
INSERT INTO profiles (id, full_name, email, date_of_birth, license_group) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Test Jedna', 't1@example.invalid', '1990-01-01', '{A}'),
  ('22222222-2222-2222-2222-222222222222', 'Test Dva', 't2@example.invalid', '1990-01-01', '{A}'),
  ('33333333-3333-3333-3333-333333333333', 'Test Mlady', 't3@example.invalid', (current_date - interval '17 years')::date, '{A}'),
  ('44444444-4444-4444-4444-444444444444', 'Test Bez', 't4@example.invalid', NULL, '{A}'),
  ('55555555-5555-5555-5555-555555555555', 'Test Mesic', 't5@example.invalid', '1985-05-05', '{A}'),
  ('66666666-6666-6666-6666-666666666666', 'Test Sest', 't6@example.invalid', '1985-05-05', '{A}'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Admin', 'a@example.invalid', '1980-01-01', '{A}')
ON CONFLICT (id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth, license_group = EXCLUDED.license_group, email = EXCLUDED.email;
INSERT INTO admin_users (id, name, email, active) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Admin', 'a@example.invalid', true);
UPDATE feature_flags SET enabled = true WHERE key = 'subscription_web';
-- Kolo 2 (P13, R1, R2): nový zákazník (číslo → uuid c0…NN) a běžící předplatné s daty posunutými podle potřeby testu.
-- p_start = první den období (výchozí před 100 dny), p_len_days = délka období ve dnech (NULL = 12 měsíců).
CREATE FUNCTION pg_temp.mku(p_n int) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid := ('c0000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
BEGIN
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO auth.users (id) VALUES (v) ON CONFLICT DO NOTHING;
  INSERT INTO profiles (id, full_name, email, date_of_birth, license_group)
  VALUES (v, 'Test R' || p_n, 'r' || p_n || '@example.invalid', '1988-08-08', '{A}')
  ON CONFLICT (id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth, license_group = EXCLUDED.license_group, email = EXCLUDED.email;
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.mksub(p_user uuid, p_plan text DEFAULT 'start', p_billing text DEFAULT 'annual', p_channel text DEFAULT 'bank',
  p_start date DEFAULT NULL, p_stripe text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v jsonb; v_id uuid; v_s date := COALESCE(p_start, public._sub_today() - 100); v_e date;
BEGIN
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending(p_user, p_plan, p_billing, p_channel, 'web', 'cs', '{"early_start": true}');
  IF NOT COALESCE((v->>'success')::boolean, false) THEN RAISE EXCEPTION 'mksub: %', v; END IF;
  v_id := (v->>'subscription_id')::uuid;
  v := public.subscription_activate(v_id, p_channel, (v->>'first_amount')::numeric, CASE WHEN p_channel = 'card' THEN 'in_first_' || v_id END,
         NULL, p_stripe, now());
  IF NOT COALESCE((v->>'success')::boolean, false) THEN RAISE EXCEPTION 'mksub activate: %', v; END IF;
  PERFORM pg_temp.as_(NULL, NULL);
  v_e := (v_s + interval '12 months')::date - 1;
  UPDATE subscriptions SET starts_at = v_s, ends_at = v_e, usable_from = v_s, valid_from = v_s, contract_at = v_s::timestamptz,
         paid_until = CASE WHEN billing = 'annual' THEN v_e ELSE (v_s + interval '1 month')::date - 1 END WHERE id = v_id;
  RETURN v_id;
END $$;
-- vlastní motorka testu (samoobslužná pobočka, 1000 Kč/den; p_staffed = obslužná pobočka), uuid e0…NN
CREATE FUNCTION pg_temp.mkm(p_n int, p_price numeric DEFAULT 1000, p_staffed boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid := ('e0000000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
BEGIN
  PERFORM pg_temp.as_(NULL, NULL);
  INSERT INTO motorcycles (id, model, category, branch_id, status, mileage, license_required, license_groups, price_weekday, price_weekend, spz,
    price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun)
  VALUES (v, 'T R' || p_n, 'naked', CASE WHEN p_staffed THEN 'b0000000-0000-0000-0000-000000000002' ELSE 'b0000000-0000-0000-0000-000000000001' END::uuid,
    'active', 1000, 'A2', '{A2}', p_price, p_price, 'R' || p_n, p_price, p_price, p_price, p_price, p_price, p_price, p_price)
  ON CONFLICT (id) DO NOTHING;
  RETURN v;
END $$;
-- zaplacená běžná rezervace (reserved) — pro storno / zkrácení
CREATE FUNCTION pg_temp.mkpaid(p_user uuid, p_moto uuid, p_s date, p_e date, p_total numeric DEFAULT 3000) RETURNS uuid LANGUAGE sql AS $$
  SELECT pg_temp.mkb(p_user, p_moto, p_s, p_e, 'reserved', 'paid', p_total)
$$;

\set u1 '11111111-1111-1111-1111-111111111111'
\set u2 '22222222-2222-2222-2222-222222222222'
\set u5 '55555555-5555-5555-5555-555555555555'
\set a1 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
\set m1 'd0000000-0000-0000-0000-000000000001'
\set m2 'd0000000-0000-0000-0000-000000000002'
\set m3 'd0000000-0000-0000-0000-000000000003'
\set m4 'd0000000-0000-0000-0000-000000000004'
