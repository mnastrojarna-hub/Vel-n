-- =============================================================================
-- MotoGo24 — SOS náhradní motorka nese sjednaný odvoz + e-mail o přesunutém odvozu při výměně (2026-12-17)
-- Schváleno majitelem 2026-12-17 („Ano, všechno tři — přesuň do migrací, oprav SOS i strop vratek“).
--
-- 1) sos_swap_bookings: náhradní rezervace převezme sjednaný odvoz původní rezervace (způsob, adresa, souřadnice,
--    čas vrácení); původní (ukončená) rezervace přestane nést čekající odvoz (vrácení = pobočka, adresa pryč) — až po
--    úspěšném založení náhradní. PENÍZE SE NEPŘESOUVAJÍ: poplatek za odvoz zůstává v ceně a v konečné faktuře původní
--    rezervace (náhradní rezervace konečnou fakturu nemá — generate_final_invoice_on_complete ji přeskakuje), takže
--    součet cen i dokladů původní + náhradní je stejný jako dosud, nic se neúčtuje dvakrát ani neztrácí.
--    Parametr p_delivery_fee (poplatek za přistavení náhradní motorky) má dál svůj význam. Platí pro všechny varianty
--    (zdarma / placená, zákazník / obsluha, předplatné). Bez sjednaného odvozu se nemění nic. Zákazník dostane zprávu
--    do aplikace. Historie: 'sos_return_leg_moved' (původní), 'sos_return_leg_carried' (náhradní).
--    swap_handoff_bookings se nemění.
-- 2) trg_send_booking_modified_email: u výměny motorky rozdělením (běžná 20261215b2 i předplatné 20261215a09), která
--    přesunula odvoz na navazující rezervaci, se přesunutý poplatek NEpočítá do rozdílu ceny (není to vratka) a payload
--    nese return_moved / return_moved_address / return_moved_motorcycle / return_moved_fee — edge send-booking-email
--    z nich doplní větu „sjednaný odvoz platí dál u nové motorky“; totéž věta ve zprávě do aplikace. U SOS se tento
--    mail neposílá (původní rezervace se ukončuje) — informaci nese zpráva z bodu 1.
-- Těla = stav po 20261215a01–a39, b1, b2 + bloky označené „ODVOZ“. Práva funkcí zůstávají (CREATE OR REPLACE).
-- Idempotentní. STATE 3, 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sos_swap_bookings(p_incident_id uuid, p_replacement_moto_id uuid, p_replacement_model text DEFAULT NULL::text, p_delivery_fee numeric DEFAULT 0, p_daily_price numeric DEFAULT 0, p_is_free boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_incident record;
  v_booking record;
  v_original_end date;
  v_new_booking_id uuid;
  v_remaining_days int;
  v_total_price numeric;
  v_today date := CURRENT_DATE;
  v_already_ended boolean := false;
  v_debug text := '';
  v_payment payment_status;
  v_status booking_status := 'active';
  v_uid uuid := auth.uid();                              -- 2026-10-11
  v_staff boolean := public._rpc_caller_is_staff();      -- 2026-10-11
  v_bk bookings; v_rd boolean := false; v_fee_kept numeric := 0; v_moved boolean := false;   -- ODVOZ (2026-12-17)
BEGIN
  SELECT * INTO v_incident FROM sos_incidents WHERE id = p_incident_id;
  -- 2026-10-11: zákazník jen vlastní otevřený incident (anon nikdy)
  IF NOT v_staff THEN
    IF v_uid IS NULL OR v_incident.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_incident.status IN ('resolved'::sos_status, 'closed'::sos_status) THEN
      RAISE EXCEPTION 'Incident je uzavřen — náhradní motorku vyřídí operátor MotoGo24.';
    END IF;
    -- cenu u zákazníka určuje server: náhrada z appky je vždy zdarma
    p_is_free := true; p_daily_price := 0; p_delivery_fee := 0;
  END IF;
  IF v_incident IS NULL THEN
    RETURN jsonb_build_object('error', 'Incident not found', 'step', 'find_incident');
  END IF;

  -- 1. Active paid booking for today
  SELECT * INTO v_booking FROM bookings
    WHERE user_id = v_incident.user_id
      AND status IN ('active'::booking_status, 'pending'::booking_status, 'reserved'::booking_status)
      AND payment_status = 'paid'::payment_status
      AND start_date::date <= v_today
      AND end_date::date >= v_today
    ORDER BY start_date DESC LIMIT 1;
  IF v_booking IS NOT NULL THEN v_debug := 'found_via_active_paid'; END IF;

  -- 2. Any non-cancelled/completed booking
  IF v_booking IS NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE user_id = v_incident.user_id
        AND status NOT IN ('cancelled'::booking_status, 'completed'::booking_status)
        AND start_date::date <= v_today
        AND end_date::date >= v_today
      ORDER BY start_date DESC LIMIT 1;
    IF v_booking IS NOT NULL THEN v_debug := 'found_via_any_active'; END IF;
  END IF;

  -- 3. By incident booking_id
  IF v_booking IS NULL AND v_incident.booking_id IS NOT NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE id = v_incident.booking_id
        AND status NOT IN ('cancelled'::booking_status, 'completed'::booking_status);
    IF v_booking IS NOT NULL THEN v_debug := 'found_via_incident_booking_id'; END IF;
  END IF;

  -- 4. Already ended by SOS
  IF v_booking IS NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE user_id = v_incident.user_id
        AND ended_by_sos = true
        AND status = 'completed'::booking_status
        AND end_date::date >= v_today - 1
      ORDER BY end_date DESC, created_at DESC LIMIT 1;
    IF v_booking IS NOT NULL THEN
      v_already_ended := true;
      v_debug := 'found_via_ended_by_sos';
    END IF;
  END IF;

  -- 5. By incident booking_id (any non-cancelled)
  IF v_booking IS NULL AND v_incident.booking_id IS NOT NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE id = v_incident.booking_id AND status != 'cancelled'::booking_status;
    IF v_booking IS NOT NULL THEN
      IF v_booking.status = 'completed'::booking_status AND v_booking.ended_by_sos = true THEN
        v_already_ended := true;
      END IF;
      v_debug := 'found_via_incident_booking_id_any';
    END IF;
  END IF;

  IF v_booking IS NULL THEN
    RETURN jsonb_build_object(
      'error', 'No booking found for user',
      'step', 'find_booking',
      'user_id', v_incident.user_id,
      'incident_booking_id', v_incident.booking_id
    );
  END IF;

  -- 2026-10-11: sos_incidents.booking_id zákazník zapisuje sám (RLS) — cizí
  -- rezervace přes kroky 3/5 se nesmí ukončit
  IF NOT v_staff AND v_booking.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  -- 2026-10-11: opakované volání appky (dvojklik / retry) najde krokem 1 už
  -- náhradní rezervaci TOHOTO incidentu → vrátit ji, nezakládat řetěz náhrad
  IF NOT v_staff AND v_booking.sos_replacement IS TRUE AND v_booking.sos_incident_id = p_incident_id THEN
    RETURN jsonb_build_object(
      'success', true,
      'original_booking_id', v_booking.replacement_for_booking_id,
      'replacement_booking_id', v_booking.id,
      'remaining_days', 1,
      'total_price', 0,
      'already_existed', true,
      'debug', 'double_swap_protection'
    );
  END IF;

  -- Double-swap protection
  IF EXISTS (
    SELECT 1 FROM bookings
    WHERE replacement_for_booking_id = v_booking.id
      AND sos_replacement = true
      AND status != 'cancelled'::booking_status
  ) THEN
    SELECT id INTO v_new_booking_id FROM bookings
      WHERE replacement_for_booking_id = v_booking.id
        AND sos_replacement = true
        AND status != 'cancelled'::booking_status
      LIMIT 1;
    RETURN jsonb_build_object(
      'success', true,
      'original_booking_id', v_booking.id,
      'replacement_booking_id', v_new_booking_id,
      'remaining_days', 1,
      'total_price', 0,
      'already_existed', true,
      'debug', 'double_swap_protection'
    );
  END IF;

  -- Calculate dates
  v_original_end := COALESCE(v_booking.original_end_date, v_booking.end_date)::date;
  IF v_original_end < v_today THEN
    v_original_end := v_today;
  END IF;
  v_remaining_days := GREATEST(1, (v_original_end - v_today) + 1);

  -- 2026-10-11: zákazník jen volnou motorku (SOS náhrada je vyjmutá z
  -- check_booking_overlap — bez této kontroly by vzal i motorku jiného zákazníka)
  IF NOT v_staff AND (
       p_replacement_moto_id IS NULL
       OR p_replacement_moto_id = v_booking.moto_id
       OR NOT EXISTS (SELECT 1 FROM motorcycles m
                       WHERE m.id = p_replacement_moto_id
                         AND m.status IN ('active'::moto_status, 'maintenance'::moto_status))
       OR NOT public.check_moto_availability(p_replacement_moto_id, v_today::timestamptz,
                                             v_original_end::timestamptz, v_booking.id)
       OR EXISTS (SELECT 1 FROM public.get_moto_booked_dates(p_replacement_moto_id) d
                   WHERE d.start_date <= v_original_end AND d.end_date >= v_today)) THEN
    RAISE EXCEPTION 'Vybraná motorka není do konce pronájmu volná — vyberte prosím jinou.';
  END IF;

  -- PŘEDPLATNÉ: náhrada výpůjčky z předplatného je vždy zdarma a patří do téže jízdy (zápisy s příznakem)
  IF v_booking.subscription_id IS NOT NULL THEN
    p_is_free := true; p_daily_price := 0; p_delivery_fee := 0;
    PERFORM public._sub_rpc(true);
  END IF;
  v_total_price := CASE WHEN p_is_free THEN 0 ELSE (p_daily_price * v_remaining_days + p_delivery_fee) END;

  -- Payment status as proper ENUM
  v_payment := CASE WHEN p_is_free THEN 'paid'::payment_status ELSE 'unpaid'::payment_status END;

  -- ODVOZ (2026-12-17): sjednaný odvoz (způsob, adresa, souřadnice, čas) přechází na náhradní motorku. Poplatek za
  -- odvoz zůstává zaplacený na PŮVODNÍ rezervaci (náhradní rezervace nemá konečnou fakturu) — neúčtuje se podruhé.
  BEGIN
    SELECT * INTO v_bk FROM bookings WHERE id = v_booking.id;
    v_rd := public._sub_side_delivery(v_bk.return_method, v_bk.return_address);
    IF v_rd THEN
      v_fee_kept := LEAST(public._sub_return_share(v_bk), GREATEST(COALESCE(v_bk.delivery_fee, 0), 0))
        + LEAST(COALESCE((SELECT sum(COALESCE(unit_price, 0) * GREATEST(COALESCE(quantity, 1), 1)) FROM booking_extras
                           WHERE booking_id = v_bk.id AND public._sub_extra_delivery_side(name) = 'return'), 0),
                GREATEST(COALESCE(v_bk.extras_price, 0), 0));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_rd := COALESCE(v_rd, false); v_fee_kept := 0;
  END;

  -- Step 1: End original booking
  IF NOT v_already_ended THEN
    BEGIN
      UPDATE bookings SET
        original_end_date = CASE WHEN original_end_date IS NULL THEN end_date ELSE original_end_date END,
        end_date = v_today,
        status = 'completed'::booking_status,
        ended_by_sos = true,
        sos_incident_id = p_incident_id
      WHERE id = v_booking.id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'sos_swap: original booking update failed: %', SQLERRM;
      BEGIN
        UPDATE bookings SET
          status = 'completed'::booking_status,
          ended_by_sos = true
        WHERE id = v_booking.id;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'sos_swap: even minimal update failed: %', SQLERRM;
      END;
    END;
  END IF;

  -- Step 2: Create replacement booking
  BEGIN
    INSERT INTO bookings (
      user_id, moto_id, start_date, end_date, pickup_time,
      status, payment_status, total_price, delivery_fee,
      sos_replacement, replacement_for_booking_id, sos_incident_id,
      notes, booking_source, picked_up_at,
      return_method, return_address, return_lat, return_lng, return_time, modification_history   -- ODVOZ
    ) VALUES (
      v_incident.user_id,
      p_replacement_moto_id,
      v_today,
      v_original_end,
      '09:00',
      v_status,
      v_payment,
      v_total_price,
      CASE WHEN p_is_free THEN 0 ELSE p_delivery_fee END,
      true,
      v_booking.id,
      p_incident_id,
      '[SOS] Náhradní motorka. Incident: ' || p_incident_id::text,
      'app',
      NOW(),
      CASE WHEN v_rd THEN COALESCE(v_bk.return_method, 'delivery') ELSE 'store' END,       -- ODVOZ: bez odvozu výchozí hodnoty
      CASE WHEN v_rd THEN v_bk.return_address END, CASE WHEN v_rd THEN v_bk.return_lat END,
      CASE WHEN v_rd THEN v_bk.return_lng END, CASE WHEN v_rd THEN v_bk.return_time END,
      CASE WHEN v_rd THEN jsonb_build_array(jsonb_build_object('at', now(), 'type', 'sos_return_leg_carried', 'source', 'sos',
             'from_booking', v_booking.id, 'incident_id', p_incident_id, 'return_delivery_moved', true,
             'return_fee_moved', 0, 'return_fee_paid_on_original', v_fee_kept))
           ELSE '[]'::jsonb END
    )
    RETURNING id INTO v_new_booking_id;
    IF v_booking.subscription_id IS NOT NULL THEN   -- PŘEDPLATNÉ
      UPDATE bookings SET subscription_id = v_booking.subscription_id, payment_method = 'subscription',
             subscription_list_price = public._moto_dayprice_sum(p_replacement_moto_id, v_today, v_original_end),
             delivery_km_rate = v_booking.delivery_km_rate, delivery_base_fee = v_booking.delivery_base_fee,
             delivery_origin_branch_id = v_booking.delivery_origin_branch_id
       WHERE id = v_new_booking_id;
      PERFORM public._sub_rpc(false);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public._sub_rpc(false);   -- PŘEDPLATNÉ: příznak zápisu nesmí přežít chybu vložení (R1-24)
    RETURN jsonb_build_object(
      'error', 'Replacement booking INSERT failed: ' || SQLERRM,
      'step', 'insert_replacement',
      'original_booking_id', v_booking.id,
      'replacement_moto_id', p_replacement_moto_id,
      'dates', v_today::text || ' → ' || v_original_end::text,
      'debug', v_debug,
      'partial', true
    );
  END;

  -- ODVOZ: původní (ukončená) rezervace už žádný čekající odvoz nenese — až po úspěšném založení náhradní, aby se
  -- odvoz neztratil. Cena ani poplatek původní rezervace se nemění. Chyba = odvoz zůstane na obou (zapíše se do logu).
  IF v_rd THEN
    BEGIN
      IF v_booking.subscription_id IS NOT NULL THEN PERFORM public._sub_rpc(true); END IF;
      UPDATE bookings SET return_method = 'store', return_address = NULL, return_lat = NULL, return_lng = NULL,
        modification_history = (CASE WHEN jsonb_typeof(modification_history) = 'array' THEN modification_history ELSE '[]'::jsonb END)
          || jsonb_build_object('at', now(), 'type', 'sos_return_leg_moved', 'source', 'sos', 'incident_id', p_incident_id,
               'to_booking', v_new_booking_id, 'new_moto_id', p_replacement_moto_id, 'return_delivery_moved', true,
               'return_fee_moved', 0, 'return_fee_kept', v_fee_kept, 'from_return_method', v_bk.return_method,
               'from_return_address', v_bk.return_address)
      WHERE id = v_booking.id;
      IF v_booking.subscription_id IS NOT NULL THEN PERFORM public._sub_rpc(false); END IF;
      v_moved := true;
    EXCEPTION WHEN OTHERS THEN
      PERFORM public._sub_rpc(false);
      BEGIN
        INSERT INTO debug_log(source, action, status, error_message, request_data)
        VALUES ('sos_swap_bookings', 'return_leg_clear_failed', 'error', SQLERRM,
                jsonb_build_object('original_booking_id', v_booking.id, 'replacement_booking_id', v_new_booking_id));
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END;
    BEGIN   -- zpráva zákazníkovi do aplikace: odvoz platí dál, nic se nedoplácí
      INSERT INTO admin_messages (user_id, title, message, type)
      VALUES (v_incident.user_id, 'Odvoz motorky platí dál',
        'Sjednaný odvoz motorky z adresy ' || COALESCE(v_bk.return_address, '') || ' platí i pro náhradní motorku'
        || COALESCE(' ' || NULLIF(btrim(p_replacement_model), ''), '') || '. Poplatek za odvoz už máte zaplacený, nic se nedoplácí.', 'info');
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;

  -- Step 3: Update incident
  UPDATE sos_incidents SET
    original_booking_id = v_booking.id,
    replacement_booking_id = v_new_booking_id,
    original_moto_id = v_booking.moto_id,
    replacement_moto_id = p_replacement_moto_id
  WHERE id = p_incident_id;

  -- Step 4: Original moto to maintenance
  UPDATE motorcycles SET status = 'maintenance'::moto_status
  WHERE id = v_booking.moto_id;

  RETURN jsonb_build_object(
    'success', true,
    'original_booking_id', v_booking.id,
    'replacement_booking_id', v_new_booking_id,
    'remaining_days', v_remaining_days,
    'total_price', v_total_price,
    'original_end_date', v_original_end,
    'debug', v_debug
  ) || CASE WHEN v_rd THEN jsonb_build_object('return_delivery_moved', true, 'return_leg_cleared', v_moved) ELSE '{}'::jsonb END;   -- ODVOZ
END;
$function$;

CREATE OR REPLACE FUNCTION public.trg_send_booking_modified_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_key text;
  v_profile profiles%ROWTYPE;
  v_moto_old text;
  v_moto_new text;
  v_already_sent boolean;
  v_changed boolean;
  v_payload jsonb;
  v_price_diff numeric;
  v_app_msg text;
  v_last jsonb; v_ret_moved boolean := false; v_fee_moved numeric := 0; v_moto_b text;   -- ODVOZ (2026-12-17)
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_status_change','info',
            jsonb_build_object('booking_id',NEW.id,'old_status',OLD.status,'new_status',NEW.status));
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('reserved','active') THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_status_not_eligible','info',
            jsonb_build_object('booking_id',NEW.id,'status',NEW.status));
    RETURN NEW;
  END IF;

  v_changed :=
       NEW.moto_id        IS DISTINCT FROM OLD.moto_id
    OR NEW.start_date     IS DISTINCT FROM OLD.start_date
    OR NEW.end_date       IS DISTINCT FROM OLD.end_date
    OR NEW.total_price    IS DISTINCT FROM OLD.total_price
    OR NEW.pickup_method  IS DISTINCT FROM OLD.pickup_method
    OR NEW.pickup_address IS DISTINCT FROM OLD.pickup_address
    OR NEW.pickup_time    IS DISTINCT FROM OLD.pickup_time
    OR NEW.return_method  IS DISTINCT FROM OLD.return_method
    OR NEW.return_address IS DISTINCT FROM OLD.return_address
    OR NEW.return_time    IS DISTINCT FROM OLD.return_time;

  IF NOT v_changed THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_no_field_change','info',
            jsonb_build_object(
              'booking_id',NEW.id,
              'old',jsonb_build_object('moto',OLD.moto_id,'start',OLD.start_date,'end',OLD.end_date,'total',OLD.total_price,'pickup_method',OLD.pickup_method,'pickup_time',OLD.pickup_time,'return_method',OLD.return_method,'return_time',OLD.return_time),
              'new',jsonb_build_object('moto',NEW.moto_id,'start',NEW.start_date,'end',NEW.end_date,'total',NEW.total_price,'pickup_method',NEW.pickup_method,'pickup_time',NEW.pickup_time,'return_method',NEW.return_method,'return_time',NEW.return_time)
            ));
    RETURN NEW;
  END IF;

  SELECT model INTO v_moto_old FROM motorcycles WHERE id = OLD.moto_id;
  SELECT model INTO v_moto_new FROM motorcycles WHERE id = NEW.moto_id;

  SELECT * INTO v_profile FROM profiles WHERE id = NEW.user_id;

  -- ODVOZ (2026-12-17): výměna motorky rozdělením přesunula sjednaný odvoz na navazující rezervaci (záznam
  -- 'moto_swap_shorten' s return_delivery_moved z téhož zápisu). Přesunutý poplatek NENÍ vratka → do rozdílu ceny
  -- se nepočítá; mail i zpráva řeknou, že odvoz platí dál u nové motorky.
  BEGIN
    IF NEW.modification_history IS DISTINCT FROM OLD.modification_history AND jsonb_typeof(NEW.modification_history) = 'array' THEN
      v_last := NEW.modification_history -> -1;
      IF v_last->>'type' = 'moto_swap_shorten' AND v_last->>'return_delivery_moved' = 'true' THEN
        v_ret_moved := true;
        v_fee_moved := GREATEST(COALESCE((v_last->>'return_fee_moved')::numeric, 0), 0);
        SELECT model INTO v_moto_b FROM motorcycles WHERE id = (v_last->>'new_moto_id')::uuid;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ret_moved := false; v_fee_moved := 0;
  END;

  v_payload := jsonb_build_object(
    'booking_id', NEW.id,
    'customer_email', COALESCE(v_profile.email,''),
    'customer_name', COALESCE(v_profile.full_name,''),
    'source', COALESCE(NEW.booking_source,'app'),
    'motorcycle', COALESCE(v_moto_new,''),
    'start_date', NEW.start_date,
    'end_date', NEW.end_date,
    'total_price', NEW.total_price,
    'price_difference', COALESCE(NEW.total_price,0) - COALESCE(OLD.total_price,0) + v_fee_moved,   -- ODVOZ
    'pickup_method', COALESCE(NEW.pickup_method,''),
    'pickup_address', COALESCE(NEW.pickup_address,''),
    'pickup_time', COALESCE(NEW.pickup_time::text,''),
    'return_method', COALESCE(NEW.return_method,''),
    'return_address', COALESCE(NEW.return_address,''),
    'return_time', COALESCE(NEW.return_time::text,''),
    'original_motorcycle', COALESCE(v_moto_old,''),
    'original_start_date', OLD.start_date,
    'original_end_date', OLD.end_date,
    'original_total_price', OLD.total_price,
    'original_pickup_method', COALESCE(OLD.pickup_method,''),
    'original_pickup_address', COALESCE(OLD.pickup_address,''),
    'original_pickup_time', COALESCE(OLD.pickup_time::text,''),
    'original_return_method', COALESCE(OLD.return_method,''),
    'original_return_address', COALESCE(OLD.return_address,''),
    'original_return_time', COALESCE(OLD.return_time::text,'')
  );
  IF v_ret_moved THEN   -- ODVOZ: jen u výměny s přesunutým odvozem (jinak payload beze změny)
    v_payload := v_payload || jsonb_build_object('return_moved', true,
      'return_moved_address', COALESCE(OLD.return_address, ''), 'return_moved_motorcycle', COALESCE(v_moto_b, ''),
      'return_moved_fee', v_fee_moved);
  END IF;

  -- NOVÉ (2026-07-27): úprava s nezaplaceným doplatkem → mail ODLOŽIT.
  -- Payload se uschová a odešle ho confirm_booking_surcharge po potvrzení platby
  -- (zákazník mezitím dostane výzvu k platbě ze šablony booking_qr_payment přes
  -- edge fn qr-payment v režimu surcharge). Interní UPDATE nemění žádné sledované
  -- pole → rekurze se zastaví na skipped_no_field_change.
  IF COALESCE(NEW.mod_surcharge_due, 0) > 0 THEN
    BEGIN
      UPDATE bookings SET mod_email_payload = v_payload WHERE id = NEW.id;
      INSERT INTO debug_log(source, action, status, request_data)
      VALUES ('trg_booking_modified_email','deferred_surcharge_pending','info',
              jsonb_build_object('booking_id',NEW.id,'surcharge_due',NEW.mod_surcharge_due));
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('trg_booking_modified_email','deferred_payload_store_failed','error',SQLERRM,
              jsonb_build_object('booking_id',NEW.id));
    END;
    RETURN NEW;
  END IF;

  -- 2026-10-16 (D1, 20261112a04): deduplikace JEN u zápisu, který NEMĚNÍ cenu
  -- (druhý zápis téže úpravy — web: RPC + přímý zápis času). Zápis se změnou ceny
  -- mail + rozdílový doklad (DP / dobropis) dostane vždy: dřív druhá změna ceny do
  -- 5 min (web zapíše termín, webhook pak cenu; dvě placené úpravy po sobě;
  -- dorovnání na 15 Kč zapsané zvlášť) doklad vůbec neměla.
  IF NEW.total_price IS NOT DISTINCT FROM OLD.total_price THEN
    SELECT EXISTS(
      SELECT 1 FROM message_log
       WHERE booking_id = NEW.id AND template_slug LIKE 'booking_modified%'
         AND status = 'sent' AND created_at > now() - interval '5 minutes' LIMIT 1
    ) INTO v_already_sent;
    -- 2026-10-01: message_log zapíše až edge funkce (asynchronně po commitu), takže
    -- druhý UPDATE téže úpravy hned po prvním (web: RPC + přímý zápis času) ho
    -- ještě neviděl → zákazník dostal 2 maily. Synchronní stopa = vlastní řádek
    -- 'http_post_queued' v debug_log (commitnutý s prvním UPDATE).
    IF NOT v_already_sent THEN
      SELECT EXISTS(
        SELECT 1 FROM debug_log
         WHERE created_at > now() - interval '60 seconds'
           AND source = 'trg_booking_modified_email' AND action = 'http_post_queued'
           AND request_data->>'booking_id' = NEW.id::text LIMIT 1
      ) INTO v_already_sent;
    END IF;
    IF v_already_sent THEN
      INSERT INTO debug_log(source, action, status, request_data)
      VALUES ('trg_booking_modified_email','skipped_dedup_5min','info',
              jsonb_build_object('booking_id',NEW.id));
      RETURN NEW;
    END IF;
  -- Výjimka: customer_remove_gear_item zapíše před svým UPDATE stopu 'http_post_queued'
  -- s via = 'gear_remove' a mail (s řádkem kusů) + zprávu do appky pošle sám → trigger
  -- ji musí respektovat i při změně ceny, jinak 2 maily a 2 zprávy.
  ELSIF EXISTS(
    SELECT 1 FROM debug_log
     WHERE created_at > now() - interval '60 seconds'
       AND source = 'trg_booking_modified_email' AND action = 'http_post_queued'
       AND request_data->>'booking_id' = NEW.id::text
       AND request_data->>'via' = 'gear_remove' LIMIT 1
  ) THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_gear_remove_marker','info',
            jsonb_build_object('booking_id',NEW.id));
    RETURN NEW;
  END IF;

  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  IF v_url IS NULL OR v_url = '' OR v_key IS NULL OR v_key = '' THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','app_settings_missing','error','supabase_url or service_role_key empty',
            jsonb_build_object('booking_id',NEW.id,'has_url',v_url IS NOT NULL,'has_key',v_key IS NOT NULL));
    RETURN NEW;
  END IF;

  IF v_profile.id IS NULL OR v_profile.email IS NULL OR v_profile.email = '' THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_no_email','info',
            jsonb_build_object('booking_id',NEW.id,'user_id',NEW.user_id));
    RETURN NEW;
  END IF;

  -- KROK 1: hardcoded mail — isolated tak, aby selhání KROKU 2 NEROLLBACKLO http_post
  BEGIN
    PERFORM net.http_post(
      url     := v_url || '/functions/v1/send-booking-email',
      headers := jsonb_build_object('Content-Type','application/json',
                                     'Authorization','Bearer '||v_key),
      body    := v_payload || jsonb_build_object('type','booking_modified')
    );
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','http_post_queued','info',
            jsonb_build_object('booking_id',NEW.id,'recipient',v_profile.email));
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','http_post_failed','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  END;

  -- KROK 2: dispatch custom šablon — isolated v vlastním BEGIN/EXCEPTION
  BEGIN
    PERFORM dispatch_email_event('booking_updated', v_payload);
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','dispatch_event_failed','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  END;

  -- KROK 3 (2026-06-11): in-app zpráva → appka Zprávy + FCM push
  BEGIN
    v_price_diff := COALESCE(NEW.total_price,0) - COALESCE(OLD.total_price,0) + v_fee_moved;   -- ODVOZ
    v_app_msg := 'Vaše rezervace č. ' || UPPER(RIGHT(NEW.id::text, 8)) || ' byla upravena.'
      || CASE WHEN NEW.start_date::date <> OLD.start_date::date OR NEW.end_date::date <> OLD.end_date::date
           THEN ' Nový termín: ' || TO_CHAR(NEW.start_date,'DD.MM.YYYY') || ' – ' || TO_CHAR(NEW.end_date,'DD.MM.YYYY') || '.'
           ELSE '' END
      || CASE WHEN NEW.moto_id IS DISTINCT FROM OLD.moto_id
           THEN ' Nová motorka: ' || COALESCE(v_moto_new,'') || '.'
           ELSE '' END
      || CASE WHEN v_price_diff > 0
           THEN ' Doplatek ' || ROUND(v_price_diff)::text || ' Kč — doklad o platbě najdete v aplikaci v Profilu → Faktury a vyúčtování.'
           WHEN v_price_diff < 0
           THEN ' Vracíme ' || ROUND(ABS(v_price_diff))::text || ' Kč zpět na kartu — dobropis najdete v aplikaci v Profilu → Faktury a vyúčtování.'
           ELSE '' END
      || CASE WHEN v_ret_moved                                                                 -- ODVOZ
           THEN ' Sjednaný odvoz motorky z vaší adresy platí dál — vztahuje se teď na navazující rezervaci s novou motorkou'
                || COALESCE(' ' || NULLIF(v_moto_b, ''), '') || '. Tuto motorku vracíte na pobočce.'
           ELSE '' END
      || ' Upravenou rezervaci najdete v záložce Rezervace, aktualizovanou smlouvu v Profilu → Dokumenty a smlouvy. Kopii jsme poslali i e-mailem.';
    INSERT INTO admin_messages (user_id, title, message, type)
    VALUES (NEW.user_id, 'Rezervace upravena', v_app_msg, 'info');
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','app_message_failed','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  END;

  RETURN NEW;

EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','trigger_outer_exception','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END;
$function$;
