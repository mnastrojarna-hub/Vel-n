-- 20261230a_mkt_run_hours.sql
-- Marketing — vyhodnocení kampaní může mít pro každý den vlastní hodinu (majitel 2026-12-27:
-- „ta kontrola těch kampaní bude ve čtvrtek večer“). mkt_settings.ads.run_hours = {"4": 18}:
-- čtvrtek od 18:00 (Praha); den bez záznamu bere společnou ads.run_hour jako dosud (pondělí ráno).
-- V mkt_tick se mění jen podmínka hodiny u běhu správce kampaní, zbytek je beze změny. Idempotentní.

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
     AND extract(hour FROM v_now) >= COALESCE((v_ads -> 'run_hours' ->> (extract(isodow FROM v_now)::integer)::text)::integer,
                                              (v_ads ->> 'run_hour')::integer, 6)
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

UPDATE public.mkt_settings
   SET value = jsonb_set(value, '{run_hours}', '{"4": 18}'::jsonb)
 WHERE key = 'ads' AND NOT (value ? 'run_hours');
