-- =============================================================================
-- MARKETING e (5/7): měření — počasí, denní fakta, souhrn rezervací a návštěv ze stávajících tabulek
--
-- Nic nového se o návštěvnících nesbírá: čte se jen to, co už web ukládá (visitor_log bez cookies)
-- a rezervace. Očekávanou poptávku (sezóna, den v týdnu, počasí) počítá pracovník a ukládá sem.
-- Idempotentní. STATE 1, 2, 3, 6.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.mkt_weather_daily (
  day         date NOT NULL,
  place       text NOT NULL DEFAULT 'default',
  tmax        numeric, tmin numeric, precip_mm numeric, wind_kmh numeric,
  code        integer,
  is_forecast boolean NOT NULL DEFAULT false,
  fetched_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, place)
);

CREATE TABLE IF NOT EXISTS public.mkt_daily_facts (
  day           date PRIMARY KEY,
  bookings      integer NOT NULL DEFAULT 0,      -- vytvořené rezervace (bez testovacích)
  bookings_paid integer NOT NULL DEFAULT 0,
  revenue_czk   numeric NOT NULL DEFAULT 0,      -- cena zaplacených (nevrácených) rezervací vytvořených ten den
  new_customers integer NOT NULL DEFAULT 0,      -- první zaplacená rezervace zákazníka
  visits        integer NOT NULL DEFAULT 0,      -- různí návštěvníci webu
  visits_by     jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {"search": n, "social": n, "direct": n, "paid": n, …}
  ad_cost_czk   numeric NOT NULL DEFAULT 0,
  ad_clicks     bigint NOT NULL DEFAULT 0,
  expected      numeric,                         -- očekávané rezervace bez vlivu reklamy (sezóna, den, počasí)
  expected_low  numeric,
  expected_high numeric,
  computed_at   timestamptz NOT NULL DEFAULT now()
);

-- Souhrn po dnech (Praha) pro pracovníka: rezervace, tržby, noví zákazníci, návštěvy podle zdroje, útrata
CREATE OR REPLACE FUNCTION public.mkt_day_summary(p_from date, p_to date)
RETURNS TABLE (day date, bookings integer, bookings_paid integer, revenue_czk numeric, new_customers integer,
               visits integer, visits_by jsonb, ad_cost_czk numeric, ad_clicks bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH days AS (SELECT d::date AS day FROM generate_series(p_from, p_to, interval '1 day') d),
  b AS (
    SELECT (created_at AT TIME ZONE 'Europe/Prague')::date AS day,
           count(*)::integer AS bookings,
           count(*) FILTER (WHERE payment_status::text <> 'unpaid')::integer AS bookings_paid,
           COALESCE(sum(total_price) FILTER (WHERE payment_status::text IN ('paid', 'partial_refund')), 0) AS revenue_czk
      FROM bookings
     WHERE COALESCE(is_test, false) = false
       AND created_at >= (p_from::timestamp AT TIME ZONE 'Europe/Prague')
       AND created_at <  ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Prague')
     GROUP BY 1),
  firsts AS (
    SELECT user_id, min(created_at) AS first_at FROM bookings
     WHERE COALESCE(is_test, false) = false AND payment_status::text <> 'unpaid' AND user_id IS NOT NULL
     GROUP BY user_id),
  nc AS (
    SELECT (first_at AT TIME ZONE 'Europe/Prague')::date AS day, count(*)::integer AS new_customers
      FROM firsts GROUP BY 1),
  v0 AS (
    SELECT (ts AT TIME ZONE 'Europe/Prague')::date AS day,
           CASE WHEN lower(COALESCE(utm_medium, '')) IN ('cpc', 'ppc', 'paid', 'paidsocial', 'paid_social', 'display')
                THEN 'paid' ELSE COALESCE(NULLIF(referrer_type, ''), 'other') END AS src,
           COALESCE(visitor_hash, ip_hash, id::text) AS who
      FROM visitor_log
     WHERE ts >= (p_from::timestamp AT TIME ZONE 'Europe/Prague')
       AND ts <  ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Prague')),
  v1 AS (SELECT day, src, count(DISTINCT who)::integer AS n FROM v0 GROUP BY 1, 2),
  v AS (SELECT day, sum(n)::integer AS visits, jsonb_object_agg(src, n) AS visits_by FROM v1 GROUP BY 1),
  a AS (
    SELECT day, sum(cost_czk) AS ad_cost_czk, sum(clicks)::bigint AS ad_clicks
      FROM mkt_ad_snapshots WHERE level = 'campaign' AND day BETWEEN p_from AND p_to GROUP BY 1)
  SELECT d.day, COALESCE(b.bookings, 0), COALESCE(b.bookings_paid, 0), COALESCE(b.revenue_czk, 0),
         COALESCE(nc.new_customers, 0), COALESCE(v.visits, 0), COALESCE(v.visits_by, '{}'::jsonb),
         COALESCE(a.ad_cost_czk, 0), COALESCE(a.ad_clicks, 0)
    FROM days d
    LEFT JOIN b ON b.day = d.day LEFT JOIN nc ON nc.day = d.day
    LEFT JOIN v ON v.day = d.day LEFT JOIN a ON a.day = d.day
   ORDER BY d.day;
$$;
