-- Doplňky se řídí stejným přepínačem jako oblečení (majitel 2027-01-02): dokud je ve Velínu → Půjčení oblečení
-- „Kontrolovat sklad“ vypnuté (app_settings.gear_stock_check.gear_rental), počty kusů se nehlídají a obslužná
-- pobočka nabízí všechny zobrazené doplňky (strop na rezervaci max_qty / max_moto platí dál).
-- Zapnuto = jako dosud: zadaný počet minus rezervace v nejvytíženější den. Samoobslužná pobočka nikdy.
CREATE OR REPLACE FUNCTION public._gear_extras_free(p_branch_id uuid, p_start date, p_end date, p_exclude uuid DEFAULT NULL)
RETURNS TABLE(key text, size text, quantity int, free int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH chk AS (SELECT public._gear_stock_check_on('gear_rental') AS is_on),
  dem AS (
    SELECT e->>'key' AS k, e->>'size' AS s, (e->>'qty')::int AS q, b.start_date::date AS sd, b.end_date::date AS ed
      FROM bookings b CROSS JOIN LATERAL jsonb_array_elements(b.gear_extras) e
     WHERE (SELECT is_on FROM chk) AND jsonb_typeof(b.gear_extras) = 'array' AND b.branch_id = p_branch_id
       AND b.status IN ('pending', 'reserved', 'active') AND b.is_test IS NOT TRUE
       AND b.start_date::date <= p_end AND b.end_date::date >= p_start
       AND b.id IS DISTINCT FROM p_exclude),
  peak AS (SELECT k, s, max(n)::int AS n FROM (
             SELECT dem.k, dem.s, d, sum(dem.q) AS n
               FROM generate_series(p_start, p_end, interval '1 day') d JOIN dem ON d::date BETWEEN dem.sd AND dem.ed
              GROUP BY 1, 2, 3) z GROUP BY 1, 2)
  SELECT st.key, st.size, st.quantity, GREATEST(0, st.quantity - COALESCE(peak.n, 0))
    FROM gear_extras_stock st LEFT JOIN peak ON peak.k = st.key AND peak.s = st.size
   WHERE (SELECT is_on FROM chk) AND st.branch_id = p_branch_id AND NOT public.branch_is_self_service(p_branch_id)
  UNION ALL
  SELECT x.key, z.size, GREATEST(x.max_qty, x.max_moto)::int, GREATEST(x.max_qty, x.max_moto)::int
    FROM gear_extras x
    CROSS JOIN LATERAL unnest(CASE WHEN cardinality(x.sizes) = 0 THEN ARRAY['UNI'] ELSE x.sizes END) AS z(size)
   WHERE NOT (SELECT is_on FROM chk) AND EXISTS (SELECT 1 FROM branches br WHERE br.id = p_branch_id)
     AND NOT public.branch_is_self_service(p_branch_id);
$$;
REVOKE ALL ON FUNCTION public._gear_extras_free(uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._gear_extras_free(uuid, date, date, uuid) TO service_role;
