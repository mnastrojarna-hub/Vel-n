-- =============================================================================
-- PŘEDPLATNÉ p15a: přistavení ze samoobslužné pobočky (P9b, P11b §6) — aktivace podpisem ve Velínu
-- =============================================================================

-- Těla = kopie z živé DB (pg_get_functiondef 2026-12-14); změny jen v blocích „PŘEDPLATNÉ (P9b)“.
-- „SD“ = _is_self_service_delivery(): samoobslužná pobočka motorky + přistavení + vypínač
-- app_settings.subscription.self_service_delivery (výchozí false → vše beze změny, kiosk se nemění).

CREATE OR REPLACE FUNCTION public._gate_obsluzna_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_type text;
BEGIN
  IF NEW.status <> 'active' OR OLD.status = 'active' THEN RETURN NEW; END IF;
  IF NEW.handover_protocol_filled_at IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.booking_kind = 'gear' THEN
    -- 2026-10-23: výpůjčka výbavy — typ pobočky z rezervace (bookings.branch_id)
    SELECT br.type INTO v_type FROM branches br WHERE br.id = NEW.branch_id;
  ELSE
    SELECT br.type INTO v_type FROM motorcycles m JOIN branches br ON br.id = m.branch_id WHERE m.id = NEW.moto_id;
  END IF;
  IF v_type = 'obslužná' THEN
    NEW.status := 'reserved'; NEW.picked_up_at := OLD.picked_up_at;
  ELSIF v_type = 'samoobslužná' AND NEW.sos_replacement IS NOT TRUE
        AND COALESCE(NEW.pickup_method,'') <> 'delivery' AND btrim(COALESCE(NEW.pickup_address,'')) = '' THEN
    NEW.status := 'reserved'; NEW.picked_up_at := OLD.picked_up_at;
  -- PŘEDPLATNÉ (P9b, P11b 6.2): přistavení ze samoobsluhy se aktivuje až podpisem protokolu ve Velínu jako obslužná
  -- pobočka; výjimka jen noční pojistka u předvyplněného protokolu (auto_activate_reserved_bookings, GUC)
  ELSIF v_type = 'samoobslužná' AND public._sub_sd_enabled() AND NEW.sos_replacement IS NOT TRUE AND NEW.booking_kind = 'moto'
        AND COALESCE(current_setting('motogo.sd_night_activate', true), '') <> '1' THEN
    NEW.status := 'reserved'; NEW.picked_up_at := OLD.picked_up_at;
  END IF;
  RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public._activate_on_protocol_signed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_opened timestamptz; v_today date := (now() AT TIME ZONE 'Europe/Prague')::date;
BEGIN
  IF NEW.status <> 'reserved' OR NEW.payment_status NOT IN ('paid', 'partial_refund', 'refund_pending') OR NEW.is_test IS TRUE THEN RETURN NULL; END IF;
  -- PŘEDPLATNÉ (P9b, P11b 6.2): SD = podpis ve Velínu aktivuje hned, bez dne v termínu a bez události dveří
  IF public._is_self_service_delivery(NEW.id) THEN
    UPDATE public.bookings SET status = 'active', picked_up_at = COALESCE(picked_up_at, NEW.handover_protocol_filled_at)
     WHERE id = NEW.id AND status = 'reserved';
    RETURN NULL;
  END IF;
  IF NOT COALESCE(public._is_self_service_booking(NEW.id), false) THEN RETURN NULL; END IF;
  IF (NEW.start_date AT TIME ZONE 'Europe/Prague')::date > v_today
     OR (NEW.end_date AT TIME ZONE 'Europe/Prague')::date < v_today THEN RETURN NULL; END IF;
  -- 2026-10-23: výpůjčka výbavy = první úspěšný grant / otevření ŠATNY (kód motorky neexistuje); čas jednotky
  -- (detail.ts — z outboxu doručené převzetí jinak dostane čas doručení, pozdější než potvrzené vrácení)
  SELECT min(CASE WHEN NEW.booking_kind = 'gear' THEN public._kiosk_event_ts(e.detail, e.created_at)
                  ELSE e.created_at END) INTO v_opened FROM public.branch_door_events e
   WHERE e.booking_id = NEW.id AND e.success IS TRUE
     AND e.kind = CASE WHEN NEW.booking_kind = 'gear' THEN 'accessories' ELSE 'motorcycle' END
     AND COALESCE(e.detail->>'event','') IN ('','ACCESS_GRANTED','DOOR_OPENED')
     AND e.created_at >= public._door_code_valid_from(NEW.start_date);
  IF v_opened IS NULL THEN RETURN NULL; END IF;
  UPDATE public.bookings SET status = 'active', picked_up_at = COALESCE(picked_up_at, v_opened)
   WHERE id = NEW.id AND status = 'reserved';
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '_activate_on_protocol_signed failed for booking %: %', NEW.id, SQLERRM; RETURN NULL;
END; $function$
;

CREATE OR REPLACE FUNCTION public.auto_activate_reserved_bookings()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  -- PŘEDPLATNÉ (P9b, P11b 6.4): předvyplněno a do konce dne začátku nepodepsáno → aktivovat s časem otevření kóje
  -- (jinak čas předvyplnění); Velín ukáže „chybí podpis protokolu“ (active + handover_prefilled_at + bez filled_at)
  IF public._sub_sd_enabled() THEN
    PERFORM set_config('motogo.sd_night_activate', '1', true);
    UPDATE bookings b SET status = 'active',
      picked_up_at = COALESCE(b.picked_up_at,
        (SELECT min(e.created_at) FROM branch_door_events e WHERE e.booking_id = b.id AND e.kind = 'motorcycle' AND e.success IS TRUE),
        b.handover_prefilled_at)
    WHERE b.status = 'reserved' AND b.handover_prefilled_at IS NOT NULL AND b.handover_protocol_filled_at IS NULL
      AND b.payment_status IN ('paid', 'partial_refund', 'refund_pending') AND b.is_test IS NOT TRUE
      AND (b.start_date AT TIME ZONE 'Europe/Prague')::date < (now() AT TIME ZONE 'Europe/Prague')::date
      AND public._is_self_service_delivery(b.id);
    PERFORM set_config('motogo.sd_night_activate', '', true);
  END IF;
  UPDATE bookings b SET
    status = 'active',
    picked_up_at = COALESCE(b.picked_up_at, NOW())
  WHERE b.status = 'reserved'
    AND b.payment_status IN ('paid', 'partial_refund', 'refund_pending')   -- 2026-09-29: i po vratce z úpravy
    AND b.start_date::date <= CURRENT_DATE
    -- Testovací rezervace se nikdy neaktivují (NEW 2026-08-20)
    AND b.is_test IS NOT TRUE
    -- Obslužné pobočky se aktivují AŽ předávacím protokolem (strážce
    -- _gate_obsluzna_activation), nikoli půlnočním cronem.
    AND NOT EXISTS (
      SELECT 1 FROM motorcycles m
      JOIN branches br ON br.id = m.branch_id
      WHERE m.id = b.moto_id AND br.type = 'obslužná'
    )
    -- 2026-10-23: výpůjčka výbavy (bez motorky) — stejná pravidla, pobočka z rezervace (bookings.branch_id)
    AND NOT (b.booking_kind = 'gear' AND EXISTS (
      SELECT 1 FROM branches br WHERE br.id = b.branch_id AND br.type = 'obslužná'))
    -- Samoobslužné pobočky se aktivují zadáním kódu do boxu (trigger
    -- _activate_booking_on_door_open). Cron je tu jen POJISTKA pro případ,
    -- že signál z jednotky nedorazí (výpadek LTE, ruční výdej obsluhou) —
    -- proto až DEN PO začátku termínu; v den vyzvednutí musí rezervace
    -- zůstat 'reserved', aby šel bezplatný posun termínu.
    AND (
      b.start_date::date < CURRENT_DATE
      OR (NOT EXISTS (
        SELECT 1 FROM motorcycles m
        JOIN branches br ON br.id = m.branch_id
        WHERE m.id = b.moto_id AND br.type = 'samoobslužná'
      )
      AND NOT (b.booking_kind = 'gear' AND EXISTS (
        SELECT 1 FROM branches br WHERE br.id = b.branch_id AND br.type = 'samoobslužná')))
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public._protect_handover_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Běžný JWT zákazníka (service_role, edge fn i triggery mají auth.uid() NULL;
  -- Velín = admin). Stav protokolu / šatny nastavuje jen backend.
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.handover_protocol_started_at   := OLD.handover_protocol_started_at;
    NEW.handover_protocol_filled_at    := OLD.handover_protocol_filled_at;
    NEW.handover_protocol_autofilled   := OLD.handover_protocol_autofilled;
    NEW.handover_protocol_prompted_at  := OLD.handover_protocol_prompted_at;
    NEW.gear_collected_at              := OLD.gear_collected_at;
    NEW.handover_prefill               := OLD.handover_prefill;        -- PŘEDPLATNÉ (P9b)
    NEW.handover_prefilled_at          := OLD.handover_prefilled_at;   -- PŘEDPLATNÉ (P9b)
  END IF;
  RETURN NEW;
END;
$function$
;

