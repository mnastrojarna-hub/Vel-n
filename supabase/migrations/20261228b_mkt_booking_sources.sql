-- 20261228b_mkt_booking_sources.sql
-- Marketing — odkud přišla rezervace, BEZ cookies (zadání majitele 2026-12-26: „abychom viděli, kolik peněz
-- každá kampaň přinesla“). Web už návštěvy počítá bez cookies (visitor_log: označení kampaně z adresy
-- utm_*, odkud člověk přišel, denní otisk návštěvníka — nic se neukládá do zařízení). Stránka potvrzení
-- rezervace zavolá mkt_attach_visit a k rezervaci se zapíše návštěva téhož dne, která ji přivedla:
-- poslední návštěva z označeného odkazu (reklama), jinak první návštěva dne. Jen pro přehled ve Velínu —
-- Googlu se z toho neposílá nic. Otisk se mění každý den, klik z dřívějšího dne se tedy nepřiřadí.
-- Idempotentní.

CREATE TABLE IF NOT EXISTS public.mkt_booking_sources (
  booking_id      uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  channel         text NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'app')),
  utm_source      text,
  utm_medium      text,
  utm_campaign    text,
  referrer_type   text,
  referrer_domain text,
  visit_at        timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mkt_booking_sources ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mkt_booking_sources_manager_select ON public.mkt_booking_sources;
CREATE POLICY mkt_booking_sources_manager_select ON public.mkt_booking_sources FOR SELECT USING (public.mkt_is_manager());
REVOKE ALL ON public.mkt_booking_sources FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.mkt_booking_sources FROM authenticated;
GRANT SELECT ON public.mkt_booking_sources TO authenticated;
GRANT ALL ON public.mkt_booking_sources TO service_role;

-- Volá web (anon) ze stránky s číslem rezervace. Nic nevrací; platí první zápis; jen rezervace mladší 7 dní.
CREATE OR REPLACE FUNCTION public.mkt_attach_visit(p_booking_id uuid, p_host text, p_visitor_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_created timestamptz; v visitor_log%ROWTYPE;
BEGIN
  IF p_booking_id IS NULL OR p_host IS NULL OR length(p_host) > 100
     OR p_visitor_hash IS NULL OR p_visitor_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;
  SELECT created_at INTO v_created FROM bookings WHERE id = p_booking_id AND created_at > now() - interval '7 days';
  IF NOT FOUND OR EXISTS (SELECT 1 FROM mkt_booking_sources WHERE booking_id = p_booking_id) THEN RETURN; END IF;
  SELECT * INTO v FROM visitor_log
   WHERE host = p_host AND ts > v_created - interval '24 hours' AND ts <= v_created + interval '15 minutes'
     AND visitor_hash = p_visitor_hash AND (utm_source IS NOT NULL OR utm_campaign IS NOT NULL)
   ORDER BY ts DESC LIMIT 1;
  IF NOT FOUND THEN
    SELECT * INTO v FROM visitor_log
     WHERE host = p_host AND ts > v_created - interval '24 hours' AND ts <= v_created + interval '15 minutes'
       AND visitor_hash = p_visitor_hash
     ORDER BY ts ASC LIMIT 1;
  END IF;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO mkt_booking_sources (booking_id, channel, utm_source, utm_medium, utm_campaign, referrer_type, referrer_domain, visit_at)
  VALUES (p_booking_id, 'web', left(v.utm_source, 120), left(v.utm_medium, 120), left(v.utm_campaign, 120),
          left(v.referrer_type, 40), left(v.referrer_domain, 200), v.ts)
  ON CONFLICT (booking_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.mkt_attach_visit(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mkt_attach_visit(uuid, text, text) TO anon, authenticated, service_role;

-- Přehled pro Velín: rezervace vzniklé v období podle zdroje a kampaně (počet, zaplacené, tržba).
CREATE OR REPLACE FUNCTION public.mkt_sources_summary(p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '30s' AS $$
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 800 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  RETURN jsonb_build_object('success', true, 'rows', COALESCE((
    SELECT jsonb_agg(to_jsonb(x) ORDER BY x.revenue DESC, x.bookings DESC) FROM (
      SELECT CASE WHEN s.booking_id IS NULL THEN CASE WHEN b.booking_source = 'app' THEN 'app' ELSE 'unknown' END
                  ELSE COALESCE(NULLIF(lower(s.utm_source), ''), NULLIF(s.referrer_type, ''), 'direct') END AS source,
             NULLIF(lower(s.utm_medium), '') AS medium,
             NULLIF(s.utm_campaign, '') AS campaign,
             (SELECT a.name FROM mkt_ad_snapshots a WHERE a.level = 'campaign' AND a.external_id = s.utm_campaign
               ORDER BY a.day DESC LIMIT 1) AS campaign_name,
             count(*)::integer AS bookings,
             count(*) FILTER (WHERE b.payment_status::text IN ('paid', 'partial_refund'))::integer AS paid,
             COALESCE(sum(b.total_price) FILTER (WHERE b.payment_status::text IN ('paid', 'partial_refund')), 0) AS revenue
        FROM bookings b
        LEFT JOIN mkt_booking_sources s ON s.booking_id = b.id
       WHERE COALESCE(b.is_test, false) = false
         AND b.created_at >= (p_from::timestamp AT TIME ZONE 'Europe/Prague')
         AND b.created_at <  ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Prague')
       GROUP BY 1, 2, 3, 4
    ) x), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.mkt_sources_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_sources_summary(date, date) TO authenticated, service_role;
