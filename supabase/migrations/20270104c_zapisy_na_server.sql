-- Zápisy, které dnes dělá prohlížeč při pouhém otevření Velínu, přebírá server.
-- Každých 10 minut:
--   1) motorka „nedostupná do“ po termínu → zpět do provozu (stav pak srovná sync_moto_service_status)
--   2) zaplacená rezervace zaseklá ve stavu „čeká na platbu“ → rezervovaná (převzetí řeší dál předání / kiosk / noční úloha)
--   3) dokončená zaplacená rezervace bez konečné faktury → faktura (stejná funkce jako při běžném dokončení;
--      ne test, ne SOS náhrada, ne výpůjčka z předplatného za 0 Kč — Velín je dřív vystavoval i těm)
--   4) prošlé poukazy a slevové kódy → neplatné (stávající funkce)
--   5) nezaplacený závazek po splatnosti → „po splatnosti“
-- Každou hodinu: přepočet „Chybí kus“ na 120 dní.

-- C1) Konečná faktura i dodatečně: stejná funkce, jen smí běžet i pro už dokončenou rezervaci,
--     a to výhradně při volání z issue_missing_final_invoices (příznak platí jen v téže transakci).
DO $do$
DECLARE
  d text := pg_get_functiondef('public.generate_final_invoice_on_complete()'::regprocedure);
  a text := $a$IF OLD.status != 'active' OR NEW.status != 'completed' THEN RETURN NEW; END IF;$a$;
  b text := $b$IF (OLD.status != 'active' AND COALESCE(current_setting('motogo.kf_dohnat', true), '') <> '1')
     OR NEW.status != 'completed' THEN RETURN NEW; END IF;$b$;
BEGIN
  IF position('motogo.kf_dohnat' IN d) = 0 THEN
    IF position(a IN d) = 0 THEN RAISE EXCEPTION 'generate_final_invoice_on_complete: nenalezen řádek k úpravě'; END IF;
    EXECUTE replace(d, a, b);
  END IF;
END $do$;

DROP TRIGGER IF EXISTS trg_generate_final_invoice_dohnat ON public.bookings;
CREATE TRIGGER trg_generate_final_invoice_dohnat AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'completed' AND NEW.status = 'completed')
  EXECUTE FUNCTION public.generate_final_invoice_on_complete();

CREATE OR REPLACE FUNCTION public.issue_missing_final_invoices(p_days integer DEFAULT 14) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN
    SELECT b.id FROM bookings b
     WHERE b.status = 'completed' AND b.payment_status IN ('paid', 'partial_refund', 'refund_pending')
       AND b.is_test IS NOT TRUE AND b.sos_replacement IS NOT TRUE
       AND b.end_date >= now() - make_interval(days => p_days)
       AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.booking_id = b.id AND i.type = 'final')
       AND NOT (b.subscription_id IS NOT NULL AND COALESCE(b.total_price, 0) <= 0
                AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.booking_id = b.id
                                 AND i.type IN ('payment_receipt', 'credit_note') AND i.status <> 'cancelled'))
     ORDER BY b.end_date LIMIT 20
  LOOP
    PERFORM set_config('motogo.kf_dohnat', '1', true);
    UPDATE bookings SET status = status WHERE id = r.id;
    PERFORM set_config('motogo.kf_dohnat', '', true);
    IF EXISTS (SELECT 1 FROM invoices WHERE booking_id = r.id AND type = 'final') THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;

-- C2) Společná údržba každých 10 minut; každý krok zvlášť, chyba jednoho nezastaví ostatní
CREATE OR REPLACE FUNCTION public.velin_upkeep() RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; v_motos integer := 0; v_paid integer := 0; v_kf integer := 0; v_err text[] := '{}'; v_res jsonb;
BEGIN
  BEGIN
    FOR r IN
      UPDATE motorcycles SET status = 'active', unavailable_until = NULL, unavailable_reason = NULL
       WHERE status = 'unavailable' AND unavailable_until <= now() RETURNING id
    LOOP
      PERFORM public.sync_moto_service_status(r.id);
      v_motos := v_motos + 1;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN v_err := v_err || ('motorky: ' || SQLERRM);
  END;

  FOR r IN
    SELECT id FROM bookings
     WHERE status = 'pending' AND payment_status = 'paid' AND is_test IS NOT TRUE
       AND updated_at < now() - interval '10 minutes'   -- potvrzení platby zapisuje oba stavy naráz; tohle je pojistka
     ORDER BY start_date LIMIT 50
  LOOP
    BEGIN
      UPDATE bookings SET status = 'reserved', confirmed_at = COALESCE(confirmed_at, now())
       WHERE id = r.id AND status = 'pending' AND payment_status = 'paid';
      v_paid := v_paid + 1;
    EXCEPTION WHEN OTHERS THEN v_err := v_err || ('rezervace ' || r.id || ': ' || SQLERRM);
    END;
  END LOOP;

  BEGIN v_kf := public.issue_missing_final_invoices();
  EXCEPTION WHEN OTHERS THEN v_err := v_err || ('faktury: ' || SQLERRM); END;

  BEGIN PERFORM public.expire_vouchers_and_promos();
  EXCEPTION WHEN OTHERS THEN v_err := v_err || ('poukazy: ' || SQLERRM); END;

  BEGIN
    UPDATE acc_liabilities SET status = 'overdue'
     WHERE status = 'pending' AND due_date < (now() AT TIME ZONE 'Europe/Prague')::date;
  EXCEPTION WHEN OTHERS THEN v_err := v_err || ('závazky: ' || SQLERRM); END;

  v_res := jsonb_build_object('motorky', v_motos, 'rezervace', v_paid, 'faktury', v_kf, 'chyby', to_jsonb(v_err));
  IF v_motos + v_paid + v_kf > 0 OR cardinality(v_err) > 0 THEN
    INSERT INTO debug_log (source, action, component, status, response_data)
    VALUES ('velin_upkeep', 'tick', 'cron', CASE WHEN cardinality(v_err) > 0 THEN 'warning' ELSE 'ok' END, v_res);
  END IF;
  RETURN v_res;
END $$;

REVOKE ALL ON FUNCTION public.issue_missing_final_invoices(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.velin_upkeep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_missing_final_invoices(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.velin_upkeep() TO service_role;

DO $$
BEGIN
  BEGIN PERFORM cron.unschedule('velin-upkeep'); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN PERFORM cron.unschedule('gear-shortages-refresh'); EXCEPTION WHEN OTHERS THEN NULL; END;
  PERFORM cron.schedule('velin-upkeep', '3-59/10 * * * *', $cron$ SELECT public.velin_upkeep(); $cron$);
  PERFORM cron.schedule('gear-shortages-refresh', '7 * * * *', $cron$ SELECT public.detect_gear_shortages(120); $cron$);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'cron.schedule velin-upkeep selhalo: %', SQLERRM;
END $$;

-- NÁVRAT: SELECT cron.unschedule('velin-upkeep'); SELECT cron.unschedule('gear-shortages-refresh');
--         DROP TRIGGER trg_generate_final_invoice_dohnat ON public.bookings;
