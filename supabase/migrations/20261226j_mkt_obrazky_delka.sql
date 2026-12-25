-- =============================================================================
-- MARKETING j: obrázky scén před videem, délka dílu, výchozí hlas
--
-- (1) mezi scénář a video přibyl krok: scénář schválen → drawing (kreslí se obrázek ke každému záběru)
--     → images_review (majitel obrázky schválí / vrátí s komentářem) → producing (z obrázků vznikne video).
--     Od hotového videa se jde vrátit k obrázku záběru, od obrázků ke scénáři.
-- (2) mkt_episodes.target_s = délka dílu v sekundách zvolená při zadání (výchozí studio.target_seconds = 30).
-- (3) úloha „voice“: pracovník najde v knihovně ElevenLabs hlas pro Babu (a Rány), uloží ukázku.
-- (4) bible řeči: Baba mluví převážně v infinitivech (zadání majitele 2026-12-25).
-- Idempotentní. STATE 1, 2, 3, 6.
-- =============================================================================

ALTER TABLE public.mkt_episodes ADD COLUMN IF NOT EXISTS target_s integer;
ALTER TABLE public.mkt_episodes ADD COLUMN IF NOT EXISTS images_approved_at timestamptz;
ALTER TABLE public.mkt_episodes ADD COLUMN IF NOT EXISTS images_approved_by uuid;
ALTER TABLE public.mkt_episodes DROP CONSTRAINT IF EXISTS mkt_episodes_status_check;
ALTER TABLE public.mkt_episodes ADD CONSTRAINT mkt_episodes_status_check CHECK (status IN ('idea', 'script_draft',
  'script_review', 'drawing', 'images_review', 'producing', 'video_review', 'approved', 'scheduled', 'published', 'rejected', 'failed'));

ALTER TABLE public.mkt_episode_shots ADD COLUMN IF NOT EXISTS image_prompt text NOT NULL DEFAULT '';  -- anglické zadání prvního okamžiku záběru
ALTER TABLE public.mkt_episode_shots ADD COLUMN IF NOT EXISTS image_path text;
ALTER TABLE public.mkt_episode_shots ADD COLUMN IF NOT EXISTS image_status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.mkt_episode_shots ADD COLUMN IF NOT EXISTS image_task_id text;
ALTER TABLE public.mkt_episode_shots ADD COLUMN IF NOT EXISTS image_note text;                         -- výhrada majitele k obrázku
ALTER TABLE public.mkt_episode_shots ADD COLUMN IF NOT EXISTS image_error text;
ALTER TABLE public.mkt_episode_shots DROP CONSTRAINT IF EXISTS mkt_episode_shots_image_status_check;
ALTER TABLE public.mkt_episode_shots ADD CONSTRAINT mkt_episode_shots_image_status_check
  CHECK (image_status IN ('pending', 'generating', 'done', 'failed', 'redo'));
GRANT UPDATE (image_prompt) ON public.mkt_episode_shots TO authenticated;

ALTER TABLE public.mkt_episode_reviews DROP CONSTRAINT IF EXISTS mkt_episode_reviews_stage_check;
ALTER TABLE public.mkt_episode_reviews ADD CONSTRAINT mkt_episode_reviews_stage_check CHECK (stage IN ('script', 'images', 'video'));
ALTER TABLE public.mkt_jobs DROP CONSTRAINT IF EXISTS mkt_jobs_kind_check;
ALTER TABLE public.mkt_jobs ADD CONSTRAINT mkt_jobs_kind_check CHECK (kind IN ('seed', 'voice', 'ideas', 'script', 'revise',
  'images', 'produce', 'reshoot', 'ads_sync', 'ads_run', 'ads_apply', 'ads_rollback', 'measure'));

-- Nová nastavení výroby (co majitel už uložil, zůstává)
UPDATE public.mkt_settings SET updated_at = now(), value = '{"target_seconds": 30, "image_model": "kling-4.0", "image_unit_usd": 0.0039,
  "say_dict": "MotoGo24 = motogou dvacet čtyři\nMotoGo = motogou"}'::jsonb || value
 WHERE key = 'studio' AND NOT value ?& ARRAY['target_seconds', 'image_model', 'image_unit_usd', 'say_dict'];

-- Délka dílu: zadaná, jinak z nastavení, vždy 15–90 s
CREATE OR REPLACE FUNCTION public._mkt_target_s(p_target_s integer)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT LEAST(90, GREATEST(15, COALESCE(p_target_s,
    (SELECT CASE WHEN value ->> 'target_seconds' ~ '^[0-9]{1,3}$' THEN (value ->> 'target_seconds')::integer END
       FROM mkt_settings WHERE key = 'studio'), 30)));
$$;
REVOKE ALL ON FUNCTION public._mkt_target_s(integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mkt_enqueue(p_kind text, p_episode uuid DEFAULT NULL, p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_kind NOT IN ('seed', 'voice', 'ideas', 'ads_sync', 'ads_run', 'measure') THEN
    RETURN jsonb_build_object('success', false, 'error', 'kind_not_allowed');
  END IF;
  SELECT id INTO v_id FROM mkt_jobs WHERE kind = p_kind AND status IN ('queued', 'running') LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN jsonb_build_object('success', true, 'job_id', v_id, 'already', true); END IF;
  INSERT INTO mkt_jobs (kind, episode_id, payload, created_by)
  VALUES (p_kind, p_episode, COALESCE(p_payload, '{}'::jsonb), auth.uid()) RETURNING id INTO v_id;
  RETURN jsonb_build_object('success', true, 'job_id', v_id);
END $$;

-- Nový díl a nápad → scénář: navíc délka dílu (starší volání bez ní platí dál)
DROP FUNCTION IF EXISTS public.mkt_episode_create(uuid, text, text);
CREATE OR REPLACE FUNCTION public.mkt_episode_create(p_series uuid, p_format text DEFAULT 'episode', p_seed text DEFAULT '',
  p_target_s integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_no integer; v_free integer;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_format NOT IN ('episode', 'tip', 'quote') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_format'); END IF;
  IF NOT EXISTS (SELECT 1 FROM mkt_series WHERE id = p_series) THEN RETURN jsonb_build_object('success', false, 'error', 'series_not_found'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_episode_no:' || p_series::text));
  SELECT COALESCE(max(number), 0) + 1 INTO v_no FROM mkt_episodes WHERE series_id = p_series;
  SELECT COALESCE((value ->> 'brand_free_episodes')::integer, 10) INTO v_free FROM mkt_settings WHERE key = 'studio';
  INSERT INTO mkt_episodes (series_id, number, format, seed, status, brand_allowed, target_s, created_by)
  VALUES (p_series, v_no, p_format, COALESCE(btrim(p_seed), ''), 'script_draft', v_no > COALESCE(v_free, 10),
          public._mkt_target_s(p_target_s), auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES ('script', v_id, auth.uid());
  RETURN jsonb_build_object('success', true, 'episode_id', v_id, 'number', v_no);
END $$;

DROP FUNCTION IF EXISTS public.mkt_episode_write(uuid, text);
CREATE OR REPLACE FUNCTION public.mkt_episode_write(p_episode uuid, p_seed text DEFAULT NULL,
  p_target_s integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e mkt_episodes%ROWTYPE; v_no integer; v_free integer;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO e FROM mkt_episodes WHERE id = p_episode FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF e.status <> 'idea' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', e.status); END IF;
  v_no := e.number;
  IF v_no IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('mkt_episode_no:' || e.series_id::text));
    SELECT COALESCE(max(number), 0) + 1 INTO v_no FROM mkt_episodes WHERE series_id = e.series_id;
  END IF;
  SELECT COALESCE((value ->> 'brand_free_episodes')::integer, 10) INTO v_free FROM mkt_settings WHERE key = 'studio';
  UPDATE mkt_episodes SET status = 'script_draft', number = v_no, brand_allowed = v_no > COALESCE(v_free, 10),
         seed = CASE WHEN COALESCE(btrim(p_seed), '') <> '' THEN btrim(p_seed) ELSE seed END,
         target_s = public._mkt_target_s(COALESCE(p_target_s, target_s)),
         error = NULL, updated_at = now() WHERE id = p_episode;
  INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES ('script', p_episode, auth.uid());
  RETURN jsonb_build_object('success', true, 'number', v_no);
END $$;

-- Díl ve stavu „failed“ zkusit znovu od místa, kde se zastavil (scénář, obrázky, nebo video)
CREATE OR REPLACE FUNCTION public.mkt_episode_retry(p_episode uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e mkt_episodes%ROWTYPE; v_kind text;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO e FROM mkt_episodes WHERE id = p_episode FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF e.status <> 'failed' THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', e.status); END IF;
  IF EXISTS (SELECT 1 FROM mkt_jobs WHERE episode_id = p_episode AND status IN ('queued', 'running')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_running');
  END IF;
  IF e.script_approved_at IS NOT NULL AND e.images_approved_at IS NULL THEN
    v_kind := 'images';
    UPDATE mkt_episodes SET status = 'drawing', error = NULL, updated_at = now() WHERE id = p_episode;
  ELSIF e.script_approved_at IS NOT NULL THEN
    v_kind := CASE WHEN e.video_path IS NULL THEN 'produce' ELSE 'reshoot' END;
    UPDATE mkt_episodes SET status = 'producing', error = NULL, updated_at = now() WHERE id = p_episode;
  ELSE
    v_kind := 'script';
    UPDATE mkt_episodes SET status = 'script_draft', error = NULL, updated_at = now() WHERE id = p_episode;
  END IF;
  INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES (v_kind, p_episode, auth.uid());
  RETURN jsonb_build_object('success', true, 'kind', v_kind);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['mkt_episode_create(uuid, text, text, integer)', 'mkt_episode_write(uuid, text, integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
