-- =============================================================================
-- PŘEDPLATNÉ p02: pomocné funkce (nastavení, přepínače, zámek, příznak zápisu, události, doprava, řetěz)
-- Vše interní (REVOKE od PUBLIC, anon, authenticated). Potřebuje p01.
-- =============================================================================

-- Nastavení s výchozími hodnotami. NIKDY nevyhodí výjimku a vrací jen hodnoty správného typu (nález R1-12:
-- špatně uložené nastavení nesmí shodit cron běžných rezervací): chybějící / špatný typ = výchozí hodnota,
-- čísla (kromě annual_discount_pct) celá a nezáporná, pole = pole čísel. Neznámé klíče projdou beze změny.
CREATE OR REPLACE FUNCTION public._sub_cfg_pick(p_key text, p_def jsonb, p_val jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE n numeric; a jsonb;
BEGIN
  IF p_val IS NULL OR jsonb_typeof(p_val) <> jsonb_typeof(p_def) THEN RETURN p_def; END IF;
  IF jsonb_typeof(p_def) = 'number' THEN
    n := (p_val #>> '{}')::numeric;
    IF n < 0 OR n > 100000 THEN RETURN p_def; END IF;
    RETURN CASE WHEN p_key = 'annual_discount_pct' THEN to_jsonb(LEAST(n, 100)) ELSE to_jsonb(round(n)::int) END;
  ELSIF jsonb_typeof(p_def) = 'array' THEN
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_val) x WHERE jsonb_typeof(x) <> 'number') THEN RETURN p_def; END IF;
    SELECT COALESCE(jsonb_agg(round((x #>> '{}')::numeric)::int), '[]'::jsonb) INTO a FROM jsonb_array_elements(p_val) x;
    RETURN a;
  END IF;
  RETURN p_val;
EXCEPTION WHEN OTHERS THEN RETURN p_def;
END $$;

CREATE OR REPLACE FUNCTION public._sub_cfg_defaults()
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{"annual_discount_pct":8,"period_months":12,"pending_days":7,"withdrawal_days":14,
    "late_cancel_hours":48,"self_service_delivery":false,"cz_only":true,"renewal_notice_days":[30,7],
    "renewal_charge_days_before":3,"renewal_booking_days":60,"next_possible_horizon_days":90,
    "payment_in_progress_minutes":10,"switch_grace_days":3,"overdue_grace_days":3,
    "dunning":{"reminder_days":[0,10,30],"suspend_day":30,"final_notice_day":53,"accelerate_day":60,
               "accelerated_due_days":15,"cancel_booking_hours_before":24}}'::jsonb
$$;

CREATE OR REPLACE FUNCTION public._sub_cfg()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d jsonb := public._sub_cfg_defaults();
  s jsonb; r jsonb; dn jsonb; k text; v jsonb;
BEGIN
  SELECT value INTO s FROM app_settings WHERE key = 'subscription';
  IF s IS NULL OR jsonb_typeof(s) <> 'object' THEN RETURN d; END IF;
  r := s;
  FOR k, v IN SELECT * FROM jsonb_each(d) LOOP
    IF k = 'dunning' THEN CONTINUE; END IF;
    r := jsonb_set(r, ARRAY[k], public._sub_cfg_pick(k, v, s->k));
  END LOOP;
  IF COALESCE((r->>'period_months')::int, 0) < 1 THEN r := jsonb_set(r, '{period_months}', '12'); END IF;
  dn := CASE WHEN jsonb_typeof(s->'dunning') = 'object' THEN s->'dunning' ELSE '{}'::jsonb END;
  FOR k, v IN SELECT * FROM jsonb_each(d->'dunning') LOOP
    dn := jsonb_set(dn, ARRAY[k], public._sub_cfg_pick(k, v, dn->k));
  END LOOP;
  RETURN jsonb_set(r, '{dunning}', dn);
EXCEPTION WHEN OTHERS THEN RETURN d;
END $$;

CREATE OR REPLACE FUNCTION public._sub_today()
RETURNS date LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Europe/Prague')::date $$;

CREATE OR REPLACE FUNCTION public._sub_flag(p_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT enabled FROM feature_flags WHERE key = p_key), false)
$$;

CREATE OR REPLACE FUNCTION public._sub_is_tester(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND (EXISTS (SELECT 1 FROM subscription_testers WHERE user_id = p_user)
                                 OR public.is_admin(p_user))
$$;

-- Nová koupě (P11b 8.3): přepínač kanálu; iPhone = app A app_ios; tester / admin vždy.
CREATE OR REPLACE FUNCTION public._sub_sales_open(p_source text, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public._sub_is_tester(p_user) OR CASE p_source
    WHEN 'web' THEN public._sub_flag('subscription_web')
    WHEN 'app' THEN public._sub_flag('subscription_app')
    WHEN 'app_ios' THEN public._sub_flag('subscription_app') AND public._sub_flag('subscription_app_ios')
    ELSE false END
$$;

-- Prodej běží (obnovení, upgrade, tarif pro další období, rezervace za konec období): aspoň jeden přepínač.
CREATE OR REPLACE FUNCTION public._sub_sales_active(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public._sub_is_tester(p_user) OR public._sub_flag('subscription_web') OR public._sub_flag('subscription_app')
$$;

-- Živé předplatné zákazníka (nejvýš jedno — uq_subscriptions_live_user)
CREATE OR REPLACE FUNCTION public._sub_live(p_user uuid)
RETURNS public.subscriptions LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM subscriptions WHERE user_id = p_user AND status IN ('pending','active','suspended','defaulted')
   ORDER BY created_at DESC LIMIT 1
$$;

-- JEDEN zámek pro všechny zápisy po kontrole pravidel (P11a 1.1)
CREATE OR REPLACE FUNCTION public._sub_lock(p_user uuid)
RETURNS void LANGUAGE sql AS $$ SELECT pg_advisory_xact_lock(hashtext('subscription:' || p_user::text)::bigint) $$;

-- Příznak zápisu sloupců předplatného (pojistka p06). Vždy zapnout těsně před zápisem a hned vypnout.
CREATE OR REPLACE FUNCTION public._sub_rpc(p_on boolean)
RETURNS void LANGUAGE sql AS $$ SELECT set_config('motogo.subscription_rpc', CASE WHEN p_on THEN '1' ELSE '' END, true)::text IS NOT NULL $$;

-- Okamžité zavolání edge `subscription-cron` (pg_net odešle až po COMMITu) — nejvýš jednou za transakci,
-- nikdy nevyhodí výjimku (nález R1-23). Hodinová úloha si volání potlačí a zavolá jednou na konci.
CREATE OR REPLACE FUNCTION public._sub_kick(p_force boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text; v_key text;
BEGIN
  IF NOT p_force AND COALESCE(current_setting('motogo.sub_kick', true), '') = '1' THEN RETURN; END IF;
  PERFORM set_config('motogo.sub_kick', '1', true);
  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  IF COALESCE(v_url, '') = '' OR COALESCE(v_key, '') = '' THEN RETURN; END IF;
  PERFORM net.http_post(url := v_url || '/functions/v1/subscription-cron',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- Událost (dedupe_key = krok, který smí proběhnout jen jednou). Vrací true, když vznikla.
-- Událost pro edge (notify) hned probudí `subscription-cron` (_sub_kick).
CREATE OR REPLACE FUNCTION public._sub_event(p_sub uuid, p_type text, p_data jsonb DEFAULT '{}'::jsonb,
  p_dedupe text DEFAULT NULL, p_notify boolean DEFAULT false, p_booking uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id bigint;
BEGIN
  INSERT INTO subscription_events (subscription_id, booking_id, type, data, actor, dedupe_key, notify)
  VALUES (p_sub, p_booking, p_type, COALESCE(p_data, '{}'::jsonb), auth.uid(), p_dedupe, p_notify)
  ON CONFLICT (subscription_id, dedupe_key) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NOT NULL AND p_notify THEN PERFORM public._sub_kick(); END IF;
  RETURN v_id IS NOT NULL;
END $$;

-- Řádek booking_extras = doprava (stejné vzory jako _booking_extras_delivery, 8 jazyků; název se NESMÍ měnit)
CREATE OR REPLACE FUNCTION public._sub_extra_delivery_side(p_name text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_name ILIKE ANY (ARRAY['Přistavení motorky%','Motorradlieferung%','Motorcycle delivery%','Entrega de la moto%',
         'Livraison de la moto%','Bezorging motor%','Dostawa motocykla%','Доставка мотоцикла%']) THEN 'pickup'
    WHEN p_name ILIKE ANY (ARRAY['Vrácení motorky%','Motorradabholung%','Motorcycle return%','Devolución de la moto%',
         'Récupération de la moto%','Ophalen motor%','Zwrot motocykla%','Повернення мотоцикла%']) THEN 'return'
  END
$$;

-- Strana „doprava“ = metoda 'delivery' NEBO vyplněná adresa (web ukládá 'store' + adresu)
CREATE OR REPLACE FUNCTION public._sub_side_delivery(p_method text, p_address text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT COALESCE(p_method, '') = 'delivery' OR btrim(COALESCE(p_address, '')) <> '' $$;

CREATE OR REPLACE FUNCTION public._sub_in_cz(p_lat double precision, p_lng double precision)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_lat IS NULL OR p_lng IS NULL OR (p_lat BETWEEN 48.5 AND 51.1 AND p_lng BETWEEN 12.0 AND 18.9)
$$;

CREATE OR REPLACE FUNCTION public._sub_sd_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public._sub_cfg()->'self_service_delivery' = 'true'::jsonb, false)
$$;

-- P9b „SD“: samoobslužná pobočka motorky + přistavení + zapnutý vypínač části B (jinak vždy false = dnešní chování)
CREATE OR REPLACE FUNCTION public._is_self_service_delivery(p_booking_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public._sub_sd_enabled() AND COALESCE((
    SELECT br.type = 'samoobslužná' AND b.sos_replacement IS NOT TRUE AND b.booking_kind = 'moto'
           AND public._sub_side_delivery(b.pickup_method, b.pickup_address)
      FROM bookings b JOIN motorcycles m ON m.id = b.moto_id JOIN branches br ON br.id = m.branch_id
     WHERE b.id = p_booking_id), false)
$$;

-- Den vrácení pro pauzu (P11b 5.7): max(plánovaný konec, skutečné vrácení vč. zavření kóje);
-- noční dokončení bez vrácení = plánovaný konec; probíhající po termínu = dnešek.
CREATE OR REPLACE FUNCTION public._sub_return_day(p_booking_id uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST((b.end_date AT TIME ZONE 'Europe/Prague')::date,
           CASE WHEN b.status = 'active' THEN public._sub_today() END,
           (COALESCE(b.actual_return_date, b.returned_at,
                     (SELECT max(k.closed_at) FROM booking_kiosk_returns k WHERE k.booking_id = b.id))
              AT TIME ZONE 'Europe/Prague')::date)
    FROM bookings b WHERE b.id = p_booking_id
$$;

-- Kořen jízdy: řetěz výměny (continues_booking_id) a SOS náhrady (replacement_for_booking_id) téhož
-- předplatného, jen souvislý (P11a 1.4). Vazby na rezervacích s předplatným chrání pojistka p06.
CREATE OR REPLACE FUNCTION public._sub_ride_root(p_booking_id uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := p_booking_id; b record; p record; i int := 0;
BEGIN
  LOOP
    SELECT id, subscription_id, start_date, COALESCE(continues_booking_id, replacement_for_booking_id) AS parent
      INTO b FROM bookings WHERE id = v_id;
    EXIT WHEN NOT FOUND OR b.parent IS NULL OR b.subscription_id IS NULL OR i > 20;
    SELECT id, subscription_id, end_date INTO p FROM bookings WHERE id = b.parent;
    EXIT WHEN NOT FOUND OR p.subscription_id IS DISTINCT FROM b.subscription_id
      OR (b.start_date AT TIME ZONE 'Europe/Prague')::date > (p.end_date AT TIME ZONE 'Europe/Prague')::date + 1;
    v_id := p.id; i := i + 1;
  END LOOP;
  RETURN v_id;
END $$;

-- Systémové zrušení výpůjčky (předplatné / kolize / neobnovení): plná vratka všeho zaplaceného, bez pauzy,
-- jeden e-mail s důvodem (P11b 4.2) — cancel_booking_tracked čte GUC motogo.sub_system_cancel (p10).
CREATE OR REPLACE FUNCTION public._sub_cancel_booking(p_booking_id uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM set_config('motogo.sub_system_cancel', COALESCE(p_reason, 'subscription'), true);
  v := public.cancel_booking_tracked(p_booking_id, 'subscription:' || COALESCE(p_reason, 'system'));
  PERFORM set_config('motogo.sub_system_cancel', '', true);
  RETURN v;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_cfg()','_sub_flag(text)','_sub_is_tester(uuid)','_sub_sales_open(text, uuid)',
    '_sub_sales_active(uuid)','_sub_live(uuid)','_sub_lock(uuid)','_sub_rpc(boolean)',
    '_sub_event(uuid, text, jsonb, text, boolean, uuid)','_sub_sd_enabled()','_is_self_service_delivery(uuid)',
    '_sub_return_day(uuid)','_sub_ride_root(uuid)','_sub_cancel_booking(uuid, text)','_sub_today()',
    '_sub_extra_delivery_side(text)','_sub_side_delivery(text, text)','_sub_in_cz(double precision, double precision)',
    '_sub_cfg_pick(text, jsonb, jsonb)','_sub_kick(boolean)','_sub_cfg_defaults()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
