-- Marketing: nezávislá kontrola obrázků scén (pracovník: nakreslit → porovnat se scénářem → opravit → znovu).
-- Jen data, žádná změna struktury: výsledek kontroly je v mkt_episode_shots.meta.image_check, místa dílu
-- v mkt_episodes.script.art.

-- 1) Vesnice leží ve vysokých horách severního Pákistánu — výchozí popis sváděl ke kreslení afrických akácií.
UPDATE public.mkt_assets
   SET prompt = 'A small dusty village high in the mountains of northern Pakistan: flat-roofed mud-brick and stone houses, a dirt lane, a few tall poplars and apricot trees, dry-stone walls, chickens, bare rocky peaks close behind.',
       updated_at = now()
 WHERE key = 'vesnice'
   AND prompt = 'A dusty rural village in Pakistan: mud-brick houses, a dirt road, a few acacia trees, chickens, late afternoon sun.';

-- 2) Díly, které čekají na schválení obrázků nakreslených ještě BEZ kontroly, se nakreslí znovu s kontrolou.
WITH eps AS (
  UPDATE public.mkt_episodes e
     SET status = 'drawing', version = e.version + 1, error = NULL, updated_at = now()
   WHERE e.status = 'images_review'
     AND NOT EXISTS (SELECT 1 FROM public.mkt_episode_shots s WHERE s.episode_id = e.id AND s.meta ? 'image_check')
     AND NOT EXISTS (SELECT 1 FROM public.mkt_jobs j WHERE j.episode_id = e.id AND j.status IN ('queued', 'running'))
  RETURNING e.id
), sh AS (
  UPDATE public.mkt_episode_shots s
     SET image_status = 'redo', image_note = NULL, image_error = NULL, image_task_id = NULL, updated_at = now()
    FROM eps WHERE s.episode_id = eps.id
  RETURNING s.episode_id
)
INSERT INTO public.mkt_jobs (kind, episode_id, payload)
SELECT 'images', eps.id, '{"source": "sql-kontrola"}'::jsonb FROM eps;
