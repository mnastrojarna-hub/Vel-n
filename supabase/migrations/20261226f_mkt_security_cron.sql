-- =============================================================================
-- MARKETING f (6/7): zabezpečení tabulek, funkce pro server, plánovač
--
-- RLS: vše čte jen obsluha Marketingu (mkt_is_manager). Přímý zápis z Velínu jen do obsahu
-- (předlohy, karty postav, kánon, pravidla, texty dílu); stavy, fronta, příspěvky, reklamy a měření
-- zapisuje výhradně server (service_role) nebo RPC. Plánovač mkt-tick běží každých 5 minut a při
-- vypnutém hlavním vypínači nedělá nic. Idempotentní. STATE 3, 5, 6.
-- =============================================================================

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mkt_series', 'mkt_docs', 'mkt_assets', 'mkt_canon', 'mkt_episodes', 'mkt_episode_shots',
    'mkt_episode_reviews', 'mkt_jobs', 'mkt_posts', 'mkt_post_metrics', 'mkt_ad_accounts', 'mkt_ad_snapshots',
    'mkt_ad_runs', 'mkt_ad_proposals', 'mkt_ad_changes', 'mkt_ad_rules', 'mkt_weather_daily', 'mkt_daily_facts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_manager_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (public.mkt_is_manager())', t || '_manager_select', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
  -- obsah, který obsluha upravuje přímo ve Velínu
  FOREACH t IN ARRAY ARRAY['mkt_docs', 'mkt_assets', 'mkt_canon', 'mkt_ad_rules'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_manager_write', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL USING (public.mkt_is_manager()) WITH CHECK (public.mkt_is_manager())', t || '_manager_write', t);
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;
GRANT ALL ON public.mkt_settings TO service_role;

-- Texty dílu a záběru smí obsluha upravit přímo (jen vyjmenované sloupce; stavy mění RPC)
DROP POLICY IF EXISTS mkt_episodes_manager_update ON public.mkt_episodes;
CREATE POLICY mkt_episodes_manager_update ON public.mkt_episodes FOR UPDATE
  USING (public.mkt_is_manager()) WITH CHECK (public.mkt_is_manager());
GRANT UPDATE (title, logline, seed, captions, brand_allowed) ON public.mkt_episodes TO authenticated;
DROP POLICY IF EXISTS mkt_episode_shots_manager_update ON public.mkt_episode_shots;
CREATE POLICY mkt_episode_shots_manager_update ON public.mkt_episode_shots FOR UPDATE
  USING (public.mkt_is_manager()) WITH CHECK (public.mkt_is_manager());
GRANT UPDATE (action, camera, dialogue, prompt) ON public.mkt_episode_shots TO authenticated;
-- Styl seriálu (pevný odstavec vkládaný do každého záběru) upravuje obsluha v Předlohách
DROP POLICY IF EXISTS mkt_series_manager_update ON public.mkt_series;
CREATE POLICY mkt_series_manager_update ON public.mkt_series FOR UPDATE
  USING (public.mkt_is_manager()) WITH CHECK (public.mkt_is_manager());
GRANT UPDATE (name, style_prompt, negative_prompt) ON public.mkt_series TO authenticated;

-- ── Funkce pro server (pracovník, edge funkce) ───────────────────────────────
-- Pracovník si vezme práci z fronty (uvízlá „running“ déle než 45 minut se vrací do fronty)
CREATE OR REPLACE FUNCTION public.mkt_claim_jobs(p_worker text, p_limit integer DEFAULT 5)
RETURNS SETOF public.mkt_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE mkt_jobs SET status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'queued' END,
         error = COALESCE(error, 'worker_timeout'), locked_at = NULL, locked_by = NULL,
         finished_at = CASE WHEN attempts >= max_attempts THEN now() ELSE finished_at END
   WHERE status = 'running' AND locked_at < now() - interval '45 minutes';
  RETURN QUERY
  UPDATE mkt_jobs j SET status = 'running', attempts = j.attempts + 1, locked_at = now(),
         locked_by = left(COALESCE(p_worker, 'worker'), 80), started_at = now()
   WHERE j.id IN (SELECT id FROM mkt_jobs WHERE status = 'queued' AND run_after <= now()
                   ORDER BY created_at LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 5), 20)) FOR UPDATE SKIP LOCKED)
  RETURNING j.*;
END $$;

-- Publikátor si vezme příspěvky, kterým nastal čas (a rozpracované, na které se má podívat znovu)
CREATE OR REPLACE FUNCTION public.mkt_claim_due_posts(p_limit integer DEFAULT 6)
RETURNS SETOF public.mkt_posts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  UPDATE mkt_posts p SET status = 'publishing', updated_at = now(),
         attempts = p.attempts + CASE WHEN p.status = 'scheduled' THEN 1 ELSE 0 END
   WHERE p.id IN (SELECT id FROM mkt_posts
                   WHERE (status = 'scheduled' AND publish_at <= now())
                      OR (status = 'publishing' AND updated_at < now() - interval '4 minutes')
                   ORDER BY publish_at LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 6), 20)) FOR UPDATE SKIP LOCKED)
  RETURNING p.*;
END $$;

-- Plánovač: při vypnutém hlavním vypínači nic. Jinak (1) publikace příspěvků, kterým nastal čas,
-- (2) denní měření a statistiky, (3) běh správce kampaní ve zvolené dny, (4) probuzení pracovníka.
CREATE OR REPLACE FUNCTION public.mkt_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text; v_key text; v_ads jsonb; v_rt jsonb; v_now timestamp := now() AT TIME ZONE 'Europe/Prague';
  v_today date := (now() AT TIME ZONE 'Europe/Prague')::date;
BEGIN
  IF NOT COALESCE((SELECT (value ->> 'enabled')::boolean FROM mkt_settings WHERE key = 'master'), false) THEN RETURN; END IF;
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  IF COALESCE(v_url, '') = '' OR COALESCE(v_key, '') = '' THEN
    RAISE WARNING 'mkt_tick: app_settings supabase_url/service_role_key chybí'; RETURN;
  END IF;
  SELECT value INTO v_ads FROM mkt_settings WHERE key = 'ads';
  SELECT value INTO v_rt FROM mkt_settings WHERE key = 'runtime';
  v_rt := COALESCE(v_rt, '{}'::jsonb);

  IF EXISTS (SELECT 1 FROM mkt_posts WHERE (status = 'scheduled' AND publish_at <= now())
              OR (status = 'publishing' AND updated_at < now() - interval '4 minutes')) THEN
    PERFORM net.http_post(url := v_url || '/functions/v1/mkt-publish',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
      body := '{"action":"publish"}'::jsonb, timeout_milliseconds := 55000);
  END IF;

  IF extract(hour FROM v_now) >= 4 AND COALESCE(v_rt ->> 'daily_on', '') <> v_today::text THEN
    INSERT INTO mkt_jobs (kind, payload) SELECT 'measure', '{"source":"cron"}'::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM mkt_jobs WHERE kind = 'measure' AND status IN ('queued', 'running'));
    PERFORM net.http_post(url := v_url || '/functions/v1/mkt-publish',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
      body := '{"action":"metrics"}'::jsonb, timeout_milliseconds := 55000);
    v_rt := v_rt || jsonb_build_object('daily_on', v_today::text);
  END IF;

  IF COALESCE(v_ads -> 'run_days', '[]'::jsonb) @> to_jsonb(extract(isodow FROM v_now)::integer)
     AND extract(hour FROM v_now) >= COALESCE((v_ads ->> 'run_hour')::integer, 6)
     AND COALESCE(v_rt ->> 'ads_run_on', '') <> v_today::text THEN
    INSERT INTO mkt_jobs (kind, payload) SELECT 'ads_run', '{"trigger":"cron"}'::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM mkt_jobs WHERE kind = 'ads_run' AND status IN ('queued', 'running'));
    v_rt := v_rt || jsonb_build_object('ads_run_on', v_today::text);
  END IF;

  -- čeká práce a pracovník nebyl buzen posledních 10 minut → probudit (edge mkt-admin spustí GitHub workflow)
  IF EXISTS (SELECT 1 FROM mkt_jobs WHERE status = 'queued' AND run_after <= now())
     AND COALESCE((v_rt ->> 'kick_at')::timestamptz, 'epoch'::timestamptz) < now() - interval '10 minutes' THEN
    v_rt := v_rt || jsonb_build_object('kick_at', now());
    PERFORM net.http_post(url := v_url || '/functions/v1/mkt-admin',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
      body := '{"action":"kick","source":"cron"}'::jsonb, timeout_milliseconds := 20000);
  END IF;

  INSERT INTO mkt_settings (key, value) VALUES ('runtime', v_rt)
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
   WHERE mkt_settings.value IS DISTINCT FROM EXCLUDED.value;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['mkt_enqueue(text, uuid, jsonb)', 'mkt_episode_create(uuid, text, text)',
    'mkt_episode_review(uuid, text, text, text, uuid, jsonb)', 'mkt_episode_schedule(uuid, timestamptz, text[])',
    'mkt_episode_unschedule(uuid)', 'mkt_episode_write(uuid, text)', 'mkt_episode_retry(uuid)',
    'mkt_proposal_decide(uuid, text)', 'mkt_proposal_rollback(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['mkt_claim_jobs(text, integer)', 'mkt_claim_due_posts(integer)', 'mkt_tick()',
    'mkt_day_summary(date, date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- Živé obnovování ve Velínu (díly, fronta, příspěvky, návrhy správce)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mkt_episodes', 'mkt_jobs', 'mkt_posts', 'mkt_ad_proposals'] LOOP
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

DO $$
BEGIN
  BEGIN
    PERFORM cron.unschedule('mkt-tick');
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  PERFORM cron.schedule('mkt-tick', '*/5 * * * *', $cron$ SELECT public.mkt_tick(); $cron$);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'cron.schedule selhalo (pg_cron nedostupné?): %', SQLERRM;
END $$;
