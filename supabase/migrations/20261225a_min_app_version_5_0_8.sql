-- Povinná aktualizace appky na 5.0.8 (Android i iOS) — zadání majitele 2026-12-25.
-- 5.0.8 je živá v Google Play i App Store. Starší verze ukáže nezavíratelné okno „Vyžadována aktualizace“.
-- Jen ZVYŠUJE: je-li už nastaveno 5.0.8 nebo vyšší, nic nemění.
INSERT INTO public.app_settings (key, value)
VALUES ('min_app_version', '"5.0.8"'::jsonb)
ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value, updated_at = now()
  WHERE CASE
    WHEN jsonb_typeof(public.app_settings.value) = 'string'
     AND (public.app_settings.value #>> '{}') ~ '^[0-9]+(\.[0-9]+)*$'
    THEN string_to_array(public.app_settings.value #>> '{}', '.')::int[] < ARRAY[5, 0, 8]
    ELSE true
  END;

DO $$
BEGIN
  RAISE NOTICE 'min_app_version = %', (SELECT value FROM public.app_settings WHERE key = 'min_app_version');
END $$;
