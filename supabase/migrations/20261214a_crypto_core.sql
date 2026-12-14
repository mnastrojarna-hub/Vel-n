-- =============================================================================
-- KRYPTO a (1/6): tabulky plateb kryptoměnou, přepínače, nastavení
--
-- Zadání majitele 2026-12-13 (plán .claude/plan-krypto-predplatne/K1, K2): platba BTC / LTC / DGB a stablecoiny
-- USDT (Tron, Ethereum) a USDC (Ethereum) do VLASTNÍCH peněženek majitele. Server zná jen veřejné údaje
-- (veřejný klíč účtu / adresu) → peníze z něj odeslat nelze. Tabulka peněženek je čitelná jen pro admina.
-- Zápisy výhradně serverem (edge = service_role) a SECURITY DEFINER funkcemi (soubory b1–b4, c).
-- Vše vypnuté: tři přepínače feature_flags výchozí false, žádná mince bez ověřené peněženky.
-- Idempotentní, NEmaže data. STATE soubory: 1, 2, 5 (RLS, realtime), 6.
-- =============================================================================

-- Peněženky (1 řádek na minci). Tokeny jen s pevnou adresou (z mnoha adres by se drahé tokeny musely přeposílat).
CREATE TABLE IF NOT EXISTS public.crypto_wallets (
  asset             text PRIMARY KEY CHECK (asset IN ('btc','ltc','dgb','usdt_trc20','usdt_erc20','usdc_erc20')),
  enabled           boolean NOT NULL DEFAULT false,
  mode              text NOT NULL DEFAULT 'static' CHECK (mode IN ('xpub','static')),
  xpub              text,                       -- veřejný klíč účtu (jen režim xpub)
  address           text,                       -- pevná adresa (režim static)
  addr_type         text NOT NULL DEFAULT 'p2wpkh' CHECK (addr_type IN ('p2wpkh','p2pkh')),
  min_confirmations integer NOT NULL CHECK (min_confirmations BETWEEN 1 AND 200),
  sort_order        integer NOT NULL DEFAULT 0,
  verified_at       timestamptz,                -- majitel potvrdil, že odvozené adresy / adresu vidí ve své peněžence
  verified_by       uuid,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        uuid,
  CONSTRAINT crypto_wallets_token_static CHECK (asset IN ('btc','ltc','dgb') OR mode = 'static'),
  CONSTRAINT crypto_wallets_enabled_ready CHECK (NOT enabled OR (verified_at IS NOT NULL AND
    ((mode = 'xpub' AND xpub IS NOT NULL) OR (mode = 'static' AND address IS NOT NULL))))
);
INSERT INTO public.crypto_wallets (asset, min_confirmations, sort_order) VALUES
  ('btc', 1, 10), ('ltc', 3, 20), ('dgb', 40, 30), ('usdt_trc20', 19, 40), ('usdt_erc20', 12, 50), ('usdc_erc20', 12, 60)
ON CONFLICT (asset) DO NOTHING;

-- Zásoba adres odvozených z veřejného klíče (plní edge při ověření peněženky, doplňuje crypto-sync).
CREATE TABLE IF NOT EXISTS public.crypto_addresses (
  asset      text NOT NULL REFERENCES public.crypto_wallets(asset) ON DELETE CASCADE,
  idx        integer NOT NULL CHECK (idx >= 0),
  address    text NOT NULL,
  funded     boolean NOT NULL DEFAULT false,      -- někdy na ni přišly peníze → už nikdy znovu nepřidělit
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (asset, idx),
  UNIQUE (asset, address)
);

CREATE TABLE IF NOT EXISTS public.crypto_payment_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind              text NOT NULL CHECK (kind IN ('booking','surcharge','shop_order','booking_change')),
  booking_id        uuid REFERENCES public.bookings(id) ON DELETE CASCADE,
  order_id          uuid REFERENCES public.shop_orders(id) ON DELETE CASCADE,
  chg               text,                       -- booking_change: payload změny (jako u převodu / Stripe metadat)
  srv               text,                       -- booking_change: výsledek serverového dry-runu
  chg_hash          text,
  change_kind       text,
  asset             text NOT NULL REFERENCES public.crypto_wallets(asset),
  match_mode        text NOT NULL CHECK (match_mode IN ('address','amount')),
  address           text NOT NULL,
  address_idx       integer,
  amount_czk        numeric(12,2) NOT NULL CHECK (amount_czk > 0),
  rate_czk          numeric(24,10) NOT NULL CHECK (rate_czk > 0),   -- Kč za 1 minci v okamžiku vytvoření
  rate_sources      jsonb,
  amount_crypto     numeric(30,8) NOT NULL CHECK (amount_crypto > 0),
  min_confirmations integer NOT NULL,
  status            text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','detected','paid','expired','cancelled','review','failed')),
  reason            text,
  followup          text CHECK (followup IN ('overpaid')),
  followup_done_at  timestamptz,
  received_crypto   numeric(30,8) NOT NULL DEFAULT 0,
  confirmations     integer,
  txids             text[] NOT NULL DEFAULT '{}',
  result            jsonb,
  note              text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  hold_until        timestamptz NOT NULL,       -- do kdy drží termín rezervace (auto_cancel_expired_pending)
  watch_until       timestamptz NOT NULL,       -- do kdy se adresa / částka sleduje (expires_at + 30 dní)
  detected_at       timestamptz,
  paid_at           timestamptz,
  last_checked_at   timestamptz,
  source            text CHECK (source IN ('web','app','velin')),
  language          text,
  created_by        uuid,
  CONSTRAINT crypto_payment_requests_target CHECK (
    (kind = 'shop_order' AND order_id IS NOT NULL AND booking_id IS NULL)
    OR (kind <> 'shop_order' AND booking_id IS NOT NULL AND order_id IS NULL))
);
-- nejvýš JEDEN otevřený požadavek na cíl (pro jinou minci se starý zruší — soubor b1)
CREATE UNIQUE INDEX IF NOT EXISTS uq_crypto_req_open_booking ON public.crypto_payment_requests (kind, booking_id)
  WHERE status IN ('pending','detected') AND booking_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_crypto_req_open_order ON public.crypto_payment_requests (order_id)
  WHERE status IN ('pending','detected') AND order_id IS NOT NULL;
-- párování: jedna sledovaná adresa = jeden otevřený požadavek; jedinečná částka u pevné adresy
CREATE UNIQUE INDEX IF NOT EXISTS uq_crypto_req_open_address ON public.crypto_payment_requests (asset, address)
  WHERE match_mode = 'address' AND status IN ('pending','detected');
CREATE UNIQUE INDEX IF NOT EXISTS uq_crypto_req_open_amount ON public.crypto_payment_requests (asset, amount_crypto)
  WHERE match_mode = 'amount' AND status IN ('pending','detected');
CREATE INDEX IF NOT EXISTS idx_crypto_req_watch ON public.crypto_payment_requests (asset, watch_until)
  WHERE status IN ('pending','detected','expired','cancelled','review');
CREATE INDEX IF NOT EXISTS idx_crypto_req_status ON public.crypto_payment_requests (status, last_checked_at);
CREATE INDEX IF NOT EXISTS idx_crypto_req_booking ON public.crypto_payment_requests (booking_id) WHERE booking_id IS NOT NULL;

-- Každý příchozí převod, který síť ukázala (i nespárovaný — obsluha ho pak spáruje / ignoruje).
CREATE TABLE IF NOT EXISTS public.crypto_transactions (
  id            bigserial PRIMARY KEY,
  asset         text NOT NULL REFERENCES public.crypto_wallets(asset),
  txid          text NOT NULL,
  idx           integer NOT NULL DEFAULT 0,      -- výstup transakce / pořadí logu
  address       text NOT NULL,
  from_address  text,
  amount        numeric(30,8) NOT NULL CHECK (amount > 0),
  block_height  bigint,
  block_time    timestamptz,
  confirmations integer NOT NULL DEFAULT 0,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  request_id    uuid REFERENCES public.crypto_payment_requests(id) ON DELETE SET NULL,
  status        text NOT NULL DEFAULT 'new' CHECK (status IN ('new','matched','unmatched','ignored')),
  note          text,
  resolved_by   uuid,
  resolved_at   timestamptz,
  UNIQUE (asset, txid, idx)
);
CREATE INDEX IF NOT EXISTS idx_crypto_tx_request ON public.crypto_transactions (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_crypto_tx_unmatched ON public.crypto_transactions (first_seen_at) WHERE status = 'unmatched';

CREATE TABLE IF NOT EXISTS public.crypto_rates (
  asset      text PRIMARY KEY REFERENCES public.crypto_wallets(asset) ON DELETE CASCADE,
  czk        numeric(24,10) NOT NULL CHECK (czk > 0),
  sources    jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crypto_sync_state (
  id                   smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_run_at          timestamptz,
  last_ok_at           timestamptz,
  last_error           text,
  last_error_at        timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0,
  lease_until          timestamptz,
  cursors              jsonb NOT NULL DEFAULT '{}'::jsonb,   -- např. poslední zpracovaný blok Etherea
  failure_alert_at     timestamptz,
  rates_alert_at       timestamptz,
  updated_at           timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.crypto_sync_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Ruční vratky v kryptoměně (rozhodnutí majitele: vždy ve stejné minci, vždy ručně, poplatek platí MotoGo).
CREATE TABLE IF NOT EXISTS public.crypto_refunds (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  order_id       uuid REFERENCES public.shop_orders(id) ON DELETE SET NULL,
  credit_note_id uuid UNIQUE REFERENCES public.invoices(id) ON DELETE SET NULL,
  request_id     uuid REFERENCES public.crypto_payment_requests(id) ON DELETE SET NULL,
  asset          text NOT NULL REFERENCES public.crypto_wallets(asset),
  amount_czk     numeric(12,2) NOT NULL CHECK (amount_czk > 0),
  rate_czk       numeric(24,10) NOT NULL CHECK (rate_czk > 0),     -- kurz PŮVODNÍ platby
  amount_crypto  numeric(30,8) NOT NULL CHECK (amount_crypto > 0),
  address        text,
  address_token  uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),  -- odkaz pro zákazníka (zadání adresy)
  address_set_at timestamptz,
  address_set_by text CHECK (address_set_by IN ('customer','admin')),
  status         text NOT NULL DEFAULT 'awaiting_address' CHECK (status IN ('awaiting_address','ready','sent','cancelled')),
  due_at         timestamptz NOT NULL,
  sent_txid      text,
  sent_at        timestamptz,
  sent_by        uuid,
  note           text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crypto_refunds_open ON public.crypto_refunds (status, due_at) WHERE status IN ('awaiting_address','ready');
CREATE INDEX IF NOT EXISTS idx_crypto_refunds_booking ON public.crypto_refunds (booking_id) WHERE booking_id IS NOT NULL;

-- Práva: čte jen admin Velínu (RLS), zápisy jen server / SECURITY DEFINER funkce. anon nic.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['crypto_wallets','crypto_addresses','crypto_payment_requests','crypto_transactions',
                           'crypto_rates','crypto_sync_state','crypto_refunds'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_admin())', t || '_admin_select', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.crypto_transactions_id_seq FROM anon, authenticated;

-- Přepínače (chybějící řádek = vypnuto; iPhone = crypto_payments_app A crypto_payments_app_ios).
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('crypto_payments_web', false, 'Platba kryptoměnou na webu'),
  ('crypto_payments_app', false, 'Platba kryptoměnou v aplikaci (Android; iPhone navíc crypto_payments_app_ios)'),
  ('crypto_payments_app_ios', false, 'Platba kryptoměnou v aplikaci na iPhonu')
ON CONFLICT (key) DO NOTHING;

-- Netajné nastavení (app_settings je veřejně čitelná — nikdy sem adresy ani klíče).
INSERT INTO public.app_settings (key, value) VALUES ('crypto_payments',
  '{"quote_minutes_booking":180,"quote_minutes_other":1440,"underpay_tolerance_pct":1,"refund_days":30,"min_czk":50,"rate_max_age_minutes":15,"overpay_note_pct":2,"overpay_note_czk":50}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Realtime (Velín: přehled plateb a vratek se obnoví sám)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['crypto_payment_requests','crypto_transactions','crypto_refunds'] LOOP
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
                      AND schemaname = 'public' AND tablename = t) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'ALTER PUBLICATION supabase_realtime ADD % selhalo: %', t, SQLERRM;
    END;
  END LOOP;
END $$;
