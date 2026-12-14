-- =============================================================================
-- PŘEDPLATNÉ p01: tabulky, sloupce, přepínače, nastavení (NÁVRH — mimo migrace, čeká na „ano“ majitele)
--
-- Plán .claude/plan-krypto-predplatne P1, P2 §1, P9, P9b, P10, P11a/P11b (závazné). Vše nečinné:
-- přepínače subscription_web / subscription_app / subscription_app_ios výchozí false, žádné předplatné
-- neexistuje → žádná nová cesta se nespustí. Idempotentní, NEmaže data, bez BEGIN/COMMIT.
-- Pořadí souborů: p01 … p16 (bytově). STATE po nasazení: 1, 2, 5, 6.
-- =============================================================================

-- Tarify (výchozí hodnoty P1 §1; ceny bez DPH — firma není plátce). Čtení jen přes RPC.
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  code                text PRIMARY KEY CHECK (code ~ '^[a-z0-9_]{2,30}$'),
  name                text NOT NULL,
  monthly_price       numeric(12,2) NOT NULL CHECK (monthly_price > 0),
  max_rental_days     integer NOT NULL CHECK (max_rental_days BETWEEN 1 AND 60),
  pause_days          integer NOT NULL CHECK (pause_days BETWEEN 0 AND 120),
  staffed_branches    boolean NOT NULL DEFAULT false,      -- smí i motorky z poboček 'obslužná'
  max_future_bookings integer NOT NULL DEFAULT 3 CHECK (max_future_bookings BETWEEN 1 AND 20),
  max_active_count    integer CHECK (max_active_count IS NULL OR max_active_count >= 0),   -- strop (NULL = bez)
  delivery_km_rate    numeric(8,2) NOT NULL CHECK (delivery_km_rate >= 0),               -- Kč/km dopravy
  delivery_base_fee   numeric(10,2) CHECK (delivery_base_fee IS NULL OR delivery_base_fee >= 0), -- NULL = běžný základ
  is_active           boolean NOT NULL DEFAULT true,
  sort_order          integer NOT NULL DEFAULT 0,
  translations        jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at          timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.subscription_plans (code, name, monthly_price, max_rental_days, pause_days, staffed_branches, delivery_km_rate, sort_order) VALUES
  ('start',    'START',    4490,  2, 9, false, 30, 10),
  ('standard', 'STANDARD', 7790,  4, 9, false, 20, 20),
  ('premium',  'PREMIUM',  16890, 7, 7, true,  10, 30)
ON CONFLICT (code) DO NOTHING;

CREATE SEQUENCE IF NOT EXISTS public.subscription_number_seq;

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number               text NOT NULL UNIQUE,                       -- PP-RRRR-NNNN
  user_id              uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,   -- P11b 5.8
  plan_code            text NOT NULL REFERENCES public.subscription_plans(code),
  plan_name            text NOT NULL,
  -- kopie parametrů tarifu v okamžiku koupě / obnovení / upgradu (změna ceníku je nemění)
  max_rental_days      integer NOT NULL,
  pause_days           integer NOT NULL,
  staffed_branches     boolean NOT NULL,
  max_future_bookings  integer NOT NULL,
  monthly_price        numeric(12,2) NOT NULL,
  annual_discount_pct  numeric(5,2) NOT NULL,
  delivery_km_rate     numeric(8,2) NOT NULL,
  delivery_base_fee    numeric(10,2),
  billing              text NOT NULL CHECK (billing IN ('monthly','annual')),
  pay_channel          text NOT NULL CHECK (pay_channel IN ('card','bank','crypto')),
  price_period         numeric(12,2) NOT NULL,                     -- cena období (roční = po slevě; měsíční = 12 × splátka)
  status               text NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','active','suspended','defaulted','ended','cancelled')),
  period_no            integer NOT NULL DEFAULT 1,
  valid_from           date,                                        -- první den čerpání vůbec (nemění se obnovením)
  starts_at            date,
  ends_at              date,
  paid_until           date,
  installments_paid    integer NOT NULL DEFAULT 0,
  overdue_since        date,
  suspended_at         timestamptz,
  defaulted_at         timestamptz,
  auto_renew           boolean NOT NULL DEFAULT true,
  next_plan_code       text REFERENCES public.subscription_plans(code),
  next_billing         text CHECK (next_billing IN ('monthly','annual')),
  next_price_monthly   numeric(12,2),
  renewal_notice_1_at  timestamptz,
  renewal_notice_2_at  timestamptz,
  renewal_paid_at      timestamptz,                                 -- zaplacená 1. platba dalšího období (P11b 5.2)
  renewal_failed_at    timestamptz,
  contract_at          timestamptz,                                 -- připsání 1. platby (P11b 5.1)
  consent_at           timestamptz,
  consents             jsonb NOT NULL DEFAULT '{}'::jsonb,
  early_start_at       timestamptz,                                 -- souhlas „chci čerpat hned“
  usable_from          date,
  withdrawn_at         timestamptz,
  cancel_reason        text,
  order_id             uuid REFERENCES public.shop_orders(id) ON DELETE SET NULL,
  stripe_subscription_id text UNIQUE,
  payment_method       text,
  language             text,
  source               text CHECK (source IN ('web','app','app_ios','velin')),
  contract_doc_id      uuid,
  note                 text,
  anonymized_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  activated_at         timestamptz,
  ended_at             timestamptz,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_monthly_card CHECK (billing = 'annual' OR pay_channel = 'card')
);
-- nejvýš jedno živé předplatné na účet (R13)
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscriptions_live_user ON public.subscriptions (user_id)
  WHERE status IN ('pending','active','suspended','defaulted');
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions (status, ends_at);

CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id          uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  period_no                integer NOT NULL,
  seq                      integer,                                -- číslo splátky v období (1–12)
  kind                     text NOT NULL CHECK (kind IN ('installment','annual','renewal','upgrade','accelerated','debt')),
  amount                   numeric(12,2) NOT NULL,
  currency                 text NOT NULL DEFAULT 'CZK',
  status                   text NOT NULL CHECK (status IN ('paid','failed','refunded','void')),
  due_date                 date,
  paid_at                  timestamptz,
  method                   text,
  stripe_invoice_id        text UNIQUE,
  stripe_payment_intent_id text,
  order_id                 uuid REFERENCES public.shop_orders(id) ON DELETE SET NULL,
  invoice_id               uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_payments_order ON public.subscription_payments (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_subscription_payments_sub ON public.subscription_payments (subscription_id, period_no);

CREATE TABLE IF NOT EXISTS public.subscription_events (
  id              bigserial PRIMARY KEY,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  booking_id      uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  type            text NOT NULL,
  data            jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor           uuid,
  dedupe_key      text,
  notify          boolean NOT NULL DEFAULT false,                  -- e-mail / Stripe krok pro edge subscription-cron
  processed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_subscription_events_todo ON public.subscription_events (created_at) WHERE notify AND processed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_subscription_events_sub ON public.subscription_events (subscription_id, created_at);

CREATE TABLE IF NOT EXISTS public.subscription_debts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('installments','accelerated')),
  amount          numeric(12,2) NOT NULL CHECK (amount > 0),
  due_date        date NOT NULL,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','written_off')),
  order_id        uuid REFERENCES public.shop_orders(id) ON DELETE SET NULL,
  paid_at         timestamptz,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_debts_open ON public.subscription_debts (subscription_id, kind) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS public.subscription_refunds (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id  uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  reason           text NOT NULL CHECK (reason IN ('withdrawal','admin','late_payment','duplicate')),
  amount           numeric(12,2) NOT NULL CHECK (amount > 0),
  method           text NOT NULL CHECK (method IN ('card','bank','crypto')),
  bank_account     text,
  crypto_refund_id uuid REFERENCES public.crypto_refunds(id) ON DELETE SET NULL,
  order_id         uuid REFERENCES public.shop_orders(id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','cancelled')),
  sent_at          timestamptz,
  sent_by          uuid,
  credit_note_id   uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  note             text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subscription_refunds_open ON public.subscription_refunds (status) WHERE status IN ('pending','failed');

-- Tichý režim zkoušek: účty, které vidí nabídku i při vypnutých přepínačích (NE app_settings — ta je veřejná)
CREATE TABLE IF NOT EXISTS public.subscription_testers (
  user_id    uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Rezervace: vazba a podmínky (zapisuje VÝHRADNĚ server s příznakem motogo.subscription_rpc — p06)
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS subscription_id           uuid REFERENCES public.subscriptions(id),
  ADD COLUMN IF NOT EXISTS subscription_list_price   numeric(12,2),
  ADD COLUMN IF NOT EXISTS subscription_pause_counts boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS subscription_conflict     text,
  ADD COLUMN IF NOT EXISTS subscription_extra_days   integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS subscription_extra_paid   numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS subscription_extra_waived integer NOT NULL DEFAULT 0,   -- z dnů navíc odpuštěné obsluhou (neplatí se)
  ADD COLUMN IF NOT EXISTS delivery_km_rate          numeric(8,2),
  ADD COLUMN IF NOT EXISTS delivery_base_fee         numeric(10,2),
  ADD COLUMN IF NOT EXISTS delivery_origin_branch_id uuid REFERENCES public.branches(id),
  ADD COLUMN IF NOT EXISTS handover_prefill          jsonb,
  ADD COLUMN IF NOT EXISTS handover_prefilled_at     timestamptz;
CREATE INDEX IF NOT EXISTS idx_bookings_subscription ON public.bookings (subscription_id, start_date) WHERE subscription_id IS NOT NULL;

ALTER TABLE public.shop_orders
  ADD COLUMN IF NOT EXISTS subscription_id      uuid REFERENCES public.subscriptions(id),
  ADD COLUMN IF NOT EXISTS subscription_purpose text,
  ADD COLUMN IF NOT EXISTS subscription_meta    jsonb;
DO $$ BEGIN
  ALTER TABLE public.shop_orders ADD CONSTRAINT shop_orders_subscription_purpose_check
    CHECK (subscription_purpose IS NULL OR subscription_purpose IN ('annual','renewal','upgrade','accelerated','installments'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_shop_orders_subscription ON public.shop_orders (subscription_id) WHERE subscription_id IS NOT NULL;

-- P13 (2026-12-14) + nálezy R1: přechod na měsíční platbu, ruční pozastavení, zastavení Stripe, obnova pozdní platbou,
-- smazání účtu (user_id smí být NULL = anonymizované ukončené předplatné).
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS next_pay_channel            text,          -- 'card' = další období se platí kartou (P13 B1, E1)
  ADD COLUMN IF NOT EXISTS switch_bound_at             timestamptz,   -- karta pro měsíční platbu zadána (subscription_bind_card)
  ADD COLUMN IF NOT EXISTS prev_stripe_subscription_id text,          -- Stripe předplatné před zadáním karty (pro návrat na roční)
  ADD COLUMN IF NOT EXISTS stripe_customer_id          text,
  ADD COLUMN IF NOT EXISTS admin_suspended             boolean NOT NULL DEFAULT false,  -- pozastavila obsluha (platba ho neobnoví)
  ADD COLUMN IF NOT EXISTS renewal_stop_sent_at        timestamptz,   -- edge dostal renewal_stop (pro renewal_unstop)
  ADD COLUMN IF NOT EXISTS revived_at                  timestamptz;   -- poslední obnova pozdní platbou (P13 C2)
ALTER TABLE public.subscriptions ALTER COLUMN user_id DROP NOT NULL;
DO $$ BEGIN
  ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_next_pay_channel_check
    CHECK (next_pay_channel IS NULL OR next_pay_channel = 'card');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.subscription_refunds DROP CONSTRAINT IF EXISTS subscription_refunds_reason_check;
ALTER TABLE public.subscription_refunds ADD CONSTRAINT subscription_refunds_reason_check
  CHECK (reason IN ('withdrawal','admin','late_payment','duplicate','overpayment','renewal_unused'));

-- Práva: čte jen admin Velínu (RLS), zákazník jen přes RPC; zápisy jen SECURITY DEFINER funkce.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['subscription_plans','subscriptions','subscription_payments','subscription_events',
                           'subscription_debts','subscription_refunds','subscription_testers'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_admin())', t || '_admin_select', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    -- edge (service role) čte a u fronty událostí / vratek i zapisuje přímo (F-edge FE5, FE9)
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.subscription_events_id_seq FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.subscription_number_seq FROM anon, authenticated;

-- Přepínače prodeje (chybějící řádek = vypnuto; iPhone = subscription_app A subscription_app_ios — jako krypto).
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('subscription_web', false, 'Předplatné: prodej na webu (vypnuto = žádná nová koupě, obnovení ani upgrade; stávající doběhnou)'),
  ('subscription_app', false, 'Předplatné: prodej v aplikaci (Android; iPhone navíc subscription_app_ios)'),
  ('subscription_app_ios', false, 'Předplatné: prodej v aplikaci na iPhonu')
ON CONFLICT (key) DO NOTHING;

-- Netajné nastavení (veřejně čitelné). Chybějící klíče doplní _sub_cfg() výchozími hodnotami.
INSERT INTO public.app_settings (key, value) VALUES ('subscription', '{
  "annual_discount_pct": 8, "period_months": 12, "pending_days": 7, "withdrawal_days": 14,
  "late_cancel_hours": 48, "self_service_delivery": false, "cz_only": true,
  "renewal_notice_days": [30, 7], "renewal_charge_days_before": 3, "renewal_booking_days": 60,
  "next_possible_horizon_days": 90, "payment_in_progress_minutes": 10,
  "switch_grace_days": 3, "overdue_grace_days": 3,
  "dunning": {"reminder_days": [0, 10, 30], "suspend_day": 30, "final_notice_day": 53, "accelerate_day": 60,
              "accelerated_due_days": 15, "cancel_booking_hours_before": 24},
  "economics": {}
}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Realtime (Velín: sekce Předplatné se obnoví sama)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['subscriptions','subscription_events','subscription_refunds'] LOOP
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
