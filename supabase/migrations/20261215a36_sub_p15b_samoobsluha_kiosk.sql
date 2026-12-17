-- =============================================================================
-- PŘEDPLATNÉ p15b: přistavení ze samoobsluhy — kiosk (protokol, tachometr) a appka (podpis jen u obsluhy)
-- =============================================================================

-- Těla = kopie z živé DB (pg_get_functiondef 2026-12-14); změny jen v blocích „PŘEDPLATNÉ (P9b)“.
-- „SD“ = _is_self_service_delivery(): samoobslužná pobočka motorky + přistavení + vypínač
-- app_settings.subscription.self_service_delivery (výchozí false → vše beze změny, kiosk se nemění).

CREATE OR REPLACE FUNCTION public._kiosk_protocol(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_parts text[];
  v_name text;
  v_gear jsonb;
BEGIN
  SELECT b.id, b.moto_id, b.handover_protocol_filled_at, b.gear_collected_at, b.handover_protocol_prompted_at,
         b.handover_prefilled_at,   -- PŘEDPLATNÉ (P9b)
         b.start_date, b.end_date,
         b.helmet_size, b.jacket_size, b.pants_size, b.boots_size, b.gloves_size,
         b.passenger_helmet_size, b.passenger_jacket_size, b.passenger_pants_size,
         b.passenger_boots_size, b.passenger_gloves_size,
         p.full_name, p.email, m.model, m.spz, m.tracking_unit,
         (m.license_required::text = 'N') AS is_child,
         b.booking_kind
    INTO r
    FROM bookings b
    LEFT JOIN profiles p    ON p.id = b.user_id
    LEFT JOIN motorcycles m ON m.id = b.moto_id
   WHERE b.id = p_booking_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Jméno na displeji zkráceně (křestní + iniciála), fallback část e-mailu, nikdy NULL;
  -- tituly („Bc.", „Ing.", „Ph.D.") = tokeny končící tečkou se přeskočí
  SELECT coalesce(array_agg(p ORDER BY o), '{}'::text[]) INTO v_parts
    FROM unnest(regexp_split_to_array(btrim(coalesce(r.full_name, '')), '\s+')) WITH ORDINALITY AS u(p, o)
   WHERE p <> '' AND right(p, 1) <> '.';
  IF coalesce(v_parts[1], '') <> '' THEN
    v_name := v_parts[1] || CASE WHEN array_length(v_parts, 1) > 1
                                 THEN ' ' || left(v_parts[array_length(v_parts, 1)], 1) || '.' ELSE '' END;
  ELSE
    v_name := nullif(split_part(coalesce(r.email, ''), '@', 1), '');
  END IF;
  v_name := coalesce(v_name, '—');

  -- Půjčená výbava: jen neprázdné velikosti; field = sloupec bookings (Velín/edge)
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', g.key, 'who', g.who, 'field', g.field, 'size', btrim(g.size))
                            ORDER BY g.ord), '[]'::jsonb)
    INTO v_gear
    FROM (VALUES
      (1,  'helmet', 'rider',     'helmet_size',           r.helmet_size),
      (2,  'jacket', 'rider',     'jacket_size',           r.jacket_size),
      (3,  'pants',  'rider',     'pants_size',            r.pants_size),
      (4,  'boots',  'rider',     'boots_size',            r.boots_size),
      (5,  'gloves', 'rider',     'gloves_size',           r.gloves_size),
      (6,  'helmet', 'passenger', 'passenger_helmet_size', r.passenger_helmet_size),
      (7,  'jacket', 'passenger', 'passenger_jacket_size', r.passenger_jacket_size),
      (8,  'pants',  'passenger', 'passenger_pants_size',  r.passenger_pants_size),
      (9,  'boots',  'passenger', 'passenger_boots_size',  r.passenger_boots_size),
      (10, 'gloves', 'passenger', 'passenger_gloves_size', r.passenger_gloves_size)
    ) AS g(ord, key, who, field, size)
   WHERE nullif(btrim(g.size), '') IS NOT NULL;

  RETURN jsonb_build_object(
    'booking_id',        r.id,
    'moto_id',           r.moto_id,          -- 2026-09-29: jednotka páruje čekající stav vrácení téže motorky
    -- PŘEDPLATNÉ (P9b): u SD protokol na kiosku vyklikává obsluha (předvyplnění); po něm kóje bez dalšího protokolu
    'required',          (r.handover_protocol_filled_at IS NULL
                          AND NOT (r.handover_prefilled_at IS NOT NULL AND public._is_self_service_delivery(r.id))),
    'filled_at',         r.handover_protocol_filled_at,
    'needs_locker',      public._booking_needs_locker(r.id),
    'gear_collected_at', r.gear_collected_at,
    'prompted_at',       r.handover_protocol_prompted_at,
    'is_child',          coalesce(r.is_child, false),
    'data', jsonb_build_object(
      'customer_name', v_name,
      'moto_model',    r.model,
      'moto_spz',      r.spz,
      'start_date',    r.start_date,
      'end_date',      r.end_date,
      -- 2026-09-29: km vyplní systém (zákazník nezadává) = poslední stav (vrácení předchozím zákazníkem)
      'mileage',       public._handover_pickup_km(r.id),
      'mileage_unit',  CASE WHEN r.tracking_unit = 'mh' THEN 'mh' ELSE 'km' END,
      'gear',          v_gear))
    -- 2026-10-23 (kiosk 1.3.0, aditivní): gear_only = výpůjčka JEN výbavy (bez motorky — protokol bez motorkových
    -- částí, identita = kód šatny téže rezervace, žádná kóje); u ní sizes_catalog = velikosti z ceníku
    -- gear_rental_prices ∩ meze samoobsluhy (kiosk je vždy samoobsluha) — přednost před gear_sizes ze syncu
    || jsonb_build_object('gear_only', r.booking_kind = 'gear')
    || CASE WHEN r.booking_kind = 'gear'
            THEN jsonb_build_object('sizes_catalog', public._kiosk_gear_sizes_catalog()) ELSE '{}'::jsonb END;
EXCEPTION WHEN OTHERS THEN
  -- Fail-open (§0): NULL = stav neznámý → jednotka otevírá; chyba jednoho
  -- protokolu nesmí shodit resolve kódu ani celý sync_config pobočky.
  RAISE WARNING '_kiosk_protocol failed for booking %: %', p_booking_id, SQLERRM;
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public._kiosk_odometer(p_booking_id uuid, p_branch_id uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_at timestamptz := LEAST(COALESCE(p_at, now()), now());
  v_unit text; v_per_day integer; v_hint integer; v_start_km integer; v_start_at timestamptz; v_days integer;
  v_first timestamptz; v_last_open timestamptz; v_last_phase text;
  v_read_km integer; v_read_at timestamptz; v_delivered boolean;
BEGIN
  SELECT b.id, b.moto_id, b.start_date, b.picked_up_at, b.mileage_start,
         b.pickup_method, b.pickup_address, b.sos_replacement,
         m.mileage AS moto_km, m.tracking_unit
    INTO r
    FROM bookings b
    JOIN motorcycles m ON m.id = b.moto_id
   WHERE b.id = p_booking_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_unit     := CASE WHEN r.tracking_unit = 'mh' THEN 'mh' ELSE 'km' END;
  v_per_day  := CASE v_unit WHEN 'mh' THEN 24 ELSE 1000 END;
  v_hint     := NULLIF(r.moto_km, 0);
  v_start_km := COALESCE(NULLIF(r.mileage_start, 0), v_hint);

  SELECT min(e.created_at) INTO v_first
    FROM branch_door_events e
   WHERE e.booking_id = p_booking_id AND e.branch_id = p_branch_id AND e.kind = 'motorcycle'
     AND e.success IS TRUE AND e.detail->>'event' = 'ACCESS_GRANTED';
  SELECT e.created_at, COALESCE(e.detail->>'odometer_phase', 'out') INTO v_last_open, v_last_phase
    FROM branch_door_events e
   WHERE e.booking_id = p_booking_id AND e.branch_id = p_branch_id AND e.kind = 'motorcycle'
     AND e.success IS TRUE AND e.detail->>'event' = 'ACCESS_GRANTED'
   ORDER BY e.created_at DESC LIMIT 1;

  SELECT o.km, o.recorded_at INTO v_read_km, v_read_at
    FROM moto_odometer_readings o
   WHERE o.booking_id = p_booking_id AND o.kind = 'return' AND o.status = 'accepted'
   ORDER BY o.recorded_at DESC, o.created_at DESC LIMIT 1;

  v_delivered := COALESCE(r.pickup_method, '') = 'delivery'
              OR btrim(COALESCE(r.pickup_address, '')) <> ''
              OR COALESCE(r.sos_replacement, false);
  -- PŘEDPLATNÉ (P9b, P11b 6.1): u SD je motorka „přistavená“ až po podpisu (picked_up_at) — jinak by kiosk vzal
  -- výdej obsluhou kódem motorky jako VRÁCENÍ
  IF v_delivered AND r.picked_up_at IS NULL AND public._is_self_service_delivery(p_booking_id) THEN
    v_delivered := false;
  END IF;
  v_start_at := LEAST(r.picked_up_at, v_first, public._door_code_valid_from(r.start_date));
  v_days := GREATEST(1, (v_at AT TIME ZONE 'Europe/Prague')::date - (v_start_at AT TIME ZONE 'Europe/Prague')::date + 1);

  RETURN jsonb_build_object(
    'booking_id',      r.id,
    'moto_id',         r.moto_id,
    'unit',            v_unit,
    'per_day',         v_per_day,
    'hint',            v_hint,
    'min',             v_hint,
    'max',             CASE WHEN v_hint IS NULL THEN NULL
                            WHEN COALESCE(v_start_km, v_hint) + v_per_day * v_days > v_hint
                            THEN COALESCE(v_start_km, v_hint) + v_per_day * v_days
                            ELSE v_hint + v_per_day END,          -- zastaralý start_km nesmí dát prázdný rozsah
    'start_km',        v_start_km,
    'start_at',        v_start_at,
    'days',            v_days,
    'last_reading_km', v_read_km,
    'last_reading_at', v_read_at,
    'last_open_at',    v_last_open,
    'last_open_phase', v_last_phase,
    'delivered',       v_delivered,
    'delivered_at',    CASE WHEN v_delivered THEN COALESCE(r.picked_up_at, public._door_code_valid_from(r.start_date)) END,
    'computed_at',     v_at);
EXCEPTION WHEN OTHERS THEN
  -- Fail-open jako _kiosk_protocol: NULL = neznámo → jednotka se řídí jen lokálním stavem
  RAISE WARNING '_kiosk_odometer failed for booking %: %', p_booking_id, SQLERRM;
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public._handover_from_door_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_event  text := COALESCE(NEW.detail->>'event', '');
  v_closed boolean;
  v_b      record;
BEGIN
  IF NEW.booking_id IS NULL OR NEW.success IS NOT TRUE THEN RETURN NULL; END IF;
  v_closed := (NEW.kind = 'accessories' AND v_event = 'DOOR_CLOSED');
  IF NOT v_closed AND v_event <> 'PROTOCOL_SHOWN' THEN RETURN NULL; END IF;

  -- (a) první zavření šatny = výbava vyzvednuta (i když je protokol už podepsaný)
  IF v_closed THEN
    UPDATE bookings SET gear_collected_at = now()
     WHERE id = NEW.booking_id AND gear_collected_at IS NULL;
  END IF;

  -- (b) výzva k podpisu: started_at jednou (historie), prompted_at při každé
  --     výzvě (appka na ni reaguje), push nejvýš jednou za 10 minut
  SELECT user_id, status, handover_protocol_filled_at, handover_protocol_prompted_at,
         booking_kind   -- 2026-10-23
    INTO v_b FROM bookings WHERE id = NEW.booking_id;
  IF NOT FOUND OR v_b.handover_protocol_filled_at IS NOT NULL
     OR v_b.status NOT IN ('reserved', 'active') THEN
    RETURN NULL;
  END IF;

  UPDATE bookings
     SET handover_protocol_started_at  = COALESCE(handover_protocol_started_at, now()),
         handover_protocol_prompted_at = now()
   WHERE id = NEW.booking_id;

  IF v_b.user_id IS NOT NULL
     AND (v_b.handover_protocol_prompted_at IS NULL
          OR v_b.handover_protocol_prompted_at < now() - interval '10 minutes') THEN
    IF v_b.booking_kind = 'gear' THEN
      -- 2026-10-23: výpůjčka výbavy — podepisuje se jen na displeji; push (otevře detail rezervace v appce) až
      -- s výbavou viditelnou v appce (app_settings.gear_rental.app_visible), jinak by stará appka otevřela
      -- skrytý řádek (RLS); text tykáním
      IF public._gear_customer_visible() THEN
        PERFORM send_push_via_edge(
          v_b.user_id,
          'Předávací protokol',
          'Podepiš prosím předávací protokol výpůjčky výbavy na displeji pobočky.',
          jsonb_build_object('type', 'handover_protocol', 'id', NEW.booking_id::text)
        );
      END IF;
    ELSIF NOT public._is_self_service_delivery(NEW.booking_id) THEN   -- PŘEDPLATNÉ (P9b, P11b 6.5): u SD bez push
    PERFORM send_push_via_edge(
      v_b.user_id,
      'Předávací protokol',
      'Podepište prosím předávací protokol — v aplikaci nebo na displeji pobočky.',
      jsonb_build_object('type', 'handover_protocol', 'id', NEW.booking_id::text)
    );
    END IF;
  END IF;

  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Audit dveří se NIKDY nesmí kvůli protokolu nezapsat (outbox jednotky by
  -- se pokoušel donekonečna) — chybu jen zalogujeme.
  RAISE WARNING '_handover_from_door_event failed for booking %: %', NEW.booking_id, SQLERRM;
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_handover_protocol_state(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_b   bookings%ROWTYPE;
  v_self boolean;
  v_today date := (now() AT TIME ZONE 'Europe/Prague')::date;
  v_unit text;
  v_release timestamptz;
  v_sd boolean;   -- PŘEDPLATNÉ (P9b)
BEGIN
  SELECT * INTO v_b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  -- IS DISTINCT FROM (2026-09-29): rezervaci s user_id NULL nesmí číst cizí přihlášený zákazník
  IF v_b.user_id IS DISTINCT FROM v_uid AND NOT is_admin() THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  v_self := _is_self_service_booking(p_booking_id);
  v_sd := public._is_self_service_delivery(p_booking_id);   -- PŘEDPLATNÉ (P9b): podepisuje se ve Velínu u obsluhy
  v_release := public._kiosk_release_at(p_booking_id);
  SELECT CASE WHEN m.tracking_unit = 'mh' THEN 'mh' ELSE 'km' END INTO v_unit FROM motorcycles m WHERE m.id = v_b.moto_id;

  RETURN jsonb_build_object(
    'is_self_service', v_self,
    'started_at',  v_b.handover_protocol_started_at,
    'deadline',    NULL::timestamptz,   -- 2026-09-25: 1h okno + autofill zrušeny
    'filled_at',   v_b.handover_protocol_filled_at,
    'autofilled',  v_b.handover_protocol_autofilled,
    'locked',      (v_b.handover_protocol_filled_at IS NOT NULL),
    -- podepsat lze po výzvě z kiosku NEBO ode dne začátku termínu (Praha) —
    -- ne týdny předem (protokol = stav km/výbavy v den předání)
    'staff_handover', v_sd,
    'prefilled_at',   v_b.handover_prefilled_at,
    'can_fill',    (v_self AND NOT v_sd
                    AND v_b.status IN ('reserved','active')
                    AND v_b.handover_protocol_filled_at IS NULL
                    AND (v_b.handover_protocol_started_at IS NOT NULL
                         OR (v_b.start_date AT TIME ZONE 'Europe/Prague')::date <= v_today)
                    -- 2026-10-01h: sleva za pozdní vyzvednutí → podpis až od 12:00
                    AND (v_release IS NULL OR now() >= v_release)),
    'release_at',  v_release,
    'needs_locker',      public._booking_needs_locker(p_booking_id),
    'gear_collected_at', v_b.gear_collected_at,
    'prompted_at',       v_b.handover_protocol_prompted_at,
    'start_date',        v_b.start_date,
    -- 2026-09-29: km do protokolu vyplní systém — appka jen zobrazí, edge zapíše (form.mileage appky ignoruje)
    'mileage',           public._handover_pickup_km(p_booking_id),
    'mileage_unit',      COALESCE(v_unit, 'km')
  );
END;
$function$
;

