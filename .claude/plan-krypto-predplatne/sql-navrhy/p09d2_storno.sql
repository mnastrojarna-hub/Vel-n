-- =============================================================================
-- PŘEDPLATNÉ p09d2: storno (P2 §4, P11b 4.2, P9b)
-- =============================================================================

-- Těla existujících funkcí = kopie z živé DB (pg_get_functiondef 2026-12-14, shodné se snapshotem);
-- změny jen v blocích označených „PŘEDPLATNÉ“.

CREATE OR REPLACE FUNCTION public.cancel_booking_tracked(p_booking_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_booking      bookings%ROWTYPE;
  v_profile      profiles%ROWTYPE;
  v_moto_model   text;
  v_uid          uuid;
  v_refund_pct   integer;
  v_refund_amt   numeric;
  v_url          text;
  v_key          text;
  v_staff        boolean;  -- 2026-10-11
  v_sys          boolean := COALESCE(current_setting('motogo.sub_system_cancel', true), '') <> '';  -- PŘEDPLATNÉ
  v_pause        boolean := false;                                                                 -- PŘEDPLATNÉ
  v_free         boolean := false;                                                                 -- PŘEDPLATNÉ (P13 A1)
BEGIN
  v_uid := auth.uid();
  v_staff := public._rpc_caller_is_staff();  -- 2026-10-11

  -- 2026-10-11: bez přihlášení (a mimo server) vůbec nehledat
  IF v_uid IS NULL AND NOT v_staff THEN
    RETURN jsonb_build_object('error', 'Nemáte oprávnění');
  END IF;

  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Rezervace nenalezena');
  END IF;

  -- 2026-10-11: NULL-bezpečně — vlastník, admin nebo server
  IF NOT v_staff AND v_booking.user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('error', 'Nemáte oprávnění');
  END IF;

  IF v_booking.status = 'cancelled' THEN
    RETURN jsonb_build_object('error', 'Rezervace je již stornována');
  END IF;

  -- 2026-10-23e: zákazník stornuje jen nezačatou rezervaci (čeká na platbu / nadcházející);
  -- probíhající ani dokončenou ne (dřív to RPC pustilo → zrušené kódy za jízdy). Obsluha beze změny.
  IF NOT v_staff AND v_booking.status NOT IN ('pending', 'reserved') THEN
    RETURN jsonb_build_object('error', 'wrong_status');
  END IF;
  -- PŘEDPLATNÉ (P9b): po předvyplnění protokolu obsluhou zákazník nestornuje
  IF NOT v_staff AND NOT v_sys AND v_booking.handover_prefilled_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'wrong_status');
  END IF;

  -- 2026-10-23e: pásmo od teď do začátku v čase vyzvednutí (Praha) — VOP čl. 3c
  -- „7 dní před sjednaným termínem převzetí"; hranice ≥168 h / ≥48 h beze změny.
  v_refund_pct := public._refund_tier_pct(v_booking.start_date, LEAST(v_booking.refund_pickup_time, v_booking.pickup_time));
  -- 2026-08-22c: STROP PO POSUNU TERMÍNU — posunutá rezervace už nikdy nemá
  -- 100% vratku (posun ≥168 h před PŮVODNÍM startem → max 50 %, pozdější → 0 %).
  v_refund_pct := LEAST(v_refund_pct, public._storno_cap_after_move(
    v_booking.modification_history, v_booking.original_start_date::date, v_booking.start_date::date));
  v_refund_amt := ROUND(COALESCE(v_booking.total_price, 0) * v_refund_pct / 100);
  -- PŘEDPLATNÉ: systémové zrušení (předplatné skončilo / kolize / neobnovení) = plná vratka, bez pauzy (P11b 4.2);
  -- zákaznické zrušení výpůjčky z předplatného méně než late_cancel_hours před začátkem se počítá do pauzy (P1 R3)
  IF v_sys THEN
    v_refund_pct := 100; v_refund_amt := COALESCE(v_booking.total_price, 0);
  ELSIF v_booking.subscription_id IS NOT NULL AND v_uid IS NOT DISTINCT FROM v_booking.user_id THEN
    v_pause := (v_booking.start_date AT TIME ZONE 'Europe/Prague')::date + COALESCE(v_booking.pickup_time, time '09:00')
               < (now() AT TIME ZONE 'Europe/Prague') + make_interval(hours => COALESCE((public._sub_cfg()->>'late_cancel_hours')::int, 48));
  END IF;
  -- PŘEDPLATNÉ (P13 A1, C1): předplatitel stornuje neaktivní rezervaci motorky vždy se 100 % (pásma se nepoužijí)
  IF NOT v_sys AND public._sub_free_cancel(v_booking) THEN
    v_free := true; v_refund_pct := 100; v_refund_amt := ROUND(COALESCE(v_booking.total_price, 0));
  END IF;
  IF v_booking.subscription_id IS NOT NULL THEN PERFORM public._sub_rpc(true); END IF;

  UPDATE bookings SET
    status               = 'cancelled',
    cancelled_at         = now(),
    cancelled_by         = v_uid,
    cancelled_by_source  = CASE WHEN v_sys THEN 'system' WHEN v_uid = v_booking.user_id THEN 'customer' ELSE 'admin' END,  -- PŘEDPLATNÉ
    cancellation_reason  = COALESCE(p_reason, 'Stornováno zákazníkem'),
    subscription_pause_counts = subscription_pause_counts OR v_pause                                                     -- PŘEDPLATNÉ
  WHERE id = p_booking_id;
  IF v_booking.subscription_id IS NOT NULL THEN PERFORM public._sub_rpc(false); END IF;                                  -- PŘEDPLATNÉ

  INSERT INTO booking_cancellations (booking_id, cancelled_by, reason, refund_amount, refund_percent)
  VALUES (p_booking_id, v_uid, p_reason, v_refund_amt, v_refund_pct);
  IF v_free THEN   -- PŘEDPLATNÉ (P13 C1): audit „storno zdarma“
    BEGIN
      PERFORM public._sub_event(COALESCE(v_booking.subscription_id, (SELECT id FROM subscriptions
          WHERE user_id = v_booking.user_id AND status = 'active' LIMIT 1)), 'free_cancel',
        jsonb_build_object('free_cancel', true, 'refund_percent', v_refund_pct, 'refund_amount', v_refund_amt,
          'by', CASE WHEN v_uid = v_booking.user_id THEN 'customer' ELSE 'admin' END), 'free_cancel:' || p_booking_id, false, p_booking_id);
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;

  -- Pošle send-cancellation-email — ta sama zařídí Stripe refund + dobropis + mail
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';

  IF v_url IS NULL OR v_url = '' OR v_key IS NULL OR v_key = '' THEN
    RAISE WARNING 'cancel_booking_tracked: app_settings missing — refund/mail skipped';
  ELSE
    SELECT * INTO v_profile FROM profiles WHERE id = v_booking.user_id;
    SELECT model INTO v_moto_model FROM motorcycles WHERE id = v_booking.moto_id;

    IF v_profile.email IS NOT NULL AND v_profile.email <> '' THEN
      BEGIN
        PERFORM net.http_post(
          url     := v_url || '/functions/v1/send-cancellation-email',
          headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
          body    := jsonb_build_object(
            'booking_id',           v_booking.id,
            'customer_email',       v_profile.email,
            'customer_name',        COALESCE(v_profile.full_name, ''),
            'motorcycle',           COALESCE(v_moto_model, ''),
            'start_date',           v_booking.start_date,
            'end_date',             v_booking.end_date,
            'cancellation_reason',  COALESCE(p_reason, 'Stornováno zákazníkem'),
            'cancelled_by_source',  CASE WHEN v_sys THEN 'system' WHEN v_uid = v_booking.user_id THEN 'customer' ELSE 'admin' END,  -- PŘEDPLATNÉ
            'refund_amount',        v_refund_amt,
            'refund_percent',       v_refund_pct,
            'source',               COALESCE(v_booking.booking_source, 'app')
          )
        );
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'cancel_booking_tracked: mail call failed for %: %', v_booking.id, SQLERRM;
      END;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'refund_percent', v_refund_pct, 'refund_amount', v_refund_amt)
         || CASE WHEN v_free THEN jsonb_build_object('free_cancel', true) ELSE '{}'::jsonb END;   -- PŘEDPLATNÉ
END;
$function$
;

