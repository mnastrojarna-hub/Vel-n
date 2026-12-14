-- =============================================================================
-- KRYPTO d1 (zpevnění 1/4): sloupce, kontroly adres, provozní e-mail, kurzy, párování převodů
--
-- Opravy z protikontroly (2026-12-14) nad a–c; soubory a–c se NEMĚNÍ, funkce se tady nahrazují celým tělem.
--   H1  nahrazená / zahozená nepotvrzená transakce: last_seen_at, stav 'dropped', součty jen z potvrzených
--   H3  příznaky pro e-mail obsluze (požadavek poprvé k rozhodnutí, nespárovaný převod)
--   H4  kurz: dva zdroje > 5 % od sebe se neuloží, jeden zdroj jen ±10 % od kurzu mladšího 1 h, pásmo stablecoinů
--   H8  přísná kontrola adresy podle mince (base58check, bech32, 0x) + normalizace
--   M12 pozdní platba (poprvé viděná > 1 h po lhůtě) jen při dnešním kurzu a nezačaté rezervaci
--   M13 hlídka „ne starší než požadavek“ i bez času bloku;  L16 adresa s převodem se nikdy nepřidělí znovu
--   L20 zámek běhu 300 s;  L21 upozornění, když synchronizace neběží;  L22 držení termínu 6 h až od 50 % částky
-- Potřebuje a, b1–b4, c. Idempotentní, NEmaže data. STATE 1, 2, 3, 4 (trigger), 6.
-- =============================================================================

ALTER TABLE public.crypto_transactions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.crypto_transactions ADD COLUMN IF NOT EXISTS credit_amount numeric(30,8);      -- párování jinou mincí: připsáno v minci požadavku
ALTER TABLE public.crypto_transactions ADD COLUMN IF NOT EXISTS ops_notified_at timestamptz;
ALTER TABLE public.crypto_transactions DROP CONSTRAINT IF EXISTS crypto_transactions_status_check;
ALTER TABLE public.crypto_transactions ADD CONSTRAINT crypto_transactions_status_check
  CHECK (status IN ('new','matched','unmatched','ignored','dropped'));
ALTER TABLE public.crypto_payment_requests ADD COLUMN IF NOT EXISTS pending_crypto numeric(30,8) NOT NULL DEFAULT 0;  -- viděno, zatím nepotvrzeno
ALTER TABLE public.crypto_payment_requests ADD COLUMN IF NOT EXISTS review_at timestamptz;
ALTER TABLE public.crypto_payment_requests ADD COLUMN IF NOT EXISTS review_notified_at timestamptz;
ALTER TABLE public.crypto_payment_requests ADD COLUMN IF NOT EXISTS hold_extended_at timestamptz;
ALTER TABLE public.crypto_wallets ADD COLUMN IF NOT EXISTS key_changed_at timestamptz;             -- změna DŘÍVE nastaveného klíče / adresy
ALTER TABLE public.crypto_sync_state ADD COLUMN IF NOT EXISTS alerts jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.crypto_refunds ADD COLUMN IF NOT EXISTS uncovered_czk numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.crypto_refunds ADD COLUMN IF NOT EXISTS token_expires_at timestamptz;
-- jeden dobropis může krýt víc krypto plateb (každá svým kurzem) → jedinečnost dobropis + platba
ALTER TABLE public.crypto_refunds DROP CONSTRAINT IF EXISTS crypto_refunds_credit_note_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_crypto_refunds_cn_request ON public.crypto_refunds (credit_note_id, request_id) WHERE credit_note_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crypto_refunds_cn ON public.crypto_refunds (credit_note_id) WHERE credit_note_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_crypto_refunds_sent_txid ON public.crypto_refunds (asset, lower(sent_txid)) WHERE sent_txid IS NOT NULL;
-- M13: jedinečná částka napříč mincemi se stejnou pevnou adresou (USDT / USDC na jedné adrese 0x…)
CREATE UNIQUE INDEX IF NOT EXISTS uq_crypto_req_open_addr_amount ON public.crypto_payment_requests (lower(address), amount_crypto)
  WHERE match_mode = 'amount' AND status IN ('pending','detected');
CREATE INDEX IF NOT EXISTS idx_crypto_tx_addr ON public.crypto_transactions (asset, address);

-- Okamžik, kdy požadavek přešel k rozhodnutí obsluhy (48 h držení termínu, e-mail obsluze jednou za každý vstup).
CREATE OR REPLACE FUNCTION public._crypto_req_review_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'review' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'review') THEN
    NEW.review_at := now();
    IF TG_OP = 'INSERT' OR NEW.review_notified_at IS NOT DISTINCT FROM OLD.review_notified_at THEN NEW.review_notified_at := NULL; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._crypto_req_review_stamp() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_crypto_req_review_stamp ON public.crypto_payment_requests;
CREATE TRIGGER trg_crypto_req_review_stamp BEFORE INSERT OR UPDATE OF status ON public.crypto_payment_requests
  FOR EACH ROW EXECUTE FUNCTION public._crypto_req_review_stamp();

-- base58check → obsah bez kontrolního součtu (NULL = neplatné)
CREATE OR REPLACE FUNCTION public._crypto_b58check(p text)
RETURNS bytea LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE alpha CONSTANT text := '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  n numeric := 0; i integer; hex text := ''; lead integer := 0; raw bytea;
BEGIN
  IF p IS NULL OR p !~ '^[1-9A-HJ-NP-Za-km-z]{20,120}$' THEN RETURN NULL; END IF;
  FOR i IN 1..length(p) LOOP n := n * 58 + (position(substr(p, i, 1) IN alpha) - 1); END LOOP;
  WHILE lead < length(p) AND substr(p, lead + 1, 1) = '1' LOOP lead := lead + 1; END LOOP;
  WHILE n > 0 LOOP hex := substr('0123456789abcdef', (n % 16)::integer + 1, 1) || hex; n := div(n, 16); END LOOP;
  IF length(hex) % 2 = 1 THEN hex := '0' || hex; END IF;
  raw := decode(repeat('00', lead) || hex, 'hex');
  IF length(raw) < 5 OR substring(sha256(sha256(substring(raw FROM 1 FOR length(raw) - 4))) FROM 1 FOR 4) <> substring(raw FROM length(raw) - 3) THEN
    RETURN NULL;
  END IF;
  RETURN substring(raw FROM 1 FOR length(raw) - 4);
END $$;

-- bech32 (witness v0) / bech32m (v1+) s daným prefixem; jen malá písmena
CREATE OR REPLACE FUNCTION public._crypto_bech32_ok(p text, p_hrp text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE cs CONSTANT text := 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  gen CONSTANT bigint[] := ARRAY[996825010, 642813549, 513874426, 1027748829, 705979059];
  chk bigint := 1; b bigint; v integer; i integer; j integer; pos integer; data text; vals integer[] := '{}'; ver integer; n integer;
BEGIN
  IF p IS NULL OR p <> lower(p) OR length(p) > 90 OR position('1' IN p) = 0 THEN RETURN false; END IF;
  pos := length(p) - position('1' IN reverse(p)) + 1;
  data := substr(p, pos + 1);
  IF substr(p, 1, pos - 1) <> p_hrp OR length(data) < 8 OR data !~ '^[qpzry9x8gf2tvdw0s3jn54khce6mua7l]+$' THEN RETURN false; END IF;
  FOR i IN 1..length(p_hrp) LOOP vals := vals || (ascii(substr(p_hrp, i, 1)) >> 5); END LOOP;
  vals := vals || 0;
  FOR i IN 1..length(p_hrp) LOOP vals := vals || (ascii(substr(p_hrp, i, 1)) & 31); END LOOP;
  FOR i IN 1..length(data) LOOP vals := vals || (position(substr(data, i, 1) IN cs) - 1); END LOOP;
  FOREACH v IN ARRAY vals LOOP
    b := chk >> 25;
    chk := ((chk & 33554431) << 5) # v;
    FOR j IN 0..4 LOOP IF ((b >> j) & 1) = 1 THEN chk := chk # gen[j + 1]; END IF; END LOOP;
  END LOOP;
  ver := position(substr(data, 1, 1) IN cs) - 1;
  n := length(data) - 7;                                   -- znaky programu (bez verze a součtu)
  RETURN (ver = 0 AND chk = 1 AND n IN (32, 52)) OR (ver BETWEEN 1 AND 16 AND chk = 734539939 AND n BETWEEN 4 AND 64);
END $$;

-- Adresa pro minci → normalizovaný zápis, NULL = neplatná. bech32 malými písmeny; Tron jen base58 „T…“ (ne hex);
-- Ethereum 0x + 40 hex (peněženka malými písmeny; p_keep_case = ponechat zápis s kontrolním součtem — ten ověřuje edge);
-- LTC / DGB bez staré verze 0x05 („3…“ je k nerozeznání od Bitcoinu).
CREATE OR REPLACE FUNCTION public._crypto_address_norm(p_asset text, p_address text, p_keep_case boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE s text := btrim(COALESCE(p_address, '')); raw bytea; hrp text; vers integer[];
BEGIN
  IF s = '' OR length(s) > 100 OR s ~ '\s' THEN RETURN NULL; END IF;
  IF p_asset IN ('usdt_erc20', 'usdc_erc20') THEN
    IF s !~ '^0x[0-9a-fA-F]{40}$' THEN RETURN NULL; END IF;
    RETURN CASE WHEN p_keep_case THEN s ELSE lower(s) END;
  ELSIF p_asset = 'usdt_trc20' THEN
    IF s !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$' THEN RETURN NULL; END IF;
    raw := public._crypto_b58check(s);
    IF raw IS NULL OR length(raw) <> 21 OR get_byte(raw, 0) <> 65 THEN RETURN NULL; END IF;
    RETURN s;
  ELSIF p_asset IN ('btc', 'ltc', 'dgb') THEN
    hrp := CASE p_asset WHEN 'btc' THEN 'bc' WHEN 'ltc' THEN 'ltc' ELSE 'dgb' END;
    vers := CASE p_asset WHEN 'btc' THEN ARRAY[0, 5] WHEN 'ltc' THEN ARRAY[48, 50] ELSE ARRAY[30, 63] END;
    IF lower(s) LIKE hrp || '1%' AND (s = lower(s) OR s = upper(s)) THEN
      RETURN CASE WHEN public._crypto_bech32_ok(lower(s), hrp) THEN lower(s) END;
    END IF;
    raw := public._crypto_b58check(s);
    IF raw IS NULL OR length(raw) <> 21 OR NOT (get_byte(raw, 0) = ANY (vers)) THEN RETURN NULL; END IF;
    RETURN s;
  END IF;
  RETURN NULL;
END $$;

-- Provozní e-mail na adresu firmy (vzor _fio_ops_mail: URL + klíč z app_settings, pg_net). Nikdy nevyhodí.
CREATE OR REPLACE FUNCTION public._crypto_ops_mail(p_subject text, p_html text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text; v_key text; v_to text;
BEGIN
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  SELECT NULLIF(btrim(value->>'email'), '') INTO v_to FROM app_settings WHERE key = 'company_info';
  IF COALESCE(v_url, '') = '' OR COALESCE(v_key, '') = '' THEN
    RAISE WARNING '_crypto_ops_mail: app_settings supabase_url/service_role_key chybí';
    RETURN;
  END IF;
  PERFORM net.http_post(url := v_url || '/functions/v1/send-email',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := jsonb_build_object('to', COALESCE(v_to, 'info@motogo24.cz'), 'subject', p_subject, 'raw_html', p_html));
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '_crypto_ops_mail: %', SQLERRM;
END $$;

-- Volání edge funkce ze SQL (e-maily zákazníkovi o vratce nezávisle na tom, kdo RPC zavolal). true = odesláno do fronty.
CREATE OR REPLACE FUNCTION public._crypto_edge_call(p_fn text, p_body jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text; v_key text;
BEGIN
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  IF COALESCE(v_url, '') = '' OR COALESCE(v_key, '') = '' THEN RETURN false; END IF;
  PERFORM net.http_post(url := v_url || '/functions/v1/' || p_fn,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key), body := p_body);
  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '_crypto_edge_call %: %', p_fn, SQLERRM;
  RETURN false;
END $$;

-- Upozornění nejvýš jednou za p_hours (true = teď poslat). Klíče: stalled, rates_warn, …
CREATE OR REPLACE FUNCTION public.crypto_alert_due(p_key text, p_hours numeric DEFAULT 24)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE crypto_sync_state SET alerts = alerts || jsonb_build_object(p_key, now())
   WHERE id = 1 AND (alerts->>p_key IS NULL OR (alerts->>p_key)::timestamptz < now() - make_interval(secs => (GREATEST(COALESCE(p_hours, 24), 0) * 3600)::integer));
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.crypto_sync_begin(p_lease_seconds integer DEFAULT 300)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s crypto_sync_state%ROWTYPE;
BEGIN
  UPDATE crypto_sync_state
     SET lease_until = now() + make_interval(secs => GREATEST(30, LEAST(COALESCE(p_lease_seconds, 300), 600))),
         last_run_at = now(), updated_at = now()
   WHERE id = 1 AND (lease_until IS NULL OR lease_until < now())
   RETURNING * INTO s;
  IF NOT FOUND THEN RETURN jsonb_build_object('acquired', false); END IF;
  RETURN jsonb_build_object('acquired', true, 'cursors', s.cursors);
END $$;

-- Kurzy: [{asset, czk, sources:{coingecko, coinpaprika, …}}]. Řádek se uloží jen když
--   • oba zdroje jsou v sources a liší se nejvýš o 5 %, nebo
--   • je jen jeden zdroj a poslední uložený kurz je mladší 1 h a liší se nejvýš o 10 % (první kurz chce oba zdroje),
--   • stablecoin leží v pásmu 10–60 Kč (přesnější pásmo podle USD/CZK hlídá edge).
CREATE OR REPLACE FUNCTION public.crypto_upsert_rates(p_rates jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e jsonb; n integer := 0; v_czk numeric; g numeric; p numeric; old crypto_rates%ROWTYPE; v_ok boolean;
  num CONSTANT text := '^[0-9]+(\.[0-9]+)?$';
BEGIN
  FOR e IN SELECT * FROM jsonb_array_elements(COALESCE(p_rates, '[]'::jsonb)) LOOP
    CONTINUE WHEN e->>'asset' NOT IN (SELECT asset FROM crypto_wallets) OR COALESCE(e->>'czk', '') !~ num;
    v_czk := (e->>'czk')::numeric;
    CONTINUE WHEN v_czk <= 0;
    g := CASE WHEN COALESCE(e->'sources'->>'coingecko', '') ~ num THEN (e->'sources'->>'coingecko')::numeric END;
    p := CASE WHEN COALESCE(e->'sources'->>'coinpaprika', '') ~ num THEN (e->'sources'->>'coinpaprika')::numeric END;
    SELECT * INTO old FROM crypto_rates WHERE asset = e->>'asset';
    IF g > 0 AND p > 0 THEN
      v_ok := abs(g - p) / LEAST(g, p) <= 0.05 AND v_czk BETWEEN LEAST(g, p) AND GREATEST(g, p);
    ELSE
      v_ok := old.asset IS NOT NULL AND old.fetched_at > now() - interval '1 hour' AND abs(v_czk - old.czk) / old.czk <= 0.10;
    END IF;
    IF v_ok AND e->>'asset' IN ('usdt_trc20', 'usdt_erc20', 'usdc_erc20') AND v_czk NOT BETWEEN 10 AND 60 THEN v_ok := false; END IF;
    CONTINUE WHEN NOT v_ok;
    INSERT INTO crypto_rates (asset, czk, sources, fetched_at) VALUES (e->>'asset', v_czk, e->'sources', now())
    ON CONFLICT (asset) DO UPDATE SET czk = EXCLUDED.czk, sources = EXCLUDED.sources, fetched_at = EXCLUDED.fetched_at;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Zásoba adres. L16: příznak „přišly peníze“ se obnoví z evidence převodů (přežije i znovuuložení téhož klíče).
CREATE OR REPLACE FUNCTION public.crypto_fill_addresses(p_asset text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; v_bad integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM crypto_wallets WHERE asset = p_asset AND mode = 'xpub') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_xpub');
  END IF;
  SELECT count(*) INTO v_bad FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) e
    JOIN crypto_addresses a ON a.asset = p_asset AND a.idx = (e->>'idx')::integer
   WHERE a.address <> e->>'address';
  IF v_bad > 0 THEN RETURN jsonb_build_object('success', false, 'error', 'address_mismatch', 'count', v_bad); END IF;
  INSERT INTO crypto_addresses (asset, idx, address)
  SELECT p_asset, (e->>'idx')::integer, btrim(e->>'address') FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) e
   WHERE (e->>'idx') ~ '^[0-9]+$' AND COALESCE(btrim(e->>'address'), '') <> ''
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE crypto_addresses a SET funded = true
   WHERE a.asset = p_asset AND NOT a.funded AND (EXISTS (SELECT 1 FROM crypto_transactions t WHERE t.asset = a.asset AND t.address = a.address)
      OR EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address
                  AND (q.detected_at IS NOT NULL OR q.received_crypto > 0 OR q.status IN ('paid', 'failed', 'review'))));
  RETURN jsonb_build_object('success', true, 'inserted', n,
    'free', (SELECT count(*) FROM crypto_addresses a WHERE a.asset = p_asset AND NOT a.funded
              AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests q WHERE q.asset = a.asset AND q.address = a.address)),
    'max_idx', (SELECT max(idx) FROM crypto_addresses WHERE asset = p_asset));
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_crypto_b58check(text)', '_crypto_bech32_ok(text, text)', '_crypto_address_norm(text, text, boolean)',
    '_crypto_ops_mail(text, text)', '_crypto_edge_call(text, jsonb)', 'crypto_alert_due(text, numeric)', 'crypto_sync_begin(integer)',
    'crypto_upsert_rates(jsonb)', 'crypto_fill_addresses(text, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
