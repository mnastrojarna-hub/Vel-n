-- =============================================================================
-- PŘEDPLATNÉ p11c: řízení hodinové úlohy, fronta událostí pro edge `subscription-cron`, plánovač (P13 A7, C4;
-- nálezy R1-11, R1-23). Úloha neběží dvakrát naráz (zámek), chyba jednoho předplatného nezastaví ostatní,
-- zaplacená a nezapsaná objednávka se zkouší znovu, edge se budí hned. Události si edge zabírá sám (klíče v `data`,
-- F-edge FE5) — SQL je respektuje a nikdy nemaže.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._sub_tick_log(p_action text, p_id uuid, p_error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO debug_log (source, action, status, error_message, request_data)
  VALUES ('subscription_tick', p_action, 'error', p_error, jsonb_build_object('id', p_id));
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- Zaplacené objednávky předplatného, které se nepodařilo zapsat (chyba v triggeru) — zkusit znovu
CREATE OR REPLACE FUNCTION public._sub_retry_orders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; n int := 0;
BEGIN
  FOR o IN SELECT id, subscription_id FROM shop_orders
            WHERE subscription_id IS NOT NULL AND subscription_purpose IS NOT NULL AND payment_status = 'paid'
              AND NOT (COALESCE(subscription_meta, '{}'::jsonb) ? 'applied') ORDER BY created_at LIMIT 100 LOOP
    BEGIN
      PERFORM public._sub_order_apply(o.id);
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      PERFORM public._sub_tick_log('order_retry_failed', o.id, SQLERRM);
      PERFORM public._sub_event(o.subscription_id, 'order_paid_failed', jsonb_build_object('order_id', o.id, 'error', SQLERRM),
        'order_paid_failed:' || o.id, true);
    END;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.subscription_tick()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; b record; v_n int := 0; v_subs int := 0; v_err int := 0; v_busy int := 0; v_orders int := 0;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('subscription:tick')::bigint) THEN      -- P13 C4: nikdy dvakrát naráz
    RETURN jsonb_build_object('success', true, 'skipped', 'already_running');
  END IF;
  PERFORM set_config('motogo.sub_kick', '1', true);       -- edge se zavolá jednou na konci
  v_orders := public._sub_retry_orders();
  FOR r IN SELECT id, user_id FROM subscriptions WHERE status IN ('pending','active','suspended','defaulted') ORDER BY created_at LOOP
    -- zákazník právě něco dělá (platba, rezervace) → jeho předplatné počká na další běh
    IF r.user_id IS NOT NULL AND NOT pg_try_advisory_xact_lock(hashtext('subscription:' || r.user_id::text)::bigint) THEN
      v_busy := v_busy + 1; CONTINUE;
    END IF;
    BEGIN
      v_n := v_n + public._sub_tick_one(r.id);
      v_subs := v_subs + 1;
    EXCEPTION WHEN OTHERS THEN       -- R1-11: jeden vadný řádek nezastaví ostatní
      v_err := v_err + 1;
      PERFORM public._sub_tick_log('subscription_failed', r.id, SQLERRM);
      BEGIN
        PERFORM public._sub_event(r.id, 'tick_error', jsonb_build_object('error', SQLERRM), 'tick_error:' || public._sub_today(), true);
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END;
  END LOOP;
  -- pojistka: nadcházející výpůjčka předplatného, které už skončilo (nemělo by nastat) → zrušit zdarma před začátkem
  FOR b IN SELECT bk.id FROM bookings bk JOIN subscriptions s2 ON s2.id = bk.subscription_id
            WHERE bk.status IN ('pending','reserved') AND s2.status IN ('ended','cancelled')
              AND ((bk.start_date AT TIME ZONE 'Europe/Prague')::date + COALESCE(bk.pickup_time, time '09:00')) AT TIME ZONE 'Europe/Prague'
                  < now() + make_interval(hours => (public._sub_cfg()->'dunning'->>'cancel_booking_hours_before')::int) LOOP
    BEGIN
      PERFORM public._sub_cancel_booking(b.id, 'payment_overdue');
      v_n := v_n + 1;
    EXCEPTION WHEN OTHERS THEN PERFORM public._sub_tick_log('booking_cancel_failed', b.id, SQLERRM);
    END;
  END LOOP;
  PERFORM set_config('motogo.sub_kick', '', true);
  IF EXISTS (SELECT 1 FROM subscription_events WHERE notify AND processed_at IS NULL) THEN PERFORM public._sub_kick(true); END IF;
  RETURN jsonb_build_object('success', true, 'bookings_checked', v_n, 'subscriptions', v_subs, 'errors', v_err, 'busy', v_busy,
    'orders_retried', v_orders);
END $$;

-- Čas z textu (klíče v data zapisuje edge); nečitelná hodnota = NULL, nikdy výjimka
CREATE OR REPLACE FUNCTION public._sub_ts(p text)
RETURNS timestamptz LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN p::timestamptz;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $$;

-- Čeká událost na zpracování? Vyhrazené klíče v `data` (F-edge FE5) zapisuje edge `subscription-cron`: `claimed_at` /
-- `claimed_by` = právě ji zpracovává jeden běh (zábor starší 10 minut propadá), `next_try_at` = odklad / odstup po chybě,
-- `mailed`, `attempts`, `last_error`. SQL tyto klíče nikdy nemaže ani nepřepisuje (kromě vlastního záboru níže).
CREATE OR REPLACE FUNCTION public._sub_event_waiting(e public.subscription_events)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT e.notify AND e.processed_at IS NULL
     AND COALESCE(public._sub_ts(e.data->>'claimed_at') < now() - interval '10 minutes', true)
     AND COALESCE(public._sub_ts(e.data->>'next_try_at') <= now(), true)
$$;

-- Záložní výdej událostí pro ruční / budoucí použití (P13 C4). Edge `subscription-cron` si události zabírá sám
-- podmíněným zápisem `data.claimed_at` (FE5); tato funkce používá TENTÝŽ zábor (zapíše `data.claimed_at`,
-- `claimed_by='sql'`), takže se s edge nikdy nepotká nad stejnou událostí. Vrací řádky událostí nejstarší napřed.
CREATE OR REPLACE FUNCTION public.subscription_events_claim(p_limit integer DEFAULT 40)
RETURNS SETOF public.subscription_events LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  UPDATE subscription_events e
     SET data = e.data || jsonb_build_object('claimed_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'claimed_by', 'sql')
   WHERE e.id IN (SELECT x.id FROM subscription_events x WHERE public._sub_event_waiting(x)
                   ORDER BY x.created_at, x.id LIMIT LEAST(GREATEST(COALESCE(p_limit, 40), 1), 500) FOR UPDATE SKIP LOCKED)
  RETURNING e.*;
END $$;

-- Edge subscription-cron po zpracování události (ok / chyba k dalšímu pokusu — vydá se znovu po uplynutí lhůty)
CREATE OR REPLACE FUNCTION public.subscription_events_mark(p_ids bigint[], p_error text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF p_error IS NULL THEN
    UPDATE subscription_events SET processed_at = now() WHERE id = ANY(p_ids) AND processed_at IS NULL;
  ELSE
    UPDATE subscription_events SET data = data || jsonb_build_object('last_error', left(p_error, 500), 'attempts',
           COALESCE((data->>'attempts')::int, 0) + 1) WHERE id = ANY(p_ids) AND processed_at IS NULL;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Rozdělovač (každých 5 minut): čeká-li něco na edge, zavolá ho; zkusí znovu nezapsané zaplacené objednávky (R1-23)
CREATE OR REPLACE FUNCTION public.subscription_dispatch()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_orders int := 0; v_events int;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('subscription:dispatch')::bigint) THEN
    RETURN jsonb_build_object('success', true, 'skipped', 'already_running');
  END IF;
  PERFORM set_config('motogo.sub_kick', '1', true);
  IF EXISTS (SELECT 1 FROM shop_orders WHERE subscription_id IS NOT NULL AND subscription_purpose IS NOT NULL AND payment_status = 'paid'
              AND NOT (COALESCE(subscription_meta, '{}'::jsonb) ? 'applied')) THEN
    v_orders := public._sub_retry_orders();
  END IF;
  PERFORM set_config('motogo.sub_kick', '', true);
  SELECT count(*) INTO v_events FROM subscription_events e
   WHERE e.notify AND e.processed_at IS NULL AND public._sub_event_waiting(e);
  IF v_events > 0 THEN PERFORM public._sub_kick(true); END IF;
  RETURN jsonb_build_object('success', true, 'events_waiting', v_events, 'orders_retried', v_orders);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_tick_log(text, uuid, text)','_sub_retry_orders()','subscription_tick()','_sub_ts(text)',
                           '_sub_event_waiting(subscription_events)',
                           'subscription_events_claim(integer)','subscription_events_mark(bigint[], text)','subscription_dispatch()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- Úlohy pg_cron; nečinné, dokud neexistuje žádné předplatné
DO $$
BEGIN
  BEGIN PERFORM cron.unschedule('subscription-tick'); EXCEPTION WHEN OTHERS THEN NULL; END;
  PERFORM cron.schedule('subscription-tick', '17 * * * *', $cron$ SELECT public.subscription_tick(); $cron$);
  BEGIN PERFORM cron.unschedule('subscription-dispatch'); EXCEPTION WHEN OTHERS THEN NULL; END;
  PERFORM cron.schedule('subscription-dispatch', '*/5 * * * *', $cron$ SELECT public.subscription_dispatch(); $cron$);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'cron.schedule selhalo (pg_cron nedostupné?): %', SQLERRM;
END $$;
