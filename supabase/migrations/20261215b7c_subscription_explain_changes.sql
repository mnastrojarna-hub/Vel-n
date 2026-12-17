-- PŘEDPLATNÉ — vysvětlení ceny a důvody odmítnutí (3/4): změna a výměna motorky
-- Zadání majitele 2026-12-17: předplatitel všude vidí, co má v rámci předplatného a proč je to zdarma,
-- a každé odmítnutí nese důvod srozumitelný zákazníkovi i obsluze.
-- _subscription_change_core: důvod storna (storno_reason), rozpis nové ceny, fakta u odmítnutí;
-- subscription_swap_moto: fakta u odmítnutí (povolený rozsah data výměny, stav rezervace). Vyžaduje 20261215b7a.
-- Jen nové klíče a texty — stávající klíče, kódy, částky ani vydané doklady se nemění. Idempotentní.

CREATE OR REPLACE FUNCTION public._subscription_change_core(p_booking_id uuid, p_new_start date, p_new_end date, p_new_moto_id uuid, p_dry_run boolean, p_new_pickup_time time without time zone, p_paid numeric, p_payment_ref text, p_override boolean, p_note text, p_source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  b bookings; v_os date; v_oe date; v_fs date; v_fe date; v_moto uuid; v_active boolean; v_cnt int;
  v_chk jsonb; v_x_old int; v_x_new int := 0; v_paid_old numeric; v_new_paid numeric := 0; v_net numeric := 0;
  v_refund numeric := 0; v_pct int := 100; v_late boolean := false; v_hours int; v_list numeric; v_hist jsonb;
  v_url text; v_key text; v_pickup time; v_chain_next boolean; v_free boolean := false; v_gone boolean := false;
  v_w_old int; v_w_new int := 0; v_pay_old int; v_pay_new int := 0; v_same boolean; s subscriptions;
  c_date_rules CONSTANT text[] := ARRAY['sub_pause','sub_pause_between','sub_max_future','sub_too_long','sub_not_started',
                                        'sub_outside_validity','sub_branch'];
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(b.user_id);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF b.subscription_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_subscription'); END IF;
  -- idempotence platby dnů navíc (stejný payment_ref už zapsán → úspěch beze změny)
  IF p_payment_ref IS NOT NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(
       CASE WHEN jsonb_typeof(b.modification_history) = 'array' THEN b.modification_history ELSE '[]'::jsonb END) e
       WHERE e->>'payment_ref' = p_payment_ref) THEN
    RETURN jsonb_build_object('success', true, 'already', true, 'net_diff', 0, 'new_total', b.total_price);
  END IF;
  IF b.status NOT IN ('reserved','active') OR b.payment_status NOT IN ('paid','partial_refund','refund_pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status',
      'params', jsonb_build_object('status', b.status, 'payment_status', b.payment_status));   -- b7
  END IF;
  v_os := (b.start_date AT TIME ZONE 'Europe/Prague')::date; v_oe := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  v_fs := COALESCE(p_new_start, v_os); v_fe := COALESCE(p_new_end, v_oe);
  v_moto := COALESCE(p_new_moto_id, b.moto_id); v_pickup := COALESCE(p_new_pickup_time, b.pickup_time);
  -- aktivní NEBO předvyplněný předávací protokol (P9b) = jen konec výpůjčky
  v_active := b.status = 'active' OR b.handover_prefilled_at IS NOT NULL;
  IF v_active AND v_fs <> v_os THEN RETURN jsonb_build_object('success', false, 'error', 'active_start_locked',
    'params', jsonb_build_object('start', v_os)); END IF;   -- b7
  IF v_active AND v_moto <> b.moto_id THEN RETURN jsonb_build_object('success', false, 'error', 'active_moto_locked'); END IF;
  IF v_active AND v_pickup IS DISTINCT FROM b.pickup_time THEN
    RETURN jsonb_build_object('success', false, 'error', 'active_pickup_time_locked');
  END IF;
  IF v_fs > v_fe THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_range'); END IF;
  -- řetěz výměny: první část má zamčený konec i motorku, navazující část začátek (P11a 1.4)
  v_chain_next := EXISTS (SELECT 1 FROM bookings n WHERE n.continues_booking_id = b.id AND n.status IN ('pending','reserved','active','completed'));
  IF (v_chain_next AND (v_fe <> v_oe OR v_moto <> b.moto_id OR v_fs <> v_os))
     OR (b.continues_booking_id IS NOT NULL AND v_fs <> v_os) THEN
    RETURN jsonb_build_object('success', false, 'error', 'sub_chain_locked');
  END IF;
  IF v_fs = v_os AND v_fe = v_oe AND v_moto = b.moto_id AND v_pickup IS NOT DISTINCT FROM b.pickup_time THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_change');
  END IF;
  -- motorka a dostupnost (stejné dotazy jako jádro; servis blokuje)
  IF v_moto <> b.moto_id AND NOT EXISTS (SELECT 1 FROM motorcycles WHERE id = v_moto AND status IN ('active','maintenance')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'moto_not_found');
  END IF;
  IF v_moto <> b.moto_id AND b.trailer_moto_id IS NOT NULL AND public.moto_is_self_service(v_moto) THEN
    RETURN jsonb_build_object('success', false, 'error', 'trailer_staffed_only');
  END IF;
  SELECT count(*) INTO v_cnt FROM bookings b2
   WHERE b2.moto_id = v_moto AND b2.id <> b.id AND b2.status IN ('pending','reserved','active')
     AND NOT ((b2.end_date AT TIME ZONE 'Europe/Prague')::date < v_fs OR (b2.start_date AT TIME ZONE 'Europe/Prague')::date > v_fe);
  IF v_cnt = 0 THEN
    SELECT count(*) INTO v_cnt FROM maintenance_log m
     WHERE m.moto_id = v_moto AND m.service_date IS NOT NULL AND m.completed_date IS NULL
       AND COALESCE(m.status,'') NOT IN ('completed','cancelled')
       AND daterange(m.service_date::date, COALESCE(m.scheduled_date, m.service_date)::date, '[]') && daterange(v_fs, v_fe, '[]');
  END IF;
  IF v_cnt > 0 THEN RETURN jsonb_build_object('success', false, 'error', 'sub_moto_unavailable',   -- b7
    'params', jsonb_build_object('moto_id', v_moto, 'from', v_fs, 'to', v_fe,
      'motorcycle', (SELECT model FROM motorcycles WHERE id = v_moto))); END IF;

  -- pravidla tarifu (obsluha s p_override je přeskočí); dny navíc = nejmenší počet, se kterým kontrola projde
  -- dny navíc = zaplacené + odpuštěné obsluhou (subscription_extra_waived); platí se jen ty neodpuštěné
  v_x_old := COALESCE(b.subscription_extra_days, 0); v_paid_old := COALESCE(b.subscription_extra_paid, 0);
  v_w_old := LEAST(GREATEST(COALESCE(b.subscription_extra_waived, 0), 0), v_x_old); v_pay_old := v_x_old - v_w_old;
  v_same := v_fs = v_os AND v_fe = v_oe AND v_moto = b.moto_id;        -- mění se jen čas vyzvednutí
  IF COALESCE(p_override, false) AND v_moto IS DISTINCT FROM b.moto_id THEN     -- motorku ani ŘP obsluha nepřebije
    v_chk := public._sub_moto_block(b.user_id, v_moto);
    IF v_chk IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', v_chk->>'code', 'params', v_chk->'params'); END IF;
  END IF;
  IF NOT COALESCE(p_override, false) THEN
    v_chk := public._subscription_check(b.user_id, v_moto, v_fs, v_fe, b.id, CASE WHEN v_same THEN v_x_old ELSE 0 END, NULL);
    -- R1-21: rozjetou výpůjčku jde vždy zkrátit a za běžnou cenu prodloužit, i když předplatné mezitím skončilo
    v_gone := b.status = 'active' AND v_chk->>'code' IN ('sub_none','sub_pending','sub_payment_overdue','sub_ended');
    IF v_gone THEN
      v_chk := jsonb_build_object('ok', true, 'subscription_gone', true);
    ELSIF v_same AND v_chk->>'code' = ANY (c_date_rules) THEN
      -- termín ani motorka se nemění → pravidla termínu se znovu neposuzují (výpůjčka v této podobě už existuje,
      -- např. po výjimce obsluhy); stav předplatného (dluh, konec) se posuzuje dál
      v_chk := jsonb_build_object('ok', true, 'kept', true);
    ELSIF v_chk->>'code' = 'sub_too_long' THEN
      v_x_new := GREATEST(0, (v_chk->'params'->>'extra_days')::int);
      IF v_x_new > v_fe - v_fs + 1 THEN
        RETURN jsonb_build_object('success', false, 'error', 'sub_too_long', 'params', v_chk->'params');
      END IF;
      v_chk := public._subscription_check(b.user_id, v_moto, v_fs, v_fe, b.id, v_x_new, NULL);
    END IF;
    IF NOT COALESCE((v_chk->>'ok')::boolean, false) THEN
      RETURN jsonb_build_object('success', false, 'error', v_chk->>'code', 'params', v_chk->'params',
        'next_possible_date', v_chk->'next_possible_date');
    END IF;
    IF v_gone THEN     -- placené dny = dosavadní ± rozdíl délky (přidané dny za ceník, odebrané se odečtou)
      v_x_new := GREATEST(0, v_x_old + (v_fe - v_oe));
    END IF;
    IF v_same THEN v_x_new := v_x_old; END IF;
    v_w_new := LEAST(v_w_old, v_x_new); v_pay_new := v_x_new - v_w_new;
    IF v_same OR (v_pay_new = v_pay_old AND v_fe = v_oe AND v_moto = b.moto_id) THEN
      v_new_paid := v_paid_old;              -- tytéž placené dny → nic se neúčtuje podruhé (ani při změně ceníku)
    ELSIF v_moto = b.moto_id AND v_fs = v_os AND v_fe > v_oe AND v_pay_new > v_pay_old THEN
      -- prodloužení: platí se JEN nově přidané dny; zaplacené ani odpuštěné se neúčtují znovu
      v_new_paid := v_paid_old + COALESCE(public._moto_dayprice_sum(v_moto, v_fe - (v_pay_new - v_pay_old) + 1, v_fe), 0);
    ELSE
      v_new_paid := CASE WHEN v_pay_new > 0 THEN COALESCE(public._moto_dayprice_sum(v_moto, v_fe - v_pay_new + 1, v_fe), 0) ELSE 0 END;
    END IF;
    IF v_gone AND v_fe > v_oe THEN v_new_paid := v_paid_old + COALESCE(public._moto_dayprice_sum(v_moto, v_oe + 1, v_fe), 0); END IF;
    v_net := v_new_paid - v_paid_old;
    IF v_net < 0 AND v_x_new < v_x_old THEN   -- odebrané placené dny: storno jako u běžné rezervace
      v_pct := LEAST(public._refund_tier_pct(b.start_date, LEAST(b.refund_pickup_time, b.pickup_time), now()),
                     public._storno_cap_after_move(b.modification_history, b.original_start_date::date, b.start_date::date));
      IF public._sub_free_cancel(b) THEN v_pct := 100; v_free := true; END IF;   -- P13 A1: nepřevzatá výpůjčka = vždy 100 %
      v_net := round(v_net * v_pct / 100.0);
    END IF;
  ELSE
    -- obsluha s výjimkou: bez platby; dny nad limit tarifu se zapíší jako odpuštěné, takže je pozdější změna
    -- (obsluhy i zákazníka) nechce zaplatit znovu. Dosud zaplacené dny zůstávají zaplacené.
    s := public._sub_live(b.user_id);
    v_x_new := LEAST(CASE WHEN s.id IS NOT NULL THEN public._sub_extra_need(s, v_fs, v_fe, b.id, NULL) ELSE v_x_old END, v_fe - v_fs + 1);
    v_pay_new := LEAST(v_pay_old, v_x_new); v_w_new := v_x_new - v_pay_new;
    v_new_paid := v_paid_old;
  END IF;
  v_refund := CASE WHEN v_net < 0 THEN -v_net ELSE 0 END;
  v_list := public._moto_dayprice_sum(v_moto, v_fs, v_fe);

  IF p_dry_run OR (v_net > 0 AND p_paid IS NULL) THEN
    RETURN jsonb_build_object('success', true, 'payment_required', v_net > 0, 'payment_type', CASE WHEN v_net > 0 THEN 'subscription_extra' END,
      'net_diff', v_net, 'refund_amount', v_refund, 'new_total', COALESCE(b.total_price, 0) + v_net,
      'extra_days', v_x_new, 'extra_waived', v_w_new, 'extra_payable_days', v_pay_new, 'extra_price', v_new_paid,
      'storno_pct', v_pct, 'list_price', v_list,
      -- b7: proč tolik procent + z čeho se nová cena skládá
      'storno_reason', CASE WHEN v_refund <= 0 THEN 'no_refund' WHEN v_free THEN 'free_cancel_not_picked_up' ELSE 'storno_tier' END,
      'storno_free', v_free, 'plan_name', (SELECT plan_name FROM subscriptions WHERE id = b.subscription_id),
      'limit_days', (SELECT max_rental_days FROM subscriptions WHERE id = b.subscription_id),
      'extra_price_old', v_paid_old, 'delivery_amount', public._sub_booking_delivery_amount(b.id),
      'conditional', v_chk->'conditional', 'conditional_until', v_chk->'conditional_until');
  END IF;
  IF v_net > 0 AND (p_payment_ref IS NULL OR p_paid < v_net - 0.5) THEN
    RETURN jsonb_build_object('success', false, 'error', 'paid_mismatch', 'params', jsonb_build_object('net_diff', v_net, 'paid', p_paid));
  END IF;

  -- pozdní posun / zkrácení / výměna < late_cancel_hours před tehdejším začátkem → počítá se do pauzy (P11a 3.6)
  v_hours := COALESCE((public._sub_cfg()->>'late_cancel_hours')::int, 48);
  v_late := b.status = 'reserved' AND (v_fs <> v_os OR v_fe < v_oe OR v_moto <> b.moto_id)
            AND (v_os + COALESCE(b.pickup_time, time '09:00')) AT TIME ZONE 'Europe/Prague' < now() + make_interval(hours => v_hours);
  v_hist := jsonb_build_object('at', now(), 'from_start', b.start_date, 'from_end', b.end_date, 'to_start', v_fs, 'to_end', v_fe,
    'from_moto', b.moto_id, 'to_moto', v_moto, 'from_pickup_time', b.pickup_time::text, 'to_pickup_time', v_pickup::text,
    'net_diff', v_net, 'price_diff', v_net, 'refund_amount', v_refund, 'storno_pct', v_pct, 'subscription', true,
    'extra_days_from', v_x_old, 'extra_days_to', v_x_new, 'extra_waived_from', v_w_old, 'extra_waived_to', v_w_new,
    'payment_ref', p_payment_ref, 'payment_type',
    CASE WHEN v_net > 0 THEN 'subscription_extra' END, 'override', COALESCE(p_override, false), 'note', p_note,
    'source', COALESCE(p_source, 'subscription'))
    || CASE WHEN v_free THEN jsonb_build_object('free_cancel', true) ELSE '{}'::jsonb END;
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET
    original_start_date = COALESCE(original_start_date, start_date), original_end_date = COALESCE(original_end_date, end_date),
    start_date = v_fs, end_date = v_fe, moto_id = v_moto, pickup_time = v_pickup,
    total_price = COALESCE(total_price, 0) + v_net,
    subscription_extra_days = v_x_new, subscription_extra_paid = GREATEST(0, v_paid_old + v_net),
    subscription_extra_waived = v_w_new,
    subscription_list_price = v_list,
    subscription_pause_counts = subscription_pause_counts OR v_late,
    modification_history = COALESCE(modification_history, '[]'::jsonb) || v_hist
  WHERE id = b.id RETURNING * INTO b;
  PERFORM public._sub_rpc(false);
  PERFORM public._sub_event(b.subscription_id, 'booking_changed', v_hist - 'at', NULL, false, b.id);
  PERFORM public._sub_codes_sync(b.subscription_id);     -- P13 C6: nově podmíněná výpůjčka přijde o kódy a naopak
  IF v_refund > 0 THEN    -- vratka za odebrané placené dny (process-refund: PI dohledá, jinak dobropis)
    BEGIN
      SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
      SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
      IF COALESCE(v_url, '') <> '' AND COALESCE(v_key, '') <> '' THEN
        PERFORM net.http_post(url := v_url || '/functions/v1/process-refund',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('booking_id', b.id, 'amount', v_refund, 'reason', 'edit_shortening', 'source', 'edit'));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO debug_log (source, action, status, error_message, request_data)
      VALUES ('_subscription_change_core', 'refund_dispatch_failed', 'error', SQLERRM, jsonb_build_object('booking_id', b.id));
    END;
  END IF;
  RETURN jsonb_build_object('success', true, 'payment_required', false, 'net_diff', v_net, 'refund_amount', v_refund,
    'new_total', b.total_price, 'new_discount', COALESCE(b.discount_amount, 0), 'extra_days', v_x_new, 'extra_waived', v_w_new,
    'list_price', v_list, 'pause_counts', b.subscription_pause_counts,
    'storno_pct', v_pct, 'storno_reason', CASE WHEN v_refund <= 0 THEN 'no_refund' WHEN v_free THEN 'free_cancel_not_picked_up' ELSE 'storno_tier' END,
    'breakdown', public._sub_booking_breakdown(b.id));   -- b7
END $function$;

CREATE OR REPLACE FUNCTION public.subscription_swap_moto(p_booking_id uuid, p_new_moto_id uuid, p_swap_date date, p_swap_time text DEFAULT NULL::text, p_dry_run boolean DEFAULT true, p_paid numeric DEFAULT NULL::numeric, p_payment_ref text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_svc boolean := COALESCE(auth.role() = 'service_role', false); v_admin boolean := public.is_admin();
  b bookings; v_os date; v_oe date; v_a_end date; v_full boolean; v_cnt int; v_chk jsonb; v_r jsonb;
  v_x int; v_xb int; v_w int; v_wb int; v_pb int; v_paid numeric; v_paid_b numeric; v_new_paid numeric := 0; v_net numeric; v_refund numeric := 0;
  v_new_id uuid; v_time time; v_ref text := NULLIF(btrim(COALESCE(p_payment_ref, '')), ''); v_done jsonb;
  v_url text; v_key text; v_email text; v_name text; v_moto text;
  v_rd boolean; v_rs numeric := 0; v_rx numeric := 0;       -- C5: odvoz na konci (podíl v delivery_fee / řádky booking_extras webu)
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR NOT (v_svc OR v_admin OR (auth.uid() IS NOT NULL AND b.user_id IS NOT DISTINCT FROM auth.uid())) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF p_paid IS NOT NULL AND NOT v_svc THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  PERFORM public._sub_lock(b.user_id);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF b.subscription_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_subscription'); END IF;
  IF v_ref IS NOT NULL THEN       -- opakované potvrzení téže platby
    SELECT e INTO v_done FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.modification_history) = 'array'
      THEN b.modification_history ELSE '[]'::jsonb END) e WHERE e->>'payment_ref' = v_ref LIMIT 1;
    IF v_done IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'already_applied', true, 'mode', 'split',
        'new_booking_id', (SELECT s.id FROM bookings s WHERE s.continues_booking_id = b.id ORDER BY s.created_at DESC LIMIT 1));
    END IF;
  END IF;
  IF b.status NOT IN ('reserved','active') OR b.payment_status NOT IN ('paid','partial_refund','refund_pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status',
      'params', jsonb_build_object('status', b.status, 'payment_status', b.payment_status));   -- b7
  END IF;
  IF p_new_moto_id IS NULL OR p_new_moto_id = b.moto_id THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_new_moto'); END IF;
  IF EXISTS (SELECT 1 FROM bookings n WHERE n.continues_booking_id = b.id AND n.status IN ('pending','reserved','active','completed')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'sub_chain_locked');
  END IF;
  v_os := (b.start_date AT TIME ZONE 'Europe/Prague')::date; v_oe := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  IF p_swap_date IS NULL OR p_swap_date < v_os OR p_swap_date > v_oe OR p_swap_date < public._sub_today() THEN
    RETURN jsonb_build_object('success', false, 'error', 'swap_date_out_of_range', 'params', jsonb_build_object(   -- b7
      'min', GREATEST(v_os, public._sub_today()), 'max', v_oe, 'swap_date', p_swap_date));
  END IF;
  v_full := p_swap_date = v_os;
  IF v_full AND b.status = 'reserved' AND b.handover_prefilled_at IS NULL THEN   -- celá nevyzvednutá → změna motorky
    v_r := public._subscription_change_core(b.id, NULL, NULL, p_new_moto_id, p_dry_run, NULL, p_paid, v_ref, false, NULL, 'moto_swap');
    RETURN v_r || jsonb_build_object('mode', 'replace', 'new_booking_id', b.id, 'net', COALESCE(v_r->'net_diff', '0'::jsonb));
  END IF;
  v_a_end := CASE WHEN v_full THEN p_swap_date ELSE p_swap_date - 1 END;
  IF NOT v_svc AND b.trailer_moto_id IS NOT NULL AND public.moto_is_self_service(p_new_moto_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'trailer_staffed_only');
  END IF;
  SELECT count(*) INTO v_cnt FROM bookings b2
   WHERE b2.moto_id = p_new_moto_id AND b2.id <> b.id AND b2.status IN ('pending','reserved','active')
     AND NOT ((b2.end_date AT TIME ZONE 'Europe/Prague')::date < p_swap_date OR (b2.start_date AT TIME ZONE 'Europe/Prague')::date > v_oe);
  IF v_cnt = 0 THEN
    SELECT count(*) INTO v_cnt FROM maintenance_log m
     WHERE m.moto_id = p_new_moto_id AND m.service_date IS NOT NULL AND m.completed_date IS NULL
       AND COALESCE(m.status,'') NOT IN ('completed','cancelled')
       AND daterange(m.service_date::date, COALESCE(m.scheduled_date, m.service_date)::date, '[]') && daterange(p_swap_date, v_oe, '[]');
  END IF;
  IF v_cnt > 0 THEN RETURN jsonb_build_object('success', false, 'error', 'sub_moto_unavailable',   -- b7
    'params', jsonb_build_object('moto_id', p_new_moto_id, 'from', p_swap_date, 'to', v_oe,
      'motorcycle', (SELECT model FROM motorcycles WHERE id = p_new_moto_id))); END IF;
  -- placené dny navíc jsou poslední dny jízdy → přejdou na B (nejvýš délka B)
  v_x := COALESCE(b.subscription_extra_days, 0); v_paid := COALESCE(b.subscription_extra_paid, 0);
  v_xb := LEAST(v_x, v_oe - p_swap_date + 1);
  -- z toho odpuštěné obsluhou (neplatí se) jdou s B přednostně; platí se jen zbytek
  v_w := LEAST(GREATEST(COALESCE(b.subscription_extra_waived, 0), 0), v_x); v_wb := LEAST(v_w, v_xb); v_pb := v_xb - v_wb;
  v_paid_b := CASE WHEN v_x - v_w > 0 THEN round(v_paid * v_pb / (v_x - v_w)) ELSE 0 END;
  -- pravidla tarifu pro B (motorka, pobočka, ŘP); jízda = řetěz s A
  v_chk := public._subscription_check(b.user_id, p_new_moto_id, p_swap_date, v_oe, NULL, 0, b.id);   -- dny navíc A se započtou přes řetěz
  IF NOT COALESCE((v_chk->>'ok')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', v_chk->>'code', 'params', v_chk->'params');
  END IF;
  IF v_pb > 0 THEN v_new_paid := COALESCE(public._moto_dayprice_sum(p_new_moto_id, v_oe - v_pb + 1, v_oe), 0); END IF;
  v_net := v_new_paid - v_paid_b;
  v_refund := GREATEST(0, -v_net);
  -- C5: odvoz na konci výpůjčky přejde na B (poplatek se jen přesune — součet A + B se nemění)
  v_rd := public._sub_side_delivery(b.return_method, b.return_address);
  IF v_rd THEN
    v_rs := public._sub_return_share(b);
    SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) INTO v_rx FROM booking_extras
     WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) = 'return';
  END IF;
  IF p_dry_run OR (v_net > 0 AND p_paid IS NULL) THEN
    RETURN jsonb_build_object('success', true, 'mode', 'split', 'net', v_net, 'payment_required', v_net > 0,
      'payment_type', CASE WHEN v_net > 0 THEN 'subscription_extra' END, 'refund_amount', v_refund,
      'a_end', v_a_end, 'b_start', p_swap_date, 'extra_days', v_xb,
      'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx);
  END IF;
  IF v_net > 0 AND (v_ref IS NULL OR p_paid < v_net - 0.5) THEN
    RETURN jsonb_build_object('success', false, 'error', 'paid_mismatch', 'params', jsonb_build_object('net', v_net, 'paid', p_paid));
  END IF;
  BEGIN v_time := NULLIF(btrim(COALESCE(p_swap_time, '')), '')::time; EXCEPTION WHEN OTHERS THEN v_time := NULL; END;

  PERFORM public._sub_rpc(true);
  UPDATE bookings SET end_date = v_a_end, original_end_date = COALESCE(original_end_date, end_date),
    total_price = GREATEST(COALESCE(total_price, 0) - v_paid_b - v_rs - v_rx, 0),
    delivery_fee = GREATEST(COALESCE(delivery_fee, 0) - v_rs, 0), extras_price = GREATEST(COALESCE(extras_price, 0) - v_rx, 0),
    return_method = CASE WHEN v_rd THEN 'store' ELSE return_method END,
    return_address = CASE WHEN v_rd THEN NULL ELSE return_address END,
    return_lat = CASE WHEN v_rd THEN NULL ELSE return_lat END, return_lng = CASE WHEN v_rd THEN NULL ELSE return_lng END,
    subscription_extra_days = v_x - v_xb, subscription_extra_paid = v_paid - v_paid_b, subscription_extra_waived = v_w - v_wb,
    subscription_list_price = public._moto_dayprice_sum(b.moto_id, v_os, v_a_end),
    modification_history = COALESCE(modification_history, '[]'::jsonb) || (jsonb_build_object('at', now(), 'type', 'moto_swap_shorten',
      'sub_swap', true, 'to_end', v_a_end, 'new_moto_id', p_new_moto_id, 'net', v_net, 'source', 'moto_swap', 'subscription', true,
      'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx)
      || CASE WHEN v_ref IS NOT NULL THEN jsonb_build_object('payment_ref', v_ref, 'payment_type', 'subscription_extra') ELSE '{}'::jsonb END)
  WHERE id = b.id;
  INSERT INTO bookings (user_id, moto_id, start_date, end_date, pickup_time, return_time, status, payment_status, payment_method,
    total_price, delivery_fee, extras_price, return_method, return_address, return_lat, return_lng,
    late_pickup_discount_amount, booking_source, continues_booking_id, notes, language,
    subscription_id, subscription_list_price, subscription_extra_days, subscription_extra_paid, subscription_extra_waived,
    delivery_km_rate, delivery_base_fee, delivery_origin_branch_id, confirmed_at, modification_history)
  VALUES (b.user_id, p_new_moto_id, p_swap_date, v_oe, COALESCE(v_time, b.pickup_time), b.return_time, 'reserved', 'paid', 'subscription',
    v_paid_b + v_net + v_rs + v_rx, v_rs, v_rx,
    CASE WHEN v_rd THEN COALESCE(b.return_method, 'store') ELSE 'store' END, CASE WHEN v_rd THEN b.return_address END,
    CASE WHEN v_rd THEN b.return_lat END, CASE WHEN v_rd THEN b.return_lng END,
    0, COALESCE(b.booking_source, 'web'), b.id,
    'Výměna motorky (předplatné) — navazuje na rezervaci ' || upper(right(b.id::text, 8)), b.language,
    b.subscription_id, public._moto_dayprice_sum(p_new_moto_id, p_swap_date, v_oe), v_xb, v_paid_b + v_net, v_wb,
    b.delivery_km_rate, b.delivery_base_fee, b.delivery_origin_branch_id, now(),
    jsonb_build_array(jsonb_build_object('at', now(), 'type', 'sub_swap', 'from_booking', b.id,
      'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx)))
  RETURNING id INTO v_new_id;
  IF v_rx > 0 THEN       -- web: řádek „Vrácení motorky…“ patří konci výpůjčky → k části B
    UPDATE booking_extras SET booking_id = v_new_id WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) = 'return';
  END IF;
  PERFORM public._sub_rpc(false);
  PERFORM public._sub_event(b.subscription_id, 'booking_swapped', jsonb_build_object('a', b.id, 'b', v_new_id,
    'swap_date', p_swap_date, 'net', v_net, 'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx), NULL, false, b.id);
  PERFORM public._sub_codes_sync(b.subscription_id);

  BEGIN
    SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
    SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
    IF COALESCE(v_url, '') <> '' AND COALESCE(v_key, '') <> '' THEN
      IF v_refund > 0 THEN
        PERFORM net.http_post(url := v_url || '/functions/v1/process-refund',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('booking_id', b.id, 'amount', v_refund, 'reason', 'moto_swap', 'source', 'edit'));
      END IF;
      SELECT p.email, p.full_name, m.model INTO v_email, v_name, v_moto
        FROM profiles p, motorcycles m WHERE p.id = b.user_id AND m.id = p_new_moto_id;
      IF COALESCE(v_email, '') <> '' THEN
        PERFORM net.http_post(url := v_url || '/functions/v1/send-booking-email',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('type', 'booking_reserved', 'booking_id', v_new_id, 'customer_email', v_email,
            'customer_name', COALESCE(v_name, ''), 'motorcycle', COALESCE(v_moto, ''), 'start_date', p_swap_date,
            'end_date', v_oe, 'source', COALESCE(b.booking_source, 'web')));
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log (source, action, status, error_message, request_data)
    VALUES ('subscription_swap_moto', 'dispatch_failed', 'error', SQLERRM, jsonb_build_object('booking_id', b.id));
  END;
  RETURN jsonb_build_object('success', true, 'mode', 'split', 'net', v_net, 'new_booking_id', v_new_id, 'refund_amount', v_refund,
    'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx);
END $function$;
