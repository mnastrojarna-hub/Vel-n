-- =============================================================================
-- PŘEDPLATNÉ p07: úprava výpůjčky z předplatného — termín, motorka, čas vyzvednutí, placené dny navíc
-- (P2 §4, P10 §4, P11a 1.4, 3.4, 3.6). Stavy a zámky = jádro _apply_booking_changes_core (jádro se NEMĚNÍ).
-- Dny navíc nad limit tarifu: ceník posledních dnů výpůjčky bez slev; platba typu `subscription_extra`
-- (částku vrátí suchý běh; po zaplacení zapisují všechny potvrzovací cesty s p_paid + p_payment_ref).
-- =============================================================================

CREATE OR REPLACE FUNCTION public._subscription_change_core(
  p_booking_id uuid, p_new_start date, p_new_end date, p_new_moto_id uuid, p_dry_run boolean,
  p_new_pickup_time time, p_paid numeric, p_payment_ref text, p_override boolean, p_note text, p_source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  v_os := (b.start_date AT TIME ZONE 'Europe/Prague')::date; v_oe := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  v_fs := COALESCE(p_new_start, v_os); v_fe := COALESCE(p_new_end, v_oe);
  v_moto := COALESCE(p_new_moto_id, b.moto_id); v_pickup := COALESCE(p_new_pickup_time, b.pickup_time);
  -- aktivní NEBO předvyplněný předávací protokol (P9b) = jen konec výpůjčky
  v_active := b.status = 'active' OR b.handover_prefilled_at IS NOT NULL;
  IF v_active AND v_fs <> v_os THEN RETURN jsonb_build_object('success', false, 'error', 'active_start_locked'); END IF;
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
  IF v_cnt > 0 THEN RETURN jsonb_build_object('success', false, 'error', 'sub_moto_unavailable'); END IF;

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
    'list_price', v_list, 'pause_counts', b.subscription_pause_counts);
END $$;

-- Zákazník (vlastník) a služba (potvrzovací cesty platby dnů navíc: webhook, complete-extension, fio-sync, krypto)
CREATE OR REPLACE FUNCTION public.subscription_change_booking(
  p_booking_id uuid, p_new_start date DEFAULT NULL, p_new_end date DEFAULT NULL, p_new_moto_id uuid DEFAULT NULL,
  p_dry_run boolean DEFAULT true, p_new_pickup_time time DEFAULT NULL, p_paid numeric DEFAULT NULL, p_payment_ref text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid;
BEGIN
  SELECT user_id INTO v_owner FROM bookings WHERE id = p_booking_id;
  IF v_owner IS NULL OR NOT COALESCE(auth.role() = 'service_role' OR public.is_admin() OR v_owner = auth.uid(), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  -- zaplacení může zapsat jen služba (zákazník nesmí tvrdit, že zaplatil)
  IF p_paid IS NOT NULL AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  RETURN public._subscription_change_core(p_booking_id, p_new_start, p_new_end, p_new_moto_id, p_dry_run,
    p_new_pickup_time, p_paid, p_payment_ref, false, NULL,
    CASE WHEN auth.role() = 'service_role' THEN 'payment' WHEN public.is_admin() THEN 'admin' ELSE 'customer' END);
END $$;

REVOKE ALL ON FUNCTION public._subscription_change_core(uuid, date, date, uuid, boolean, time, numeric, text, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._subscription_change_core(uuid, date, date, uuid, boolean, time, numeric, text, boolean, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.subscription_change_booking(uuid, date, date, uuid, boolean, time, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subscription_change_booking(uuid, date, date, uuid, boolean, time, numeric, text) TO authenticated, service_role;
