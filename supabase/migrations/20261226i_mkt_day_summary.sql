-- =============================================================================
-- MARKETING i: denní souhrn návštěv a rezervací (mkt_day_summary) — oprava
--
-- (1) první dopočet 14 měsíců zpět padal na časový limit databáze (8 s) → limit funkce 60 s
--     (pracovník si navíc nově říká po 30 dnech);
-- (2) návštěvník, který přišel z vyhledávače a pak klikal po webu, se počítal vícekrát (search + internal)
--     → visits = různí lidé za den, visits_by = odkud přišli (bez proklikávání uvnitř webu).
-- Signatura beze změny. Idempotentní. STATE 3, 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.mkt_day_summary(p_from date, p_to date)
RETURNS TABLE (day date, bookings integer, bookings_paid integer, revenue_czk numeric, new_customers integer,
               visits integer, visits_by jsonb, ad_cost_czk numeric, ad_clicks bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '60s' AS $$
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
  v1 AS (SELECT day, src, count(DISTINCT who)::integer AS n FROM v0 WHERE src <> 'internal' GROUP BY 1, 2),
  va AS (SELECT day, count(DISTINCT who)::integer AS visits FROM v0 GROUP BY 1),
  v AS (SELECT va.day, va.visits, COALESCE(s.visits_by, '{}'::jsonb) AS visits_by
          FROM va LEFT JOIN (SELECT day, jsonb_object_agg(src, n) AS visits_by FROM v1 GROUP BY 1) s ON s.day = va.day),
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
