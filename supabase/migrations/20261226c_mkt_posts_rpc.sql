-- =============================================================================
-- MARKETING c (3/7): příspěvky na sítě + přechody stavů dílu (RPC pro Velín a pracovníka)
-- Idempotentní. STATE 1, 2, 3, 6.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.mkt_posts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id   uuid REFERENCES public.mkt_episodes(id) ON DELETE SET NULL,
  network      text NOT NULL CHECK (network IN ('instagram', 'facebook', 'youtube')),
  title        text NOT NULL DEFAULT '',
  caption      text NOT NULL DEFAULT '',
  media_path   text NOT NULL DEFAULT '',     -- cesta v úložišti „marketing“
  thumb_path   text,
  publish_at   timestamptz NOT NULL,
  status       text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'publishing', 'published', 'failed', 'canceled')),
  attempts     integer NOT NULL DEFAULT 0,
  container_id text,                          -- rozpracované nahrání (Instagram kontejner, Facebook video)
  external_id  text,
  permalink    text,
  error        text,
  published_at timestamptz,
  created_by   uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (episode_id, network)
);
CREATE INDEX IF NOT EXISTS mkt_posts_due_idx ON public.mkt_posts (status, publish_at);

CREATE TABLE IF NOT EXISTS public.mkt_post_metrics (
  post_id    uuid NOT NULL REFERENCES public.mkt_posts(id) ON DELETE CASCADE,
  day        date NOT NULL,
  views      bigint, reach bigint, likes bigint, comments bigint, shares bigint, saves bigint,
  watch_s    numeric,
  raw        jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, day)
);

-- Zařazení práce z Velínu (jen vyjmenované druhy; výrobu videa a zápis do reklam spouští jen schválení)
CREATE OR REPLACE FUNCTION public.mkt_enqueue(p_kind text, p_episode uuid DEFAULT NULL, p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_kind NOT IN ('seed', 'ideas', 'ads_sync', 'ads_run', 'measure') THEN
    RETURN jsonb_build_object('success', false, 'error', 'kind_not_allowed');
  END IF;
  SELECT id INTO v_id FROM mkt_jobs WHERE kind = p_kind AND status IN ('queued', 'running') LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN jsonb_build_object('success', true, 'job_id', v_id, 'already', true); END IF;
  INSERT INTO mkt_jobs (kind, episode_id, payload, created_by)
  VALUES (p_kind, p_episode, COALESCE(p_payload, '{}'::jsonb), auth.uid()) RETURNING id INTO v_id;
  RETURN jsonb_build_object('success', true, 'job_id', v_id);
END $$;

-- Nový díl: námět (prázdný = scenárista vybere z dějové linky) → zařadí psaní scénáře
CREATE OR REPLACE FUNCTION public.mkt_episode_create(p_series uuid, p_format text DEFAULT 'episode', p_seed text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_no integer; v_free integer;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_format NOT IN ('episode', 'tip', 'quote') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_format'); END IF;
  IF NOT EXISTS (SELECT 1 FROM mkt_series WHERE id = p_series) THEN RETURN jsonb_build_object('success', false, 'error', 'series_not_found'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_episode_no:' || p_series::text));
  SELECT COALESCE(max(number), 0) + 1 INTO v_no FROM mkt_episodes WHERE series_id = p_series;
  SELECT COALESCE((value ->> 'brand_free_episodes')::integer, 10) INTO v_free FROM mkt_settings WHERE key = 'studio';
  INSERT INTO mkt_episodes (series_id, number, format, seed, status, brand_allowed, created_by)
  VALUES (p_series, v_no, p_format, COALESCE(btrim(p_seed), ''), 'script_draft', v_no > COALESCE(v_free, 10), auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES ('script', v_id, auth.uid());
  RETURN jsonb_build_object('success', true, 'episode_id', v_id, 'number', v_no);
END $$;

-- Rozhodnutí majitele nad scénářem (stage 'script') nebo hotovým videem (stage 'video')
-- p_shots = [{"id": "<záběr>", "comment": "<výhrada k záběru>"}] — přetočení několika záběrů najednou, každý se svým
-- komentářem (jen u videa; bez komentáře u záběru platí společný p_comment).
DROP FUNCTION IF EXISTS public.mkt_episode_review(uuid, text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.mkt_episode_review(p_episode uuid, p_stage text, p_verdict text,
  p_comment text DEFAULT '', p_shot uuid DEFAULT NULL, p_shots jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e mkt_episodes%ROWTYPE; v_comment text := COALESCE(btrim(p_comment), '');
  v_many boolean := p_shots IS NOT NULL AND jsonb_typeof(p_shots) = 'array' AND jsonb_array_length(p_shots) > 0;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_stage NOT IN ('script', 'video') OR p_verdict NOT IN ('approve', 'redo', 'reject') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  SELECT * INTO e FROM mkt_episodes WHERE id = p_episode FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  -- zahodit jde nápad i rozpracovaný díl v kterékoli fázi; naplánovaný se musí nejdřív odplánovat
  IF p_verdict = 'reject' THEN
    IF e.status IN ('scheduled', 'published', 'rejected') THEN
      RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', e.status);
    END IF;
  ELSIF (p_stage = 'script' AND e.status <> 'script_review') OR (p_stage = 'video' AND e.status <> 'video_review') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', e.status);
  END IF;
  IF v_many AND (p_stage <> 'video' OR p_verdict <> 'redo') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  IF v_many THEN
    -- každý vyjmenovaný záběr musí patřit k dílu a mít komentář (vlastní, nebo společný)
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_shots) x
                WHERE jsonb_typeof(x) <> 'object'
                   OR COALESCE(x ->> 'id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_shots) x
                WHERE NOT EXISTS (SELECT 1 FROM mkt_episode_shots s WHERE s.id = (x ->> 'id')::uuid AND s.episode_id = p_episode)) THEN
      RETURN jsonb_build_object('success', false, 'error', 'shot_not_found');
    END IF;
    IF v_comment = '' AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_shots) x WHERE COALESCE(btrim(x ->> 'comment'), '') = '') THEN
      RETURN jsonb_build_object('success', false, 'error', 'comment_required');
    END IF;
  ELSIF p_verdict = 'redo' AND v_comment = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'comment_required');
  END IF;
  IF p_shot IS NOT NULL AND NOT EXISTS (SELECT 1 FROM mkt_episode_shots WHERE id = p_shot AND episode_id = p_episode) THEN
    RETURN jsonb_build_object('success', false, 'error', 'shot_not_found');
  END IF;
  IF v_many THEN
    INSERT INTO mkt_episode_reviews (episode_id, shot_id, stage, verdict, comment, created_by)
    SELECT p_episode, (x ->> 'id')::uuid, p_stage, p_verdict, COALESCE(NULLIF(btrim(x ->> 'comment'), ''), v_comment), auth.uid()
      FROM jsonb_array_elements(p_shots) x;
  ELSE
    INSERT INTO mkt_episode_reviews (episode_id, shot_id, stage, verdict, comment, created_by)
    VALUES (p_episode, p_shot, p_stage, p_verdict, v_comment, auth.uid());
  END IF;

  IF p_verdict = 'reject' THEN
    UPDATE mkt_episodes SET status = 'rejected', updated_at = now() WHERE id = p_episode;
    UPDATE mkt_jobs SET status = 'canceled', finished_at = now() WHERE episode_id = p_episode AND status = 'queued';
  ELSIF p_stage = 'script' AND p_verdict = 'approve' THEN
    UPDATE mkt_episodes SET status = 'producing', script_approved_at = now(), script_approved_by = auth.uid(),
           error = NULL, updated_at = now() WHERE id = p_episode;
    INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES ('produce', p_episode, auth.uid());
  ELSIF p_stage = 'script' AND p_verdict = 'redo' THEN
    UPDATE mkt_episodes SET status = 'script_draft', version = version + 1, updated_at = now() WHERE id = p_episode;
    INSERT INTO mkt_jobs (kind, episode_id, payload, created_by)
    VALUES ('revise', p_episode, jsonb_build_object('comment', v_comment, 'shot_id', p_shot), auth.uid());
  ELSIF p_stage = 'video' AND p_verdict = 'approve' THEN
    UPDATE mkt_episodes SET status = 'approved', video_approved_at = now(), video_approved_by = auth.uid(),
           updated_at = now() WHERE id = p_episode;
  ELSE  -- video, redo: vyjmenované záběry (p_shots), jeden záběr (p_shot) nebo celé video
    IF v_many THEN
      UPDATE mkt_episode_shots s SET status = 'redo', updated_at = now(),
             redo_note = COALESCE(NULLIF(btrim(x ->> 'comment'), ''), v_comment)
        FROM jsonb_array_elements(p_shots) x
       WHERE s.episode_id = p_episode AND s.id = (x ->> 'id')::uuid;
    ELSE
      UPDATE mkt_episode_shots SET status = 'redo', redo_note = v_comment, updated_at = now()
       WHERE episode_id = p_episode AND (p_shot IS NULL OR id = p_shot);
    END IF;
    UPDATE mkt_episodes SET status = 'producing', version = version + 1, updated_at = now() WHERE id = p_episode;
    INSERT INTO mkt_jobs (kind, episode_id, payload, created_by)
    VALUES ('reshoot', p_episode, jsonb_build_object('comment', v_comment, 'shot_id', p_shot), auth.uid());
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;

-- Nápad → zadat scénář (díl dostane pořadové číslo). Jde i s upřesněním zadání.
CREATE OR REPLACE FUNCTION public.mkt_episode_write(p_episode uuid, p_seed text DEFAULT NULL)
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
         error = NULL, updated_at = now() WHERE id = p_episode;
  INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES ('script', p_episode, auth.uid());
  RETURN jsonb_build_object('success', true, 'number', v_no);
END $$;

-- Díl ve stavu „failed“ zkusit znovu od místa, kde se zastavil (scénář, nebo výroba videa).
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
  IF e.script_approved_at IS NOT NULL THEN
    v_kind := CASE WHEN e.video_path IS NULL THEN 'produce' ELSE 'reshoot' END;
    UPDATE mkt_episodes SET status = 'producing', error = NULL, updated_at = now() WHERE id = p_episode;
  ELSE
    v_kind := 'script';
    UPDATE mkt_episodes SET status = 'script_draft', error = NULL, updated_at = now() WHERE id = p_episode;
  END IF;
  INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES (v_kind, p_episode, auth.uid());
  RETURN jsonb_build_object('success', true, 'kind', v_kind);
END $$;

-- Naplánování schváleného dílu: jeden příspěvek na síť; popisek = p_captions[síť] nebo popisek dílu
CREATE OR REPLACE FUNCTION public.mkt_episode_schedule(p_episode uuid, p_publish_at timestamptz, p_networks text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e mkt_episodes%ROWTYPE; n text; v_cap text; v_title text;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO e FROM mkt_episodes WHERE id = p_episode FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF e.status NOT IN ('approved', 'scheduled') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', e.status); END IF;
  IF COALESCE(e.video_path, '') = '' THEN RETURN jsonb_build_object('success', false, 'error', 'no_video'); END IF;
  IF p_publish_at IS NULL OR p_publish_at < now() - interval '1 minute' THEN RETURN jsonb_build_object('success', false, 'error', 'time_in_past'); END IF;
  IF p_networks IS NULL OR array_length(p_networks, 1) IS NULL
     OR NOT p_networks <@ ARRAY['instagram', 'facebook', 'youtube'] THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_networks');
  END IF;
  IF EXISTS (SELECT 1 FROM mkt_posts WHERE episode_id = p_episode AND status IN ('publishing', 'published')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_publishing');
  END IF;
  DELETE FROM mkt_posts WHERE episode_id = p_episode AND status IN ('scheduled', 'failed', 'canceled');
  FOREACH n IN ARRAY p_networks LOOP
    IF n = 'youtube' THEN
      v_title := COALESCE(NULLIF(e.captions #>> '{youtube,title}', ''), e.title);
      v_cap := COALESCE(e.captions #>> '{youtube,description}', '');
    ELSE
      v_title := e.title;
      v_cap := COALESCE(e.captions ->> n, '');
    END IF;
    INSERT INTO mkt_posts (episode_id, network, title, caption, media_path, thumb_path, publish_at, created_by)
    VALUES (p_episode, n, left(v_title, 100), v_cap, e.video_path, e.thumb_path, p_publish_at, auth.uid());
  END LOOP;
  UPDATE mkt_episodes SET status = 'scheduled', publish_at = p_publish_at, updated_at = now() WHERE id = p_episode;
  RETURN jsonb_build_object('success', true);
END $$;

-- Zrušení naplánování (dokud se nezačalo publikovat) — díl se vrátí mezi schválené
CREATE OR REPLACE FUNCTION public.mkt_episode_unschedule(p_episode uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF EXISTS (SELECT 1 FROM mkt_posts WHERE episode_id = p_episode AND status IN ('publishing', 'published')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_publishing');
  END IF;
  UPDATE mkt_posts SET status = 'canceled', updated_at = now() WHERE episode_id = p_episode AND status = 'scheduled';
  UPDATE mkt_episodes SET status = 'approved', publish_at = NULL, updated_at = now()
   WHERE id = p_episode AND status = 'scheduled';
  RETURN jsonb_build_object('success', true);
END $$;
