-- Servis jen podle km (B) — zakládání plánů, díly a převod stávajících plánů. Navazuje na 20270104a.

-- (B1) plány standardu: jen km. Úkon, u kterého výrobce / katalog zná jen čas → kontrola při velkém servisu.
CREATE OR REPLACE FUNCTION public.service_plan_apply_presets(p_moto_id uuid DEFAULT NULL::uuid, p_reset boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  m record; c record; v_sched record;
  v_p_km integer; v_p_months integer; v_p_note text; v_has_preset boolean;
  v_km integer; v_timed boolean; v_last_km integer; v_last_date date; v_baseline text;
  v_created int := 0; v_updated int := 0; v_motos int := 0; v_deactivated int := 0; v_checks int := 0; v_cnt int;
  v_applies boolean; v_source text; v_mh boolean;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  FOR m IN SELECT * FROM motorcycles mo
            WHERE mo.status <> 'retired' AND mo.is_trailer IS NOT TRUE AND (p_moto_id IS NULL OR mo.id = p_moto_id)
  LOOP
    v_motos := v_motos + 1;
    v_mh := COALESCE(m.tracking_unit, 'km') = 'mh';
    FOR c IN SELECT * FROM service_task_catalog ct WHERE ct.active AND ct.tracked ORDER BY ct.sort_order LOOP
      v_applies := CASE
        WHEN c.only_for IS NULL THEN true
        WHEN c.only_for IN ('chain', 'shaft', 'belt') THEN COALESCE(m.drivetrain, 'chain') = c.only_for
        WHEN c.only_for = 'liquid' THEN COALESCE(m.engine_type, '') !~* '(vzduch|air)'
        WHEN c.only_for = 'hours' THEN v_mh
        ELSE false END;

      -- 1) interval dle výrobce (nejdelší vzor modelu = nejkonkrétnější; jen ve stejné jednotce)
      v_has_preset := false; v_p_km := NULL; v_p_months := NULL; v_p_note := NULL;
      IF v_applies THEN
        SELECT p.interval_km, p.interval_months, p.note INTO v_p_km, v_p_months, v_p_note
          FROM service_interval_presets p
         WHERE p.task_key = c.key AND p.unit = CASE WHEN v_mh THEN 'mh' ELSE 'km' END
           AND m.model ILIKE p.model_pattern
           AND (p.brand_pattern IS NULL OR COALESCE(m.brand, '') ILIKE p.brand_pattern)
           AND (p.year_from IS NULL OR m.year IS NULL OR m.year >= p.year_from)
           AND (p.year_to IS NULL OR m.year IS NULL OR m.year <= p.year_to)
         ORDER BY length(p.model_pattern) DESC, (p.brand_pattern IS NOT NULL) DESC
         LIMIT 1;
        v_has_preset := FOUND;
      END IF;

      -- úkon se motorky netýká nebo ho výrobce nepředepisuje → automatický plán i kontrolu vyřadit
      IF NOT v_applies OR (v_has_preset AND v_p_km IS NULL AND v_p_months IS NULL) THEN
        UPDATE maintenance_schedules s SET active = false, at_full_service = false
         WHERE s.moto_id = m.id AND s.task_key = c.key AND (s.active OR s.at_full_service) AND s.source <> 'manual';
        GET DIAGNOSTICS v_cnt = ROW_COUNT;
        v_deactivated := v_deactivated + v_cnt;
        CONTINUE;
      END IF;

      IF v_has_preset THEN
        v_km := v_p_km; v_timed := v_p_months IS NOT NULL; v_source := 'preset';
      ELSE
        v_source := 'default';
        -- 2) interval z karty motorky (olej / pneumatiky / velký servis), 3) katalog (km jen u km motorek)
        v_km := CASE c.moto_interval WHEN 'oil' THEN NULLIF(m.oil_interval_km, 0) WHEN 'tire' THEN NULLIF(m.tire_interval_km, 0)
                                     WHEN 'full' THEN NULLIF(m.full_service_interval_km, 0) END;
        IF v_km IS NULL OR v_km > 200000 THEN v_km := CASE WHEN v_mh THEN NULL ELSE c.default_interval_km END; END IF;
        v_timed := c.default_interval_months IS NOT NULL;
      END IF;
      IF v_km IS NULL AND NOT v_timed THEN CONTINUE; END IF;

      SELECT s.* INTO v_sched FROM maintenance_schedules s
       WHERE s.moto_id = m.id AND s.task_key = c.key
       ORDER BY s.active DESC, s.at_full_service DESC, s.updated_at DESC LIMIT 1;

      IF v_km IS NULL THEN   -- známe jen čas → bod kontroly při velkém servisu
        IF NOT FOUND THEN
          INSERT INTO maintenance_schedules (moto_id, schedule_type, description, active, at_full_service, task_key, source, baseline_source, notes)
          VALUES (m.id, 'mileage', c.label, false, true, c.key, v_source, 'unknown', v_p_note);
          v_checks := v_checks + 1;
        ELSIF v_sched.active AND v_sched.source <> 'manual' THEN
          UPDATE maintenance_schedules SET active = false, at_full_service = true, interval_km = NULL, source = v_source WHERE id = v_sched.id;
          v_checks := v_checks + 1;
        END IF;
        CONTINUE;
      END IF;

      IF FOUND THEN
        IF NOT v_sched.active THEN
          IF NOT p_reset AND NOT v_sched.at_full_service THEN CONTINUE; END IF;   -- vyřazený plán obsluha nechce
          UPDATE maintenance_schedules SET active = true, interval_km = v_km, source = v_source, notes = COALESCE(v_p_note, notes) WHERE id = v_sched.id;
          v_updated := v_updated + 1;
        ELSIF v_sched.source <> 'manual' AND (p_reset OR v_sched.source IS DISTINCT FROM v_source OR v_sched.interval_km IS DISTINCT FROM v_km) THEN
          UPDATE maintenance_schedules SET interval_km = v_km, source = v_source, notes = COALESCE(v_p_note, notes) WHERE id = v_sched.id;
          v_updated := v_updated + 1;
        END IF;
        CONTINUE;
      END IF;

      -- „naposledy provedeno“: poslední dokončený servis s tímto úkonem, jinak pořízení
      SELECT ml.km_at_service, ml.completed_date::date INTO v_last_km, v_last_date
        FROM maintenance_log ml
       WHERE ml.moto_id = m.id AND ml.completed_date IS NOT NULL AND ml.is_test IS NOT TRUE
         AND c.key = ANY (public._service_done_task_keys(ml.items, ml.type, ml.description))
       ORDER BY ml.completed_date DESC, ml.km_at_service DESC NULLS LAST
       LIMIT 1;
      IF FOUND THEN
        v_baseline := 'log';
      ELSE
        v_last_km := m.purchase_mileage; v_last_date := m.acquired_at;
        v_baseline := CASE WHEN v_last_km IS NOT NULL OR v_last_date IS NOT NULL THEN 'acquisition' ELSE 'unknown' END;
      END IF;
      INSERT INTO maintenance_schedules
        (moto_id, schedule_type, interval_km, description, active, task_key, source, baseline_source, last_service_km, last_service_date, last_performed, notes)
      VALUES (m.id, 'mileage', v_km, c.label, true, c.key, v_source, v_baseline, v_last_km, v_last_date,
              CASE WHEN v_baseline = 'log' THEN v_last_date END, v_p_note);
      v_created := v_created + 1;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'motos', v_motos, 'created', v_created, 'updated', v_updated, 'deactivated', v_deactivated, 'checks', v_checks);
END $$;

-- (B2) díly k servisu: co je potřeba do 1 000 skutečných km (dřív odhad „do 30 dní“). Jen koncepty objednávek.
-- Oprava: zapisovalo se do neexistujícího sloupce item_id, takže funkce nikdy žádný koncept nevytvořila.
CREATE OR REPLACE FUNCTION public.auto_check_service_parts() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE rec record; sup record; v_order uuid; v_orders int := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('created_orders', 0, 'error', 'forbidden');
  END IF;
  FOR rec IN
    SELECT d.schedule_id, d.moto_id, d.task_key, d.label, d.model, d.spz
      FROM public.get_service_due(NULL) d WHERE d.state IN ('overdue', 'due_soon')
  LOOP
    FOR sup IN
      SELECT i.supplier_id, jsonb_agg(jsonb_build_object('id', i.id, 'qty', p.qty - COALESCE(i.stock, 0), 'price', COALESCE(i.unit_price, 0))) AS items
        FROM (SELECT sp.inventory_item_id, sum(sp.quantity)::int AS qty
                FROM service_parts sp JOIN maintenance_schedules s ON s.id = sp.schedule_id
               WHERE s.id = rec.schedule_id OR (rec.task_key = 'full_service' AND s.moto_id = rec.moto_id AND s.at_full_service)
               GROUP BY sp.inventory_item_id) p
        JOIN inventory i ON i.id = p.inventory_item_id
       WHERE i.supplier_id IS NOT NULL AND COALESCE(i.stock, 0) < p.qty
         AND NOT EXISTS (SELECT 1 FROM purchase_order_items poi JOIN purchase_orders po ON po.id = poi.order_id
                          WHERE poi.inventory_id = i.id AND po.status NOT IN ('received', 'cancelled'))
       GROUP BY i.supplier_id
    LOOP
      INSERT INTO purchase_orders (supplier_id, notes, status, total_amount)
      VALUES (sup.supplier_id, 'Auto-objednávka dílů pro servis: ' || COALESCE(rec.label, '') || ' (' || COALESCE(rec.model, '') || ' ' || COALESCE(rec.spz, '') || ')',
              'draft', (SELECT sum((x->>'qty')::int * (x->>'price')::numeric) FROM jsonb_array_elements(sup.items) x))
      RETURNING id INTO v_order;
      INSERT INTO purchase_order_items (order_id, inventory_id, quantity, unit_price)
      SELECT v_order, (x->>'id')::uuid, (x->>'qty')::int, (x->>'price')::numeric FROM jsonb_array_elements(sup.items) x;
      v_orders := v_orders + 1;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('created_orders', v_orders);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('created_orders', 0, 'error', SQLERRM);
END $$;

-- (B3) převod stávajících plánů: jen čas → kontrola při velkém servisu (STK má vlastní hlídání podle data);
--      km + čas → zůstanou km. „Naposledy provedeno“ se nemění.
UPDATE public.maintenance_schedules
   SET active = false, at_full_service = COALESCE(description, '') !~* '\mstk\M'
 WHERE active AND COALESCE(interval_km, 0) <= 0;
UPDATE public.maintenance_schedules
   SET schedule_type = 'mileage'
 WHERE interval_days IS NOT NULL OR interval_reservations IS NOT NULL OR preferred_days IS NOT NULL OR next_due IS NOT NULL
    OR schedule_type <> 'mileage';
SELECT public.service_plan_apply_presets(NULL, false);

-- Návrat časových údajů (jen kdyby bylo potřeba): nejdřív vrátit dřívější těla funkcí a triggeru, pak
--   UPDATE maintenance_schedules s SET schedule_type = b.schedule_type, interval_km = b.interval_km, interval_days = b.interval_days,
--          interval_reservations = b.interval_reservations, preferred_days = b.preferred_days, next_due = b.next_due, active = b.active
--     FROM maintenance_schedules_time_backup b WHERE b.id = s.id;
