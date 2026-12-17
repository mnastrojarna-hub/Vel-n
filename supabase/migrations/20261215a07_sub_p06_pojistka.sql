-- =============================================================================
-- PŘEDPLATNÉ p06: podlaha dopravy z kontextu rezervace (P10 §1.2) + pojistka bookings (P2 §3, P10 §1.3,
-- P11a 1.4, 2.11, P9b §2). Bez předplatného / s vypnutými přepínači = dnešní chování.
-- =============================================================================

-- Kontext dopravy: VŽDY zapíše všechny čtyři hodnoty (i výchozí), aby se nepřenesl z jiné rezervace v transakci.
CREATE OR REPLACE FUNCTION public._delivery_ctx_set(p_rate numeric, p_base numeric, p_origin_branch uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lat double precision; v_lng double precision;
BEGIN
  IF p_origin_branch IS NOT NULL THEN
    SELECT gps_lat, gps_lng INTO v_lat, v_lng FROM branches WHERE id = p_origin_branch;
  END IF;
  PERFORM set_config('motogo.dlv_rate', COALESCE(p_rate::text, ''), true);
  PERFORM set_config('motogo.dlv_base', COALESCE(p_base::text, ''), true);
  PERFORM set_config('motogo.dlv_olat', CASE WHEN v_lng IS NOT NULL THEN COALESCE(v_lat::text, '') ELSE '' END, true);
  PERFORM set_config('motogo.dlv_olng', CASE WHEN v_lat IS NOT NULL THEN COALESCE(v_lng::text, '') ELSE '' END, true);
END $$;

CREATE OR REPLACE FUNCTION public._delivery_ctx_for_booking(p_booking_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  SELECT delivery_km_rate, delivery_base_fee, delivery_origin_branch_id INTO r FROM bookings WHERE id = p_booking_id;
  PERFORM public._delivery_ctx_set(r.delivery_km_rate, r.delivery_base_fee, r.delivery_origin_branch_id);
END $$;

-- Stejná signatura a bez kontextu přesně stejný výsledek jako dosavadní IMMUTABLE verze (zkouška na 1 000 bodech
-- v test_predplatne.sql). Nikde v indexu ani generovaném sloupci (ověřeno pg_depend = 0).
CREATE OR REPLACE FUNCTION public._delivery_fee_floor(p_lat double precision, p_lng double precision, p_tolerance_km numeric DEFAULT 2)
 RETURNS numeric LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN p_lat IS NULL OR p_lng IS NULL THEN c.base
    ELSE (SELECT CASE WHEN d > 2000 THEN c.base
                      ELSE ROUND(c.base + c.rate * GREATEST(0, d - COALESCE(p_tolerance_km, 0))) END
          FROM (SELECT (2 * 6371 * asin(LEAST(1::double precision, sqrt(
                   power(sin(radians(p_lat - c.olat) / 2), 2)
                 + cos(radians(c.olat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - c.olng) / 2), 2)))))::numeric AS d) s)
  END
  FROM (SELECT COALESCE(NULLIF(current_setting('motogo.dlv_rate', true), '')::numeric, 40) AS rate,
               COALESCE(NULLIF(current_setting('motogo.dlv_base', true), '')::numeric, 1000) AS base,
               COALESCE(NULLIF(current_setting('motogo.dlv_olat', true), '')::double precision, 49.3464) AS olat,
               COALESCE(NULLIF(current_setting('motogo.dlv_olng', true), '')::double precision, 15.2119) AS olng) c
$function$;

-- Trigger: kontext z NEW (abecedně před trg_guard_booking_delivery; řádek nemění). I na INSERT: nový řádek
-- sloupce kontextu mít nesmí (pojistka) → výchozí hodnoty, takže se kontext nepřenese z dřívější úpravy v téže transakci.
CREATE OR REPLACE FUNCTION public._trg_delivery_ctx()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._delivery_ctx_set(NEW.delivery_km_rate, NEW.delivery_base_fee, NEW.delivery_origin_branch_id);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_aa_delivery_ctx ON public.bookings;
CREATE TRIGGER trg_aa_delivery_ctx BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public._trg_delivery_ctx();

-- R1-22: po zápisu řádku se kontext vynuluje — další rezervace / výpočet v téže transakci (jiná rezervace, RPC bez
-- vlastního kontextu) nezdědí sazbu předchozí. Všechna čtení podlahy v jádru změn i v pojistce dopravy proběhnou
-- PŘED zápisem řádku (BEFORE triggery); obaly si kontext nastavují samy těsně před výpočtem.
CREATE OR REPLACE FUNCTION public._trg_delivery_ctx_reset()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(current_setting('motogo.dlv_rate', true), '') <> '' OR COALESCE(current_setting('motogo.dlv_base', true), '') <> ''
     OR COALESCE(current_setting('motogo.dlv_olat', true), '') <> '' THEN
    PERFORM public._delivery_ctx_set(NULL, NULL, NULL);
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_zzzz_delivery_ctx_reset ON public.bookings;
CREATE TRIGGER trg_zzzz_delivery_ctx_reset AFTER INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public._trg_delivery_ctx_reset();

-- Role zapisovatele podle JWT (jako _guard_booking_delivery); NULL = bez JWT (cron, SQL editor, migrace)
CREATE OR REPLACE FUNCTION public._sub_jwt_role()
RETURNS text LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''),
                  NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role');
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $$;

-- Pojistka předplatného (BEFORE INSERT OR UPDATE; po trg_zz_gear_booking_guard, před trg_zzz_gear_lines_days)
CREATE OR REPLACE FUNCTION public._subscription_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role text := public._sub_jwt_role(); v_admin boolean; v_sub boolean; v_btype text;
  v_pz date; v_nz date; v_os date; v_oe date; v_ns date; v_ne date;
BEGIN
  IF current_setting('motogo.subscription_rpc', true) = '1' THEN RETURN NEW; END IF;
  v_admin := public.is_admin();

  -- (P9b §2, P11a 2.11) zákazník přidává přistavení k motorce ze samoobslužné pobočky bez nároku — jen při zapnuté části B
  IF v_role IN ('authenticated', 'anon') AND NOT v_admin AND public._sub_sd_enabled() AND NEW.booking_kind = 'moto'
     AND NOT COALESCE((SELECT enabled FROM feature_flags WHERE key = 'self_service_delivery'), false)
     AND (public._sub_side_delivery(NEW.pickup_method, NEW.pickup_address) OR public._sub_side_delivery(NEW.return_method, NEW.return_address))
     AND (TG_OP = 'INSERT' OR NOT (public._sub_side_delivery(OLD.pickup_method, OLD.pickup_address)
                                   OR public._sub_side_delivery(OLD.return_method, OLD.return_address))
          OR NEW.moto_id IS DISTINCT FROM OLD.moto_id) THEN
    SELECT br.type INTO v_btype FROM motorcycles m JOIN branches br ON br.id = m.branch_id WHERE m.id = NEW.moto_id;
    IF v_btype = 'samoobslužná' AND COALESCE((public._sub_live(NEW.user_id)).status, '') <> 'active' THEN
      RAISE EXCEPTION 'self_service_no_delivery' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_role IS NULL THEN RETURN NEW; END IF;            -- server bez JWT (cron / SQL editor)

  -- (P2 §3 bod 2) sloupce předplatného a podmínek dopravy zapisuje jen server s příznakem — pro všechny role
  IF TG_OP = 'INSERT' THEN
    IF NEW.subscription_id IS NOT NULL OR NEW.subscription_list_price IS NOT NULL OR COALESCE(NEW.subscription_pause_counts, false)
       OR NEW.subscription_conflict IS NOT NULL OR COALESCE(NEW.subscription_extra_days, 0) <> 0 OR COALESCE(NEW.subscription_extra_paid, 0) <> 0
       OR COALESCE(NEW.subscription_extra_waived, 0) <> 0
       OR NEW.delivery_km_rate IS NOT NULL OR NEW.delivery_base_fee IS NOT NULL OR NEW.delivery_origin_branch_id IS NOT NULL THEN
      RAISE EXCEPTION 'subscription_forbidden' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.subscription_id, NEW.subscription_list_price, NEW.subscription_pause_counts, NEW.subscription_conflict,
      NEW.subscription_extra_days, NEW.subscription_extra_paid, NEW.subscription_extra_waived, NEW.delivery_km_rate, NEW.delivery_base_fee,
      NEW.delivery_origin_branch_id)
     IS DISTINCT FROM
     (OLD.subscription_id, OLD.subscription_list_price, OLD.subscription_pause_counts, OLD.subscription_conflict,
      OLD.subscription_extra_days, OLD.subscription_extra_paid, OLD.subscription_extra_waived, OLD.delivery_km_rate, OLD.delivery_base_fee,
      OLD.delivery_origin_branch_id) THEN
    RAISE EXCEPTION 'subscription_forbidden' USING ERRCODE = 'P0001';
  END IF;
  v_sub := OLD.subscription_id IS NOT NULL;
  IF NOT v_sub THEN RETURN NEW; END IF;

  -- (P11a 1.4) vazby řetězu jízdy jen přes RPC
  IF (NEW.continues_booking_id, NEW.extends_booking_id, NEW.replacement_for_booking_id)
     IS DISTINCT FROM (OLD.continues_booking_id, OLD.extends_booking_id, OLD.replacement_for_booking_id) AND NOT v_admin THEN
    RAISE EXCEPTION 'subscription_forbidden' USING ERRCODE = 'P0001';
  END IF;

  -- (P2 §3 bod 3) termín, motorka a ceny výpůjčky z předplatného jen přes RPC (dny v Praze)
  v_os := (OLD.start_date AT TIME ZONE 'Europe/Prague')::date; v_oe := (OLD.end_date AT TIME ZONE 'Europe/Prague')::date;
  v_ns := (NEW.start_date AT TIME ZONE 'Europe/Prague')::date; v_ne := (NEW.end_date AT TIME ZONE 'Europe/Prague')::date;
  IF (v_ns, v_ne, NEW.moto_id, NEW.trailer_moto_id, NEW.total_price, NEW.extras_price, NEW.delivery_fee, NEW.discount_amount,
      NEW.loyalty_discount_amount, NEW.late_pickup_discount_amount)
     IS NOT DISTINCT FROM
     (v_os, v_oe, OLD.moto_id, OLD.trailer_moto_id, OLD.total_price, OLD.extras_price, OLD.delivery_fee, OLD.discount_amount,
      OLD.loyalty_discount_amount, OLD.late_pickup_discount_amount) THEN
    RETURN NEW;
  END IF;
  IF v_admin THEN
    PERFORM public._sub_event(OLD.subscription_id, 'admin_change', jsonb_build_object(
      'old', jsonb_build_object('start', v_os, 'end', v_oe, 'moto_id', OLD.moto_id, 'total', OLD.total_price, 'delivery_fee', OLD.delivery_fee),
      'new', jsonb_build_object('start', v_ns, 'end', v_ne, 'moto_id', NEW.moto_id, 'total', NEW.total_price, 'delivery_fee', NEW.delivery_fee)),
      NULL, false, OLD.id);
    RETURN NEW;
  END IF;
  -- výjimka „jen doprava“ (P10 §1.3): poplatek dopravy hlídá trg_guard_booking_delivery s kontextem
  IF (v_ns, v_ne, NEW.moto_id, NEW.trailer_moto_id, NEW.extras_price, NEW.discount_amount, NEW.loyalty_discount_amount,
      NEW.late_pickup_discount_amount)
     IS NOT DISTINCT FROM
     (v_os, v_oe, OLD.moto_id, OLD.trailer_moto_id, OLD.extras_price, OLD.discount_amount, OLD.loyalty_discount_amount,
      OLD.late_pickup_discount_amount)
     AND COALESCE(NEW.total_price, 0) - COALESCE(OLD.total_price, 0)
         = (COALESCE(NEW.delivery_fee, 0) - COALESCE(OLD.delivery_fee, 0)) + (COALESCE(NEW.card_rounding, 0) - COALESCE(OLD.card_rounding, 0)) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'subscription_change_only_via_rpc' USING ERRCODE = 'P0001';
END $$;
DROP TRIGGER IF EXISTS trg_zzy_subscription_guard ON public.bookings;
CREATE TRIGGER trg_zzy_subscription_guard BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public._subscription_guard();

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_delivery_ctx_set(numeric, numeric, uuid)','_delivery_ctx_for_booking(uuid)',
                           '_trg_delivery_ctx()','_trg_delivery_ctx_reset()','_sub_jwt_role()','_subscription_guard()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
