-- =============================================================================
-- MARKETING d (4/7): správce kampaní — účty, denní čísla, běhy, návrhy změn, provedené změny, pravidla
--
-- Výchozí režim „shadow“: správce jen čte a navrhuje, do reklamních účtů nic nezapisuje.
-- Zápis je možný až po zapnutí ads.write_enabled (jen superadmin) a schválení konkrétního návrhu.
-- Stropy útraty hlídá kód pracovníka i tato vrstva (mkt_proposal_decide). Idempotentní. STATE 1, 2, 3, 6.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.mkt_ad_accounts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform     text NOT NULL CHECK (platform IN ('google_ads', 'sklik', 'meta_ads')),
  external_id  text NOT NULL,
  name         text NOT NULL DEFAULT '',
  currency     text NOT NULL DEFAULT 'CZK',
  timezone     text NOT NULL DEFAULT 'Europe/Prague',
  active       boolean NOT NULL DEFAULT true,
  last_sync_at timestamptz,
  last_error   text,
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_id)
);

-- Denní čísla po kampaních (a hledaných výrazech) tak, jak je vrátil reklamní systém
CREATE TABLE IF NOT EXISTS public.mkt_ad_snapshots (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id     uuid NOT NULL REFERENCES public.mkt_ad_accounts(id) ON DELETE CASCADE,
  day            date NOT NULL,
  level          text NOT NULL DEFAULT 'campaign' CHECK (level IN ('campaign', 'search_term')),
  external_id    text NOT NULL,
  parent_id      text,                      -- u hledaného výrazu id kampaně
  name           text NOT NULL DEFAULT '',
  status         text NOT NULL DEFAULT '',
  channel        text NOT NULL DEFAULT '',
  budget_czk     numeric,
  impressions    bigint NOT NULL DEFAULT 0,
  clicks         bigint NOT NULL DEFAULT 0,
  cost_czk       numeric NOT NULL DEFAULT 0,
  conversions    numeric NOT NULL DEFAULT 0,
  conv_value_czk numeric NOT NULL DEFAULT 0,
  meta           jsonb NOT NULL DEFAULT '{}'::jsonb,  -- např. {"budget_id", "shared_budget", "type"}
  fetched_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, day, level, external_id)
);
CREATE INDEX IF NOT EXISTS mkt_ad_snapshots_day_idx ON public.mkt_ad_snapshots (day DESC, level);

-- Jeden běh správce: co viděl (facts), jak to vyhodnotil (verdict) a zpráva pro majitele
CREATE TABLE IF NOT EXISTS public.mkt_ad_runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger     text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('cron', 'manual')),
  mode        text NOT NULL DEFAULT 'shadow',
  status      text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  model       text,
  facts       jsonb,
  verdict     jsonb,
  report_md   text,
  tokens_in   integer, tokens_out integer,
  cost_usd    numeric,
  error       text,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.mkt_ad_proposals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id       uuid REFERENCES public.mkt_ad_runs(id) ON DELETE SET NULL,
  account_id   uuid REFERENCES public.mkt_ad_accounts(id) ON DELETE SET NULL,
  platform     text NOT NULL,
  action       text NOT NULL CHECK (action IN ('set_budget', 'pause_campaign', 'enable_campaign', 'add_negative', 'note')),
  target       jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {"campaign_id", "campaign_name", "budget_id"}
  change       jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {"from": …, "to": …} / {"keyword", "match_type"}
  reason       text NOT NULL DEFAULT '',
  expected     text NOT NULL DEFAULT '',
  tier         integer NOT NULL DEFAULT 3,           -- 1 drobnost, 2 po odemčení, 3 vždy ke schválení
  status       text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'blocked', 'approved', 'rejected',
                 'applying', 'applied', 'failed', 'expired', 'rolled_back')),
  guard        jsonb,                                -- proč pojistka návrh zastavila / upravila
  decided_by   uuid,
  decided_at   timestamptz,
  applied_at   timestamptz,
  result       jsonb,
  review_after date,                                 -- kdy se má zpětně vyhodnotit, jestli změna pomohla
  review       jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mkt_ad_proposals_status_idx ON public.mkt_ad_proposals (status, created_at DESC);

-- Každý zápis do reklamního účtu: stav před, po a odpověď systému (podklad pro vrácení)
CREATE TABLE IF NOT EXISTS public.mkt_ad_changes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id    uuid REFERENCES public.mkt_ad_proposals(id) ON DELETE SET NULL,
  account_id     uuid REFERENCES public.mkt_ad_accounts(id) ON DELETE SET NULL,
  action         text NOT NULL,
  before         jsonb,
  after          jsonb,
  response       jsonb,
  validate_only  boolean NOT NULL DEFAULT false,
  ok             boolean NOT NULL DEFAULT true,
  applied_at     timestamptz NOT NULL DEFAULT now(),
  rolled_back_at timestamptz
);

-- Pravidla a poučení pro správce (od majitele i naučená z vyhodnocení změn)
CREATE TABLE IF NOT EXISTS public.mkt_ad_rules (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body       text NOT NULL,
  source     text NOT NULL DEFAULT 'owner' CHECK (source IN ('owner', 'learned')),
  active     boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Rozhodnutí majitele nad návrhem. Schválení zařadí provedení jen když je zápis zapnutý;
-- jinak návrh zůstane schválený „na papíře“ (majitel změnu provede sám, nebo zápis zapne).
CREATE OR REPLACE FUNCTION public.mkt_proposal_decide(p_id uuid, p_verdict text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p mkt_ad_proposals%ROWTYPE; v_ads jsonb; v_write boolean; v_queued boolean := false;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_verdict NOT IN ('approve', 'reject') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  SELECT * INTO p FROM mkt_ad_proposals WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF p.status <> 'proposed' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', p.status); END IF;
  IF p_verdict = 'reject' THEN
    UPDATE mkt_ad_proposals SET status = 'rejected', decided_by = auth.uid(), decided_at = now() WHERE id = p_id;
    RETURN jsonb_build_object('success', true, 'queued', false);
  END IF;
  SELECT value INTO v_ads FROM mkt_settings WHERE key = 'ads';
  v_write := COALESCE((v_ads ->> 'write_enabled')::boolean, false) AND COALESCE(v_ads ->> 'mode', 'shadow') <> 'shadow';
  UPDATE mkt_ad_proposals SET status = 'approved', decided_by = auth.uid(), decided_at = now() WHERE id = p_id;
  IF v_write AND p.action <> 'note' THEN
    INSERT INTO mkt_jobs (kind, payload, created_by)
    VALUES ('ads_apply', jsonb_build_object('proposal_id', p_id), auth.uid());
    v_queued := true;
  END IF;
  RETURN jsonb_build_object('success', true, 'queued', v_queued, 'write_enabled', v_write);
END $$;

-- Vrácení provedené změny (zařadí práci; provede pracovník podle uloženého stavu „před“)
CREATE OR REPLACE FUNCTION public.mkt_proposal_rollback(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF NOT EXISTS (SELECT 1 FROM mkt_ad_proposals WHERE id = p_id AND status = 'applied') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_state');
  END IF;
  IF EXISTS (SELECT 1 FROM mkt_jobs WHERE kind = 'ads_rollback' AND status IN ('queued', 'running')
              AND payload ->> 'proposal_id' = p_id::text) THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  INSERT INTO mkt_jobs (kind, payload, created_by)
  VALUES ('ads_rollback', jsonb_build_object('proposal_id', p_id), auth.uid());
  RETURN jsonb_build_object('success', true);
END $$;
