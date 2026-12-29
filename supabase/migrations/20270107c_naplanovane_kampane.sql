-- Naplánované hromadné zprávy (majitel 2026-12-29: „dodělat, ale zatím nic neposílat“).
-- Kampaň s termínem se dosud jen uložila a nikdy neodešla. Teď ji v daný čas spustí server — ale JEN když majitel zapne
-- hlavní vypínač. Po nasazení je VYPNUTO a neodejde nic.
--  • Zapnout smí jen majitel (superadmin), vypnout kdokoli z obsluhy (Velín → Zprávy → Kampaně).
--  • Kampaně založené PŘED zapnutím se nikdy neodešlou samy (`since`) — ani ty, co v databázi čekají dnes.
--  • Termín starší než 12 hodin propadne (kampaň na sobotu ráno nesmí odejít v neděli).
--  • Komu se posílá, rozhoduje dál edge send-broadcast: jen zákazníci se souhlasem s marketingem i s daným kanálem.

ALTER TABLE public.broadcast_campaigns ADD COLUMN IF NOT EXISTS last_run_at timestamptz;
COMMENT ON COLUMN public.broadcast_campaigns.last_run_at IS 'Kdy server naplánovanou kampaň naposledy spustil (broadcast_tick)';

CREATE OR REPLACE FUNCTION public.broadcast_tick() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_set jsonb; v_since timestamptz; v_url text; v_key text; c record; n integer := 0;
BEGIN
  SELECT value INTO v_set FROM app_settings WHERE key = 'broadcast_schedule';
  IF v_set->'enabled' IS DISTINCT FROM 'true'::jsonb OR COALESCE(v_set->>'since', '') = '' THEN RETURN 0; END IF;
  v_since := (v_set->>'since')::timestamptz;
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  IF v_url IS NULL OR v_key IS NULL THEN RETURN 0; END IF;

  -- běh spadl uprostřed → vrátit do fronty; komu už zpráva odešla, tomu podruhé nepůjde (send-broadcast čte message_log)
  UPDATE broadcast_campaigns SET status = 'scheduled'
   WHERE status = 'sending' AND scheduled_at IS NOT NULL AND created_at >= v_since AND last_run_at < now() - interval '15 minutes';

  FOR c IN
    SELECT id FROM broadcast_campaigns
     WHERE status = 'scheduled' AND created_at >= v_since
       AND scheduled_at <= now() AND scheduled_at > now() - interval '12 hours'
       AND (last_run_at IS NULL OR last_run_at < now() - interval '4 minutes')
     ORDER BY scheduled_at LIMIT 3 FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE broadcast_campaigns SET last_run_at = now() WHERE id = c.id;
    PERFORM net.http_post(url := v_url || '/functions/v1/send-broadcast',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
      body := jsonb_build_object('campaign_id', c.id, 'scheduled', true), timeout_milliseconds := 55000);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.broadcast_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.broadcast_tick() TO service_role;

CREATE OR REPLACE FUNCTION public.admin_set_broadcast_schedule(p_enabled boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_old jsonb; v_new jsonb;
BEGIN
  IF NOT COALESCE(CASE WHEN p_enabled THEN public.is_superadmin() ELSE public.is_admin() END, false) THEN
    RETURN jsonb_build_object('success', false, 'error', CASE WHEN p_enabled THEN 'owner_only' ELSE 'forbidden' END);
  END IF;
  SELECT value INTO v_old FROM app_settings WHERE key = 'broadcast_schedule' FOR UPDATE;
  -- už zapnuto → nechat původní okamžik zapnutí (jinak by druhé klepnutí vyřadilo mezitím naplánované kampaně)
  IF COALESCE(p_enabled, false) AND v_old->'enabled' = 'true'::jsonb THEN RETURN v_old || jsonb_build_object('success', true); END IF;
  v_new := CASE WHEN COALESCE(p_enabled, false) THEN jsonb_build_object('enabled', true, 'since', now()) ELSE jsonb_build_object('enabled', false) END;
  INSERT INTO app_settings (key, value, updated_at) VALUES ('broadcast_schedule', v_new, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  INSERT INTO admin_audit_log (admin_id, action, entity_type, old_data, new_data)
  VALUES (auth.uid(), 'broadcast_schedule_set', 'app_settings', v_old, v_new);
  RETURN v_new || jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.admin_set_broadcast_schedule(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_broadcast_schedule(boolean) TO authenticated, service_role;

INSERT INTO public.app_settings (key, value) VALUES ('broadcast_schedule', '{"enabled": false}'::jsonb) ON CONFLICT (key) DO NOTHING;

DO $$
BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'broadcast-tick';
  PERFORM cron.schedule('broadcast-tick', '*/5 * * * *', 'SELECT public.broadcast_tick()');
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'broadcast-tick: %', SQLERRM;
END $$;

-- NÁVRAT: SELECT cron.unschedule('broadcast-tick'); DROP FUNCTION public.broadcast_tick(), public.admin_set_broadcast_schedule(boolean);
--         DELETE FROM app_settings WHERE key = 'broadcast_schedule';
