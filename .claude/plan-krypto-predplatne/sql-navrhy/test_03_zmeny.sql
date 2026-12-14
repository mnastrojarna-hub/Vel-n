-- T30–T45: úprava výpůjčky z předplatného, dny navíc, storno, staré cesty úprav (P2 §3, P-E, P11a 1.x, 3.6, P11b 4.2)
-- u2 = STANDARD (4 dny, pauza 9), u6 = START; obojí Velín, zaplaceno, čerpá hned
DO $$
DECLARE v jsonb; b uuid; t date := public._sub_today(); r bookings; n int;
BEGIN
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  PERFORM public.admin_subscription_create('22222222-2222-2222-2222-222222222222', 'standard', 'annual', 'bank', true, NULL, 'bank', true, 't');
  PERFORM public.admin_subscription_create('66666666-6666-6666-6666-666666666666', 'start', 'annual', 'bank', true, NULL, 'bank', true, 't');
  b := pg_temp.mkb('22222222-2222-2222-2222-222222222222', 'd0000000-0000-0000-0000-000000000004', t + 10, t + 11);
  PERFORM set_config('test.b2', b::text, false);
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  v := public.subscription_change_booking(b, t + 10, t + 15, NULL, true);
  PERFORM pg_temp.ok('T30 suchý běh prodloužení na 6 dní: 2 dny navíc za ceník (2 × 1200)',
    (v->>'payment_required')::boolean AND (v->>'net_diff')::numeric = 2400 AND (v->>'extra_days')::int = 2
    AND v->>'payment_type' = 'subscription_extra', v::text);
  v := public.subscription_change_booking(b, t + 10, t + 15, NULL, false, NULL, 2400, 'pi_x');
  PERFORM pg_temp.ok('T30b zákazník nesmí sám zapsat zaplaceno → forbidden', v->>'error' = 'forbidden', v::text);
  v := public.subscription_change_booking(b, t + 10, t + 15, NULL, false);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T30c ostrý běh bez platby nic nemění (jen výzva k platbě)',
    (v->>'payment_required')::boolean AND (r.end_date AT TIME ZONE 'Europe/Prague')::date = t + 11, v::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_change_booking(b, t + 10, t + 15, NULL, false, NULL, 2400, 'pi_extra_1');
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T31 po zaplacení (služba): konec +4, dny navíc 2, cena 2400',
    (v->>'success')::boolean AND r.total_price = 2400 AND r.subscription_extra_days = 2 AND r.subscription_extra_paid = 2400
    AND (r.end_date AT TIME ZONE 'Europe/Prague')::date = t + 15, v::text);
  v := public.subscription_change_booking(b, t + 10, t + 15, NULL, false, NULL, 2400, 'pi_extra_1');
  PERFORM pg_temp.ok('T31b stejná platba znovu (webhook 2×) = already, nic dvakrát', (v->>'already')::boolean
    AND (SELECT total_price FROM bookings WHERE id = b) = 2400, v::text);
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.subscription_change_booking(b, t + 10, t + 13, NULL, false);
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T32 zkrácení o placené dny → vratka dle storna (≥7 dní = 100 %), process-refund edit_shortening',
    (v->>'refund_amount')::numeric = 2400 AND r.total_price = 0 AND r.subscription_extra_days = 0
    AND (SELECT count(*) FROM pg_temp.http_calls WHERE url LIKE '%process-refund' AND body->>'reason' = 'edit_shortening') = 1, v::text);
  v := public.subscription_change_booking(b, t + 12, t + 13, NULL, false);
  PERFORM pg_temp.ok('T33 posun termínu zdarma, víc než 48 h předem → nepočítá se do pauzy',
    (v->>'success')::boolean AND NOT (v->>'pause_counts')::boolean AND (v->>'net_diff')::numeric = 0, v::text);
  v := public.subscription_change_booking(b, t + 12, t + 13, 'd0000000-0000-0000-0000-000000000003', false);
  PERFORM pg_temp.ok('T34 STANDARD na motorku obslužné pobočky → sub_branch', v->>'error' = 'sub_branch', v::text);
  v := public.apply_booking_changes(b, t + 14, t + 15, NULL, NULL, 'Praha 1', 50.08, 14.42, 2000);
  PERFORM pg_temp.ok('T35 termín + místo najednou staré RPC → sub_two_steps', v->>'error' = 'sub_two_steps', v::text);
  v := public.apply_booking_changes(b, t + 14, t + 15);
  PERFORM pg_temp.ok('T35b staré RPC apply_booking_changes jen termín → přes jádro předplatného, zdarma', (v->>'success')::boolean
    AND (SELECT total_price FROM bookings WHERE id = b) = 0
    AND (SELECT (start_date AT TIME ZONE 'Europe/Prague')::date FROM bookings WHERE id = b) = t + 14, v::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.extend_booking(b, (t + 17)::timestamptz);
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  PERFORM pg_temp.ok('T36 placené prodloužení starší appky → sub_no_payment_needed', v->>'error' = 'sub_no_payment_needed', v::text);
  v := public.reschedule_booking_free(b, t + 25, t + 26);
  PERFORM pg_temp.ok('T37 reschedule_booking_free → jádro předplatného',
    (SELECT (start_date AT TIME ZONE 'Europe/Prague')::date FROM bookings WHERE id = b) = t + 25, v::text);
  -- předvyplněný protokol = převzato (P9b)
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE bookings SET handover_prefilled_at = now() WHERE id = b;
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.subscription_change_booking(b, t + 22, t + 23, NULL, false);
  PERFORM pg_temp.ok('T38 po předvyplnění protokolu nejde posunout začátek → active_start_locked', v->>'error' = 'active_start_locked', v::text);
  v := public.subscription_change_booking(b, NULL, NULL, NULL, false, '15:00');
  PERFORM pg_temp.ok('T38b ani čas vyzvednutí → active_pickup_time_locked', v->>'error' = 'active_pickup_time_locked', v::text);
  v := public.cancel_booking_tracked(b, 'test');
  PERFORM pg_temp.ok('T38c zákazník po předvyplnění nestornuje → wrong_status', v->>'error' = 'wrong_status', v::text);
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE bookings SET handover_prefilled_at = NULL WHERE id = b;
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T30–T38 výjimka', false, SQLERRM);
END $$;

DO $$
DECLARE v jsonb; b uuid; t date := public._sub_today(); r bookings;
BEGIN
  -- u6 START: zítřejší výpůjčka, storno zákazníkem < 48 h → počítá se do pauzy
  b := pg_temp.mkb('66666666-6666-6666-6666-666666666666', 'd0000000-0000-0000-0000-000000000002', t + 1, t + 1);
  PERFORM pg_temp.as_('66666666-6666-6666-6666-666666666666', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  v := public.cancel_booking_tracked(b, 'nechci');
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T40 pozdní storno zákazníkem → zrušeno, počítá se do pauzy', r.status = 'cancelled' AND r.subscription_pause_counts, v::text);
  v := public.subscription_check_booking('d0000000-0000-0000-0000-000000000002', t + 3, t + 3, NULL);
  PERFORM pg_temp.ok('T40b po pozdním stornu běží pauza → další jízda až po ní', v->>'code' IN ('sub_pause', 'sub_pause_between'), v::text);
  -- systémové zrušení: 100 %, zdroj system, bez pauzy
  b := pg_temp.mkb('66666666-6666-6666-6666-666666666666', 'd0000000-0000-0000-0000-000000000002', t + 40, t + 40);
  PERFORM pg_temp.as_('66666666-6666-6666-6666-666666666666', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_cancel_booking(b, 'test');
  SELECT * INTO r FROM bookings WHERE id = b;
  PERFORM pg_temp.ok('T41 systémové zrušení → cancelled_by_source system, bez pauzy, 100 %',
    r.status = 'cancelled' AND r.cancelled_by_source = 'system' AND NOT r.subscription_pause_counts
    AND (SELECT refund_percent FROM booking_cancellations WHERE booking_id = b) = 100, r.cancelled_by_source);
  PERFORM pg_temp.ok('T41b GUC systémového storna po volání vynulován', COALESCE(current_setting('motogo.sub_system_cancel', true), '') = '', NULL);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T40–T41 výjimka', false, SQLERRM);
END $$;

-- výměna motorky rozdělením (P2 §3, P11a 1.4) a trigger po vrácení → kolize s další výpůjčkou
DO $$
DECLARE v jsonb; b uuid := NULLIF(current_setting('test.b2', true), '')::uuid; t date := public._sub_today(); r bookings; nb uuid;
BEGIN
  PERFORM pg_temp.as_(NULL, NULL);
  -- b2 (u2) přesuneme na dnešek–zítra a vydáme (aktivní)
  PERFORM public._subscription_change_core(b, t, t + 1, NULL, false, NULL, NULL, NULL, true, 'test', 'admin');
  PERFORM public._sub_rpc(true); UPDATE bookings SET status = 'active', picked_up_at = now(), handover_protocol_filled_at = now() WHERE id = b; PERFORM public._sub_rpc(false);
  PERFORM pg_temp.ok('T42- příprava: výpůjčka vydána (aktivní)', (SELECT status FROM bookings WHERE id = b) = 'active', NULL);
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.subscription_swap_moto(b, 'd0000000-0000-0000-0000-000000000001', t + 1, '10:00', true);
  PERFORM pg_temp.ok('T42 suchý běh výměny (dražší → zdarma, bez doplatku)', (v->>'success')::boolean AND COALESCE((v->>'net')::numeric, 0) = 0, v::text);
  v := public.subscription_swap_moto(b, 'd0000000-0000-0000-0000-000000000001', t + 1, '10:00', false);
  nb := (v->>'new_booking_id')::uuid;
  SELECT * INTO r FROM bookings WHERE id = nb;
  PERFORM pg_temp.ok('T42b výměna rozdělením: B navazuje, z předplatného, zaplaceno',
    (v->>'success')::boolean AND r.continues_booking_id = b AND r.subscription_id IS NOT NULL AND r.payment_method = 'subscription'
    AND (SELECT (end_date AT TIME ZONE 'Europe/Prague')::date FROM bookings WHERE id = b) = t, v::text);
  v := public.subscription_change_booking(b, t, t + 3, NULL, false);
  PERFORM pg_temp.ok('T42c první část řetězu má zamčený konec → sub_chain_locked', v->>'error' = 'sub_chain_locked', v::text);
  -- vrácení A pozdě (za 12 dní) → další výpůjčka v pauze dostane příznak kolize
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._sub_rpc(true);
  UPDATE bookings SET status = 'cancelled' WHERE id = nb;       -- B stranou, ať nekoliduje s testem
  PERFORM public._sub_rpc(false);
  nb := pg_temp.mkb('22222222-2222-2222-2222-222222222222', 'd0000000-0000-0000-0000-000000000004', t + 12, t + 12);
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.apply_subscription_to_booking(nb);
  PERFORM pg_temp.ok('T43 další výpůjčka po pauze přijata', (v->>'success')::boolean, v::text);
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE bookings SET status = 'completed', returned_at = now() + interval '5 days', actual_return_date = now() + interval '5 days' WHERE id = b;
  PERFORM pg_temp.ok('T43b pozdní vrácení → kolize s výpůjčkou v pauze (subscription_conflict = pause + událost)',
    (SELECT subscription_conflict FROM bookings WHERE id = nb) = 'pause'
    AND EXISTS (SELECT 1 FROM subscription_events WHERE booking_id = nb AND type = 'conflict'),
    (SELECT COALESCE(subscription_conflict, 'NULL') FROM bookings WHERE id = nb));
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.subscription_conflict_to_commercial(nb);
  PERFORM pg_temp.ok('T43c „pokračovat za běžnou cenu“ → zrušeno + předvyplnění', (v->>'success')::boolean
    AND (SELECT status FROM bookings WHERE id = nb) = 'cancelled' AND v->'prefill'->>'moto_id' IS NOT NULL, v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T42–T43 výjimka', false, SQLERRM);
END $$;
