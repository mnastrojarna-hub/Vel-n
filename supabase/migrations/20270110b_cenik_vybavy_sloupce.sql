-- 2027-01-02 (majitel, „Ceník samostatné výpůjčky výbavy“): cena = první den + příplatek za 2.–7. den
-- + nižší příplatek od 8. dne; součet kusů bez bot nikdy víc než komplet za stejný počet dní.
-- 1/4: sloupce ceníku, nové částky a výpočty.
--
-- price_per_day (ceník)  = cena PRVNÍHO dne (starší web / appka ukáže aspoň správný 1. den)
-- price_next_day         = příplatek za každý 2.–7. den,  price_long_day = za každý den od 8.
-- legacy_price_per_day   = lineární Kč/den do 2. 1. 2027 — pozdější úpravy dřívějších objednávek se počítají jí
-- Řádek rezervace (bookings.gear_lines) nově nese price_first / price_next / price_long + total;
-- price_per_day v řádku a bookings.gear_per_day = PRŮMĚR na den (total / dny), takže starší kód
-- „cena za den × dny“ dál dává správný součet. Řádek bez price_first = dřívější lineární cena.

ALTER TABLE public.gear_rental_prices ADD COLUMN IF NOT EXISTS price_next_day numeric(10,2);
ALTER TABLE public.gear_rental_prices ADD COLUMN IF NOT EXISTS price_long_day numeric(10,2);
ALTER TABLE public.gear_rental_prices ADD COLUMN IF NOT EXISTS legacy_price_per_day numeric(10,2);

DO $$ BEGIN
  ALTER TABLE public.gear_rental_prices ADD CONSTRAINT gear_rental_prices_tiers_check
    CHECK ((price_next_day IS NULL OR price_next_day BETWEEN 0 AND 100000)
       AND (price_long_day IS NULL OR price_long_day BETWEEN 0 AND 100000));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- jen jednou (legacy_price_per_day IS NULL) → pozdější změny cen z Velína migrace nikdy nepřepíše
UPDATE public.gear_rental_prices p
   SET legacy_price_per_day = p.price_per_day, price_per_day = n.f, price_next_day = n.n, price_long_day = n.l
  FROM (VALUES ('helmet', 250, 100, 50), ('jacket', 250, 100, 50), ('pants', 200, 100, 50), ('gloves', 100, 50, 25),
               ('boots', 290, 100, 50), ('set_rider', 690, 300, 150), ('set_rider_boots', 980, 400, 200)) n(k, f, n, l)
 WHERE p.key = n.k AND p.legacy_price_per_day IS NULL;
-- položka mimo zadání (kdyby ji někdo přidal): dál stejná cena za každý den
UPDATE public.gear_rental_prices SET legacy_price_per_day = price_per_day WHERE legacy_price_per_day IS NULL;

COMMENT ON COLUMN public.gear_rental_prices.price_per_day IS 'Cena PRVNÍHO dne (Kč). Od 2027-01-02 stupňovaný ceník.';
COMMENT ON COLUMN public.gear_rental_prices.price_next_day IS 'Příplatek za každý 2.–7. den (Kč); NULL = stejně jako první den.';
COMMENT ON COLUMN public.gear_rental_prices.price_long_day IS 'Příplatek za každý den od osmého (Kč); NULL = jako 2.–7. den.';
COMMENT ON COLUMN public.gear_rental_prices.legacy_price_per_day IS 'Lineární Kč/den platné do 2. 1. 2027 — úpravy dřívějších objednávek.';

-- první_den + další_den × min(D−1, 6) + od_8_dne × max(D−7, 0)
CREATE OR REPLACE FUNCTION public._gear_tier_total(p_first numeric, p_next numeric, p_long numeric, p_days int)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN COALESCE(p_days, 0) < 1 THEN 0 ELSE
    COALESCE(p_first, 0)
    + COALESCE(p_next, p_first, 0) * LEAST(p_days - 1, 6)
    + COALESCE(p_long, p_next, p_first, 0) * GREATEST(p_days - 7, 0) END;
$$;

-- cena jednoho řádku rezervace za daný počet dní (× počet kusů u doplňků)
CREATE OR REPLACE FUNCTION public._gear_line_total(p_line jsonb, p_days int)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT GREATEST(COALESCE((p_line->>'qty')::numeric, 1), 1) * CASE WHEN p_line ? 'price_first'
    THEN public._gear_tier_total((p_line->>'price_first')::numeric, (p_line->>'price_next')::numeric, (p_line->>'price_long')::numeric, p_days)
    ELSE COALESCE((p_line->>'price_per_day')::numeric, 0) * GREATEST(p_days, 0) END;
$$;

-- mezisoučet rezervace; bez řádků (nemělo by nastat) uložená cena za den × dny
CREATE OR REPLACE FUNCTION public._gear_lines_total(p_lines jsonb, p_per_day numeric, p_days int)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT round(CASE
    -- dřívější objednávka: rozhoduje uložená cena za den (po odebrání kusu se mohla lišit od řádků)
    WHEN jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0
      OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE l ? 'price_first')
      THEN COALESCE(p_per_day, 0) * GREATEST(p_days, 0)
    ELSE COALESCE((SELECT sum(public._gear_line_total(l, p_days)) FROM jsonb_array_elements(p_lines) l), 0) END, 2);
$$;

-- objednávka z doby před stupňovaným ceníkem (oblečení bez price_first) → úpravy se počítají původními cenami
CREATE OR REPLACE FUNCTION public._gear_lines_legacy(p_lines jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT jsonb_typeof(p_lines) = 'array' AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE l->>'kind' IN ('item', 'set') AND NOT (l ? 'price_first'));
$$;

CREATE OR REPLACE FUNCTION public._gear_lines_for_days(p_lines jsonb, p_days integer)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN jsonb_typeof(p_lines) = 'array' THEN
    COALESCE((SELECT jsonb_agg(CASE
        WHEN jsonb_typeof(x.l) = 'object' AND x.l ? 'price_first' AND p_days > 0
          THEN x.l || jsonb_build_object('total', public._gear_line_total(x.l, p_days),
                                         'price_per_day', round(public._gear_line_total(x.l, p_days) / p_days, 4))
        WHEN jsonb_typeof(x.l) = 'object' AND x.l ? 'price_per_day'
          THEN x.l || jsonb_build_object('total', public._gear_line_total(x.l, GREATEST(p_days, 0)))
        ELSE x.l END ORDER BY x.i)
      FROM jsonb_array_elements(p_lines) WITH ORDINALITY AS x(l, i)), '[]'::jsonb)
  ELSE p_lines END;
$$;

CREATE OR REPLACE FUNCTION public._gear_lines_resize(p_lines jsonb, p_sizes jsonb, p_days integer DEFAULT NULL::integer)
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN p_days IS NULL THEN z.l ELSE public._gear_lines_for_days(z.l, p_days) END
    FROM (SELECT COALESCE(jsonb_agg(l || CASE WHEN l->>'kind' = 'extra' THEN '{}'::jsonb ELSE
                   jsonb_build_object('sizes', COALESCE((SELECT jsonb_object_agg(e.key, COALESCE(p_sizes->e.key, e.value))
                                                           FROM jsonb_each(l->'sizes') e), '{}'::jsonb)) END
                   ORDER BY o), '[]'::jsonb) AS l
            FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb)) WITH ORDINALITY x(l, o)) z;
$$;

REVOKE ALL ON FUNCTION public._gear_tier_total(numeric, numeric, numeric, int), public._gear_line_total(jsonb, int),
  public._gear_lines_total(jsonb, numeric, int), public._gear_lines_legacy(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._gear_tier_total(numeric, numeric, numeric, int), public._gear_line_total(jsonb, int),
  public._gear_lines_total(jsonb, numeric, int), public._gear_lines_legacy(jsonb) TO authenticated, service_role;

-- Nacenění kusů oblečení za daný počet dní (nahrazuje jednoparametrovou verzi; p_days 1 = ceny prvního dne).
-- Komplet se použije, kdykoli je za stejný počet dní levnější než vybrané kusy, které obsahuje — i když jeden
-- kus chybí (strop kompletem). Takový řádek nese `missing` = kusy, které jdou přidat bez příplatku.
DROP FUNCTION IF EXISTS public._gear_rental_quote(jsonb);
CREATE OR REPLACE FUNCTION public._gear_rental_quote(p_items jsonb, p_days int DEFAULT 1, p_legacy boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  it jsonb; r gear_rental_prices%ROWTYPE; s gear_rental_prices%ROWTYPE; v_days int := GREATEST(COALESCE(p_days, 1), 1);
  v_keys text[] := '{}'; v_sizes jsonb := '{}'::jsonb; v_lines jsonb := '[]'::jsonb;
  v_k text; v_size text; v_best numeric; v_cost numeric; v_set text; v_cov text[] := '{}';
BEGIN
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('error', 'no_items');
  END IF;
  IF jsonb_array_length(p_items) > 12 THEN RETURN jsonb_build_object('error', 'too_many_items'); END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_k := it->>'key';
    v_size := NULLIF(btrim(COALESCE(it->>'size', '')), '');
    SELECT * INTO r FROM gear_rental_prices WHERE key = v_k AND kind = 'item' AND is_active;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'bad_item', 'key', v_k); END IF;
    IF v_k = ANY (v_keys) THEN RETURN jsonb_build_object('error', 'duplicate_item', 'key', v_k); END IF;
    IF cardinality(r.sizes) > 0 AND (v_size IS NULL OR NOT (v_size = ANY (r.sizes))) THEN
      RETURN jsonb_build_object('error', 'bad_size', 'key', v_k, 'size', v_size);
    END IF;
    v_keys := v_keys || v_k;
    v_sizes := v_sizes || jsonb_build_object(v_k, v_size);
  END LOOP;

  SELECT sum(public._gear_price_days(p, v_days, p_legacy)) INTO v_best
    FROM gear_rental_prices p WHERE p.kind = 'item' AND p.key = ANY (v_keys);
  FOR s IN SELECT * FROM gear_rental_prices WHERE kind = 'set' AND is_active
           ORDER BY cardinality(includes) DESC, price_per_day, key LOOP
    CONTINUE WHEN NOT (s.includes && v_keys) OR (p_legacy AND NOT (s.includes <@ v_keys));   -- dřív jen celý komplet
    SELECT public._gear_price_days(s, v_days, p_legacy) + COALESCE(sum(public._gear_price_days(p, v_days, p_legacy)), 0) INTO v_cost
      FROM gear_rental_prices p WHERE p.kind = 'item' AND p.key = ANY (v_keys) AND NOT (p.key = ANY (s.includes));
    IF v_cost < v_best THEN v_best := v_cost; v_set := s.key; END IF;
  END LOOP;

  IF v_set IS NOT NULL THEN
    SELECT * INTO s FROM gear_rental_prices WHERE key = v_set AND kind = 'set';
    v_cov := ARRAY(SELECT k FROM unnest(s.includes) WITH ORDINALITY u(k, o) WHERE k = ANY (v_keys) ORDER BY o);
    v_lines := v_lines || (jsonb_build_object('key', s.key, 'kind', 'set', 'label', s.label, 'includes', to_jsonb(v_cov),
        'sizes', (SELECT COALESCE(jsonb_object_agg(k, v_sizes->k), '{}'::jsonb) FROM unnest(v_cov) k))
      || public._gear_price_fields(s, p_legacy)
      || CASE WHEN v_cov @> s.includes THEN '{}'::jsonb ELSE jsonb_build_object('missing',
           (SELECT to_jsonb(array_agg(k ORDER BY o)) FROM unnest(s.includes) WITH ORDINALITY u(k, o) WHERE NOT (k = ANY (v_cov)))) END);
  END IF;
  FOR r IN SELECT * FROM gear_rental_prices WHERE kind = 'item' AND key = ANY (v_keys) AND NOT (key = ANY (v_cov)) ORDER BY sort_order, key LOOP
    v_lines := v_lines || (jsonb_build_object('key', r.key, 'kind', 'item', 'label', r.label,
      'includes', to_jsonb(ARRAY[r.key]), 'sizes', jsonb_build_object(r.key, v_sizes->r.key)) || public._gear_price_fields(r, p_legacy));
  END LOOP;
  v_lines := public._gear_lines_for_days(v_lines, v_days);
  RETURN jsonb_build_object('keys', to_jsonb(v_keys), 'sizes', v_sizes, 'lines', v_lines,
    'subtotal', v_best, 'per_day', round(v_best / v_days, 4));
END $$;

-- řádek ceníku → cena za D dní / pole do řádku rezervace
CREATE OR REPLACE FUNCTION public._gear_price_days(p public.gear_rental_prices, p_days int, p_legacy boolean)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN p_legacy THEN COALESCE(p.legacy_price_per_day, p.price_per_day) * p_days
              ELSE public._gear_tier_total(p.price_per_day, p.price_next_day, p.price_long_day, p_days) END;
$$;
CREATE OR REPLACE FUNCTION public._gear_price_fields(p public.gear_rental_prices, p_legacy boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN p_legacy THEN jsonb_build_object('price_per_day', COALESCE(p.legacy_price_per_day, p.price_per_day))
    ELSE jsonb_build_object('price_first', p.price_per_day, 'price_next', COALESCE(p.price_next_day, p.price_per_day),
                            'price_long', COALESCE(p.price_long_day, p.price_next_day, p.price_per_day)) END;
$$;
REVOKE ALL ON FUNCTION public._gear_rental_quote(jsonb, int, boolean), public._gear_price_days(public.gear_rental_prices, int, boolean),
  public._gear_price_fields(public.gear_rental_prices, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._gear_rental_quote(jsonb, int, boolean), public._gear_price_days(public.gear_rental_prices, int, boolean),
  public._gear_price_fields(public.gear_rental_prices, boolean) TO service_role;
