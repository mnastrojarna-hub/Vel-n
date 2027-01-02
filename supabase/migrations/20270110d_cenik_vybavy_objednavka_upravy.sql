-- 2027-01-02: stupňovaný ceník výbavy + doplňky — 3/4: objednávka, úpravy termínu, doklady.
-- Dlouhé funkce se neopisují: mění se jen vyjmenované úseky živé definice. Když úsek v živé funkci není
-- přesně jednou, migrace skončí chybou (nic se nezmění); už upravená funkce (značka „CENIK27“) se přeskočí.

CREATE OR REPLACE FUNCTION public._mig_patch(p_fn text, p_edits text[]) RETURNS void LANGUAGE plpgsql AS $mp$
DECLARE v_oid oid; v_def text; i int; n int; v_old text;
BEGIN
  SELECT p.oid INTO STRICT v_oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = p_fn;
  v_def := replace(pg_get_functiondef(v_oid), E'\r', '');
  IF v_def LIKE '%CENIK27%' THEN RETURN; END IF;
  FOR i IN 1 .. array_length(p_edits, 1) BY 2 LOOP
    v_old := p_edits[i];
    n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
    IF n <> 1 THEN RAISE EXCEPTION '_mig_patch %: úsek č. % nalezen %×: %', p_fn, (i + 1) / 2, n, left(v_old, 80); END IF;
    v_def := replace(v_def, v_old, p_edits[i + 1]);
  END LOOP;
  IF v_def NOT LIKE '%CENIK27%' THEN RAISE EXCEPTION '_mig_patch %: chybí značka', p_fn; END IF;
  EXECUTE v_def;
END $mp$;

-- ── společná kontrola + cena (web, appka, Velín) ──
SELECT public._mig_patch('_gear_prepare', ARRAY[
$a$v_lines jsonb; v_sub numeric;$a$,
$a$v_lines jsonb; v_sub numeric;
  v_xi jsonb := '[]'::jsonb; v_xs jsonb;   -- CENIK27: doplňková výbava$a$,
$a$IF jsonb_array_length(p_items) > 12 THEN$a$, $a$IF jsonb_array_length(p_items) > 20 THEN$a$,
$a$    IF k IS NULL OR NOT (k = ANY ($a$,
$a$    IF EXISTS (SELECT 1 FROM gear_extras x WHERE x.key = k) THEN v_xi := v_xi || it; CONTINUE; END IF;
    IF k IS NULL OR NOT (k = ANY ($a$,
$a$  v_q := public._gear_rental_quote(v_items);
  IF v_q ? 'error' THEN RETURN v_q; END IF;$a$,
$a$  v_xi := public._gear_extras_clean(v_xi);
  IF jsonb_typeof(v_xi) = 'object' THEN RETURN v_xi; END IF;
  IF v_items = '[]'::jsonb THEN
    IF v_xi = '[]'::jsonb THEN RETURN jsonb_build_object('error', 'no_items'); END IF;
    v_q := '{"keys": [], "sizes": {}, "lines": []}'::jsonb;
  ELSE
    v_q := public._gear_rental_quote(v_items, v_days);
    IF v_q ? 'error' THEN RETURN v_q; END IF;
  END IF;
  -- doplňky: sklad se hlídá vždy (bez zadaného počtu kusů pobočka doplněk nemá)
  IF v_xi <> '[]'::jsonb THEN
    IF p_lock THEN PERFORM pg_advisory_xact_lock(hashtext('gear_extras'), hashtext(p_branch_id::text)); END IF;
    v_xs := public._gear_extras_short(p_branch_id, p_start, p_end, v_xi, p_exclude_booking);
    IF jsonb_array_length(v_xs) > 0 THEN
      IF NOT p_admin THEN RETURN jsonb_build_object('error', 'out_of_stock', 'items', v_xs); END IF;
      v_warn := v_warn || '"out_of_stock"'::jsonb;
    END IF;
  END IF;$a$,
$a$  SELECT COALESCE(jsonb_agg(l || jsonb_build_object('total', (l->>'price_per_day')::numeric * v_days) ORDER BY o), '[]'::jsonb)
    INTO v_lines FROM jsonb_array_elements(v_q->'lines') WITH ORDINALITY e(l, o);
  v_sub := (v_q->>'per_day')::numeric * v_days;$a$,
$a$  v_lines := (v_q->'lines') || public._gear_extras_lines(v_xi, v_days);
  v_sub := public._gear_lines_total(v_lines, 0, v_days);
  IF v_xs IS NOT NULL THEN v_short := v_short || v_xs; END IF;$a$,
$a$'per_day', (v_q->>'per_day')::numeric, 'subtotal', v_sub,$a$,
$a$'per_day', round(v_sub / v_days, 4), 'subtotal', v_sub, 'extras', v_xi,$a$]);

SELECT public._mig_patch('create_web_gear_booking', ARRAY[
$a$      gear_lines = v_p->'lines', gear_per_day = (v_p->>'per_day')::numeric
$a$,
$a$      gear_lines = v_p->'lines', gear_per_day = (v_p->>'per_day')::numeric, gear_extras = NULLIF(v_p->'extras', '[]'::jsonb)   -- CENIK27
$a$,
$a$boots_size, gear_lines, gear_per_day)$a$, $a$boots_size, gear_lines, gear_per_day, gear_extras)$a$,
$a$v_p->'lines', (v_p->>'per_day')::numeric)$a$, $a$v_p->'lines', (v_p->>'per_day')::numeric, NULLIF(v_p->'extras', '[]'::jsonb))$a$]);

SELECT public._mig_patch('admin_create_gear_booking', ARRAY[
$a$boots_size, gear_lines, gear_per_day)$a$, $a$boots_size, gear_lines, gear_per_day, gear_extras)   -- CENIK27$a$,
$a$v_p->'lines', (v_p->>'per_day')::numeric)
  RETURNING$a$, $a$v_p->'lines', (v_p->>'per_day')::numeric, NULLIF(v_p->'extras', '[]'::jsonb))
  RETURNING$a$]);

-- Velín: beze změny kusů platí ceny z objednávky; dřívější objednávka se přeceňuje původními cenami
SELECT public._mig_patch('admin_update_gear_booking', ARRAY[
$a$                                  FROM jsonb_each_text(v_from) e));$a$,
$a$                                  FROM jsonb_each_text(v_from) e));
  IF p_items IS NULL THEN v_items := COALESCE(v_items, '[]'::jsonb) || COALESCE(b.gear_extras, '[]'::jsonb); END IF;   -- CENIK27$a$,
$a$  v_same_keys := (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v_from) k)
                 = (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v_to) k)$a$,
$a$  v_same_keys := (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v_from) k)
                 IS NOT DISTINCT FROM (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v_to) k)$a$,
$a$    v_lines := public._gear_lines_resize(b.gear_lines, v_to, (v_p->>'days')::int);
    v_per_day := b.gear_per_day;$a$,
$a$    v_lines := public._gear_lines_resize(b.gear_lines, v_to, (v_p->>'days')::int);
    v_per_day := b.gear_per_day;
    IF v_p->'extras' IS DISTINCT FROM COALESCE(b.gear_extras, '[]'::jsonb) THEN
      v_lines := COALESCE((SELECT jsonb_agg(l ORDER BY o) FROM jsonb_array_elements(v_lines) WITH ORDINALITY e(l, o)
                            WHERE l->>'kind' IS DISTINCT FROM 'extra'), '[]'::jsonb)
                 || public._gear_extras_lines(v_p->'extras', (v_p->>'days')::int);
    END IF;
  ELSIF public._gear_lines_legacy(b.gear_lines) AND v_to <> '{}'::jsonb THEN
    v_lines := (public._gear_rental_quote((SELECT jsonb_agg(jsonb_build_object('key', e.key, 'size', e.value))
                  FROM jsonb_each_text(v_to) e), (v_p->>'days')::int, true)->'lines')
               || public._gear_extras_lines(v_p->'extras', (v_p->>'days')::int);
    v_per_day := (SELECT sum(public._gear_line_total(l, (v_p->>'days')::int)) FROM jsonb_array_elements(v_lines) l) / (v_p->>'days')::int;$a$,
$a$  v_sub := v_per_day * (v_p->>'days')::int;$a$,
$a$  v_sub := public._gear_lines_total(v_lines, v_per_day, (v_p->>'days')::int);
  v_per_day := round(v_sub / (v_p->>'days')::int, 4);$a$,
$a$  v_old_sub := COALESCE(b.gear_per_day, 0) * ((v_ed - v_sd) + 1);$a$,
$a$  v_old_sub := public._gear_lines_total(b.gear_lines, b.gear_per_day, (v_ed - v_sd) + 1);$a$,
$a$    gear_lines = v_lines, gear_per_day = v_per_day,$a$,
$a$    gear_lines = v_lines, gear_per_day = v_per_day, gear_extras = NULLIF(v_p->'extras', '[]'::jsonb),$a$,
$a$  IF v_from IS DISTINCT FROM v_to THEN
    v_ch := jsonb_build_object('gear', jsonb_build_object('from', v_from, 'to', v_to));$a$,
$a$  v_from := v_from || public._gear_extras_sizes(b.gear_extras);
  v_to := v_to || public._gear_extras_sizes(v_p->'extras');
  IF v_from IS DISTINCT FROM v_to THEN
    v_ch := jsonb_build_object('gear', jsonb_build_object('from', v_from, 'to', v_to));$a$,
$a$    'lines', v_lines, 'sizes', v_to, 'discount', v_disc, 'warnings', v_warn, 'stock_short', v_p->'stock_short');
EXCEPTION$a$,
$a$    'lines', v_lines, 'sizes', v_p->'sizes', 'extras', v_p->'extras', 'discount', v_disc, 'warnings', v_warn, 'stock_short', v_p->'stock_short');
EXCEPTION$a$]);

-- doplňky do přehledu změn v e-mailu: {"tankbag_small": "1×", "raincoat": "L"}
CREATE OR REPLACE FUNCTION public._gear_extras_sizes(p_extras jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_object_agg(z.k, z.v), '{}'::jsonb) FROM (
    SELECT e->>'key' AS k, string_agg(CASE WHEN e->>'size' = 'UNI' THEN (e->>'qty') || '×'
             WHEN (e->>'qty')::int = 1 THEN e->>'size' ELSE (e->>'qty') || '× ' || (e->>'size') END, ', ' ORDER BY e->>'size') AS v
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_extras) = 'array' THEN p_extras ELSE '[]'::jsonb END) e GROUP BY 1) z;
$$;
REVOKE ALL ON FUNCTION public._gear_extras_sizes(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._gear_extras_sizes(jsonb) TO authenticated, service_role;

-- ── změny termínu (web / appka / Velín) ──
SELECT public._mig_patch('_apply_booking_changes_core', ARRAY[
$a$    v_old_dates_total  := COALESCE(v_b.gear_per_day, 0) * ((v_b.end_date::date - v_b.start_date::date) + 1);
    v_new_dates_total  := COALESCE(v_b.gear_per_day, 0) * ((v_fe - v_fs) + 1);$a$,
$a$    -- CENIK27: celá cena pro nový počet dní, účtuje se rozdíl
    v_old_dates_total  := public._gear_lines_total(v_b.gear_lines, v_b.gear_per_day, (v_b.end_date::date - v_b.start_date::date) + 1);
    v_new_dates_total  := public._gear_lines_total(v_b.gear_lines, v_b.gear_per_day, (v_fe - v_fs) + 1);$a$,
$a$public._gear_lines_for_days(gear_lines, (v_fe - v_fs) + 1)
                               ELSE gear_lines END,$a$,
$a$public._gear_lines_for_days(gear_lines, (v_fe - v_fs) + 1)
                               ELSE gear_lines END,
    gear_per_day        = CASE WHEN v_gear THEN public._gear_lines_total(gear_lines, gear_per_day, (v_fe - v_fs) + 1) / ((v_fe - v_fs) + 1)
                               ELSE gear_per_day END,$a$]);

SELECT public._mig_patch('shorten_booking_with_refund', ARRAY[
$a$    v_orig_total  := COALESCE(v_b.gear_per_day, 0) * ((v_b.end_date::date - v_b.start_date::date) + 1);
    v_new_total_g := COALESCE(v_b.gear_per_day, 0) * ((p_new_end - p_new_start) + 1);$a$,
$a$    v_orig_total  := public._gear_lines_total(v_b.gear_lines, v_b.gear_per_day, (v_b.end_date::date - v_b.start_date::date) + 1);   -- CENIK27
    v_new_total_g := public._gear_lines_total(v_b.gear_lines, v_b.gear_per_day, (p_new_end - p_new_start) + 1);$a$,
$a$public._gear_lines_for_days(gear_lines, (p_new_end - p_new_start) + 1)
                               ELSE gear_lines END,$a$,
$a$public._gear_lines_for_days(gear_lines, (p_new_end - p_new_start) + 1)
                               ELSE gear_lines END,
    gear_per_day        = CASE WHEN v_gear THEN public._gear_lines_total(gear_lines, gear_per_day, (p_new_end - p_new_start) + 1) / ((p_new_end - p_new_start) + 1)
                               ELSE gear_per_day END,$a$]);

SELECT public._mig_patch('extend_booking', ARRAY[
$a$        extra_price := COALESCE(booking.gear_per_day, 0) * (p_new_end_date::date - booking.end_date::date);$a$,
$a$        extra_price := public._gear_lines_total(booking.gear_lines, booking.gear_per_day, (p_new_end_date::date - booking.start_date::date) + 1)   -- CENIK27
                     - public._gear_lines_total(booking.gear_lines, booking.gear_per_day, (booking.end_date::date - booking.start_date::date) + 1);$a$,
$a$            gear_lines = public._gear_lines_for_days(gear_lines, (p_new_end_date::date - start_date::date) + 1)$a$,
$a$            gear_per_day = public._gear_lines_total(gear_lines, gear_per_day, (p_new_end_date::date - start_date::date) + 1) / ((p_new_end_date::date - start_date::date) + 1),
            gear_lines = public._gear_lines_for_days(gear_lines, (p_new_end_date::date - start_date::date) + 1)$a$]);

SELECT public._mig_patch('_gear_lines_follow_days', ARRAY[
$a$    NEW.gear_lines := public._gear_lines_for_days(NEW.gear_lines, (NEW.end_date::date - NEW.start_date::date) + 1);$a$,
$a$    NEW.gear_per_day := public._gear_lines_total(NEW.gear_lines, NEW.gear_per_day, (NEW.end_date::date - NEW.start_date::date) + 1)   -- CENIK27
                        / GREATEST((NEW.end_date::date - NEW.start_date::date) + 1, 1);
    NEW.gear_lines := public._gear_lines_for_days(NEW.gear_lines, (NEW.end_date::date - NEW.start_date::date) + 1);$a$]);

-- prodloužení: doplňky musí být volné i v přidaných dnech
SELECT public._mig_patch('_gear_change_dates_check', ARRAY[
$a$    v_os, v_oe, p_new_start, p_new_end);
$a$,
$a$    v_os, v_oe, p_new_start, p_new_end)
    || public._gear_extras_short(v_b.branch_id, p_new_start, p_new_end, v_b.gear_extras, v_b.id);   -- CENIK27
$a$]);

-- ── strážce řádku, přehled rezervace, konečná faktura ──
SELECT public._mig_patch('_gear_booking_guard', ARRAY[
$a$NEW.gloves_size, NEW.boots_size) IS NULL THEN$a$,
$a$NEW.gloves_size, NEW.boots_size) IS NULL
     AND COALESCE(NEW.gear_extras, '[]'::jsonb) = '[]'::jsonb THEN   -- CENIK27: stačí i samotný doplněk$a$]);

SELECT public._mig_patch('_gear_booking_json', ARRAY[
$a$    'subtotal', COALESCE(b.gear_per_day, 0) * ((v_ed - v_sd) + 1), $a$,
$a$    'extras', COALESCE(b.gear_extras, '[]'::jsonb),   -- CENIK27
    'subtotal', public._gear_lines_total(b.gear_lines, b.gear_per_day, (v_ed - v_sd) + 1), $a$]);

SELECT public._mig_patch('generate_final_invoice_on_complete', ARRAY[
$a$             'qty', v_gear_days,
             'unit_price', COALESCE((l->>'price_per_day')::numeric, 0)) ORDER BY t.o), '[]'::jsonb)$a$,
$a$             -- CENIK27: stupňovaná cena = jeden řádek za celou výpůjčku (× počet kusů doplňku)
             'qty', CASE WHEN l ? 'price_first' THEN GREATEST(COALESCE((l->>'qty')::int, 1), 1) ELSE v_gear_days END,
             'unit_price', CASE WHEN l ? 'price_first' THEN public._gear_line_total(l, v_gear_days) / GREATEST(COALESCE((l->>'qty')::int, 1), 1)
                                ELSE COALESCE((l->>'price_per_day')::numeric, 0) END) ORDER BY t.o), '[]'::jsonb)$a$]);
