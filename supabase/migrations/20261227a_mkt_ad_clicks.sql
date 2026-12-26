-- =============================================================================
-- MARKETING: kliky z reklam připojené k rezervacím (hlášení zaplacených rezervací do Google Ads)
--
-- Web (js/mkt-click.js) si JEN se souhlasem s marketingovými cookies zapamatuje identifikátor kliku na
-- reklamu Google Ads a na stránce potvrzení ho připojí k rezervaci (RPC mkt_attach_click, volá i nepřihlášený
-- návštěvník). Pracovník (marketing-worker/src/ads/conversions.js) po zaplacení pošle Googlu klik, částku,
-- čas a číslo rezervace — žádné osobní údaje. Výchozí stav hlášení je vypnuto (mkt_settings.ads.conversions).
-- Tabulku čte jen obsluha Marketingu, zapisuje jen server. Idempotentní. STATE 1, 2, 3, 5, 6.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.mkt_ad_clicks (
  booking_id  uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  click_kind  text NOT NULL CHECK (click_kind IN ('gclid', 'gbraid', 'wbraid')),
  click_id    text NOT NULL CHECK (click_id ~ '^[A-Za-z0-9_-]+$' AND length(click_id) BETWEEN 20 AND 400),
  clicked_at  timestamptz NOT NULL,
  status      text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'sent', 'accepted', 'rejected')),
  attempts    integer NOT NULL DEFAULT 0,
  request_id  text,
  sent_at     timestamptz,
  sent_value  numeric(12, 2),
  last_error  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mkt_ad_clicks_open_idx ON public.mkt_ad_clicks (created_at) WHERE status IN ('waiting', 'sent');

ALTER TABLE public.mkt_ad_clicks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mkt_ad_clicks_manager_select ON public.mkt_ad_clicks;
CREATE POLICY mkt_ad_clicks_manager_select ON public.mkt_ad_clicks FOR SELECT USING (public.mkt_is_manager());
REVOKE ALL ON public.mkt_ad_clicks FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.mkt_ad_clicks FROM authenticated;
GRANT SELECT ON public.mkt_ad_clicks TO authenticated;
GRANT ALL ON public.mkt_ad_clicks TO service_role;

-- Připojí klik k rezervaci. První zápis platí (další se zahodí), jen k rezervaci mladší 7 dní a jen klik,
-- který rezervaci předcházel a není starší 90 dní. Nic nevrací — nejde z ní zjistit, zda rezervace existuje.
CREATE OR REPLACE FUNCTION public.mkt_attach_click(p_booking_id uuid, p_kind text, p_click_id text, p_clicked_at timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_at timestamptz := COALESCE(p_clicked_at, now());
BEGIN
  IF p_booking_id IS NULL OR p_kind IS NULL OR p_click_id IS NULL
     OR p_kind NOT IN ('gclid', 'gbraid', 'wbraid') OR p_click_id !~ '^[A-Za-z0-9_-]+$'
     OR length(p_click_id) NOT BETWEEN 20 AND 400
     OR v_at < now() - interval '90 days' OR v_at > now() + interval '15 minutes' THEN
    RETURN;
  END IF;
  INSERT INTO mkt_ad_clicks (booking_id, click_kind, click_id, clicked_at)
  SELECT b.id, p_kind, p_click_id, LEAST(v_at, b.created_at)
    FROM bookings b
   WHERE b.id = p_booking_id
     AND b.created_at > now() - interval '7 days'
     AND v_at <= b.created_at + interval '15 minutes'
  ON CONFLICT (booking_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.mkt_attach_click(uuid, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mkt_attach_click(uuid, text, text, timestamptz) TO anon, authenticated, service_role;
