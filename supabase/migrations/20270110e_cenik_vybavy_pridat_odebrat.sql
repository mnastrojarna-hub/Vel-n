-- 2027-01-02: stupňovaný ceník výbavy + doplňky — 4/4: „Přidat kus“ a odebrání kusu zákazníkem.
-- Cena se vždy spočítá znovu celá pro nový stav a účtuje / vrací se jen rozdíl (za dny, které ještě zbývají).
-- Objednávka z doby před novým ceníkem se dopočítává původními cenami (legacy_price_per_day).

-- výbava rezervace jako seznam pro nacenění + řádky po změně (p_key přidat / odebrat)
CREATE OR REPLACE FUNCTION public._gear_lines_after(p_booking_id uuid, p_sizes jsonb, p_extras jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b bookings%ROWTYPE; v_days int; v_cl jsonb := '[]'::jsonb; v_q jsonb;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  v_days := (b.end_date::date - b.start_date::date) + 1;
  IF p_sizes = public._gear_booking_sizes(b.id) THEN   -- oblečení beze změny → uložené řádky
    SELECT COALESCE(jsonb_agg(l ORDER BY o), '[]'::jsonb) INTO v_cl
      FROM jsonb_array_elements(COALESCE(b.gear_lines, '[]'::jsonb)) WITH ORDINALITY e(l, o) WHERE l->>'kind' IS DISTINCT FROM 'extra';
  ELSIF p_sizes <> '{}'::jsonb THEN
    -- velikost se tu neověřuje (kus v rezervaci mohl mít velikost, která už v ceníku není)
    v_q := public._gear_rental_quote_keys(ARRAY(SELECT jsonb_object_keys(p_sizes)), p_sizes, v_days, public._gear_lines_legacy(b.gear_lines));
    IF v_q IS NULL THEN RETURN NULL; END IF;
    v_cl := v_q;
  END IF;
  RETURN public._gear_lines_for_days(v_cl, v_days) || public._gear_extras_lines(p_extras, v_days);
END $$;

-- nacenění bez kontroly velikostí; NULL = některý kus v ceníku není
CREATE OR REPLACE FUNCTION public._gear_rental_quote_keys(p_keys text[], p_sizes jsonb, p_days int, p_legacy boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_q jsonb;
BEGIN
  v_q := public._gear_rental_quote((SELECT jsonb_agg(jsonb_build_object('key', p.key, 'size',
             COALESCE(CASE WHEN p_sizes->>p.key = ANY (p.sizes) THEN p_sizes->>p.key END, p.sizes[1], 'UNI')))
           FROM gear_rental_prices p WHERE p.kind = 'item' AND p.is_active AND p.key = ANY (p_keys)), p_days, p_legacy);
  IF v_q ? 'error' OR jsonb_array_length(v_q->'keys') <> cardinality(p_keys) THEN RETURN NULL; END IF;
  RETURN public._gear_lines_resize(v_q->'lines', p_sizes, NULL);
END $$;

CREATE OR REPLACE FUNCTION public._gear_add_calc(p_booking_id uuid, p_key text, p_size text, p_check boolean DEFAULT true, p_lock boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $_$
DECLARE
  b bookings%ROWTYPE; r gear_rental_prices%ROWTYPE; x gear_extras%ROWTYPE; v_ex boolean := false;
  v_key text := lower(btrim(COALESCE(p_key, ''))); v_size text := NULLIF(btrim(COALESCE(p_size, '')), '');
  v_today date := (now() AT TIME ZONE 'Europe/Prague')::date; v_sd date; v_ed date; v_days int; v_chg int;
  v_mode text; v_from jsonb; v_to jsonb; v_short jsonb; v_sizes text[]; v_label text; v_list numeric;
  v_lines jsonb; v_xs jsonb; v_old numeric; v_new numeric; v_cost numeric; v_old_pd numeric; v_set jsonb; v_part boolean;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR b.booking_kind IS DISTINCT FROM 'gear' THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  v_sd := (b.start_date AT TIME ZONE 'Europe/Prague')::date;
  v_ed := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  IF b.status NOT IN ('pending', 'reserved') OR b.picked_up_at IS NOT NULL OR b.gear_collected_at IS NOT NULL
     OR b.handover_protocol_filled_at IS NOT NULL OR v_ed < v_today THEN
    RETURN jsonb_build_object('error', 'not_editable');
  END IF;
  -- zaplacená (doplatek se platí předem) × nezaplacený koncept (cena se jen zvýší)
  IF b.payment_status IN ('paid', 'partial_refund', 'refund_pending') THEN v_mode := 'paid';
  ELSIF b.status = 'pending' AND b.payment_status = 'unpaid' THEN v_mode := 'unpaid';
  ELSE RETURN jsonb_build_object('error', 'not_editable');
  END IF;
  -- přidání = nový prodej → jen když je půjčení výbavy zapnuté (Velín → Půjčení oblečení)
  IF COALESCE((SELECT value->>'enabled' FROM app_settings WHERE key = 'gear_rental'), 'true') = 'false' THEN
    RETURN jsonb_build_object('error', 'disabled');
  END IF;

  SELECT * INTO x FROM gear_extras WHERE key = v_key AND is_active;
  IF FOUND THEN
    v_ex := true; v_sizes := x.sizes; v_label := x.label;
  ELSE
    SELECT * INTO r FROM gear_rental_prices WHERE key = v_key AND kind = 'item' AND is_active
       AND key = ANY (ARRAY['helmet', 'jacket', 'pants', 'gloves', 'boots']);
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'bad_item', 'key', v_key); END IF;
    v_sizes := r.sizes; v_label := r.label;
  END IF;
  v_from := public._gear_booking_sizes(b.id);
  v_xs := COALESCE(b.gear_extras, '[]'::jsonb);
  IF v_from ? v_key OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_xs) e WHERE e->>'key' = v_key) THEN
    RETURN jsonb_build_object('error', 'already_has_item', 'key', v_key);
  END IF;

  IF p_check THEN
    IF v_size IS NOT NULL AND v_size !~ '^[[:alnum:] ./+-]{1,20}$' THEN
      RETURN jsonb_build_object('error', 'bad_size', 'key', v_key);
    END IF;
    IF cardinality(v_sizes) = 0 AND (v_size IS NULL OR v_ex) THEN v_size := 'UNI'; END IF;   -- kus bez velikostní řady
    IF v_size IS NULL OR (cardinality(v_sizes) > 0 AND NOT (v_size = ANY (v_sizes))) THEN
      RETURN jsonb_build_object('error', 'bad_size', 'key', v_key, 'size', v_size);
    END IF;
    IF v_ex THEN
      IF p_lock THEN PERFORM pg_advisory_xact_lock(hashtext('gear_extras'), hashtext(b.branch_id::text)); END IF;
      v_short := public._gear_extras_short(b.branch_id, v_sd, v_ed,
                   jsonb_build_array(jsonb_build_object('key', v_key, 'size', v_size, 'qty', 1)), b.id);
      IF jsonb_array_length(v_short) > 0 THEN RETURN jsonb_build_object('error', 'out_of_stock', 'items', v_short); END IF;
    ELSE
      IF public.branch_is_self_service(b.branch_id) AND NOT public._gear_ss_size_ok(v_key, v_size) THEN
        RETURN jsonb_build_object('error', 'bad_size', 'key', v_key, 'size', v_size, 'reason', 'self_service');
      END IF;
      IF public._gear_stock_check_on('gear_rental') THEN
        IF p_lock THEN PERFORM pg_advisory_xact_lock(hashtext('gear_stock'), hashtext(b.branch_id::text)); END IF;
        v_short := public._gear_stock_shortfall(b.branch_id, v_sd, v_ed, jsonb_build_object(v_key, v_size), b.id);
        IF jsonb_array_length(v_short) > 0 THEN RETURN jsonb_build_object('error', 'out_of_stock', 'items', v_short); END IF;
      END IF;
    END IF;
  END IF;

  v_to := v_from;
  IF v_ex THEN v_xs := v_xs || jsonb_build_object('key', v_key, 'size', COALESCE(v_size, v_sizes[1], 'UNI'), 'qty', 1);
  ELSE v_to := v_from || jsonb_build_object(v_key, COALESCE(v_size, 'UNI')); END IF;
  v_lines := public._gear_lines_after(b.id, v_to, v_xs);
  IF v_lines IS NULL THEN RETURN jsonb_build_object('error', 'bad_item', 'key', v_key); END IF;
  IF NOT v_ex AND v_size IS NULL THEN   -- nabídka bez zvolené velikosti
    v_lines := (SELECT jsonb_agg(CASE WHEN l->'sizes' ? v_key THEN jsonb_set(l, ARRAY['sizes', v_key], 'null'::jsonb) ELSE l END ORDER BY o)
                  FROM jsonb_array_elements(v_lines) WITH ORDINALITY e(l, o));
  END IF;

  v_days := (v_ed - v_sd) + 1;
  v_chg := GREATEST(0, (v_ed - GREATEST(v_sd, v_today)) + 1);
  -- rozdíl celé ceny nového a dosavadního stavu (už rozběhnutý termín = za zbývající dny); nikdy záporně
  v_old := public._gear_lines_total(b.gear_lines, b.gear_per_day, v_chg);
  v_new := (SELECT COALESCE(sum(public._gear_line_total(l, v_chg)), 0) FROM jsonb_array_elements(v_lines) l);
  v_cost := GREATEST(0, v_new - v_old);
  v_old_pd := COALESCE(b.gear_per_day, 0);
  v_list := CASE WHEN v_ex THEN x.price_first WHEN public._gear_lines_legacy(b.gear_lines) THEN r.legacy_price_per_day ELSE r.price_per_day END;
  SELECT l INTO v_set FROM jsonb_array_elements(v_lines) l WHERE l->>'kind' = 'set' AND (l->'includes') ? v_key LIMIT 1;
  RETURN jsonb_build_object('mode', v_mode, 'key', v_key, 'size', v_size, 'label', v_label, 'is_extra', v_ex,
    'from', v_from || public._gear_extras_sizes(b.gear_extras), 'to', CASE WHEN v_ex THEN v_to ELSE v_from || jsonb_build_object(v_key, v_size) END || public._gear_extras_sizes(v_xs),
    'extras', v_xs, 'lines', v_lines,
    'old_per_day', v_old_pd, 'new_per_day', round(v_old_pd + CASE WHEN v_chg > 0 THEN v_cost / v_chg ELSE 0 END, 4),
    'added_per_day', CASE WHEN v_chg > 0 THEN round(v_cost / v_chg, 4) ELSE 0 END,
    'list_price_per_day', v_list, 'price_first', v_list,
    'price_next', CASE WHEN v_ex THEN x.price_next WHEN public._gear_lines_legacy(b.gear_lines) THEN v_list ELSE COALESCE(r.price_next_day, v_list) END,
    'price_long', CASE WHEN v_ex THEN x.price_long WHEN public._gear_lines_legacy(b.gear_lines) THEN v_list ELSE COALESCE(r.price_long_day, r.price_next_day, v_list) END,
    'forms_set', v_set IS NOT NULL, 'set_key', v_set->>'key', 'set_label', v_set->>'label',
    'days', v_days, 'charged_days', v_chg, 'surcharge', v_cost,
    'old_total', COALESCE(b.total_price, 0), 'status', b.status, 'payment_status', b.payment_status,
    -- nezaplacený koncept s už zvolenou platbou převodem / QR: částka k úhradě se změnila
    'qr_pending', v_mode = 'unpaid' AND b.qr_requested_at IS NOT NULL);
END $_$;

SELECT public._mig_patch('_gear_add_write', ARRAY[
$a$    gear_lines = p_calc->'lines', $a$,
$a$    gear_extras = CASE WHEN p_calc ? 'extras' THEN NULLIF(p_calc->'extras', '[]'::jsonb) ELSE gear_extras END,   -- CENIK27
    gear_lines = p_calc->'lines', $a$]);

-- nabídka „Přidat kus“: za oblečením i volné doplňky pobočky
SELECT public._mig_patch('get_gear_add_options', ARRAY[
$a$      'list_price_per_day', c->'list_price_per_day', 'added_per_day'$a$,
$a$      'price_first', c->'price_first', 'price_next', c->'price_next', 'price_long', c->'price_long',   -- CENIK27
      'list_price_per_day', c->'list_price_per_day', 'added_per_day'$a$,
$a$  RETURN jsonb_build_object('success', true, 'editable', true, 'booking_id', b.id,$a$,
$a$  FOR v_sizes IN SELECT i FROM jsonb_array_elements(public.get_gear_extras(b.branch_id, v_sd, v_ed, NULL, b.id)->'items') i LOOP
    c := public._gear_add_calc(b.id, v_sizes->>'key', NULL, false, false);
    CONTINUE WHEN c ? 'error';
    v_days := (c->>'days')::int; v_chg := (c->>'charged_days')::int; v_mode := c->>'mode';
    v_due := (c->>'surcharge')::numeric;
    v_items := v_items || jsonb_build_array(jsonb_build_object('key', v_sizes->>'key', 'label', v_sizes->>'label', 'is_extra', true,
      'description', v_sizes->'description', 'translations', v_sizes->'translations',
      'price_first', c->'price_first', 'price_next', c->'price_next', 'price_long', c->'price_long',
      'list_price_per_day', c->'list_price_per_day', 'added_per_day', c->'added_per_day', 'new_per_day', c->'new_per_day',
      'surcharge', v_due, 'payment_required', v_mode = 'paid' AND v_due > 0,
      'amount_due', CASE WHEN v_mode = 'paid' THEN v_due ELSE 0 END,
      'forms_set', false, 'set_key', NULL, 'set_label', NULL,
      'sizes', CASE WHEN jsonb_array_length(v_sizes->'sizes') = 0 THEN '[{"size": "UNI", "available": true}]'::jsonb
                    ELSE (SELECT jsonb_agg(jsonb_build_object('size', s->>'size', 'available', true)) FROM jsonb_array_elements(v_sizes->'sizes') s) END));
  END LOOP;

  RETURN jsonb_build_object('success', true, 'editable', true, 'booking_id', b.id,$a$]);

SELECT public._mig_patch('customer_remove_gear_item', ARRAY[
$a$  v_from jsonb; v_to jsonb; ln jsonb;$a$, $a$  v_xs jsonb; v_old_sub numeric; v_new_sub numeric; v_full int;   -- CENIK27
  v_from jsonb; v_to jsonb; ln jsonb;$a$,
$a$  IF NOT (v_from ? v_key) THEN$a$,
$a$  v_xs := COALESCE(v_b.gear_extras, '[]'::jsonb);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_xs) e WHERE e->>'key' = v_key) THEN
    v_xs := COALESCE((SELECT jsonb_agg(e ORDER BY o) FROM jsonb_array_elements(v_xs) WITH ORDINALITY u(e, o) WHERE e->>'key' <> v_key), '[]'::jsonb);
  ELSIF NOT (v_from ? v_key) THEN$a$,
$a$  IF v_to = '{}'::jsonb THEN$a$, $a$  IF v_to = '{}'::jsonb AND v_xs = '[]'::jsonb THEN$a$,
$a$  -- nové řádky a cena za den
  FOR ln IN SELECT * FROM jsonb_array_elements(COALESCE(v_b.gear_lines, '[]'::jsonb)) LOOP
    v_lines_pd := v_lines_pd + COALESCE((ln->>'price_per_day')::numeric, 0);
    IF NOT (COALESCE(ln->'includes', jsonb_build_array(ln->>'key')) ? v_key) THEN
      v_lines := v_lines || ln; v_new_pd := v_new_pd + COALESCE((ln->>'price_per_day')::numeric, 0);
    ELSIF ln->>'kind' = 'set' THEN
      v_set_pd := COALESCE((ln->>'price_per_day')::numeric, 0);
      SELECT array_agg(x) INTO v_rest FROM jsonb_array_elements_text(ln->'includes') x WHERE x <> v_key;
      v_q := CASE WHEN v_rest IS NULL THEN NULL ELSE public._gear_rental_quote(
        (SELECT jsonb_agg(jsonb_build_object('key', k, 'size', v_to->>k)) FROM unnest(v_rest) k)) END;
      IF v_q IS NOT NULL AND NOT (v_q ? 'error') AND (v_q->>'per_day')::numeric < v_set_pd THEN
        v_lines := v_lines || (v_q->'lines'); v_new_pd := v_new_pd + (v_q->>'per_day')::numeric;
      ELSIF v_rest IS NOT NULL THEN
        v_lines := v_lines || jsonb_build_array(ln || jsonb_build_object('includes', to_jsonb(v_rest),
          'sizes', COALESCE(ln->'sizes', '{}'::jsonb) - v_key));
        v_new_pd := v_new_pd + v_set_pd;
      END IF;
    END IF;   -- samostatný kus: řádek zmizí
  END LOOP;
  -- nová cena/den = uložená − úspora na řádcích (nikdy víc než dosud, nikdy < 0)
  v_old_pd := COALESCE(v_b.gear_per_day, 0);
  v_new_pd := GREATEST(0, v_old_pd - GREATEST(0, v_lines_pd - v_new_pd));

$a$,
$a$  -- nové řádky: výbava naceněná znovu celá; nevyjde-li to levněji (strop kompletem), zůstanou dosavadní ceny
  v_full := (v_b.end_date::date - v_b.start_date::date) + 1;
  v_days := GREATEST(0, (v_b.end_date::date - GREATEST(v_b.start_date::date, (v_now AT TIME ZONE 'Europe/Prague')::date)) + 1);
  v_old_pd := COALESCE(v_b.gear_per_day, 0);
  v_old_sub := public._gear_lines_total(v_b.gear_lines, v_b.gear_per_day, v_days);
  v_lines := public._gear_lines_after(v_b.id, v_to, v_xs);
  v_new_sub := (SELECT COALESCE(sum(public._gear_line_total(l, v_days)), 0) FROM jsonb_array_elements(COALESCE(v_lines, '[]'::jsonb)) l);
  IF v_lines IS NULL OR v_new_sub > v_old_sub THEN
    SELECT COALESCE(jsonb_agg(CASE WHEN (e.l->'includes') ? v_key THEN e.l || jsonb_build_object('includes', (e.l->'includes') - v_key,
             'sizes', COALESCE(e.l->'sizes', '{}'::jsonb) - v_key) ELSE e.l END ORDER BY e.o), '[]'::jsonb) INTO v_lines
      FROM jsonb_array_elements(COALESCE(v_b.gear_lines, '[]'::jsonb)) WITH ORDINALITY e(l, o)
     WHERE COALESCE(e.l->'includes', jsonb_build_array(e.l->>'key')) <> jsonb_build_array(v_key);
    v_new_sub := LEAST(v_old_sub, (SELECT COALESCE(sum(public._gear_line_total(l, v_days)), 0) FROM jsonb_array_elements(v_lines) l));
  END IF;
  v_new_pd := CASE WHEN v_days > 0 THEN round(v_old_pd - (v_old_sub - v_new_sub) / v_days, 4) ELSE v_old_pd END;
$a$,
$a$  v_gross := ROUND((v_old_pd - v_new_pd) * v_days * v_pct / 100.0);$a$,
$a$  v_gross := ROUND((v_old_sub - v_new_sub) * v_pct / 100.0);$a$,
$a$  v_lines := public._gear_lines_for_days(v_lines, (v_b.end_date::date - v_b.start_date::date) + 1);$a$,
$a$  v_lines := public._gear_lines_for_days(v_lines, v_full);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_lines) l WHERE l ? 'price_first') THEN
    v_new_pd := round(public._gear_lines_total(v_lines, v_new_pd, v_full) / v_full, 4);
  END IF;
  v_from := v_from || public._gear_extras_sizes(v_b.gear_extras);
  v_to := v_to || public._gear_extras_sizes(v_xs);$a$,
$a$      'price_unchanged', v_new_pd = v_old_pd,
      'removed_value', (v_old_pd - v_new_pd) * v_days,$a$,
$a$      'price_unchanged', v_new_sub = v_old_sub,
      'removed_value', v_old_sub - v_new_sub,$a$,
$a$    gear_lines = v_lines, gear_per_day = v_new_pd,$a$,
$a$    gear_extras = NULLIF(v_xs, '[]'::jsonb), gear_lines = v_lines, gear_per_day = v_new_pd,$a$,
$a$    'price_unchanged', v_new_pd = v_old_pd,
    'removed_key'$a$, $a$    'price_unchanged', v_new_sub = v_old_sub,
    'removed_key'$a$]);

DROP FUNCTION public._mig_patch(text, text[]);
REVOKE ALL ON FUNCTION public._gear_lines_after(uuid, jsonb, jsonb), public._gear_rental_quote_keys(text[], jsonb, int, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._gear_lines_after(uuid, jsonb, jsonb), public._gear_rental_quote_keys(text[], jsonb, int, boolean) TO service_role;
