-- Servis × výpůjčky (majitel 2026-12-29): servis se přizpůsobuje výpůjčkám.
--   • servis, který vyskočí sám podle km / motohodin, jen svítí — nezakládá záznam a nic neblokuje (beze změny)
--   • NAPLÁNOVANÝ servis je jen plán: neblokuje a sám se na „V servisu“ nepřepne, dokud obsluha NEPOTVRDÍ TERMÍN;
--     potvrzení nejdřív zkontroluje rezervace — při kolizi se nepotvrdí a nabídne se nejbližší volný termín
--   • ruční přesun do servisu a urgentní servis blokují hned; motorka, která v dílně zůstala déle, než se čekalo
--     (nebo nemá zadaný návrat), má obsazený dnešek a zítřek — dosud ji web i appka znovu nabízely
-- Těla funkcí = živý stav 2026-12-29 + jen popsané řádky. Soubor jde spustit opakovaně.

-- ── 1) Potvrzený termín ─────────────────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'maintenance_log' AND column_name = 'term_confirmed_at') THEN
    ALTER TABLE public.maintenance_log ADD COLUMN term_confirmed_at timestamptz;
    ALTER TABLE public.maintenance_log ADD COLUMN term_confirmed_by uuid;
    -- Termíny zadané dřív blokují motorku už dnes → zůstanou potvrzené, ať se rozplánovaná práce sama neuvolní.
    -- Jen plánem se stanou inspekce (ve Velínu je u nich napsáno „neblokuje rezervace“) a termíny, přes které
    -- už někdo má rezervaci.
    ALTER TABLE public.maintenance_log DISABLE TRIGGER USER;
    UPDATE public.maintenance_log m SET term_confirmed_at = now()
     WHERE m.completed_date IS NULL AND m.status = 'pending' AND m.service_date > CURRENT_DATE
       AND m.service_type <> 'inspection' AND m.is_test IS NOT TRUE
       AND NOT EXISTS (
         SELECT 1 FROM public.bookings b
          WHERE (b.moto_id = m.moto_id OR b.trailer_moto_id = m.moto_id) AND b.status IN ('pending','reserved','active')
            AND (b.start_date AT TIME ZONE 'Europe/Prague')::date <= COALESCE(m.scheduled_date, m.service_date)
            AND (b.end_date   AT TIME ZONE 'Europe/Prague')::date >= m.service_date);
    ALTER TABLE public.maintenance_log ENABLE TRIGGER USER;
  END IF;
END $$;
COMMENT ON COLUMN public.maintenance_log.term_confirmed_at IS 'Termín naplánovaného servisu potvrzený obsluhou (service_confirm_term) → blokuje půjčování a v den termínu se motorka přepne do servisu. NULL = jen plán, neblokuje.';

-- Změna termínu potvrzení ruší (nový termín se musí znovu ověřit proti rezervacím). Tělo = živé + blok navíc.
CREATE OR REPLACE FUNCTION public.normalize_maintenance_log_status() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.completed_date IS NOT NULL AND COALESCE(NEW.status, '') <> 'completed' THEN
    NEW.status := 'completed';
  ELSIF COALESCE(NEW.status, 'pending') = 'in_service'
        AND NEW.completed_date IS NULL
        AND NEW.service_date IS NOT NULL
        AND NEW.service_date::date > CURRENT_DATE THEN
    NEW.status := 'pending';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.term_confirmed_at IS NOT NULL AND NEW.term_confirmed_at IS NOT DISTINCT FROM OLD.term_confirmed_at
     AND COALESCE(NEW.status, 'pending') = 'pending'
     AND (NEW.service_date IS DISTINCT FROM OLD.service_date OR NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date
          OR OLD.status = 'in_service') THEN
    NEW.term_confirmed_at := NULL; NEW.term_confirmed_by := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_normalize_maintenance_log_status
  BEFORE INSERT OR UPDATE OF service_date, scheduled_date, status, completed_date ON public.maintenance_log
  FOR EACH ROW EXECUTE FUNCTION public.normalize_maintenance_log_status();

-- ── 2) Stav motorky podle servisu ───────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.sync_moto_service_status(p_moto_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_to_maint int := 0;
  v_logs int := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  -- 1) budoucí záznamy omylem uložené jako in_service → pending
  UPDATE maintenance_log ml
     SET status = 'pending'
   WHERE ml.completed_date IS NULL
     AND ml.status = 'in_service'
     AND ml.service_date::date > CURRENT_DATE
     AND (p_moto_id IS NULL OR ml.moto_id = p_moto_id);
  GET DIAGNOSTICS v_logs = ROW_COUNT;

  -- 2) nastal den POTVRZENÉHO termínu (nebo je servis urgentní) → záznam in_service; pouhý plán zůstává plánem
  UPDATE maintenance_log ml
     SET status = 'in_service'
   WHERE ml.completed_date IS NULL
     AND ml.status = 'pending'
     AND (ml.term_confirmed_at IS NOT NULL OR ml.is_urgent IS TRUE)
     AND ml.service_date::date <= CURRENT_DATE
     AND ml.is_test IS NOT TRUE
     AND (p_moto_id IS NULL OR ml.moto_id = p_moto_id)
     AND EXISTS (SELECT 1 FROM motorcycles m WHERE m.id = ml.moto_id AND m.status IN ('active','maintenance'));

  UPDATE service_orders so
     SET status = 'in_service'
   WHERE so.status = 'pending'
     AND so.maintenance_log_id IN (
       SELECT ml.id FROM maintenance_log ml
        WHERE ml.completed_date IS NULL AND ml.status = 'in_service'
          AND (p_moto_id IS NULL OR ml.moto_id = p_moto_id));

  -- 3) běžící servis → motorka maintenance
  UPDATE motorcycles m
     SET status = 'maintenance'
   WHERE m.status = 'active'
     AND (p_moto_id IS NULL OR m.id = p_moto_id)
     AND EXISTS (
       SELECT 1 FROM maintenance_log ml
        WHERE ml.moto_id = m.id AND ml.completed_date IS NULL
          AND ml.status = 'in_service'
          AND ml.is_test IS NOT TRUE
          AND ml.service_date::date <= CURRENT_DATE);
  GET DIAGNOSTICS v_to_maint = ROW_COUNT;

  -- Návrat do provozu řeší trigger v okamžiku, kdy běžící servis skončí nebo se přesune (dřív to dělal i tento
  -- pravidelný běh a motorku ručně přepnutou do servisu vracel zpět, jakmile měla naplánovaný další servis).
  RETURN jsonb_build_object('ok', true, 'to_maintenance', v_to_maint, 'to_active', 0, 'normalized_logs', v_logs);
END $$;
COMMENT ON FUNCTION public.sync_moto_service_status(uuid) IS 'Potvrzený nebo urgentní servis v den termínu → in_service + motorka maintenance. Pouhý plán (pending bez term_confirmed_at) nic nemění. Volá trigger na maintenance_log, cron a velin_upkeep.';

CREATE OR REPLACE FUNCTION public.trg_sync_moto_service_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.moto_id IS NOT NULL THEN
    PERFORM public.sync_moto_service_status(NEW.moto_id);
    -- běžící servis skončil nebo se přesunul na jindy a zbývá jen plán → motorka zpět do provozu
    IF TG_OP = 'UPDATE' AND OLD.completed_date IS NULL AND OLD.status = 'in_service'
       AND (NEW.completed_date IS NOT NULL OR NEW.status <> 'in_service') THEN
      UPDATE motorcycles m SET status = 'active'
       WHERE m.id = NEW.moto_id AND m.status = 'maintenance'
         AND NOT EXISTS (SELECT 1 FROM maintenance_log ml WHERE ml.moto_id = m.id AND ml.completed_date IS NULL
                            AND ml.status = 'in_service' AND ml.is_test IS NOT TRUE)
         AND EXISTS (SELECT 1 FROM maintenance_log ml WHERE ml.moto_id = m.id AND ml.completed_date IS NULL
                        AND ml.status = 'pending' AND ml.is_test IS NOT TRUE);
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'trg_sync_moto_service_status failed for log %: %', NEW.id, SQLERRM;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_sync_moto_service_status
  AFTER INSERT OR UPDATE OF service_date, status, completed_date, moto_id, term_confirmed_at, is_urgent ON public.maintenance_log
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_moto_service_status();
CREATE OR REPLACE TRIGGER trg_web_cache_purge_maintenance_log
  AFTER INSERT OR DELETE OR UPDATE OF service_date, scheduled_date, status, completed_date, moto_id, term_confirmed_at, is_urgent
  ON public.maintenance_log FOR EACH ROW EXECUTE FUNCTION public.trg_web_cache_purge();

-- ── 3) Potvrzení / uvolnění termínu z Velínu ────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.service_confirm_term(p_log_id uuid, p_from date DEFAULT NULL, p_to date DEFAULT NULL,
                                                      p_confirm boolean DEFAULT true) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  l record; v_from date; v_to date; v_conf jsonb; v_next date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  SELECT * INTO l FROM maintenance_log WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND OR l.moto_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF l.completed_date IS NOT NULL OR l.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', CASE WHEN l.status = 'in_service' THEN 'already_running' ELSE 'closed' END);
  END IF;

  IF p_confirm IS FALSE THEN      -- uvolnit dny: servis zůstane jako plán
    IF l.is_urgent IS TRUE THEN RETURN jsonb_build_object('ok', false, 'error', 'urgent'); END IF;
    UPDATE maintenance_log SET term_confirmed_at = NULL, term_confirmed_by = NULL WHERE id = l.id;
    RETURN jsonb_build_object('ok', true, 'confirmed', false);
  END IF;

  v_from := COALESCE(p_from, l.service_date);
  v_to   := COALESCE(p_to, v_from + GREATEST(COALESCE(l.scheduled_date, l.service_date) - l.service_date, 0));
  IF v_from < CURRENT_DATE THEN RETURN jsonb_build_object('ok', false, 'error', 'past'); END IF;
  IF v_to < v_from OR v_to > v_from + 365 THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_range'); END IF;

  SELECT jsonb_agg(jsonb_build_object('booking_id', x.id, 'customer', x.full_name, 'status', x.status, 'from', x.f, 'to', x.t) ORDER BY x.f)
    INTO v_conf
    FROM (SELECT b.id, p.full_name, b.status::text AS status, (b.start_date AT TIME ZONE 'Europe/Prague')::date AS f,
                 (b.end_date AT TIME ZONE 'Europe/Prague')::date AS t
            FROM bookings b LEFT JOIN profiles p ON p.id = b.user_id
           WHERE (b.moto_id = l.moto_id OR b.trailer_moto_id = l.moto_id) AND b.status IN ('pending','reserved','active')) x
   WHERE x.f <= v_to AND x.t >= v_from;

  IF v_conf IS NOT NULL THEN      -- rezervace mají přednost → nic se neuloží, nabídne se nejbližší volný termín
    SELECT g.d::date INTO v_next
      FROM generate_series(v_from + 1, v_from + 180, INTERVAL '1 day') AS g(d)
     WHERE NOT EXISTS (
       SELECT 1 FROM bookings b
        WHERE (b.moto_id = l.moto_id OR b.trailer_moto_id = l.moto_id) AND b.status IN ('pending','reserved','active')
          AND (b.start_date AT TIME ZONE 'Europe/Prague')::date <= g.d::date + (v_to - v_from)
          AND (b.end_date   AT TIME ZONE 'Europe/Prague')::date >= g.d::date)
     ORDER BY g.d LIMIT 1;
    RETURN jsonb_build_object('ok', false, 'error', 'booking_conflict', 'conflicts', v_conf,
                              'next_from', v_next, 'next_to', v_next + (v_to - v_from));
  END IF;

  UPDATE maintenance_log SET service_date = v_from, scheduled_date = v_to,
         term_confirmed_at = clock_timestamp(), term_confirmed_by = auth.uid()
   WHERE id = l.id;
  RETURN jsonb_build_object('ok', true, 'confirmed', true, 'from', v_from, 'to', v_to, 'started', v_from = CURRENT_DATE);
END $$;
REVOKE ALL ON FUNCTION public.service_confirm_term(uuid, date, date, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_confirm_term(uuid, date, date, boolean) TO authenticated, service_role;

-- ── 4) Kalendář webu a appky, odznak volného termínu, náhrada při SOS ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_moto_booked_dates(p_moto_id uuid)
 RETURNS TABLE(start_date date, end_date date, status text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  -- Přímé rezervace (kus jako motorka i jako samostatně půjčený vozík)
  SELECT b.start_date::date, b.end_date::date, b.status::text, b.created_at
  FROM bookings b
  WHERE b.moto_id = p_moto_id
    AND b.status IN ('pending','reserved','active')

  UNION ALL

  -- Gear add-on: tento vozík je přiřazený jako příslušenství k rezervaci motorky
  SELECT b.start_date::date, b.end_date::date, b.status::text, b.created_at
  FROM bookings b
  WHERE b.trailer_moto_id = p_moto_id
    AND b.status IN ('pending','reserved','active')

  UNION ALL

  -- Servis blokuje POUZE rozsah service_date → scheduled_date, a jen když opravdu běží, má potvrzený termín nebo je urgentní.
  SELECT
    m.service_date::date,
    COALESCE(m.scheduled_date, m.service_date)::date,
    'service'::text,
    m.created_at
  FROM maintenance_log m
  WHERE m.moto_id = p_moto_id
    AND m.service_date IS NOT NULL
    AND m.completed_date IS NULL
    AND COALESCE(m.status,'') NOT IN ('completed','cancelled')
    AND (m.status = 'in_service' OR m.term_confirmed_at IS NOT NULL OR m.is_urgent IS TRUE)   -- pouhý plán neblokuje
    AND COALESCE(m.scheduled_date, m.service_date) >= CURRENT_DATE

  UNION ALL

  -- NOVÉ 2026-12-29: motorka je pořád v servisu, ale plánovaný konec už uplynul nebo není zadaný (případně je
  -- „V servisu“ úplně bez záznamu) → obsazený je dnešek a zítřek, dokud ji dílna nevrátí nebo nezadá návrat.
  -- Neplatí, když je právě půjčená (zapomenutý záznam nesmí zákazníkovi bránit v prodloužení); den, který už
  -- drží jiná rezervace, se podruhé nepřidává.
  SELECT d.day::date, d.day::date, 'service'::text, now()
  FROM motorcycles mo
  CROSS JOIN LATERAL generate_series(CURRENT_DATE, CURRENT_DATE + 1, INTERVAL '1 day') AS d(day)
  WHERE mo.id = p_moto_id
    AND mo.status = 'maintenance'
    AND NOT EXISTS (          -- probíhající servis s platným koncem: platí zadaný termín (výše)
      SELECT 1 FROM maintenance_log m
      WHERE m.moto_id = mo.id AND m.completed_date IS NULL
        AND m.status = 'in_service'
        AND m.service_date <= CURRENT_DATE AND m.scheduled_date >= CURRENT_DATE)
    AND NOT EXISTS (
      SELECT 1 FROM bookings b
      WHERE (b.moto_id = mo.id OR b.trailer_moto_id = mo.id) AND b.status = 'active')
    AND NOT EXISTS (
      SELECT 1 FROM bookings b
      WHERE (b.moto_id = mo.id OR b.trailer_moto_id = mo.id) AND b.status IN ('pending','reserved')
        AND d.day::date BETWEEN b.start_date::date AND b.end_date::date)

  UNION ALL

  -- Pobočka trvale zavřená → blokuje celý viditelný kalendář (5 let dopředu)
  SELECT CURRENT_DATE, (CURRENT_DATE + INTERVAL '5 years')::date, 'branch_closed'::text, now()
  FROM motorcycles mo
  JOIN branches br ON br.id = mo.branch_id
  WHERE mo.id = p_moto_id
    AND br.is_open IS NOT TRUE

  UNION ALL

  -- Zavírací období pobočky (zimní sezona…) — jen to, co ještě neskončilo
  SELECT GREATEST(c.closed_from, CURRENT_DATE), c.closed_to, 'branch_closed'::text, c.created_at
  FROM motorcycles mo
  JOIN branch_closures c ON c.branch_id = mo.branch_id
  WHERE mo.id = p_moto_id
    AND c.closed_to >= CURRENT_DATE;
$$;

-- ── 5) Stejné pravidlo na serveru: úprava rezervace, výměna motorky, předplatné, vozík ──────────────────────────
-- V živém těle každé funkce se doplní jediná podmínka; když by místo nesedělo, migrace skončí chybou a nic se nezmění.
DO $$
DECLARE
  r record; v_def text; v_new text;
  v_old text := $q$AND COALESCE(m.status,'') NOT IN ('completed','cancelled')$q$;
  v_add text := $q$ AND (m.status = 'in_service' OR m.term_confirmed_at IS NOT NULL OR m.is_urgent IS TRUE)$q$;
BEGIN
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('_apply_booking_changes_core','_subscription_change_core',
                  'split_booking_moto_swap','subscription_swap_moto','get_trailer_availability') ORDER BY p.proname LOOP
    v_def := pg_get_functiondef(r.oid);
    CONTINUE WHEN position('term_confirmed_at' IN v_def) > 0;
    IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
      RAISE EXCEPTION 'Funkce %: kontrola servisu nenalezena právě jednou', r.proname;
    END IF;
    v_new := replace(v_def, v_old, v_old || v_add);
    EXECUTE v_new;
  END LOOP;
  IF (SELECT count(DISTINCT p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname IN ('_apply_booking_changes_core','_subscription_change_core',
             'split_booking_moto_swap','subscription_swap_moto','get_trailer_availability')
         AND position('term_confirmed_at' IN pg_get_functiondef(p.oid)) > 0) <> 5 THEN
    RAISE EXCEPTION 'Kontrola servisu není ve všech pěti funkcích';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
