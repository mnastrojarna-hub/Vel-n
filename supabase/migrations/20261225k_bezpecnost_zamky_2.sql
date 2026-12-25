-- BEZPEČNOST 2 (audit 2026-12-25): tabulky čitelné / zapisovatelné bez důvodu,
-- sloupce, které si zákazník směl přepsat přímo přes REST. Idempotentní.

-- 1) Příjemky skladu: dřív je četl, měnil i mazal každý přihlášený zákazník.
DROP POLICY IF EXISTS "stock_receipts_admin_all" ON public.stock_receipts;
CREATE POLICY "stock_receipts_admin_all" ON public.stock_receipts
  TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 2) Poloha motorek: veřejné čtení pryč (správce čte přes moto_locations_admin).
DROP POLICY IF EXISTS "moto_locations_read" ON public.moto_locations;

-- 3) Zprávy: stará politika dovolila zákazníkovi vložit zprávu „od obsluhy“.
--    Zákazník dál píše přes messages_customer_insert, obsluha přes messages_admin.
DROP POLICY IF EXISTS "Users and admins can send messages" ON public.messages;

-- 4) Interní číselníky a servis: veřejné čtení pryč (správce má vlastní politiky).
DROP POLICY IF EXISTS "maintenance_log_public_read" ON public.maintenance_log;
DROP POLICY IF EXISTS "Anyone can view message templates" ON public.message_templates;
DROP POLICY IF EXISTS "message_templates_read" ON public.message_templates;
DROP POLICY IF EXISTS "sku_catalog_read" ON public.sku_catalog;
DROP POLICY IF EXISTS "service_interval_presets_public_read" ON public.service_interval_presets;
DROP POLICY IF EXISTS "service_task_catalog_public_read" ON public.service_task_catalog;
DROP POLICY IF EXISTS "moto_day_prices_public_read" ON public.moto_day_prices;

-- 5) Cenová pravidla (obsahují i slevový kód): veřejné čtení pryč; kalkulace ceny
--    je čte dál, proto běží s právy vlastníka (nic podle volajícího nerozhoduje).
ALTER FUNCTION public.calc_booking_price_v2(uuid, date, date, text) SECURITY DEFINER SET search_path = public;
DROP POLICY IF EXISTS "Anyone can view pricing rules" ON public.pricing_rules;

-- 6) Nastavení: mapa nabídek Slevomatu není pro veřejnost (edge ji čte službou).
DROP POLICY IF EXISTS "Public read non-secret" ON public.app_settings;
CREATE POLICY "Public read non-secret" ON public.app_settings FOR SELECT
  USING (key <> ALL (ARRAY['service_role_key', 'cms_admin_token', 'slevomat_voucher_map']));

-- 7) Rezervace: sloupce, které zákazník přímým zápisem nikdy nemění (zapisuje je
--    server / obsluha). Přímý zápis zákazníka je tiše vrátí na původní hodnotu.
CREATE OR REPLACE FUNCTION public._guard_customer_booking_columns() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR COALESCE(public.is_admin(), false) THEN RETURN NEW; END IF;
  NEW.user_id               := OLD.user_id;
  NEW.is_test               := OLD.is_test;
  NEW.mod_surcharge_due     := OLD.mod_surcharge_due;
  NEW.mod_surcharge_paid_at := OLD.mod_surcharge_paid_at;
  NEW.damage_flag           := OLD.damage_flag;
  NEW.damage_note           := OLD.damage_note;
  NEW.payment_vs            := OLD.payment_vs;
  NEW.returned_at           := OLD.returned_at;
  NEW.actual_return_date    := OLD.actual_return_date;
  NEW.continues_booking_id  := OLD.continues_booking_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_0_customer_booking_columns ON public.bookings;
CREATE TRIGGER trg_0_customer_booking_columns BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public._guard_customer_booking_columns();

-- 8) SOS: zákazník u vlastního incidentu mění jen své rozhodnutí, fotky a popis;
--    zavinění, stav, náhradu a poznámky obsluhy zapisuje server / obsluha.
CREATE OR REPLACE FUNCTION public._guard_customer_sos_columns() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR COALESCE(public.is_admin(), false) THEN RETURN NEW; END IF;
  NEW.user_id                := OLD.user_id;
  NEW.booking_id             := OLD.booking_id;
  NEW.is_customer_fault      := OLD.is_customer_fault;
  NEW.customer_fault         := OLD.customer_fault;
  NEW.status                 := OLD.status;
  NEW.severity               := OLD.severity;
  NEW.admin_notes            := OLD.admin_notes;
  NEW.resolution             := OLD.resolution;
  NEW.resolved_by            := OLD.resolved_by;
  NEW.resolved_at            := OLD.resolved_at;
  NEW.assigned_to            := OLD.assigned_to;
  NEW.replacement_status     := OLD.replacement_status;
  NEW.replacement_data       := OLD.replacement_data;
  NEW.replacement_booking_id := OLD.replacement_booking_id;
  NEW.replacement_moto_id    := OLD.replacement_moto_id;
  NEW.original_booking_id    := OLD.original_booking_id;
  NEW.original_moto_id       := OLD.original_moto_id;
  NEW.is_test                := OLD.is_test;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_0_customer_sos_columns ON public.sos_incidents;
CREATE TRIGGER trg_0_customer_sos_columns BEFORE UPDATE ON public.sos_incidents
  FOR EACH ROW EXECUTE FUNCTION public._guard_customer_sos_columns();
