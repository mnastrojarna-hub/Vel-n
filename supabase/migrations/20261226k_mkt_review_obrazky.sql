-- =============================================================================
-- MARKETING k: rozhodnutí majitele nad scénářem, OBRÁZKY a videem (mkt_episode_review) + řeč Baby + hledání hlasu
-- Navazuje na 20261226j. Signatura beze změny. Idempotentní. STATE 3, 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.mkt_episode_review(p_episode uuid, p_stage text, p_verdict text,
  p_comment text DEFAULT '', p_shot uuid DEFAULT NULL, p_shots jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e mkt_episodes%ROWTYPE; v_comment text := COALESCE(btrim(p_comment), '');
  v_many boolean := p_shots IS NOT NULL AND jsonb_typeof(p_shots) = 'array' AND jsonb_array_length(p_shots) > 0;
BEGIN
  IF NOT public.mkt_is_manager() THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_stage NOT IN ('script', 'images', 'video') OR p_verdict NOT IN ('approve', 'redo', 'reject') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  SELECT * INTO e FROM mkt_episodes WHERE id = p_episode FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  -- zahodit jde nápad i rozpracovaný díl v kterékoli fázi; naplánovaný se musí nejdřív odplánovat
  IF p_verdict = 'reject' THEN
    IF e.status IN ('scheduled', 'published', 'rejected') THEN
      RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', e.status);
    END IF;
  ELSIF NOT (CASE p_stage
      WHEN 'script' THEN e.status = 'script_review' OR (p_verdict = 'redo' AND e.status = 'images_review')
      WHEN 'images' THEN e.status = 'images_review' OR (p_verdict = 'redo' AND e.status = 'video_review')
      ELSE e.status = 'video_review' END) THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', e.status);
  END IF;
  IF v_many AND (p_stage = 'script' OR p_verdict <> 'redo') THEN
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
  IF p_stage = 'images' AND p_verdict = 'approve' AND EXISTS (SELECT 1 FROM mkt_episode_shots
       WHERE episode_id = p_episode AND (image_path IS NULL OR image_status <> 'done')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'images_missing');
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
    UPDATE mkt_episodes SET status = 'drawing', script_approved_at = now(), script_approved_by = auth.uid(),
           images_approved_at = NULL, error = NULL, updated_at = now() WHERE id = p_episode;
    INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES ('images', p_episode, auth.uid());
  ELSIF p_stage = 'script' AND p_verdict = 'redo' THEN
    UPDATE mkt_episodes SET status = 'script_draft', version = version + 1, script_approved_at = NULL,
           images_approved_at = NULL, updated_at = now() WHERE id = p_episode;
    INSERT INTO mkt_jobs (kind, episode_id, payload, created_by)
    VALUES ('revise', p_episode, jsonb_build_object('comment', v_comment, 'shot_id', p_shot), auth.uid());
  ELSIF p_stage = 'images' AND p_verdict = 'approve' THEN
    UPDATE mkt_episodes SET status = 'producing', images_approved_at = now(), images_approved_by = auth.uid(),
           error = NULL, updated_at = now() WHERE id = p_episode;
    INSERT INTO mkt_jobs (kind, episode_id, created_by) VALUES ('produce', p_episode, auth.uid());
  ELSIF p_stage = 'images' THEN   -- redo: vyjmenované záběry, jeden, nebo všechny; hotové video záběru přestává platit
    UPDATE mkt_episode_shots s SET image_status = 'redo', updated_at = now(), redo_note = NULL,
           image_note = COALESCE((SELECT NULLIF(btrim(x ->> 'comment'), '') FROM jsonb_array_elements(p_shots) x
                                   WHERE v_many AND (x ->> 'id')::uuid = s.id LIMIT 1), v_comment),
           status = CASE WHEN s.clip_path IS NULL THEN s.status ELSE 'redo' END
     WHERE s.episode_id = p_episode
       AND CASE WHEN v_many THEN s.id IN (SELECT (x ->> 'id')::uuid FROM jsonb_array_elements(p_shots) x)
                ELSE p_shot IS NULL OR s.id = p_shot END;
    UPDATE mkt_episodes SET status = 'drawing', version = version + 1, images_approved_at = NULL, updated_at = now() WHERE id = p_episode;
    INSERT INTO mkt_jobs (kind, episode_id, payload, created_by)
    VALUES ('images', p_episode, jsonb_build_object('comment', v_comment), auth.uid());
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

-- Bible řeči: infinitivy jako hlavní znak (jen když majitel větu ve Velínu mezitím sám nezměnil)
UPDATE public.mkt_docs SET updated_at = now(), body = replace(body,
  '5. Sloveso často v infinitivu, hlavně v zápalu: „Já opravit. Ty držet. Koza hlídat.“',
  '5. Sloveso většinou v infinitivu — zhruba ve dvou větách ze tří: „Já opravit. Ty držet. Koza
   hlídat. Proč ty kupovat nový?“ Ostatní věty jsou bez slovesa („Já profesionál.“) nebo
   s chybným tvarem. Celá replika nikdy není gramaticky správně.')
 WHERE slug = 'bible-projev' AND position('5. Sloveso často v infinitivu, hlavně v zápalu:' IN body) > 0;

-- První hledání hlasu (pracovník ho vyřídí při nejbližším běhu, i když je Marketing vypnutý)
INSERT INTO public.mkt_jobs (kind, payload)
SELECT 'voice', '{"source": "sql"}'::jsonb
 WHERE EXISTS (SELECT 1 FROM public.mkt_assets WHERE key = 'baba' AND voice_id = '')
   AND NOT EXISTS (SELECT 1 FROM public.mkt_jobs WHERE kind = 'voice');
