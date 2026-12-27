-- 20261229a_mkt_app_source.sql
-- Marketing — z jaké kampaně přišla rezervace vytvořená v APLIKACI (zadání majitele 2026-12-26:
-- „určitě udělej rezervace v apce“, „verzi aplikací 5.0.9, kde to bude“).
-- Appka 5.0.9+ si na Androidu JEN se souhlasem uživatele s marketingem přečte, z jaké kampaně byla
-- nainstalována (Google Play), a pošle to sem k právě vytvořené rezervaci. Zapisuje se do stejné tabulky
-- jako u webu (mkt_booking_sources, channel 'app'), takže přehled „Odkud přišly rezervace“ ve Velínu ukáže
-- i rezervaci z appky u správné kampaně. Reklamním systémům se z toho nic neposílá. iPhone údaj nemá.
-- Zároveň: kampaně vyhodnocuje model, který si majitel přál (mění se jen dosavadní výchozí hodnota).
-- Idempotentní.

CREATE OR REPLACE FUNCTION public.mkt_attach_app_source(p_booking_id uuid, p_source text, p_medium text, p_campaign text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_src text := NULLIF(lower(btrim(COALESCE(p_source, ''))), '');
  v_med text := NULLIF(lower(btrim(COALESCE(p_medium, ''))), '');
  v_cmp text := NULLIF(btrim(COALESCE(p_campaign, '')), '');
BEGIN
  IF v_uid IS NULL OR p_booking_id IS NULL OR v_src IS NULL OR v_src !~ '^[a-z0-9._ -]{1,80}$' THEN RETURN; END IF;
  IF v_med !~ '^[a-z0-9._ -]{1,80}$' THEN v_med := NULL; END IF;
  IF v_cmp !~ '^[A-Za-z0-9._ -]{1,80}$' THEN v_cmp := NULL; END IF;
  -- jen se souhlasem s marketingem (appka se bez něj Google Play vůbec neptá; tady pojistka)
  IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = v_uid AND p.marketing_consent IS TRUE) THEN RETURN; END IF;
  -- jen vlastní čerstvá rezervace vytvořená v appce
  IF NOT EXISTS (SELECT 1 FROM bookings b WHERE b.id = p_booking_id AND b.user_id = v_uid
                    AND b.booking_source = 'app' AND b.created_at > now() - interval '7 days') THEN RETURN; END IF;
  INSERT INTO mkt_booking_sources (booking_id, channel, utm_source, utm_medium, utm_campaign)
  VALUES (p_booking_id, 'app', v_src, v_med, v_cmp)
  ON CONFLICT (booking_id) DO NOTHING;   -- první zápis platí
END $$;
REVOKE ALL ON FUNCTION public.mkt_attach_app_source(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_attach_app_source(uuid, text, text, text) TO authenticated;

UPDATE public.mkt_settings
   SET value = jsonb_set(value, '{model}', '"claude-fable-5-2"'::jsonb)
 WHERE key = 'ads' AND value ->> 'model' = 'claude-opus-5-6';
