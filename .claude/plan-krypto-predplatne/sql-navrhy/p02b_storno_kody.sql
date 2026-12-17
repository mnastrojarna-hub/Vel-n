-- =============================================================================
-- PŘEDPLATNÉ p02b: storno zdarma pro předplatitele (P13 A1, B2, C1) a zadržení kódů dveří u výpůjčky
-- podmíněné zaplacením dalšího období (P13 C6). Potřebuje p01, p02. Nic nevyhazuje výjimku ven.
-- =============================================================================

-- JEDINÝ zdroj pravidla „100 % zpět“ (P13 C1). Platí jen pro NEAKTIVNÍ rezervaci motorky (čeká / nadcházející,
-- nepřevzatá): (a) výpůjčka z předplatného vždy, (b) běžná rezervace zákazníka, který má v tu chvíli předplatné
-- ve stavu 'active'. Neplatí pro výpůjčku jen výbavy (booking_kind = 'gear'), e-shop ani poukazy.
CREATE OR REPLACE FUNCTION public._sub_free_cancel(p_booking public.bookings)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_booking.id IS NULL OR p_booking.booking_kind IS DISTINCT FROM 'moto' THEN RETURN false; END IF;
  IF p_booking.status::text NOT IN ('pending','reserved') OR p_booking.picked_up_at IS NOT NULL THEN RETURN false; END IF;
  IF p_booking.subscription_id IS NOT NULL THEN RETURN true; END IF;
  RETURN p_booking.user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = p_booking.user_id AND s.status = 'active');
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END $$;

-- Náhled storna / zkrácení pro web, appku i Velín (P13 B2): procento, důvod a částka při stornu celé rezervace.
-- Vlastník, obsluha nebo server. Pásma = stejný výpočet jako cancel_booking_tracked.
CREATE OR REPLACE FUNCTION public.get_booking_cancel_terms(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE b bookings; v_uid uuid := auth.uid(); v_staff boolean := public._rpc_caller_is_staff(); v_free boolean; v_pct int;
BEGIN
  IF v_uid IS NULL AND NOT v_staff THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR (NOT v_staff AND b.user_id IS DISTINCT FROM v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  v_free := public._sub_free_cancel(b);
  v_pct := CASE WHEN v_free THEN 100 ELSE LEAST(
             public._refund_tier_pct(b.start_date, LEAST(b.refund_pickup_time, b.pickup_time)),
             public._storno_cap_after_move(b.modification_history, b.original_start_date::date, b.start_date::date)) END;
  RETURN jsonb_build_object('success', true, 'refund_pct', v_pct, 'free_cancel', v_free,
    'reason', CASE WHEN v_free THEN 'subscriber' ELSE 'bands' END,
    'refund_amount', CASE WHEN b.payment_status::text IN ('paid','partial_refund','refund_pending')
                          THEN ROUND(COALESCE(b.total_price, 0) * v_pct / 100) ELSE 0 END,
    'status', b.status, 'cancellable', b.status::text IN ('pending','reserved'));
END $$;

-- Výpůjčka z předplatného, která (ještě) nesmí dostat kódy: nepřevzatá a buď předplatné neběží (dluh, konec),
-- nebo končí až za zaplaceným obdobím a další období není zaplacené (P13 C6).
CREATE OR REPLACE FUNCTION public._sub_booking_codes_hold(p_booking_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM bookings b JOIN subscriptions s ON s.id = b.subscription_id
                  WHERE b.id = p_booking_id AND b.picked_up_at IS NULL AND b.status::text IN ('pending','reserved')
                    AND (s.status <> 'active'
                         OR ((b.end_date AT TIME ZONE 'Europe/Prague')::date > s.ends_at AND s.renewal_paid_at IS NULL)))
$$;

-- Pojistka na branch_door_codes (po bráně dokladů trg_zz_door_codes_docs_gate): vydaný kód takové výpůjčky se
-- zadrží. Kiosk i appka berou jen sent_to_customer = true. Obsluha smí vědomě přebít (motogo.door_codes_admin_override).
CREATE OR REPLACE FUNCTION public._sub_codes_hold_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (COALESCE(NEW.sent_to_customer, false) AND COALESCE(NEW.is_active, false)) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.sent_to_customer IS TRUE AND OLD.is_active IS TRUE THEN RETURN NEW; END IF;
  IF current_setting('motogo.door_codes_admin_override', true) = '1' THEN RETURN NEW; END IF;
  IF public._sub_booking_codes_hold(NEW.booking_id) THEN
    NEW.sent_to_customer := false;
    NEW.sent_at := NULL;
    NEW.withheld_reason := 'Čeká na úhradu předplatného';
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;      -- chyba pojistky nesmí zastavit vydání kódů běžné rezervace
END $$;
DROP TRIGGER IF EXISTS trg_zzz_sub_codes_hold ON public.branch_door_codes;
CREATE TRIGGER trg_zzz_sub_codes_hold BEFORE INSERT OR UPDATE OF sent_to_customer, is_active ON public.branch_door_codes
  FOR EACH ROW EXECUTE FUNCTION public._sub_codes_hold_guard();

-- Srovnání kódů všech nadcházejících výpůjček předplatného se stavem plateb: co je nově podmíněné, zadrží
-- (i už vydané), co podmíněné být přestalo, uvolní živá funkce release_withheld_door_codes_for_user (pošle kódy).
CREATE OR REPLACE FUNCTION public._sub_codes_sync(p_sub uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid;
BEGIN
  SELECT user_id INTO v_user FROM subscriptions WHERE id = p_sub;
  UPDATE branch_door_codes c SET sent_to_customer = false, sent_at = NULL, withheld_reason = 'Čeká na úhradu předplatného'
   WHERE c.is_active AND c.sent_to_customer
     AND c.booking_id IN (SELECT b.id FROM bookings b WHERE b.subscription_id = p_sub AND b.status::text IN ('pending','reserved'))
     AND public._sub_booking_codes_hold(c.booking_id);
  IF v_user IS NOT NULL AND EXISTS (SELECT 1 FROM branch_door_codes c JOIN bookings b ON b.id = c.booking_id
       WHERE b.subscription_id = p_sub AND c.is_active AND NOT c.sent_to_customer
         AND c.withheld_reason = 'Čeká na úhradu předplatného' AND NOT public._sub_booking_codes_hold(b.id)) THEN
    PERFORM public.release_withheld_door_codes_for_user(v_user);
  END IF;
EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO debug_log (source, action, status, error_message, request_data)
    VALUES ('_sub_codes_sync', 'failed', 'error', SQLERRM, jsonb_build_object('subscription_id', p_sub));
  EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_free_cancel(public.bookings)','_sub_booking_codes_hold(uuid)','_sub_codes_hold_guard()',
                           '_sub_codes_sync(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  REVOKE ALL ON FUNCTION public.get_booking_cancel_terms(uuid) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.get_booking_cancel_terms(uuid) TO authenticated, service_role;
END $$;
