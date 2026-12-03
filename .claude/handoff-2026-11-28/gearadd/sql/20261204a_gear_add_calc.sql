-- =============================================================================
-- 2026-12-04 (a/3): „Přidat kus“ k výpůjčce JEN výbavy — ověření a nacenění.
--  • _gear_add_calc(p_booking_id, p_key, p_size, p_check, p_lock): jediné místo pravidel
--    přidání DALŠÍHO DRUHU výbavy (helma / bunda / kalhoty / rukavice / boty) do existující
--    výpůjčky. Nic nezapisuje. Volají ji customer_add_gear_item, get_gear_add_options
--    a apply_paid_gear_add (SQL 20261204c).
--  Pravidla (rozhodnutí majitele 2026-12-03):
--   - jen druh, který v rezervaci ještě NENÍ (jeden kus od druhu na rezervaci);
--   - jen do vyzvednutí: stav pending/reserved, nepřevzato, konec dnes či později
--     (stejné okno jako customer_update_gear_sizes);
--   - velikost z ceníku, u samoobslužné pobočky v rozsahu samoobsluhy, sklad se zámkem pobočky;
--   - cena = zrcadlo customer_remove_gear_item: nedotčené řádky drží uloženou cenu;
--     nový kus stojí ceníkovou cenu, ALE tvoří-li s kusy v rezervaci komplet, platí cena
--     kompletu (nikdy dráž než komplet); kus vrácený do kompletu, který zákazník pořád
--     platí celý (po odebrání bez vratky), je zdarma. Cena/den nikdy neklesne.
--   - účtované dny = všechny dny rezervace, u už začaté od dneška (Praha) do konce;
--     doplatek = (nová cena/den − stará) × účtované dny, nikdy záporný.
--   - slevy / poukazy rezervace se nemění.
--  p_check = false: jen cena druhu (bez velikosti a skladu) — pro nabídku (get_gear_add_options).
--  p_lock  = true : zámek skladu pobočky do konce transakce (jen při zápisu).
-- Idempotentní.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._gear_add_calc(p_booking_id uuid, p_key text, p_size text,
  p_check boolean DEFAULT true, p_lock boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE; r gear_rental_prices%ROWTYPE; s gear_rental_prices%ROWTYPE;
  v_key text := lower(btrim(COALESCE(p_key, ''))); v_size text := NULLIF(btrim(COALESCE(p_size, '')), '');
  v_today date := (now() AT TIME ZONE 'Europe/Prague')::date; v_sd date; v_ed date; v_days int; v_chg int;
  v_mode text; v_from jsonb; v_to jsonb; v_keys text[]; v_short jsonb;
  v_lines jsonb; v_old_pd numeric; ln jsonb; v_inc text[]; v_others text[];
  v_cost numeric; v_best numeric; v_best_lines jsonb; v_best_set boolean := false; v_set_key text; v_set_label text;
  v_touch numeric; v_rest jsonb; v_cov text[]; v_ok boolean; v_sum numeric; v_done boolean := false;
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

  IF NOT (v_key = ANY (ARRAY['helmet', 'jacket', 'pants', 'gloves', 'boots'])) THEN
    RETURN jsonb_build_object('error', 'bad_item', 'key', v_key);
  END IF;
  v_from := jsonb_strip_nulls(jsonb_build_object('helmet', NULLIF(btrim(b.helmet_size), ''),
    'jacket', NULLIF(btrim(b.jacket_size), ''), 'pants', NULLIF(btrim(b.pants_size), ''),
    'gloves', NULLIF(btrim(b.gloves_size), ''), 'boots', NULLIF(btrim(b.boots_size), '')));
  IF v_from ? v_key THEN RETURN jsonb_build_object('error', 'already_has_item', 'key', v_key); END IF;
  SELECT * INTO r FROM gear_rental_prices WHERE key = v_key AND kind = 'item' AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'bad_item', 'key', v_key); END IF;

  IF p_check THEN
    IF v_size IS NOT NULL AND v_size !~ '^[[:alnum:] ./+-]{1,20}$' THEN
      RETURN jsonb_build_object('error', 'bad_size', 'key', v_key);
    END IF;
    IF cardinality(r.sizes) = 0 AND v_size IS NULL THEN v_size := 'UNI'; END IF;   -- kus bez velikostní řady
    IF v_size IS NULL OR (cardinality(r.sizes) > 0 AND NOT (v_size = ANY (r.sizes))) THEN
      RETURN jsonb_build_object('error', 'bad_size', 'key', v_key, 'size', v_size);
    END IF;
    IF public.branch_is_self_service(b.branch_id) AND NOT public._gear_ss_size_ok(v_key, v_size) THEN
      RETURN jsonb_build_object('error', 'bad_size', 'key', v_key, 'size', v_size, 'reason', 'self_service');
    END IF;
    IF public._gear_stock_check_on('gear_rental') THEN
      IF p_lock THEN PERFORM pg_advisory_xact_lock(hashtext('gear_stock'), hashtext(b.branch_id::text)); END IF;
      v_short := public._gear_stock_shortfall(b.branch_id, v_sd, v_ed, jsonb_build_object(v_key, v_size), b.id);
      IF jsonb_array_length(v_short) > 0 THEN RETURN jsonb_build_object('error', 'out_of_stock', 'items', v_short); END IF;
    END IF;
  END IF;
  v_to := v_from || jsonb_build_object(v_key, v_size);
  v_keys := ARRAY(SELECT jsonb_object_keys(v_from));

  -- ── cena: a) samostatný kus za ceníkovou cenu ──
  v_lines := CASE WHEN jsonb_typeof(b.gear_lines) = 'array' THEN b.gear_lines ELSE '[]'::jsonb END;
  v_old_pd := COALESCE(b.gear_per_day, 0);
  v_best := r.price_per_day;
  v_best_lines := v_lines || jsonb_build_array(jsonb_build_object('key', r.key, 'kind', 'item', 'label', r.label,
    'includes', to_jsonb(ARRAY[r.key]), 'sizes', jsonb_build_object(r.key, v_size), 'price_per_day', r.price_per_day));

  -- ── b) kus se vrací do kompletu, který zákazník platí celý (po odebrání bez vratky) → zdarma ──
  FOR ln IN SELECT l FROM jsonb_array_elements(v_lines) x(l) LOOP
    CONTINUE WHEN v_done OR ln->>'kind' IS DISTINCT FROM 'set' OR jsonb_typeof(ln->'includes') IS DISTINCT FROM 'array'
               OR (ln->'includes') ? v_key;
    SELECT * INTO s FROM gear_rental_prices WHERE kind = 'set' AND key = ln->>'key';
    CONTINUE WHEN NOT FOUND OR NOT (v_key = ANY (s.includes));
    v_inc := ARRAY(SELECT jsonb_array_elements_text(ln->'includes'));
    CONTINUE WHEN NOT (v_inc <@ s.includes);
    v_best := 0; v_best_set := true; v_set_key := s.key; v_set_label := COALESCE(ln->>'label', s.label); v_done := true;
    SELECT COALESCE(jsonb_agg(CASE WHEN x.l = ln THEN x.l || jsonb_build_object(
               'includes', (SELECT to_jsonb(array_agg(k ORDER BY o)) FROM unnest(s.includes) WITH ORDINALITY u(k, o)
                             WHERE k = v_key OR k = ANY (v_inc)),
               'sizes', COALESCE(x.l->'sizes', '{}'::jsonb) || jsonb_build_object(v_key, v_size))
             ELSE x.l END ORDER BY x.o), '[]'::jsonb)
      INTO v_best_lines FROM jsonb_array_elements(v_lines) WITH ORDINALITY x(l, o);
  END LOOP;

  -- ── c) nový kus tvoří s kusy v rezervaci komplet z ceníku → cena kompletu místo součtu kusů ──
  IF NOT v_done THEN
    FOR s IN SELECT * FROM gear_rental_prices WHERE kind = 'set' AND is_active AND v_key = ANY (includes)
              ORDER BY cardinality(includes) DESC, price_per_day, key LOOP
      v_others := array_remove(s.includes, v_key);
      CONTINUE WHEN NOT (v_others <@ v_keys);
      SELECT sum(price_per_day) INTO v_sum FROM gear_rental_prices WHERE kind = 'item' AND key = ANY (s.includes);
      CONTINUE WHEN s.price_per_day >= COALESCE(v_sum, 0);   -- jako _gear_rental_quote: komplet jen když je levnější
      v_touch := 0; v_rest := '[]'::jsonb; v_cov := '{}'; v_ok := true;
      FOR ln IN SELECT l FROM jsonb_array_elements(v_lines) x(l) LOOP
        v_inc := ARRAY(SELECT jsonb_array_elements_text(
                   CASE WHEN jsonb_typeof(ln->'includes') = 'array' THEN ln->'includes' ELSE jsonb_build_array(ln->>'key') END));
        IF v_inc && v_others THEN
          IF NOT (v_inc <@ s.includes) THEN v_ok := false; END IF;   -- řádek sahá mimo komplet → nelze sloučit
          v_touch := v_touch + COALESCE((ln->>'price_per_day')::numeric, 0); v_cov := v_cov || v_inc;
        ELSE
          v_rest := v_rest || jsonb_build_array(ln);
        END IF;
      END LOOP;
      CONTINUE WHEN NOT v_ok OR NOT (v_others <@ v_cov);
      v_cost := GREATEST(0, s.price_per_day - v_touch);   -- nikdy záporně (bez vratky)
      IF v_cost < v_best OR (v_cost = v_best AND NOT v_best_set) THEN
        v_best := v_cost; v_best_set := true; v_set_key := s.key; v_set_label := s.label;
        v_best_lines := jsonb_build_array(jsonb_build_object('key', s.key, 'kind', 'set', 'label', s.label,
          'includes', to_jsonb(s.includes),
          'sizes', (SELECT COALESCE(jsonb_object_agg(k, v_to->k), '{}'::jsonb) FROM unnest(s.includes) k),
          'price_per_day', v_touch + v_cost)) || v_rest;
      END IF;
    END LOOP;
  END IF;

  v_days := (v_ed - v_sd) + 1;
  v_chg := GREATEST(0, (v_ed - GREATEST(v_sd, v_today)) + 1);
  RETURN jsonb_build_object('mode', v_mode, 'key', v_key, 'size', v_size, 'label', r.label, 'from', v_from, 'to', v_to,
    'lines', public._gear_lines_for_days(v_best_lines, v_days),
    'old_per_day', v_old_pd, 'new_per_day', v_old_pd + v_best, 'added_per_day', v_best,
    'list_price_per_day', r.price_per_day, 'forms_set', v_best_set, 'set_key', v_set_key, 'set_label', v_set_label,
    'days', v_days, 'charged_days', v_chg, 'surcharge', GREATEST(0, v_best * v_chg),
    'old_total', COALESCE(b.total_price, 0), 'status', b.status, 'payment_status', b.payment_status,
    -- nezaplacený koncept s už zvolenou platbou převodem / QR: částka k úhradě se změnila
    'qr_pending', v_mode = 'unpaid' AND b.qr_requested_at IS NOT NULL);
END $$;

REVOKE ALL ON FUNCTION public._gear_add_calc(uuid, text, text, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._gear_add_calc(uuid, text, text, boolean, boolean) TO service_role;
