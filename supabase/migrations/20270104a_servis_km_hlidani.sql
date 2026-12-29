-- Servis jen podle km (A) — hlídání. Zadání majitele: žádné plány podle času, žádné odhady;
-- příští servis = km posledního servisu (jinak km při nákupu) + interval; ukazovat jen to, co je potřeba do 1 000 km.
-- Úkony, které měly jen časovou lhůtu, se kontrolují při velkém servisu (at_full_service).

-- (A1) záloha původních časových údajů (návrat viz konec 20270104b)
CREATE TABLE IF NOT EXISTS public.maintenance_schedules_time_backup (
  id uuid PRIMARY KEY, moto_id uuid, task_key text, description text, schedule_type text, interval_km integer,
  interval_days integer, interval_reservations integer, preferred_days integer[], next_due date, active boolean,
  saved_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.maintenance_schedules_time_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.maintenance_schedules_time_backup FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.maintenance_schedules_time_backup IS
  'Záloha časových plánů servisu před přechodem na servis jen podle km. Jen pro návrat, aplikace ji nečtou.';

INSERT INTO public.maintenance_schedules_time_backup
  (id, moto_id, task_key, description, schedule_type, interval_km, interval_days, interval_reservations, preferred_days, next_due, active)
SELECT id, moto_id, task_key, description, schedule_type, interval_km, interval_days, interval_reservations, preferred_days, next_due, active
  FROM public.maintenance_schedules
 WHERE interval_days IS NOT NULL OR interval_reservations IS NOT NULL OR preferred_days IS NOT NULL OR next_due IS NOT NULL
    OR (active AND COALESCE(interval_km, 0) <= 0)
ON CONFLICT (id) DO NOTHING;

-- (A2) značka „kontroluje se při velkém servisu“ (řádek je active = false, sám se nehlídá)
ALTER TABLE public.maintenance_schedules ADD COLUMN IF NOT EXISTS at_full_service boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.maintenance_schedules.at_full_service IS
  'true = úkon nemá km interval, kontroluje se při velkém servisu (full_service). Řádek je active = false a sám na nic neupozorňuje.';

-- (A3) plán bez km nejde uložit, časové údaje se neukládají
CREATE OR REPLACE FUNCTION public.maintenance_schedules_defaults() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_km integer; v_date date; m record;
BEGIN
  NEW.updated_at := now();
  IF NEW.active IS NOT FALSE AND COALESCE(NEW.interval_km, 0) <= 0 THEN
    RAISE EXCEPTION 'Servisní plán musí mít interval v km (plány podle času se nepoužívají).' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' AND NEW.baseline_source IS NULL AND NEW.active IS NOT FALSE THEN
    BEGIN
      IF NEW.task_key IS NOT NULL THEN
        SELECT ml.km_at_service, ml.completed_date::date INTO v_km, v_date
          FROM maintenance_log ml
         WHERE ml.moto_id = NEW.moto_id AND ml.completed_date IS NOT NULL AND ml.is_test IS NOT TRUE
           AND NEW.task_key = ANY (public._service_done_task_keys(ml.items, ml.type, ml.description))
         ORDER BY ml.completed_date DESC, ml.km_at_service DESC NULLS LAST
         LIMIT 1;
        IF FOUND THEN
          NEW.last_service_km := COALESCE(NULLIF(NEW.last_service_km, 0), v_km);
          NEW.last_service_date := COALESCE(NEW.last_service_date, v_date);
          NEW.last_performed := COALESCE(NEW.last_performed, v_date);
          NEW.baseline_source := 'log';
        END IF;
      END IF;
      IF NEW.baseline_source IS NULL THEN
        SELECT mo.mileage, mo.purchase_mileage, mo.acquired_at INTO m FROM motorcycles mo WHERE mo.id = NEW.moto_id;
        IF COALESCE(NEW.first_service_km, 0) > 0 AND m.purchase_mileage IS NOT NULL THEN
          -- jiný interval prvního servisu se počítá od km při nákupu
          NEW.last_service_km := m.purchase_mileage;
          NEW.last_service_date := COALESCE(NEW.last_service_date, m.acquired_at);
          NEW.baseline_source := 'acquisition';
        ELSE
          IF NEW.last_service_date IS NULL THEN
            NEW.last_service_date := COALESCE(NEW.next_due, CURRENT_DATE);   -- „Start od“ starého formuláře
            NEW.last_performed := COALESCE(NEW.last_performed, NEW.last_service_date);
          END IF;
          IF NULLIF(NEW.last_service_km, 0) IS NULL THEN NEW.last_service_km := m.mileage; END IF;
          NEW.baseline_source := 'manual';
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'maintenance_schedules_defaults failed: %', SQLERRM;
    END;
  END IF;

  NEW.schedule_type := 'mileage';
  NEW.interval_days := NULL; NEW.interval_reservations := NULL; NEW.preferred_days := NULL; NEW.next_due := NULL;
  IF NEW.active IS NOT FALSE THEN NEW.at_full_service := false; END IF;
  RETURN NEW;
END $$;

-- (A4) hlídání: stejné sloupce jako dřív, časové jsou prázdné; stav jen z km
CREATE OR REPLACE FUNCTION public.get_service_due(p_moto_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(schedule_id uuid, moto_id uuid, model text, spz text, branch_id uuid, moto_status text, tracking_unit text,
   task_key text, label text, group_label text, kind text, source text, interval_km integer, interval_days integer,
   last_km integer, last_date date, baseline_source text, km_estimated boolean, current_km integer, next_km integer,
   km_remaining integer, next_date date, days_remaining integer, avg_daily_km numeric, est_date date, planned_date date,
   state text, open_log_id uuid)
    LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  WITH open_logs AS (   -- otevřený záznam s úkonem = úkon už je naplánovaný
    SELECT ml.moto_id, e->>'key' AS k, (array_agg(ml.id ORDER BY ml.service_date, ml.created_at))[1] AS log_id
      FROM maintenance_log ml
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(ml.items) = 'array' THEN ml.items ELSE '[]'::jsonb END) e
     WHERE ml.completed_date IS NULL AND ml.is_test IS NOT TRUE AND NULLIF(e->>'key', '') IS NOT NULL
       AND (p_moto_id IS NULL OR ml.moto_id = p_moto_id)
     GROUP BY ml.moto_id, e->>'key'
  ), base AS (
    SELECT s.id AS schedule_id, mo.id AS moto_id, mo.model, mo.spz, mo.branch_id, mo.status::text AS status,
           COALESCE(mo.tracking_unit, 'km') AS unit, s.task_key, COALESCE(c.label, s.description) AS label, c.group_label, c.kind,
           s.source, s.interval_km, s.last_service_date AS last_date, s.baseline_source, COALESCE(mo.mileage, 0) AS cur,
           -- odkud se počítá: km posledního servisu, jinak km při nákupu; servis zapsaný bez km = neznámé (nic se neodhaduje)
           CASE WHEN s.baseline_source = 'acquisition' THEN COALESCE(mo.purchase_mileage, NULLIF(s.last_service_km, 0))
                WHEN NULLIF(s.last_service_km, 0) IS NOT NULL THEN s.last_service_km
                WHEN s.last_service_date IS NOT NULL AND s.baseline_source IN ('log', 'manual') AND COALESCE(mo.purchase_mileage, 0) > 0 THEN NULL
                ELSE mo.purchase_mileage END AS last_km,
           CASE WHEN s.baseline_source = 'acquisition' AND COALESCE(s.first_service_km, 0) > 0 THEN s.first_service_km ELSE s.interval_km END AS step
      FROM maintenance_schedules s
      JOIN motorcycles mo ON mo.id = s.moto_id AND mo.status <> 'retired' AND mo.is_trailer IS NOT TRUE
      LEFT JOIN service_task_catalog c ON c.key = s.task_key
     WHERE s.active = true AND s.interval_km > 0 AND (p_moto_id IS NULL OR s.moto_id = p_moto_id)
  ), st AS (
    SELECT b.*, b.last_km + b.step AS next_km, b.last_km + b.step - b.cur AS km_rem,
           LEAST(CASE WHEN b.unit = 'mh' THEN 10 ELSE 1000 END, b.step / 2) AS km_soon   -- u kratších intervalů nejvýš polovina
      FROM base b
  ), res AS (
    SELECT st.*, CASE WHEN st.km_rem IS NULL THEN 'unknown' WHEN st.km_rem <= 0 THEN 'overdue'
                      WHEN st.km_rem <= st.km_soon THEN 'due_soon' ELSE 'ok' END AS state
      FROM st
  )
  SELECT r.schedule_id, r.moto_id, r.model, r.spz, r.branch_id, r.status, r.unit, r.task_key, r.label, r.group_label, r.kind, r.source,
         r.interval_km, NULL::int, r.last_km, r.last_date, r.baseline_source, false, r.cur, r.next_km, r.km_rem,
         NULL::date, NULL::int, NULL::numeric, NULL::date, NULL::date, r.state, ol.log_id
    FROM res r
    LEFT JOIN open_logs ol ON ol.moto_id = r.moto_id AND ol.k = r.task_key
   ORDER BY CASE r.state WHEN 'overdue' THEN 0 WHEN 'due_soon' THEN 1 WHEN 'ok' THEN 2 ELSE 3 END, r.km_rem, r.model, r.label;
$$;
COMMENT ON FUNCTION public.get_service_due(uuid) IS
  'Hlídání servisu JEN podle km / motohodin: příští = km posledního servisu (jinak km při nákupu) + interval. Stavy: overdue (≤ 0), due_soon (≤ 1 000 km / 10 MH, nejvýš polovina intervalu), ok, unknown (chybí km). Časové sloupce a odhady jsou vždy NULL (zůstaly kvůli kompatibilitě).';

-- (A5) stejný výpočet i pro AI asistenta (dřív třetí, odlišný výpočet s odhadem km za den)
CREATE OR REPLACE FUNCTION public.analytics_service_plan(p_default_daily_km numeric DEFAULT 50)
 RETURNS TABLE(moto_id uuid, model text, spz text, tracking_unit text, service_type text, label text, interval_km integer,
   interval_days integer, current_km integer, last_service_km integer, km_since_last integer, km_remaining integer,
   due_soon boolean, overdue boolean, avg_daily_km numeric, estimated_due_date date)
    LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT d.moto_id, d.model, d.spz, d.tracking_unit, COALESCE(d.task_key, 'custom'), d.label, d.interval_km, NULL::int, d.current_km,
         d.last_km, GREATEST(d.current_km - d.last_km, 0), d.km_remaining, d.state IN ('due_soon', 'overdue'), d.state = 'overdue',
         NULL::numeric, NULL::date
    FROM public.get_service_due(NULL) d;
$$;

-- (A6) „Vše v pořádku k dnešku“: plán blížící se podle skutečného servisního záznamu se nemění (jak píše Velín)
CREATE OR REPLACE FUNCTION public.service_plan_accept_state(p_moto_id uuid DEFAULT NULL::uuid, p_note text DEFAULT NULL::text,
    p_states text[] DEFAULT ARRAY['overdue'::text, 'due_soon'::text, 'unknown'::text]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  r record; v_note text; v_cnt int := 0; v_motos uuid[] := '{}'; v_ids uuid[] := '{}';
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  v_note := COALESCE(NULLIF(btrim(p_note), ''), 'stav převzat z evidence ' || to_char(CURRENT_DATE, 'DD.MM.YYYY'));
  FOR r IN
    SELECT d.schedule_id, d.moto_id, d.current_km FROM public.get_service_due(p_moto_id) d
     WHERE d.state = ANY (p_states) AND d.open_log_id IS NULL AND NOT (d.state = 'due_soon' AND d.baseline_source = 'log')
  LOOP
    UPDATE maintenance_schedules s
       SET last_service_km   = CASE WHEN COALESCE(r.current_km, 0) > 0 THEN r.current_km ELSE s.last_service_km END,
           last_service_date = CURRENT_DATE, last_performed = CURRENT_DATE, baseline_source = 'manual',
           notes = CASE WHEN NULLIF(btrim(COALESCE(s.notes, '')), '') IS NULL THEN v_note
                        WHEN position(v_note IN s.notes) > 0 THEN s.notes ELSE s.notes || ' · ' || v_note END
     WHERE s.id = r.schedule_id AND s.active;
    IF FOUND THEN
      v_cnt := v_cnt + 1; v_ids := v_ids || r.schedule_id;
      IF NOT (r.moto_id = ANY (v_motos)) THEN v_motos := v_motos || r.moto_id; END IF;
    END IF;
  END LOOP;
  BEGIN
    INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, new_data)
    VALUES (auth.uid(), 'service_plan_accept_state', 'motorcycle', p_moto_id,
            jsonb_build_object('note', v_note, 'states', p_states, 'updated', v_cnt, 'motos', v_motos, 'schedule_ids', v_ids));
  EXCEPTION WHEN OTHERS THEN NULL;   -- audit nesmí shodit akci
  END;
  RETURN jsonb_build_object('ok', true, 'updated', v_cnt, 'motos', COALESCE(array_length(v_motos, 1), 0), 'note', v_note);
END $$;
