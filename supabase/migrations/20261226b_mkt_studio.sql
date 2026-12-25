-- =============================================================================
-- MARKETING b (2/7): Studio — seriál, dlouhodobé předlohy, díly, záběry, fronta práce
--
-- Díl prochází stavy: idea → script_draft (píše se) → script_review (1. schválení majitelem)
-- → producing (vyrábí se video) → video_review (2. schválení) → approved → scheduled → published.
-- Vedlejší konce: rejected, failed. Přechody dělají RPC z c-souboru a pracovník (service_role).
-- Idempotentní. STATE 1, 2, 5, 6.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.mkt_series (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text NOT NULL UNIQUE,
  name            text NOT NULL,
  style_prompt    text NOT NULL DEFAULT '',   -- pevný odstavec stylu (anglicky), vkládá se do každého záběru
  negative_prompt text NOT NULL DEFAULT '',
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Dlouhodobé předlohy pro scenáristu a kontrolora (bible postavy, jazykový klíč, dějová linka, pravidla…)
CREATE TABLE IF NOT EXISTS public.mkt_docs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id  uuid NOT NULL REFERENCES public.mkt_series(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('bible', 'language', 'storyline', 'season', 'style', 'sound', 'rules', 'notes')),
  slug       text NOT NULL,
  title      text NOT NULL,
  body       text NOT NULL DEFAULT '',
  sort       integer NOT NULL DEFAULT 0,
  active     boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  UNIQUE (series_id, slug)
);

-- Karty postav, rekvizit a míst: pevný anglický popis do zadání + referenční obrázky
-- images = [{"path": "reference/…png", "label": "karta", "primary": true}] (cesta v úložišti „marketing“)
CREATE TABLE IF NOT EXISTS public.mkt_assets (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id  uuid NOT NULL REFERENCES public.mkt_series(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('character', 'prop', 'location', 'style')),
  key        text NOT NULL,
  name       text NOT NULL,
  prompt     text NOT NULL DEFAULT '',
  notes      text NOT NULL DEFAULT '',
  images     jsonb NOT NULL DEFAULT '[]'::jsonb,
  voice_id   text NOT NULL DEFAULT '',        -- hlas v ElevenLabs (jen mluvící postavy)
  ext        jsonb NOT NULL DEFAULT '{}'::jsonb,  -- cizí identifikátory, např. {"kling_element_id": "…"}
  sort       integer NOT NULL DEFAULT 0,
  active     boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (series_id, key)
);

CREATE TABLE IF NOT EXISTS public.mkt_episodes (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id          uuid NOT NULL REFERENCES public.mkt_series(id) ON DELETE CASCADE,
  number             integer,                 -- pořadové číslo dílu; nápad ho dostane až při zadání scénáře
  season             integer NOT NULL DEFAULT 0,
  format             text NOT NULL DEFAULT 'episode' CHECK (format IN ('episode', 'tip', 'quote')),
  title              text NOT NULL DEFAULT '',
  logline            text NOT NULL DEFAULT '',
  seed               text NOT NULL DEFAULT '',  -- zadání / námět od majitele nebo z dějové linky
  status             text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'script_draft', 'script_review',
                       'producing', 'video_review', 'approved', 'scheduled', 'published', 'rejected', 'failed')),
  script             jsonb,                     -- celý výstup scenáristy (záběry se rozepíší do mkt_episode_shots)
  check_report       jsonb,                     -- nález kontrolora návaznosti / obrazu
  captions           jsonb NOT NULL DEFAULT '{}'::jsonb,  -- {"instagram": "...", "facebook": "...", "youtube": {"title","description"}}
  brand_allowed      boolean NOT NULL DEFAULT false,      -- smí v dílu zaznít MotoGo24 (prvních N dílů ne)
  duration_s         numeric,
  video_path         text,
  thumb_path         text,
  srt_path           text,
  cost_czk           numeric NOT NULL DEFAULT 0,
  publish_at         timestamptz,
  error              text,
  version            integer NOT NULL DEFAULT 1,
  script_approved_at timestamptz,
  script_approved_by uuid,
  video_approved_at  timestamptz,
  video_approved_by  uuid,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (series_id, number)
);
CREATE INDEX IF NOT EXISTS mkt_episodes_status_idx ON public.mkt_episodes (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.mkt_episode_shots (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id   uuid NOT NULL REFERENCES public.mkt_episodes(id) ON DELETE CASCADE,
  idx          integer NOT NULL,
  location_key text NOT NULL DEFAULT '',
  characters   text[] NOT NULL DEFAULT '{}',
  action       text NOT NULL DEFAULT '',       -- co se v záběru děje (česky, pro majitele)
  camera       text NOT NULL DEFAULT '',
  dialogue     jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{"speaker": "baba", "text": "…"}]
  prompt       text NOT NULL DEFAULT '',       -- anglické zadání pohybu pro video nástroj
  duration_s   numeric NOT NULL DEFAULT 5,
  clip_path    text,
  audio_path   text,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'generating', 'done', 'failed', 'redo')),
  attempts     integer NOT NULL DEFAULT 0,
  task_id      text,
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,  -- časování titulků, jednotky účtované video nástrojem…
  redo_note    text,
  error        text,
  cost_czk     numeric NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (episode_id, idx)
);

-- Rozhodnutí majitele (schválit / předělat s komentářem / zahodit) — zůstávají jako paměť pro scenáristu
CREATE TABLE IF NOT EXISTS public.mkt_episode_reviews (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.mkt_episodes(id) ON DELETE CASCADE,
  shot_id    uuid REFERENCES public.mkt_episode_shots(id) ON DELETE SET NULL,
  stage      text NOT NULL CHECK (stage IN ('script', 'video')),
  verdict    text NOT NULL CHECK (verdict IN ('approve', 'redo', 'reject')),
  comment    text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mkt_episode_reviews_ep_idx ON public.mkt_episode_reviews (episode_id, created_at DESC);

-- Kánon: co se v seriálu už stalo a platí (fakta, události, opakované vtipy, pravidla z komentářů majitele)
CREATE TABLE IF NOT EXISTS public.mkt_canon (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id  uuid NOT NULL REFERENCES public.mkt_series(id) ON DELETE CASCADE,
  episode_id uuid REFERENCES public.mkt_episodes(id) ON DELETE SET NULL,
  kind       text NOT NULL CHECK (kind IN ('fact', 'event', 'gag', 'rule')),
  body       text NOT NULL,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Fronta práce pro pracovníka (GitHub Actions): psaní scénářů, výroba videa, reklamy, měření
CREATE TABLE IF NOT EXISTS public.mkt_jobs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         text NOT NULL CHECK (kind IN ('seed', 'ideas', 'script', 'revise', 'produce', 'reshoot',
                 'ads_sync', 'ads_run', 'ads_apply', 'ads_rollback', 'measure')),
  episode_id   uuid REFERENCES public.mkt_episodes(id) ON DELETE CASCADE,
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  status       text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'canceled')),
  attempts     integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 2,
  run_after    timestamptz NOT NULL DEFAULT now(),
  locked_at    timestamptz,
  locked_by    text,
  result       jsonb,
  error        text,
  cost_czk     numeric NOT NULL DEFAULT 0,
  created_by   uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  started_at   timestamptz,
  finished_at  timestamptz
);
CREATE INDEX IF NOT EXISTS mkt_jobs_queue_idx ON public.mkt_jobs (status, run_after) WHERE status IN ('queued', 'running');
