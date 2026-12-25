-- SOS náhradní motorka z appky (zadání majitele 2026-12-25): zákazník si smí sám
-- vybrat jen VOLNOU motorku, která stojí na pobočce, ze které vyjel. Volnost už hlídá
-- `sos_swap_bookings`; pobočku hlídá tento trigger (obsluha a server bez omezení).
CREATE OR REPLACE FUNCTION public._guard_sos_replacement_branch() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_from uuid; v_repl uuid;
BEGIN
  IF public._rpc_caller_is_staff() THEN RETURN NEW; END IF;
  SELECT COALESCE(b.branch_id, m.branch_id) INTO v_from
    FROM bookings b LEFT JOIN motorcycles m ON m.id = b.moto_id
   WHERE b.id = NEW.replacement_for_booking_id;
  SELECT branch_id INTO v_repl FROM motorcycles WHERE id = NEW.moto_id;
  IF v_from IS NOT NULL AND v_repl IS DISTINCT FROM v_from THEN
    RAISE EXCEPTION 'Vybraná motorka není na pobočce, ze které jste vyjeli, do konce pronájmu volná — vyberte prosím jinou.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._guard_sos_replacement_branch() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sos_replacement_branch ON public.bookings;
CREATE TRIGGER trg_sos_replacement_branch BEFORE INSERT ON public.bookings
  FOR EACH ROW WHEN (NEW.sos_replacement IS TRUE AND NEW.replacement_for_booking_id IS NOT NULL)
  EXECUTE FUNCTION public._guard_sos_replacement_branch();
