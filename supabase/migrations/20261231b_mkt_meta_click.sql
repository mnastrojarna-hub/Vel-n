-- =============================================================================
-- MARKETING: klik z reklamy na Facebooku / Instagramu připojený k rezervaci
--
-- Web (js/mkt-click.js) si JEN se souhlasem s marketingovými cookies zapamatuje vedle kliku z Googlu
-- i klik z Facebooku / Instagramu (fbclid) a na stránce potvrzení ho připojí k rezervaci (mkt_attach_click).
-- Po zaplacení jde Metě: klik, částka, čas, číslo rezervace a typ prohlížeče (bez něj Meta hlášení z webu
-- nepřijme) — žádné jméno, e-mail ani telefon. Typ prohlížeče se ukládá jen u kliku z Facebooku / Instagramu.
-- Googlu se klik z Facebooku nikdy neposílá (marketing-worker/src/ads/conversions.js). Hlášení Metě je
-- výchozí vypnuto (mkt_settings.ads.meta_conversions). Idempotentní. STATE 2, 3, 6.
-- =============================================================================

ALTER TABLE public.mkt_ad_clicks DROP CONSTRAINT IF EXISTS mkt_ad_clicks_click_kind_check;
ALTER TABLE public.mkt_ad_clicks ADD CONSTRAINT mkt_ad_clicks_click_kind_check
  CHECK (click_kind IN ('gclid', 'gbraid', 'wbraid', 'fbclid'));
ALTER TABLE public.mkt_ad_clicks ADD COLUMN IF NOT EXISTS client_ua text CHECK (client_ua IS NULL OR length(client_ua) <= 300);

-- Připojí klik k rezervaci. První zápis platí (další se zahodí), jen k rezervaci mladší 7 dní a jen klik,
-- který rezervaci předcházel a není starší 90 dní. Nic nevrací — nejde z ní zjistit, zda rezervace existuje.
CREATE OR REPLACE FUNCTION public.mkt_attach_click(p_booking_id uuid, p_kind text, p_click_id text, p_clicked_at timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_at timestamptz := COALESCE(p_clicked_at, now()); v_ua text;
BEGIN
  IF p_booking_id IS NULL OR p_kind IS NULL OR p_click_id IS NULL
     OR p_kind NOT IN ('gclid', 'gbraid', 'wbraid', 'fbclid') OR p_click_id !~ '^[A-Za-z0-9_-]+$'
     OR length(p_click_id) NOT BETWEEN 20 AND 400
     OR v_at < now() - interval '90 days' OR v_at > now() + interval '15 minutes' THEN
    RETURN;
  END IF;
  IF p_kind = 'fbclid' THEN
    BEGIN
      v_ua := NULLIF(left(btrim(current_setting('request.headers', true)::json ->> 'user-agent'), 300), '');
    EXCEPTION WHEN OTHERS THEN v_ua := NULL;
    END;
  END IF;
  INSERT INTO mkt_ad_clicks (booking_id, click_kind, click_id, clicked_at, client_ua)
  SELECT b.id, p_kind, p_click_id, LEAST(v_at, b.created_at), v_ua
    FROM bookings b
   WHERE b.id = p_booking_id
     AND b.created_at > now() - interval '7 days'
     AND v_at <= b.created_at + interval '15 minutes'
  ON CONFLICT (booking_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.mkt_attach_click(uuid, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mkt_attach_click(uuid, text, text, timestamptz) TO anon, authenticated, service_role;
