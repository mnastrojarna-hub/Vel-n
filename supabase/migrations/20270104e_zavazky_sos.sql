-- E1) Závazek založený z dokladu se srovná s dokladem hned při změně dokladu (dřív až otevřením Finance → Závazky).
--     Údaj, který v dokladu chybí, v závazku nic nemaže. Smazání dokladu maže závazek už dnes (cizí klíč).
CREATE OR REPLACE FUNCTION public.sync_liability_from_event() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m jsonb := COALESCE(NEW.metadata, '{}'::jsonb); v_due date;
BEGIN
  BEGIN v_due := NULLIF(m->>'due_date', '')::date; EXCEPTION WHEN OTHERS THEN v_due := NULL; END;
  UPDATE acc_liabilities l SET
    counterparty    = COALESCE(NULLIF(m->>'supplier_name', ''), l.counterparty),
    amount          = COALESCE(NULLIF(NEW.amount_czk, 0), l.amount),
    due_date        = COALESCE(v_due, l.due_date),
    variable_symbol = COALESCE(NULLIF(m->>'variable_symbol', ''), l.variable_symbol),
    invoice_number  = COALESCE(NULLIF(m->>'invoice_number', ''), l.invoice_number)
  WHERE l.financial_event_id = NEW.id;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'sync_liability_from_event: %', SQLERRM; RETURN NEW;   -- uložení dokladu nesmí spadnout
END $$;

DROP TRIGGER IF EXISTS trg_sync_liability_from_event ON public.financial_events;
CREATE TRIGGER trg_sync_liability_from_event AFTER UPDATE OF amount_czk, metadata ON public.financial_events
  FOR EACH ROW WHEN (OLD.amount_czk IS DISTINCT FROM NEW.amount_czk OR OLD.metadata IS DISTINCT FROM NEW.metadata)
  EXECUTE FUNCTION public.sync_liability_from_event();

-- E2) Časová osa SOS: „kdo to udělal“ je text (e-mail obsluhy, „System“), sloupec ale čekal číslo účtu,
--     takže se NEULOŽIL žádný krok obsluhy ani poznámka z Velínu. Dosavadní hodnoty zůstávají.
ALTER TABLE public.sos_timeline ALTER COLUMN performed_by TYPE text USING performed_by::text;

-- Poznámky obsluhy k incidentu jsou interní — zákazník je v appce nesmí dostat.
DROP POLICY IF EXISTS sos_timeline_hide_admin_notes ON public.sos_timeline;
CREATE POLICY sos_timeline_hide_admin_notes ON public.sos_timeline AS RESTRICTIVE FOR SELECT
  USING (action <> 'admin_note' OR public.is_admin());

NOTIFY pgrst, 'reload schema';
