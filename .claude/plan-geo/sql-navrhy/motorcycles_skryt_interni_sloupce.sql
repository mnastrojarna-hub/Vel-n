-- Interní údaje motorek (VIN, nákupní cena a km, pořízení, pojištění, servis, STK, box) nečitelné bez přihlášení.
-- NASADIT AŽ KDYŽ: (1) js/api.js bez `select=*` je nahraný na VŠECH doménách včetně motogo24.cz (nahrává majitel),
-- (2) povinná verze appky ≥ 5.0.8 (splněno 2026-12-25). Jinak rezervační formulář starého webu neukáže motorky.
-- Role `authenticated` se nemění: Velín i appka (`motorcycles!moto_id(*)`) čtou všechny sloupce.
-- SPZ zůstává (čte ji appka 5.0.8 i web a je veřejně vidět na motorce).
-- Nový sloupec, který má číst web / appka bez přihlášení, je potřeba přidat do GRANTu níže.
REVOKE ALL ON TABLE public.motorcycles FROM anon;
GRANT SELECT (
  id, brand, model, category, color, year, status, branch_id, is_trailer, sort_order, spz, mileage,
  engine_cc, engine_type, power_kw, power_hp, torque_nm, top_speed_kmh, weight_kg, seat_height_mm,
  seats_count, fuel_tank_l, fuel_type, fuel_consumption_l100km, transmission, drivetrain, brake_type,
  has_abs, has_asc, license_required, license_groups, description, features, ideal_usage, suitable_for,
  short_desc_fields, image_url, images, image_alts, videos, manual_url, manual_external_url,
  min_rental_days, max_rental_days, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat,
  price_sun, price_weekday, price_weekend, deposit_amount, translations, unavailable_until, tracking_unit,
  created_at, updated_at
) ON public.motorcycles TO anon;

-- Čte řádek motorky celý (SELECT *) právy volajícího → pro anon by spadla. Vrací jen cenu.
ALTER FUNCTION public.calc_booking_price_v2(uuid, date, date, text) SECURITY DEFINER SET search_path = public;
