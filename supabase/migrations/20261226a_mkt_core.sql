-- =============================================================================
-- MARKETING a (1/7): základ — oprávnění, nastavení, úložiště souborů
--
-- Sekce Velínu „Marketing“ (seriál Baba Nab, příspěvky na sítě, správa kampaní, měření).
-- Vše je po nasazení VYPNUTÉ: hlavní vypínač mkt_settings.master.enabled = false, zápis do
-- reklamních účtů ads.write_enabled = false. Nic se nepublikuje ani neutrácí, dokud to majitel
-- ve Velínu nezapne a nedodá přístupy (secrets). Idempotentní. STATE 1, 2, 3, 5, 6.
-- =============================================================================

-- Kdo smí do Marketingu: superadmin, nebo aktivní účet Velínu bez omezení sekcí / se sekcí „marketing“
-- (stejné pravidlo jako menu Velínu — velin/src/lib/velinSections.js).
CREATE OR REPLACE FUNCTION public.mkt_is_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM admin_users a
     WHERE a.id = auth.uid() AND a.active = true
       AND (a.role::text = 'superadmin'
            OR jsonb_typeof(a.permissions -> 'sections') IS DISTINCT FROM 'array'
            OR a.permissions -> 'sections' ? 'marketing'));
$$;
REVOKE ALL ON FUNCTION public.mkt_is_manager() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_is_manager() TO authenticated, service_role;

-- Nastavení (jeden řádek na oblast). Čte obsluha Marketingu, zapisuje jen mkt_save_setting / server.
CREATE TABLE IF NOT EXISTS public.mkt_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

INSERT INTO public.mkt_settings (key, value) VALUES
  ('master',  '{"enabled": false}'::jsonb),
  ('studio',  '{"model_writer": "claude-opus-5-6", "model_checker": "claude-opus-5-6",
                "monthly_budget_czk": 10000, "brand_free_episodes": 10,
                "min_seconds": 30, "max_seconds": 60,
                "kling_model": "kling-4.0", "resolution": "1080p", "kling_unit_usd": 0.157, "usd_czk": 23,
                "tts_model": "eleven_multilingual_v2", "lip_sync": false, "subtitles": true, "clip_audio_volume": 0.35}'::jsonb),
  ('publish', '{"ai_label": true,
                "instagram": {"enabled": false, "ig_user_id": ""},
                "facebook":  {"enabled": false, "page_id": ""},
                "youtube":   {"enabled": false, "privacy": "public", "category_id": "2"}}'::jsonb),
  ('ads',     '{"mode": "shadow", "write_enabled": false, "model": "claude-opus-5-6",
                "monthly_cap_czk": 100000, "daily_cap_czk": 4000, "max_change_pct": 20,
                "run_days": [1, 4], "run_hour": 6,
                "google_ads": {"enabled": false, "customer_id": "", "login_customer_id": ""},
                "sklik":      {"enabled": false}}'::jsonb),
  ('measure', '{"weather": {"name": "Mezná", "lat": 49.3473, "lon": 15.2500}}'::jsonb),
  ('runtime', '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Uložení nastavení z Velínu. Hlavní vypínač a reklama (stropy útraty, zápis do účtů) = jen superadmin.
CREATE OR REPLACE FUNCTION public.mkt_save_setting(p_key text, p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old jsonb;
BEGIN
  IF NOT public.mkt_is_manager() THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF p_key NOT IN ('master', 'studio', 'publish', 'ads', 'measure') THEN
    RETURN jsonb_build_object('success', false, 'error', 'unknown_key');
  END IF;
  IF p_key IN ('master', 'ads') AND NOT public.is_superadmin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'superadmin_only');
  END IF;
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_value');
  END IF;
  IF p_key = 'ads' THEN
    IF COALESCE(p_value ->> 'mode', '') NOT IN ('shadow', 'approve', 'auto')
       OR NOT (p_value ->> 'monthly_cap_czk') ~ '^[0-9]+(\.[0-9]+)?$'
       OR NOT (p_value ->> 'daily_cap_czk') ~ '^[0-9]+(\.[0-9]+)?$'
       OR NOT (p_value ->> 'max_change_pct') ~ '^[0-9]+(\.[0-9]+)?$'
       OR (p_value ->> 'max_change_pct')::numeric > 50 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_ads');
    END IF;
  END IF;
  SELECT value INTO v_old FROM mkt_settings WHERE key = p_key;
  INSERT INTO mkt_settings (key, value, updated_at, updated_by)
  VALUES (p_key, p_value, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = auth.uid();
  INSERT INTO admin_audit_log (admin_id, action, entity_type, old_data, new_data)
  VALUES (auth.uid(), 'mkt_setting_saved', 'mkt_settings',
          jsonb_build_object('key', p_key, 'value', v_old), jsonb_build_object('key', p_key, 'value', p_value));
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.mkt_save_setting(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_save_setting(text, jsonb) TO authenticated, service_role;

ALTER TABLE public.mkt_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mkt_settings_manager_select ON public.mkt_settings;
CREATE POLICY mkt_settings_manager_select ON public.mkt_settings FOR SELECT USING (public.mkt_is_manager());
REVOKE ALL ON public.mkt_settings FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.mkt_settings FROM authenticated;
GRANT SELECT ON public.mkt_settings TO authenticated;

-- Úložiště „marketing“: veřejné čtení (Instagram a Facebook si video stahují z veřejné adresy),
-- zápis jen obsluha Marketingu a server. 500 MB na soubor.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
  VALUES ('marketing', 'marketing', true, 524288000)
  ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = EXCLUDED.file_size_limit;

DROP POLICY IF EXISTS mkt_storage_insert ON storage.objects;
CREATE POLICY mkt_storage_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'marketing' AND public.mkt_is_manager());
DROP POLICY IF EXISTS mkt_storage_update ON storage.objects;
CREATE POLICY mkt_storage_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'marketing' AND public.mkt_is_manager())
  WITH CHECK (bucket_id = 'marketing' AND public.mkt_is_manager());
DROP POLICY IF EXISTS mkt_storage_delete ON storage.objects;
CREATE POLICY mkt_storage_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'marketing' AND public.mkt_is_manager());
