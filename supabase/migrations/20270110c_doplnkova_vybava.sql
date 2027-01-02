-- 2027-01-02 (majitel, „Doplňková výbava“): nepromoky, páteřák, tankvaky, síť, kotoučový zámek.
-- Samostatně za cenu za kus (stejný vzorec jako oblečení, bez kompletu), k motorce zdarma; sklad se hlídá VŽDY.
-- 2/4: ceník doplňků, počty kusů na pobočkách, volné kusy, zamluvení k rezervaci motorky.
-- Doplněk se zákazníkovi nabídne jen tam, kde má pobočka zadaný počet kusů (Velín → Půjčení oblečení → Doplňky).

CREATE TABLE IF NOT EXISTS public.gear_extras (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label text NOT NULL CHECK (length(btrim(label)) > 0),
  description text,
  sizes text[] NOT NULL DEFAULT '{}',
  price_first numeric(10,2) NOT NULL DEFAULT 0 CHECK (price_first BETWEEN 0 AND 100000),
  price_next numeric(10,2) NOT NULL DEFAULT 0 CHECK (price_next BETWEEN 0 AND 100000),
  price_long numeric(10,2) NOT NULL DEFAULT 0 CHECK (price_long BETWEEN 0 AND 100000),
  max_qty int NOT NULL DEFAULT 2 CHECK (max_qty BETWEEN 1 AND 20),
  max_moto int NOT NULL DEFAULT 1 CHECK (max_moto BETWEEN 0 AND 20),
  is_active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  translations jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.gear_extras IS 'Doplňková výbava: ceník samostatné výpůjčky (1. den / 2.–7. / od 8.), max kusů v objednávce (max_qty) a zdarma k motorce (max_moto, 0 = k motorce se nenabízí).';
CREATE TABLE IF NOT EXISTS public.gear_extras_stock (
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  key text NOT NULL REFERENCES public.gear_extras(key) ON UPDATE CASCADE ON DELETE CASCADE,
  size text NOT NULL DEFAULT 'UNI',
  quantity int NOT NULL DEFAULT 0 CHECK (quantity BETWEEN 0 AND 1000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (branch_id, key, size)
);
COMMENT ON TABLE public.gear_extras_stock IS 'Počet kusů doplňkové výbavy na pobočce (bez řádku / 0 = pobočka doplněk nenabízí).';
ALTER TABLE public.gear_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gear_extras_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gear_extras_public_read ON public.gear_extras;
CREATE POLICY gear_extras_public_read ON public.gear_extras FOR SELECT USING (is_active OR public.is_admin());
DROP POLICY IF EXISTS gear_extras_admin ON public.gear_extras;
CREATE POLICY gear_extras_admin ON public.gear_extras USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS gear_extras_stock_admin ON public.gear_extras_stock;
CREATE POLICY gear_extras_stock_admin ON public.gear_extras_stock USING (public.is_admin()) WITH CHECK (public.is_admin());
REVOKE ALL ON public.gear_extras, public.gear_extras_stock FROM anon, authenticated;
GRANT SELECT ON public.gear_extras TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gear_extras, public.gear_extras_stock TO authenticated;
GRANT ALL ON public.gear_extras, public.gear_extras_stock TO service_role;

INSERT INTO public.gear_extras (key, label, description, price_first, price_next, price_long, max_qty, max_moto, sort_order, translations) VALUES
 ('raincoat', 'Nepromoky', 'Set bunda a kalhoty do deště', 100, 50, 25, 4, 2, 10, '{"en":{"label":"Rain suit","description":"Jacket and trousers set"},"de":{"label":"Regenkombi","description":"Set aus Jacke und Hose"},"es":{"label":"Traje de lluvia","description":"Conjunto de chaqueta y pantalón"},"fr":{"label":"Combinaison de pluie","description":"Ensemble veste et pantalon"},"nl":{"label":"Regenpak","description":"Set jas en broek"},"pl":{"label":"Kombinezon przeciwdeszczowy","description":"Zestaw kurtka i spodnie"},"uk":{"label":"Дощовик","description":"Комплект куртка і штани"}}'),
 ('back_protector', 'Páteřák', 'Samostatný chránič páteře', 100, 50, 25, 4, 2, 20, '{"en":{"label":"Back protector","description":"Separate back protector"},"de":{"label":"Rückenprotektor","description":"Separater Rückenprotektor"},"es":{"label":"Protector de espalda","description":"Protector de espalda independiente"},"fr":{"label":"Protection dorsale","description":"Dorsale séparée"},"nl":{"label":"Rugprotector","description":"Losse rugprotector"},"pl":{"label":"Ochraniacz pleców","description":"Osobny ochraniacz pleców"},"uk":{"label":"Захист спини","description":"Окремий захист спини"}}'),
 ('tankbag_small', 'Tankvak malý', NULL, 100, 50, 25, 2, 1, 30, '{"en":{"label":"Small tank bag"},"de":{"label":"Kleiner Tankrucksack"},"es":{"label":"Bolsa de depósito pequeña"},"fr":{"label":"Petite sacoche de réservoir"},"nl":{"label":"Kleine tanktas"},"pl":{"label":"Mały tankbag"},"uk":{"label":"Мала сумка на бак"}}'),
 ('tankbag_large', 'Tankvak velký', NULL, 150, 50, 25, 2, 1, 40, '{"en":{"label":"Large tank bag"},"de":{"label":"Großer Tankrucksack"},"es":{"label":"Bolsa de depósito grande"},"fr":{"label":"Grande sacoche de réservoir"},"nl":{"label":"Grote tanktas"},"pl":{"label":"Duży tankbag"},"uk":{"label":"Велика сумка на бак"}}'),
 ('cargo_net', 'Síť na zavazadla', NULL, 25, 10, 5, 2, 1, 50, '{"en":{"label":"Luggage net"},"de":{"label":"Gepäcknetz"},"es":{"label":"Red para equipaje"},"fr":{"label":"Filet à bagages"},"nl":{"label":"Bagagenet"},"pl":{"label":"Siatka na bagaż"},"uk":{"label":"Сітка для багажу"}}'),
 ('disc_lock', 'Kotoučový zámek', NULL, 50, 20, 10, 2, 0, 60, '{"en":{"label":"Disc lock"},"de":{"label":"Bremsscheibenschloss"},"es":{"label":"Candado de disco"},"fr":{"label":"Bloque-disque"},"nl":{"label":"Schijfremslot"},"pl":{"label":"Blokada tarczy hamulcowej"},"uk":{"label":"Замок на гальмівний диск"}}')
ON CONFLICT (key) DO NOTHING;

-- zamluvené kusy na rezervaci (motorka i výpůjčka jen výbavy): [{"key","size","qty"}]
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS gear_extras jsonb;
COMMENT ON COLUMN public.bookings.gear_extras IS 'Doplňková výbava [{key,size,qty}] — u motorky zdarma (set_booking_gear_extras), u výpůjčky výbavy s cenou v gear_lines (kind=extra). Zapisuje jen server.';

-- velikost kusu bez velikostní řady = UNI; neznámý klíč / velikost / počet → {error}
CREATE OR REPLACE FUNCTION public._gear_extras_clean(p_items jsonb, p_moto boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE it jsonb; x gear_extras%ROWTYPE; v_out jsonb := '[]'::jsonb; v_size text; v_qty int; v_sum int;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) = 'null' THEN RETURN v_out; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 20 THEN RETURN jsonb_build_object('error', 'bad_item'); END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO x FROM gear_extras WHERE key = it->>'key' AND is_active;
    IF NOT FOUND OR (p_moto AND x.max_moto = 0) THEN RETURN jsonb_build_object('error', 'bad_item', 'key', it->>'key'); END IF;
    v_size := COALESCE(NULLIF(btrim(COALESCE(it->>'size', '')), ''), 'UNI');
    IF cardinality(x.sizes) = 0 THEN v_size := 'UNI';
    ELSIF NOT (v_size = ANY (x.sizes)) THEN RETURN jsonb_build_object('error', 'bad_size', 'key', x.key); END IF;
    IF COALESCE(it->>'qty', '1') !~ '^[0-9]{1,2}$' THEN RETURN jsonb_build_object('error', 'bad_item', 'key', x.key); END IF;
    v_qty := COALESCE(it->>'qty', '1')::int;
    CONTINUE WHEN v_qty = 0;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_out) o WHERE o->>'key' = x.key AND o->>'size' = v_size) THEN
      RETURN jsonb_build_object('error', 'duplicate_item', 'key', x.key);
    END IF;
    v_out := v_out || jsonb_build_object('key', x.key, 'size', v_size, 'qty', v_qty);
    SELECT sum((o->>'qty')::int) INTO v_sum FROM jsonb_array_elements(v_out) o WHERE o->>'key' = x.key;
    IF v_sum > (CASE WHEN p_moto THEN x.max_moto ELSE x.max_qty END) THEN
      RETURN jsonb_build_object('error', 'too_many_items', 'key', x.key, 'max', CASE WHEN p_moto THEN x.max_moto ELSE x.max_qty END);
    END IF;
  END LOOP;
  RETURN v_out;
END $$;

-- volné kusy pobočky v termínu (nejvytíženější den); samoobslužná pobočka doplňky nepůjčuje (kiosk je nevydává)
CREATE OR REPLACE FUNCTION public._gear_extras_free(p_branch_id uuid, p_start date, p_end date, p_exclude uuid DEFAULT NULL)
RETURNS TABLE(key text, size text, quantity int, free int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH dem AS (
    SELECT e->>'key' AS k, e->>'size' AS s, (e->>'qty')::int AS q, b.start_date::date AS sd, b.end_date::date AS ed
      FROM bookings b CROSS JOIN LATERAL jsonb_array_elements(b.gear_extras) e
     WHERE jsonb_typeof(b.gear_extras) = 'array' AND b.branch_id = p_branch_id
       AND b.status IN ('pending', 'reserved', 'active') AND b.is_test IS NOT TRUE
       AND b.start_date::date <= p_end AND b.end_date::date >= p_start
       AND b.id IS DISTINCT FROM p_exclude),
  peak AS (SELECT k, s, max(n)::int AS n FROM (
             SELECT dem.k, dem.s, d, sum(dem.q) AS n
               FROM generate_series(p_start, p_end, interval '1 day') d JOIN dem ON d::date BETWEEN dem.sd AND dem.ed
              GROUP BY 1, 2, 3) z GROUP BY 1, 2)
  SELECT st.key, st.size, st.quantity, GREATEST(0, st.quantity - COALESCE(peak.n, 0))
    FROM gear_extras_stock st LEFT JOIN peak ON peak.k = st.key AND peak.s = st.size
   WHERE st.branch_id = p_branch_id AND NOT public.branch_is_self_service(p_branch_id);
$$;

-- co v daném termínu na pobočce chybí: [{key,size,free}]
CREATE OR REPLACE FUNCTION public._gear_extras_short(p_branch_id uuid, p_start date, p_end date, p_extras jsonb, p_exclude uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', e->>'key', 'size', e->>'size', 'free', COALESCE(f.free, 0))), '[]'::jsonb)
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_extras) = 'array' THEN p_extras ELSE '[]'::jsonb END) e
    LEFT JOIN public._gear_extras_free(p_branch_id, p_start, p_end, p_exclude) f ON f.key = e->>'key' AND f.size = e->>'size'
   WHERE COALESCE(f.free, 0) < (e->>'qty')::int;
$$;

-- naceněné řádky doplňků do gear_lines (kind = extra)
CREATE OR REPLACE FUNCTION public._gear_extras_lines(p_extras jsonb, p_days int)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public._gear_lines_for_days(COALESCE(jsonb_agg(jsonb_build_object('key', x.key, 'kind', 'extra', 'label', x.label,
           'includes', to_jsonb(ARRAY[x.key]), 'sizes', CASE WHEN e.v->>'size' = 'UNI' THEN '{}'::jsonb ELSE jsonb_build_object(x.key, e.v->>'size') END,
           'size', e.v->>'size', 'qty', (e.v->>'qty')::int,
           'price_first', x.price_first, 'price_next', x.price_next, 'price_long', x.price_long) ORDER BY x.sort_order, x.key, e.o), '[]'::jsonb), p_days)
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_extras) = 'array' THEN p_extras ELSE '[]'::jsonb END) WITH ORDINALITY e(v, o)
    JOIN gear_extras x ON x.key = e.v->>'key';
$$;

-- Nabídka doplňků pro web / appku: jen co pobočka má a je v termínu volné.
-- p_moto_id = rezervace motorky (pobočka motorky, cena 0, limit max_moto), jinak p_branch_id a ceník.
CREATE OR REPLACE FUNCTION public.get_gear_extras(p_branch_id uuid DEFAULT NULL, p_start date DEFAULT NULL, p_end date DEFAULT NULL,
  p_moto_id uuid DEFAULT NULL, p_exclude_booking uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_br uuid := p_branch_id; v_moto boolean := p_moto_id IS NOT NULL; v_sd date; v_ed date; v_items jsonb;
BEGIN
  IF v_moto THEN SELECT branch_id INTO v_br FROM motorcycles WHERE id = p_moto_id; END IF;
  v_sd := COALESCE(p_start, p_end, (now() AT TIME ZONE 'Europe/Prague')::date);
  v_ed := GREATEST(COALESCE(p_end, v_sd), v_sd);
  IF v_br IS NULL OR v_ed - v_sd > 366 THEN RETURN jsonb_build_object('success', true, 'items', '[]'::jsonb); END IF;
  SELECT COALESCE(jsonb_agg(z.j ORDER BY z.so, z.k), '[]'::jsonb) INTO v_items FROM (
    SELECT x.sort_order AS so, x.key AS k, jsonb_build_object('key', x.key, 'label', x.label, 'description', x.description,
        'translations', x.translations, 'max_qty', LEAST(sum(f.free), CASE WHEN v_moto THEN x.max_moto ELSE x.max_qty END)::int,
        'price_first', CASE WHEN v_moto THEN 0 ELSE x.price_first END, 'price_next', CASE WHEN v_moto THEN 0 ELSE x.price_next END,
        'price_long', CASE WHEN v_moto THEN 0 ELSE x.price_long END,
        'sizes', CASE WHEN cardinality(x.sizes) = 0 THEN '[]'::jsonb
                      ELSE jsonb_agg(jsonb_build_object('size', f.size, 'free', f.free) ORDER BY array_position(x.sizes, f.size)) END) AS j
      FROM gear_extras x JOIN public._gear_extras_free(v_br, v_sd, v_ed, p_exclude_booking) f ON f.key = x.key
     WHERE x.is_active AND f.free > 0 AND (NOT v_moto OR x.max_moto > 0)
       AND f.size = ANY (CASE WHEN cardinality(x.sizes) = 0 THEN ARRAY['UNI'] ELSE x.sizes END)
     GROUP BY x.key) z;
  RETURN jsonb_build_object('success', true, 'branch_id', v_br, 'items', v_items);
END $$;

-- Doplňky k rezervaci MOTORKY (zdarma): celý nový seznam; [] = zrušit. Volá web / appka hned po založení
-- rezervace i z úpravy rezervace. Nepřihlášený jen u vlastní čerstvé nezaplacené rezervace z webu.
CREATE OR REPLACE FUNCTION public.set_booking_gear_extras(p_booking_id uuid, p_extras jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b bookings%ROWTYPE; v_x jsonb; v_short jsonb; v_admin boolean := public.is_admin() OR COALESCE(auth.role(), '') = 'service_role';
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.booking_kind = 'gear' OR NOT (v_admin OR COALESCE(b.user_id = auth.uid(), false)
       OR (auth.uid() IS NULL AND b.booking_source = 'web' AND b.status = 'pending' AND b.payment_status = 'unpaid'
           AND b.created_at > now() - interval '24 hours')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF b.status NOT IN ('pending', 'reserved') OR b.picked_up_at IS NOT NULL OR b.handover_protocol_filled_at IS NOT NULL THEN
    IF NOT v_admin OR b.status NOT IN ('pending', 'reserved', 'active') THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_editable');
    END IF;
  END IF;
  v_x := public._gear_extras_clean(p_extras, true);
  IF jsonb_typeof(v_x) = 'object' THEN RETURN jsonb_build_object('success', false) || v_x; END IF;
  IF v_x = COALESCE(b.gear_extras, '[]'::jsonb) THEN RETURN jsonb_build_object('success', true, 'changed', false, 'extras', v_x); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('gear_extras'), hashtext(COALESCE(b.branch_id::text, '')));
  v_short := public._gear_extras_short(b.branch_id, b.start_date::date, b.end_date::date, v_x, b.id);
  IF jsonb_array_length(v_short) > 0 AND NOT v_admin THEN
    RETURN jsonb_build_object('success', false, 'error', 'out_of_stock', 'items', v_short);
  END IF;
  PERFORM set_config('motogo.gear_rpc', '1', true);
  UPDATE bookings SET gear_extras = NULLIF(v_x, '[]'::jsonb) WHERE id = b.id;
  PERFORM set_config('motogo.gear_rpc', '', true);
  RETURN jsonb_build_object('success', true, 'changed', true, 'extras', v_x, 'stock_short', v_short);
END $$;

-- sloupec zapisuje jen server (RPC výše); přímý zápis zákazníka se zahodí
CREATE OR REPLACE FUNCTION public._gear_extras_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF COALESCE(current_setting('motogo.gear_rpc', true), '') <> '1' AND current_user IN ('anon', 'authenticated') AND NOT public.is_admin() THEN
    NEW.gear_extras := CASE WHEN TG_OP = 'UPDATE' THEN OLD.gear_extras END;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_gear_extras_guard ON public.bookings;
CREATE TRIGGER trg_gear_extras_guard BEFORE INSERT OR UPDATE OF gear_extras ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public._gear_extras_guard();

REVOKE ALL ON FUNCTION public._gear_extras_clean(jsonb, boolean), public._gear_extras_free(uuid, date, date, uuid),
  public._gear_extras_short(uuid, date, date, jsonb, uuid), public._gear_extras_lines(jsonb, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_gear_extras(uuid, date, date, uuid, uuid), public.set_booking_gear_extras(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_gear_extras(uuid, date, date, uuid, uuid), public.set_booking_gear_extras(uuid, jsonb) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._gear_extras_clean(jsonb, boolean), public._gear_extras_free(uuid, date, date, uuid),
  public._gear_extras_short(uuid, date, date, jsonb, uuid), public._gear_extras_lines(jsonb, int) TO service_role;
