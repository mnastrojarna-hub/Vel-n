-- =============================================================================
-- PŘEDPLATNÉ p05: čerpání — sleva na dopravu (P9 §2, P10 §1.2, P11b 3.7, 4.10), výpůjčka z předplatného
-- (P2 §2, P11a 2.1–2.5, P11b 8.1), odpojení konceptu webu (P11a 2.2), „za běžnou cenu“, výbava zdarma (P11a 2.3).
-- Potřebuje p01–p03 (a p06 pro pojistku; pořadí nasazení p01…p16 v jedné dávce).
-- =============================================================================

-- Konstanty běžné dopravy — ZRCADLÍ _delivery_fee_floor bez kontextu (1000 Kč základ za stranu, 40 Kč/km).
CREATE OR REPLACE FUNCTION public._sub_dlv_std()
RETURNS numeric[] LANGUAGE sql IMMUTABLE AS $$ SELECT ARRAY[1000::numeric, 40::numeric] $$;

-- Přepočet dopravy rezervace sazbou (zapisuje JEN řádky booking_extras webu; vrací nové delivery_fee a rozdíl).
-- Strana: nová = základ + (běžná − 1000) × sazba / 40; appka má součet stran v delivery_fee.
CREATE OR REPLACE FUNCTION public._sub_delivery_reprice(p_booking_id uuid, p_rate numeric, p_base numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b bookings; v_std numeric[] := public._sub_dlv_std(); v_base numeric := COALESCE(p_base, v_std[1]);
  n int := 0; v_old_fee numeric; v_new_fee numeric; v_old_ext numeric; v_new_ext numeric;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  n := (CASE WHEN public._sub_side_delivery(b.pickup_method, b.pickup_address) THEN 1 ELSE 0 END)
     + (CASE WHEN public._sub_side_delivery(b.return_method, b.return_address) THEN 1 ELSE 0 END);
  v_old_fee := GREATEST(COALESCE(b.delivery_fee, 0), 0);
  v_new_fee := CASE WHEN v_old_fee > 0 AND n > 0
                    THEN round(n * v_base + GREATEST(0, v_old_fee - n * v_std[1]) * p_rate / v_std[2]) ELSE v_old_fee END;
  SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) INTO v_old_ext
    FROM booking_extras WHERE booking_id = p_booking_id AND public._sub_extra_delivery_side(name) IS NOT NULL;
  UPDATE booking_extras SET unit_price = round(v_base + GREATEST(0, unit_price - v_std[1]) * p_rate / v_std[2])
   WHERE booking_id = p_booking_id AND public._sub_extra_delivery_side(name) IS NOT NULL AND COALESCE(unit_price, 0) > 0;
  SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) INTO v_new_ext
    FROM booking_extras WHERE booking_id = p_booking_id AND public._sub_extra_delivery_side(name) IS NOT NULL;
  RETURN jsonb_build_object('delivery_fee', v_new_fee, 'old', v_old_fee + v_old_ext, 'new', v_new_fee + v_new_ext,
    'extras_total', (SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) FROM booking_extras WHERE booking_id = p_booking_id));
END $$;

-- Podmínky dopravy předplatitele (sazba, základ, výchozí pobočka) + sleva u nezaplacené rezervace s dopravou.
-- p_internal = volání z apply_subscription_to_booking (zámek a kontrola už proběhly). Opakované volání nic nemění.
CREATE OR REPLACE FUNCTION public.apply_subscriber_delivery(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_staff boolean := public._rpc_caller_is_staff(); b bookings; s subscriptions;
  v_dlv boolean; v_btype text; v_bid uuid; v_blat numeric; v_r jsonb; v_calc jsonb; v_cz boolean;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR (NOT v_staff AND (v_uid IS NULL OR b.user_id IS DISTINCT FROM v_uid)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF b.user_id IS NULL OR b.booking_kind <> 'moto' OR b.status NOT IN ('pending','reserved','active') THEN
    RETURN jsonb_build_object('success', true, 'applied', false, 'reason', 'not_applicable');
  END IF;
  PERFORM public._sub_lock(b.user_id);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF b.delivery_km_rate IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'applied', false, 'reason', 'already', 'delivery_km_rate', b.delivery_km_rate,
      'delivery_base_fee', b.delivery_base_fee, 'total', b.total_price);
  END IF;
  s := public._sub_live(b.user_id);
  IF s.id IS NULL OR s.status <> 'active' THEN     -- jen aktivní předplatné v okamžiku změny (P11b 3.7)
    RETURN jsonb_build_object('success', true, 'applied', false, 'reason', 'no_subscription');
  END IF;
  v_dlv := public._sub_side_delivery(b.pickup_method, b.pickup_address) OR public._sub_side_delivery(b.return_method, b.return_address);
  IF v_dlv AND NOT (b.status = 'pending' AND b.payment_status = 'unpaid') THEN   -- zaplacená doprava zpětně ne
    RETURN jsonb_build_object('success', true, 'applied', false, 'reason', 'delivery_paid');
  END IF;
  SELECT br.type, br.id, br.gps_lat INTO v_btype, v_bid, v_blat FROM motorcycles m JOIN branches br ON br.id = m.branch_id WHERE m.id = b.moto_id;
  IF v_dlv AND v_btype = 'samoobslužná' AND NOT public._sub_sd_enabled() THEN
    RETURN jsonb_build_object('success', true, 'applied', false, 'reason', 'self_service_no_delivery');
  END IF;
  v_cz := NOT COALESCE((public._sub_cfg()->>'cz_only')::boolean, true)
          OR (public._sub_in_cz(b.pickup_lat, b.pickup_lng) AND public._sub_in_cz(b.return_lat, b.return_lng));
  IF v_dlv AND NOT v_cz THEN
    RETURN jsonb_build_object('success', true, 'applied', false, 'reason', 'outside_cz');
  END IF;
  PERFORM public._sub_rpc(true);
  IF v_dlv THEN
    v_r := public._sub_delivery_reprice(b.id, s.delivery_km_rate, s.delivery_base_fee);
    -- procentní kód se přepočte na nový obsah (P11b 4.10) stejnou cestou jako úpravy (varianta B)
    v_calc := public._recalc_booking_discount(b.id, b.total_price, b.discount_amount,
                -((v_r->>'old')::numeric - (v_r->>'new')::numeric), false);
    UPDATE bookings SET delivery_fee = (v_r->>'delivery_fee')::numeric, extras_price = (v_r->>'extras_total')::numeric,
           total_price = GREATEST(0, (v_calc->>'new_total')::numeric), discount_amount = (v_calc->>'new_discount')::numeric
     WHERE id = b.id;
  END IF;
  UPDATE bookings SET delivery_km_rate = s.delivery_km_rate, delivery_base_fee = s.delivery_base_fee,
         delivery_origin_branch_id = CASE WHEN public._sub_sd_enabled() AND v_blat IS NOT NULL THEN v_bid END
   WHERE id = b.id RETURNING * INTO b;
  PERFORM public._sub_rpc(false);
  RETURN jsonb_build_object('success', true, 'applied', true, 'delivery_km_rate', b.delivery_km_rate,
    'delivery_base_fee', b.delivery_base_fee, 'delivery_old', (v_r->>'old')::numeric, 'delivery_new', (v_r->>'new')::numeric,
    'total', b.total_price);
END $$;

-- Výpůjčka z předplatného: ATOMICKY ověří, vynuluje nájem, výbavu, vozík i všechny slevy, dopravu dá do sazby
-- tarifu a při 0 Kč rovnou potvrdí (payment_method 'subscription'). Idempotentní. Zamítnutí = nic se nemění.
-- p_override (jen obsluha přes admin_create_subscription_booking, P13 C3) vědomě přebije pravidla tarifu
-- (pauza, délka, počet, platnost, pobočka) — ne řidičský průkaz ani dostupnost; přebitý kód vrací v `overridden`.
-- Nezaplacená rezervace s rozpracovanou platbou převodem / kryptem (R1-1, R2-10): čekající požadavek se zruší a VS
-- rezervace se smaže — pozdější převod se tak s rezervací nespáruje a skončí u obsluhy (Finance → Banka) k vrácení;
-- krypto po zrušení požadavku hlídá krypto modul sám. Odmítne se jen karta rozjetá v posledních minutách a
-- krypto platba, která už je vidět v síti.
CREATE OR REPLACE FUNCTION public._sub_apply_to_booking(p_booking_id uuid, p_override boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_staff boolean := public._rpc_caller_is_staff(); b bookings; s subscriptions;
  v_chk jsonb; v_today date := public._sub_today(); v_s date; v_e date; v_dlv boolean; v_btype text; v_bid uuid;
  v_blat numeric; v_r jsonb; v_min int := COALESCE((public._sub_cfg()->>'payment_in_progress_minutes')::int, 10); v_status text;
  v_over jsonb := '[]'::jsonb; v_vs text; v_nb int := 0; v_nc int := 0; v_hard jsonb; v_need int := 0;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR (NOT v_staff AND (v_uid IS NULL OR b.user_id IS DISTINCT FROM v_uid)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  PERFORM public._sub_lock(b.user_id);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  v_s := (b.start_date AT TIME ZONE 'Europe/Prague')::date; v_e := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  -- už uplatněno → idempotentně ok (kontrola s vyloučením sebe sama)
  IF b.subscription_id IS NOT NULL AND b.status <> 'cancelled' THEN
    RETURN jsonb_build_object('success', true, 'ok', true, 'already', true, 'total', b.total_price,
      'list_price', b.subscription_list_price, 'confirmed', b.payment_status = 'paid', 'status', b.status);
  END IF;
  IF b.booking_kind <> 'moto' OR COALESCE(b.sos_replacement, false) OR COALESCE(b.is_test, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_applicable');
  END IF;
  IF b.status <> 'pending' OR b.payment_status <> 'unpaid' THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  -- rozjetá platba (P11a 2.5): jiná záložka může právě platit běžnou cenu
  IF (b.checkout_started_at IS NOT NULL AND b.checkout_started_at > now() - make_interval(mins => v_min))
     OR EXISTS (SELECT 1 FROM crypto_payment_requests r WHERE r.booking_id = b.id AND r.status = 'detected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'payment_in_progress', 'params', jsonb_build_object('minutes', v_min));
  END IF;
  v_chk := public._subscription_check(b.user_id, b.moto_id, v_s, v_e, b.id, 0, NULL);
  IF NOT COALESCE((v_chk->>'ok')::boolean, false) THEN
    IF COALESCE(p_override, false) AND v_chk->>'code' IN ('sub_pause','sub_pause_between','sub_max_future','sub_too_long',
         'sub_not_started','sub_outside_validity','sub_branch') THEN
      v_hard := public._sub_moto_block(b.user_id, b.moto_id);      -- motorku ani ŘP přebít nejde
      IF v_hard IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', v_hard->>'code', 'params', v_hard->'params'); END IF;
      v_over := jsonb_build_array(v_chk->>'code');
    ELSE
      RETURN jsonb_build_object('success', false, 'error', v_chk->>'code', 'params', v_chk->'params',
        'next_possible_date', v_chk->'next_possible_date', 'list_price', v_chk->'list_price');
    END IF;
  END IF;
  s := public._sub_live(b.user_id);
  IF s.id IS NULL OR s.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'sub_none'); END IF;
  -- výjimka obsluhy: dny nad limit tarifu se zapíší jako odpuštěné → pozdější změna je po zákazníkovi nechce znovu
  IF jsonb_array_length(v_over) > 0 THEN v_need := LEAST(public._sub_extra_need(s, v_s, v_e, b.id, NULL), v_e - v_s + 1); END IF;
  v_dlv := public._sub_side_delivery(b.pickup_method, b.pickup_address) OR public._sub_side_delivery(b.return_method, b.return_address);
  SELECT br.type, br.id, br.gps_lat INTO v_btype, v_bid, v_blat FROM motorcycles m JOIN branches br ON br.id = m.branch_id WHERE m.id = b.moto_id;
  IF v_dlv AND v_btype = 'samoobslužná' AND NOT public._sub_sd_enabled() THEN
    RETURN jsonb_build_object('success', false, 'error', 'self_service_no_delivery');
  END IF;
  IF v_dlv AND COALESCE((public._sub_cfg()->>'cz_only')::boolean, true)
     AND NOT (public._sub_in_cz(b.pickup_lat, b.pickup_lng) AND public._sub_in_cz(b.return_lat, b.return_lng)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'outside_cz');
  END IF;

  -- rozpracovaná platba převodem / kryptem končí (R1-1, R2-10)
  UPDATE bank_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'zrušeno: použito předplatné'
   WHERE booking_id = b.id AND status = 'pending';
  GET DIAGNOSTICS v_nb = ROW_COUNT;
  UPDATE crypto_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'zrušeno: použito předplatné'
   WHERE booking_id = b.id AND status = 'pending';
  GET DIAGNOSTICS v_nc = ROW_COUNT;
  v_vs := b.payment_vs;
  PERFORM public._sub_rpc(true);
  IF b.payment_vs IS NOT NULL OR b.pay_channel IS NOT NULL THEN
    UPDATE bookings SET payment_vs = NULL, pay_channel = NULL WHERE id = b.id;
  END IF;
  DELETE FROM booking_discounts WHERE booking_id = b.id;     -- nezaplacená je ještě neuplatnila
  -- vše kromě dopravy zdarma: výbava řidiče i spolujezdce, boty, vozík (P11b 8.1)
  UPDATE booking_extras SET unit_price = 0
   WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) IS NULL AND COALESCE(unit_price, 0) <> 0;
  IF v_dlv THEN
    v_r := public._sub_delivery_reprice(b.id, s.delivery_km_rate, s.delivery_base_fee);
  ELSE
    v_r := jsonb_build_object('delivery_fee', 0, 'new', 0,
      'extras_total', (SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) FROM booking_extras WHERE booking_id = b.id));
  END IF;
  v_status := CASE WHEN (v_r->>'new')::numeric > 0 THEN 'pending'
                   WHEN b.start_date::date <= CURRENT_DATE THEN 'active' ELSE 'reserved' END;   -- parita confirm_payment
  UPDATE bookings SET
    subscription_id = s.id, subscription_list_price = public._moto_dayprice_sum(b.moto_id, v_s, v_e),
    subscription_pause_counts = false, subscription_conflict = NULL, subscription_extra_days = v_need, subscription_extra_paid = 0,
    subscription_extra_waived = v_need,
    delivery_km_rate = s.delivery_km_rate, delivery_base_fee = s.delivery_base_fee,
    delivery_origin_branch_id = CASE WHEN public._sub_sd_enabled() AND v_blat IS NOT NULL THEN v_bid END,
    delivery_fee = (v_r->>'delivery_fee')::numeric, extras_price = (v_r->>'extras_total')::numeric,
    total_price = (v_r->>'new')::numeric,
    discount_amount = 0, discount_code = NULL, promo_code = NULL, promo_code_id = NULL, voucher_id = NULL,
    loyalty_level = NULL, loyalty_percent = NULL, loyalty_discount_amount = 0, late_pickup_discount_amount = 0,
    payment_status = CASE WHEN v_status = 'pending' THEN payment_status ELSE 'paid' END,
    payment_method = CASE WHEN v_status = 'pending' THEN payment_method ELSE 'subscription' END,
    status = v_status::booking_status,
    confirmed_at = CASE WHEN v_status = 'pending' THEN confirmed_at ELSE COALESCE(confirmed_at, now()) END,
    picked_up_at = CASE WHEN v_status = 'active' THEN COALESCE(picked_up_at, now()) ELSE picked_up_at END
  WHERE id = b.id RETURNING * INTO b;
  PERFORM public._sub_rpc(false);
  PERFORM public._sub_event(s.id, 'booking_applied', jsonb_build_object('total', b.total_price, 'list_price', b.subscription_list_price,
    'overridden', v_over, 'extra_waived', v_need, 'cleared_vs', v_vs, 'cancelled_bank_requests', v_nb, 'cancelled_crypto_requests', v_nc),
    'booking_applied:' || b.id, false, b.id);
  RETURN jsonb_build_object('success', true, 'ok', true, 'total', b.total_price, 'list_price', b.subscription_list_price,
    'confirmed', b.payment_status = 'paid', 'status', b.status, 'subscription_id', s.id, 'plan_name', s.plan_name,
    'conditional', v_chk->'conditional', 'conditional_until', v_chk->'conditional_until', 'overridden', v_over,
    'extra_days', v_need, 'extra_waived', v_need);
END $$;

CREATE OR REPLACE FUNCTION public.apply_subscription_to_booking(p_booking_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public._sub_apply_to_booking(p_booking_id, false)
$$;

-- Koncept webu znovu použitý (create_web_booking p_existing_booking_id) — vazba a podmínky pryč (P11a 2.2)
CREATE OR REPLACE FUNCTION public._sub_detach_booking(p_booking_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET subscription_id = NULL, subscription_list_price = NULL, subscription_pause_counts = false,
         subscription_conflict = NULL, subscription_extra_days = 0, subscription_extra_paid = 0, subscription_extra_waived = 0,
         delivery_km_rate = NULL, delivery_base_fee = NULL, delivery_origin_branch_id = NULL
   WHERE id = p_booking_id AND status = 'pending' AND payment_status = 'unpaid'
     AND (subscription_id IS NOT NULL OR delivery_km_rate IS NOT NULL);
  PERFORM public._sub_rpc(false);
END $$;

-- „Pokračovat za běžnou cenu“ u kolize (P2 §2): výpůjčku zruší (bez pauzy, plná vratka placené dopravy)
-- a vrátí údaje pro předvyplnění běžné rezervace (stejná motorka a termín). Jen u výpůjčky, která kolizi opravdu má
-- (`subscription_conflict`), jinak `not_in_conflict`; opakované volání po úspěchu = `already:true` se stejným předvyplněním.
CREATE OR REPLACE FUNCTION public.subscription_conflict_to_commercial(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); b bookings; v jsonb; v_already boolean := false;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR v_uid IS NULL OR b.user_id IS DISTINCT FROM v_uid OR b.subscription_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  PERFORM public._sub_lock(b.user_id);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF b.status = 'cancelled' AND b.cancellation_reason = 'subscription:to_commercial' THEN
    v_already := true;                                     -- druhé klepnutí / opakovaný požadavek
  ELSIF b.status NOT IN ('pending','reserved') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  ELSIF b.subscription_conflict IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_conflict');
  ELSE
    v := public._sub_cancel_booking(b.id, 'to_commercial');
    IF NOT EXISTS (SELECT 1 FROM bookings WHERE id = b.id AND status = 'cancelled') THEN
      RETURN jsonb_build_object('success', false, 'error', COALESCE(v->>'error', 'cancel_failed'));
    END IF;
  END IF;
  RETURN jsonb_build_object('success', true, 'already', v_already, 'prefill', jsonb_build_object('moto_id', b.moto_id,
    'start_date', (b.start_date AT TIME ZONE 'Europe/Prague')::date, 'end_date', (b.end_date AT TIME ZONE 'Europe/Prague')::date,
    'pickup_time', b.pickup_time, 'pickup_method', b.pickup_method, 'pickup_address', b.pickup_address,
    'return_method', b.return_method, 'return_address', b.return_address));
END $$;

-- booking_extras u výpůjčky z předplatného: vše kromě dopravy vždy 0 Kč (appka může vložit řádek až po apply)
CREATE OR REPLACE FUNCTION public._sub_booking_extras_zero()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public._sub_extra_delivery_side(NEW.name) IS NULL AND COALESCE(NEW.unit_price, 0) <> 0
     AND EXISTS (SELECT 1 FROM bookings WHERE id = NEW.booking_id AND subscription_id IS NOT NULL) THEN
    NEW.unit_price := 0;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sub_booking_extras_zero ON public.booking_extras;
CREATE TRIGGER trg_sub_booking_extras_zero BEFORE INSERT OR UPDATE OF unit_price, name ON public.booking_extras
  FOR EACH ROW EXECUTE FUNCTION public._sub_booking_extras_zero();

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_dlv_std()','_sub_delivery_reprice(uuid, numeric, numeric)','_sub_detach_booking(uuid)',
                           '_sub_booking_extras_zero()','_sub_apply_to_booking(uuid, boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['apply_subscriber_delivery(uuid)','apply_subscription_to_booking(uuid)',
                           'subscription_conflict_to_commercial(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
