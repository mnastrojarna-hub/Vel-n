-- Audit MCP 2026-12-20 (zadání majitele): sjednocení veřejných dat.
-- 1) Pobočka Mezná (Mezná 9 u Pelhřimova): `coordinates` (point, pořadí x=lng, y=lat jako dosud)
--    ukazoval na centrum Pelhřimova (15.2245, 49.4314) — srovnat s gps_lat/gps_lng (49.3464, 15.2119).
-- 2) Kauce je vždy 0 Kč: motorcycles.deposit_amount = 0 u všech kusů + výchozí hodnota 0
--    (generate-document bral kauci do smluv právě z tohoto sloupce).
-- 3) Yamaha XT660 X: texty (popis, výbava, překlady) uváděly sedlo 865 mm a „cca 185 kg“,
--    technické údaje 895 mm a 179 kg → texty srovnány s technickými údaji.
-- Idempotentní (2. běh nic nezmění).

UPDATE public.branches
   SET coordinates = point(gps_lng::float8, gps_lat::float8)
 WHERE gps_lat IS NOT NULL AND gps_lng IS NOT NULL
   AND (coordinates IS NULL
        OR coordinates[0] IS DISTINCT FROM gps_lng::float8
        OR coordinates[1] IS DISTINCT FROM gps_lat::float8);

UPDATE public.motorcycles SET deposit_amount = 0 WHERE deposit_amount IS DISTINCT FROM 0;
ALTER TABLE public.motorcycles ALTER COLUMN deposit_amount SET DEFAULT 0;

DO $$
DECLARE
  c record;
  v_id uuid := 'a0000001-0000-0000-0000-000000000006';
BEGIN
  FOR c IN
    SELECT column_name, data_type, udt_name
      FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'motorcycles'
       AND column_name IN ('description', 'features', 'suitable_for', 'translations', 'short_desc_fields')
  LOOP
    IF c.data_type IN ('text', 'character varying') THEN
      EXECUTE format('UPDATE public.motorcycles SET %1$I = replace(replace(%1$I, %2$L, %3$L), %4$L, %5$L) WHERE id = $1 AND (%1$I LIKE %6$L OR %1$I LIKE %7$L)',
        c.column_name, '865 mm', '895 mm', '185 kg', '179 kg', '%865 mm%', '%185 kg%') USING v_id;
    ELSIF c.udt_name IN ('jsonb', 'json') THEN
      EXECUTE format('UPDATE public.motorcycles SET %1$I = replace(replace(%1$I::text, %2$L, %3$L), %4$L, %5$L)::%6$s WHERE id = $1 AND (%1$I::text LIKE %7$L OR %1$I::text LIKE %8$L)',
        c.column_name, '865 mm', '895 mm', '185 kg', '179 kg', c.udt_name, '%865 mm%', '%185 kg%') USING v_id;
    ELSIF c.data_type = 'ARRAY' THEN
      EXECUTE format('UPDATE public.motorcycles SET %1$I = (SELECT array_agg(replace(replace(x, %2$L, %3$L), %4$L, %5$L) ORDER BY o) FROM unnest(%1$I) WITH ORDINALITY AS t(x, o)) WHERE id = $1 AND array_to_string(%1$I, %6$L) ~ %7$L',
        c.column_name, '865 mm', '895 mm', '185 kg', '179 kg', chr(10), '(865 mm|185 kg)') USING v_id;
    END IF;
  END LOOP;
END $$;
