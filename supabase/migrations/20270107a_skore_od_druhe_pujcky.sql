-- Skóre zákazníka až od druhé půjčky (majitel 2026-12-29). Po jedné půjčce vycházelo kvůli malému obratu „Rizikový“
-- i bezvadnému zákazníkovi. Zákazník s méně než dvěma dokončenými půjčkami skóre nemá — jen když má za sebou SOS, pozdní
-- vrácení nebo reklamaci, nebo když mu obsluha dala ruční hodnocení. Dřív uložené skóre se takovým zákazníkům smaže
-- (poznámka a ruční hodnocení zůstávají). Vzorec se nemění; držet shodně s velin/src/pages/customer/customerScore.js.

CREATE OR REPLACE FUNCTION public.refresh_customer_scores(p_user uuid DEFAULT NULL) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  WITH bk AS (
    SELECT b.user_id, COALESCE(b.total_price, 0)::float8 AS price, b.start_date,
           GREATEST(1, extract(epoch FROM COALESCE(b.actual_return_date, b.end_date) - b.start_date)::float8 / 86400) AS days,
           GREATEST(0, (b.actual_return_date AT TIME ZONE 'Europe/Prague')::date - (b.end_date AT TIME ZONE 'Europe/Prague')::date) AS late,
           (b.status = 'completed' OR b.returned_at IS NOT NULL) AS done,
           (b.status = 'cancelled' AND b.cancelled_by_source = 'customer') AS storno
      FROM bookings b
     WHERE b.user_id IS NOT NULL AND b.is_test IS NOT TRUE AND (p_user IS NULL OR b.user_id = p_user)
  ), b AS (
    SELECT user_id, count(*) FILTER (WHERE done)::float8 AS cnt, COALESCE(sum(price) FILTER (WHERE done), 0) AS revenue,
           COALESCE(sum(days) FILTER (WHERE done), 0) AS days,
           extract(epoch FROM now() - min(start_date) FILTER (WHERE done))::float8 / 86400 / 30 AS months,
           COALESCE(sum(5 * late + 3 * late * (late + 1) / 2.0) FILTER (WHERE done), 0)::float8 AS late_pen,
           count(*) FILTER (WHERE storno)::float8 AS stornos
      FROM bk GROUP BY user_id
  ), s AS (
    SELECT user_id, sum(CASE severity WHEN 'low' THEN 15 WHEN 'medium' THEN 30 WHEN 'high' THEN 50 WHEN 'critical' THEN 80 ELSE 30 END
                        * CASE WHEN is_customer_fault THEN 3 ELSE 1 END)::float8 AS pen
      FROM sos_incidents WHERE user_id IS NOT NULL AND (p_user IS NULL OR user_id = p_user) GROUP BY user_id
  ), c AS (
    SELECT customer_id AS user_id, sum(CASE WHEN status = 'rejected' THEN 15 WHEN status IN ('open', 'in_progress') THEN 10
                                            WHEN status = 'resolved' THEN 3 ELSE 0 END)::float8 AS pen
      FROM booking_complaints WHERE customer_id IS NOT NULL AND (p_user IS NULL OR customer_id = p_user) GROUP BY customer_id
  ), x AS (
    SELECT p.id, COALESCE(p.reliability_score, '{}'::jsonb) AS old,
           GREATEST(-10, LEAST(10, CASE WHEN jsonb_typeof(p.reliability_score->'admin_rating') = 'number'
                                        THEN (p.reliability_score->>'admin_rating')::float8 ELSE 0 END)) AS rating,
           COALESCE(b.cnt, 0) AS cnt, COALESCE(b.revenue, 0) AS revenue, COALESCE(b.days, 0) AS days, COALESCE(b.months, 0) AS months,
           LEAST(40, COALESCE(s.pen, 0)) AS sos_pen, LEAST(20, COALESCE(b.late_pen, 0)) AS late_pen,
           LEAST(15, 5 * COALESCE(b.stornos, 0) + 3 * COALESCE(b.stornos, 0) * (COALESCE(b.stornos, 0) - 1) / 2) AS storno_pen,
           LEAST(25, COALESCE(c.pen, 0)) AS compl_pen
      FROM profiles p LEFT JOIN b ON b.user_id = p.id LEFT JOIN s ON s.user_id = p.id LEFT JOIN c ON c.user_id = p.id
     WHERE p_user IS NULL OR p.id = p_user
  ), y AS (
    SELECT id, old, rating, cnt, sos_pen + late_pen + storno_pen + compl_pen AS pen, sos_pen + late_pen + compl_pen AS hard_pen,
           LEAST(40, revenue / 2500) + LEAST(20, cnt * 2)
           + CASE WHEN cnt > 0 THEN LEAST(10, days / cnt / 7 * 10) ELSE 0 END
           + CASE WHEN days <= 0 THEN 0 WHEN revenue / days >= 6000 THEN 10 WHEN revenue / days <= 1800 THEN revenue / days / 1800
                  ELSE 1 + (revenue / days - 1800) / 4200 * 9 END
           + CASE WHEN cnt >= 2 THEN LEAST(10, LEAST(8, (cnt - 1) / 9 * 8) + CASE WHEN months > 0 THEN LEAST(1, cnt / months / 0.5) ELSE 0 END
                                               + LEAST(1, months / 12)) ELSE 0 END AS plus
      FROM x
  ), z AS (
    -- total NULL = zatím nehodnocený → dříve uložené skóre se smaže
    SELECT id, old, CASE WHEN cnt >= 2 OR hard_pen > 0 OR rating <> 0
                         THEN GREATEST(-100, LEAST(100, floor(plus + rating - pen + 0.5)))::integer END AS total
      FROM y WHERE cnt >= 2 OR hard_pen > 0 OR rating <> 0 OR old ? 'total'
  ), r AS (
    SELECT id, old, total, CASE WHEN total IS NULL THEN NULL WHEN total >= 90 THEN 'S' WHEN total >= 75 THEN 'A' WHEN total >= 55 THEN 'B'
                                WHEN total >= 35 THEN 'C' WHEN total >= 20 THEN 'D' ELSE 'F' END AS rank
      FROM z
  )
  UPDATE profiles p
     SET reliability_score = (COALESCE(p.reliability_score, '{}'::jsonb) - 'total' - 'rank')
           || CASE WHEN r.total IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('total', r.total, 'rank', r.rank) END
           || jsonb_build_object('computed_at', now(), 'by', 'server')
    FROM r
   WHERE p.id = r.id AND ((r.total IS NULL AND r.old ? 'total') OR (r.total IS NOT NULL AND r.old->'total' IS DISTINCT FROM to_jsonb(r.total))
                          OR r.old->>'rank' IS DISTINCT FROM r.rank OR r.old->>'by' IS DISTINCT FROM 'server');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.refresh_customer_scores(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_customer_scores(uuid) TO service_role;

SELECT public.refresh_customer_scores();

-- NÁVRAT: znovu spustit CREATE FUNCTION z 20270106d_skore_zakaznika.sql.
