-- =============================================================================
-- PŘEDPLATNÉ p11a: zaplacená objednávka e-shopu s předplatným (P2 §6.2, P11b 4.6, 4.7) a trigger po vrácení
-- (P2 §6.1, P11a 1.3, P11b 5.7). Triggery NIKDY nevyhodí výjimku (neshodí confirm_shop_payment / dokončení).
-- =============================================================================

-- BEFORE: objednávka předplatného se při zaplacení rovnou „doručí“ → žádný e-mail e-shopu (trg_shop_order_confirmed_email
-- přeskočí delivered), jeden doklad shop_final (trg_generate_shop_final_on_ship), nic „k odeslání“.
CREATE OR REPLACE FUNCTION public._sub_order_paid_before()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.subscription_id IS NOT NULL AND NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid' THEN
    NEW.status := 'delivered';
    NEW.delivered_at := COALESCE(NEW.delivered_at, now());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_a_sub_order_paid ON public.shop_orders;
CREATE TRIGGER trg_a_sub_order_paid BEFORE UPDATE OF payment_status ON public.shop_orders
  FOR EACH ROW EXECUTE FUNCTION public._sub_order_paid_before();

-- AFTER: podle účelu aktivace / obnovení / upgrade / úhrada dluhu (pozdní platba → automatická vratka uvnitř funkcí)
CREATE OR REPLACE FUNCTION public._sub_order_paid_after()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb; v_method text := COALESCE(NEW.payment_method, 'bank');
BEGIN
  IF NEW.subscription_id IS NULL OR NEW.payment_status <> 'paid' OR OLD.payment_status IS NOT DISTINCT FROM 'paid' THEN RETURN NEW; END IF;
  BEGIN
    v := CASE NEW.subscription_purpose
      WHEN 'annual' THEN public.subscription_activate(NEW.subscription_id, v_method, NEW.total, NULL, NEW.id, NULL, now())
      WHEN 'renewal' THEN public.subscription_record_payment(NEW.subscription_id, 'renewal', NEW.total, v_method, NULL, NEW.id, now(), NULL)
      WHEN 'upgrade' THEN public.subscription_apply_upgrade(NEW.subscription_id, NEW.subscription_meta->>'plan', NEW.total, v_method, NULL, NEW.id)
      WHEN 'accelerated' THEN public.subscription_record_payment(NEW.subscription_id, 'accelerated', NEW.total, v_method, NULL, NEW.id, now(), NULL)
      WHEN 'installments' THEN public.subscription_record_payment(NEW.subscription_id, 'debt', NEW.total, v_method, NULL, NEW.id, now(), NULL)
    END;
    INSERT INTO debug_log (source, action, status, request_data)
    VALUES ('_sub_order_paid_after', COALESCE(NEW.subscription_purpose, '?'),
            CASE WHEN COALESCE((v->>'success')::boolean, false) THEN 'ok' ELSE 'error' END,
            jsonb_build_object('order_id', NEW.id, 'result', v));
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      INSERT INTO debug_log (source, action, status, error_message, request_data)
      VALUES ('_sub_order_paid_after', 'failed', 'error', SQLERRM, jsonb_build_object('order_id', NEW.id));
      PERFORM public._sub_event(NEW.subscription_id, 'order_paid_failed', jsonb_build_object('order_id', NEW.id, 'error', SQLERRM),
        'order_paid_failed:' || NEW.id, true);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sub_order_paid ON public.shop_orders;
CREATE TRIGGER trg_sub_order_paid AFTER UPDATE OF payment_status ON public.shop_orders
  FOR EACH ROW EXECUTE FUNCTION public._sub_order_paid_after();

-- Po vrácení / dokončení výpůjčky z předplatného: budoucí výpůjčky znovu přes _subscription_check (P11a 1.3);
-- kolize pauzy → subscription_conflict + e-mail; zmizí-li kolize (dřívější úprava), značka se smaže.
CREATE OR REPLACE FUNCTION public._sub_after_return()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; v jsonb; v_code text;
BEGIN
  IF NEW.subscription_id IS NULL OR NEW.status <> 'completed' THEN RETURN NEW; END IF;
  IF OLD.status = 'completed' AND OLD.returned_at IS NOT DISTINCT FROM NEW.returned_at
     AND OLD.actual_return_date IS NOT DISTINCT FROM NEW.actual_return_date THEN RETURN NEW; END IF;
  BEGIN
    FOR r IN SELECT id, user_id, moto_id, subscription_conflict, subscription_extra_days,
                    (start_date AT TIME ZONE 'Europe/Prague')::date AS sd, (end_date AT TIME ZONE 'Europe/Prague')::date AS ed
               FROM bookings WHERE subscription_id = NEW.subscription_id AND id <> NEW.id
                AND status IN ('pending','reserved') ORDER BY start_date LOOP
      v := public._subscription_check(r.user_id, r.moto_id, r.sd, r.ed, r.id, r.subscription_extra_days, NULL);
      v_code := CASE WHEN COALESCE((v->>'ok')::boolean, false) THEN NULL
                     WHEN v->>'code' IN ('sub_pause','sub_pause_between') THEN 'pause' ELSE NULL END;
      IF v_code IS DISTINCT FROM r.subscription_conflict THEN
        PERFORM public._sub_rpc(true);
        UPDATE bookings SET subscription_conflict = v_code WHERE id = r.id;
        PERFORM public._sub_rpc(false);
        IF v_code IS NOT NULL THEN
          PERFORM public._sub_event(NEW.subscription_id, 'conflict', jsonb_build_object('booking_id', r.id, 'code', v->>'code',
            'params', v->'params', 'returned_booking_id', NEW.id), 'conflict:' || r.id || ':' || public._sub_today(), true, r.id);
        END IF;
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public._sub_rpc(false);
    INSERT INTO debug_log (source, action, status, error_message, request_data)
    VALUES ('_sub_after_return', 'failed', 'error', SQLERRM, jsonb_build_object('booking_id', NEW.id));
  END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sub_after_return ON public.bookings;
CREATE TRIGGER trg_sub_after_return AFTER UPDATE OF status, returned_at, actual_return_date ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public._sub_after_return();

-- Smazání účtu s živým předplatným / dluhem odmítnout (P11b 5.8) — volá upravené delete_customer_account (p12b)
CREATE OR REPLACE FUNCTION public._sub_blocks_account_delete(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM subscriptions WHERE user_id = p_user AND status IN ('pending','active','suspended','defaulted'))
      OR EXISTS (SELECT 1 FROM subscription_debts d JOIN subscriptions s ON s.id = d.subscription_id
                  WHERE s.user_id = p_user AND d.status = 'open')
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_order_paid_before()','_sub_order_paid_after()','_sub_after_return()','_sub_blocks_account_delete(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
