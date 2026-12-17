-- =============================================================================
-- PŘEDPLATNÉ p14 (P-V + P11b 4.1): KF a kód VRACENI po dokončení. Kód jen za první 3 dokončené jízdy
-- (platí pro VŠECHNY zákazníky — samostatná změna, smí jít i dřív); výpůjčka z předplatného bez KF na 0 Kč.
-- E-mail booking_completed: prázdný discount_code → šablona větu o slevě vynechá (zkontrolovat 8 jazyků).
-- =============================================================================

-- Těla existujících funkcí = kopie z živé DB (pg_get_functiondef 2026-12-14, shodné se snapshotem);
-- změny jen v místech označených „PŘEDPLATNÉ“.

CREATE OR REPLACE FUNCTION public.generate_final_invoice_on_complete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_inv_num text; v_seq int;
  v_year int := EXTRACT(YEAR FROM CURRENT_DATE)::int;
  v_items jsonb; v_total numeric;
  v_moto_model text; v_moto_spz text;
  v_base_rental numeric; v_extras numeric; v_delivery numeric;
  v_discount numeric; v_discount_code text;
  v_loyalty numeric; v_loyalty_pct int;
  v_late_pickup numeric;
  v_rounding numeric;                            -- D1: dorovnání / odpuštěno (v total_price)
  v_booking_short text; v_promo_code text;
  v_cn_number text;                              -- NOVÉ #3
  v_gear boolean;                                -- GEAR 20261023db: výpůjčka jen výbavy (viz první příkaz)
  v_gear_days int; v_gear_sum numeric;           -- GEAR 20261023db
  v_sub_plan text; v_rides int; v_url text; v_key text; v_profile profiles%ROWTYPE; v_payload jsonb;   -- PŘEDPLATNÉ / P-V
BEGIN
  -- GEAR 20261023db: booking_kind přes to_jsonb(NEW), NE v DECLARE (chybu inicializace DECLARE
  -- EXCEPTION níž nechytí → na DB bez sloupce booking_kind by spadlo KAŽDÉ dokončení rezervace).
  v_gear := COALESCE(to_jsonb(NEW)->>'booking_kind', 'moto') = 'gear';
  IF OLD.status != 'active' OR NEW.status != 'completed' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM invoices WHERE booking_id = NEW.id AND type = 'final') THEN RETURN NEW; END IF;
  IF NEW.payment_status NOT IN ('paid', 'partial_refund', 'refund_pending') THEN RETURN NEW; END IF;
  IF NEW.sos_replacement = true THEN
    RAISE NOTICE 'Skipping KF for SOS replacement booking %', NEW.id;
    RETURN NEW;
  END IF;
  -- PŘEDPLATNÉ (P11b 4.1): výpůjčka z předplatného bez placené části → žádná KF na 0 Kč,
  -- jen poděkování booking_completed bez slevového kódu (stejný payload jako trg_send_booking_completed_email)
  IF NEW.subscription_id IS NOT NULL THEN
    SELECT plan_name INTO v_sub_plan FROM subscriptions WHERE id = NEW.subscription_id;
    IF COALESCE(NEW.total_price, 0) <= 0 AND NOT EXISTS (SELECT 1 FROM invoices WHERE booking_id = NEW.id
         AND type IN ('payment_receipt','credit_note') AND status <> 'cancelled') THEN
      SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
      SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
      SELECT * INTO v_profile FROM profiles WHERE id = NEW.user_id;
      IF COALESCE(v_url, '') <> '' AND COALESCE(v_key, '') <> '' AND COALESCE(v_profile.email, '') <> ''
         AND NOT EXISTS (SELECT 1 FROM message_log WHERE booking_id = NEW.id
                          AND template_slug IN ('booking_completed', 'web_booking_completed') AND status = 'sent') THEN
        SELECT model INTO v_moto_model FROM motorcycles WHERE id = NEW.moto_id;
        v_payload := jsonb_build_object('booking_id', NEW.id, 'customer_email', v_profile.email,
          'customer_name', COALESCE(v_profile.full_name, ''), 'motorcycle', COALESCE(v_moto_model, ''),
          'start_date', NEW.start_date, 'end_date', NEW.end_date, 'total_price', NEW.total_price,
          'source', COALESCE(NEW.booking_source, 'app'),
          'google_review_url', COALESCE((SELECT value #>> '{}' FROM app_settings WHERE key = 'google_review_url'), ''),
          'facebook_review_url', COALESCE((SELECT value #>> '{}' FROM app_settings WHERE key = 'facebook_review_url'), ''),
          'discount_code', '', 'subscription', true, 'subscription_plan', COALESCE(v_sub_plan, ''));
        PERFORM net.http_post(url := v_url || '/functions/v1/send-booking-email',
          headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
          body := v_payload || jsonb_build_object('type', 'booking_completed'));
        PERFORM dispatch_email_event('booking_status_changed_to_completed', v_payload);
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  SELECT model, spz INTO v_moto_model, v_moto_spz FROM motorcycles WHERE id = NEW.moto_id;

  v_inv_num := next_document_number('KF');       -- NOVÉ #3: atomické číslo (místo MAX+1)

  v_extras   := COALESCE(NEW.extras_price, 0);
  v_delivery := COALESCE(NEW.delivery_fee, 0);
  v_discount := COALESCE(NEW.discount_amount, 0);
  v_discount_code := COALESCE(NEW.discount_code, '');
  v_loyalty     := COALESCE(NEW.loyalty_discount_amount, 0);
  v_loyalty_pct := COALESCE(NEW.loyalty_percent, 0);
  v_late_pickup := COALESCE(NEW.late_pickup_discount_amount, 0);
  v_rounding    := COALESCE(NEW.card_rounding, 0);                       -- D1
  v_base_rental := COALESCE(NEW.total_price, 0) - v_extras - v_delivery
                   + v_discount + v_loyalty + v_late_pickup
                   - v_rounding;                                          -- D1

  IF v_gear THEN
    -- GEAR 20261023db: řádky z gear_lines (komplet = velikosti kusů, kus = jeho velikost),
    -- množství = dny výpůjčky, cena = Kč/den; žádný řádek motorky.
    v_gear_days := GREATEST(1, (NEW.end_date::date - NEW.start_date::date) + 1);
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'description', 'Půjčení výbavy: ' || COALESCE(NULLIF(l->>'label', ''), l->>'key', 'výbava')
               || COALESCE(' (' || (
                    SELECT string_agg(CASE WHEN l->>'kind' = 'set' THEN lower(COALESCE(p.label, e.key)) || ' ' ELSE '' END
                                      || e.value, ', ' ORDER BY p.sort_order NULLS LAST, e.key)
                      FROM jsonb_each_text(CASE WHEN jsonb_typeof(l->'sizes') = 'object' THEN l->'sizes' ELSE '{}'::jsonb END) e
                      LEFT JOIN gear_rental_prices p ON p.key = e.key
                     WHERE NULLIF(e.value, '') IS NOT NULL) || ')', '')
               || ' — ' || TO_CHAR(NEW.start_date, 'DD.MM.YYYY') || ' – ' || TO_CHAR(NEW.end_date, 'DD.MM.YYYY'),
             'qty', v_gear_days,
             'unit_price', COALESCE((l->>'price_per_day')::numeric, 0)) ORDER BY t.o), '[]'::jsonb)
      INTO v_items
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.gear_lines) = 'array' THEN NEW.gear_lines ELSE '[]'::jsonb END)
           WITH ORDINALITY AS t(l, o);
    v_gear_sum := COALESCE((SELECT SUM((i->>'unit_price')::numeric * (i->>'qty')::numeric)
                              FROM jsonb_array_elements(v_items) AS i), 0);
    -- Cena rezervace ≠ Σ řádků (zkrácení s vratkou < 100 %, ruční úprava ceny) → rozdíl
    -- samostatně, aby KF proti DP a dobropisům dál vycházela na 0.
    IF ROUND(v_base_rental - v_gear_sum, 2) <> 0 THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'description', 'Úprava ceny výpůjčky výbavy (změny rezervace)',
        'qty', 1, 'unit_price', v_base_rental - v_gear_sum));
    END IF;
    -- Sleva u výbavy = jen dárkový poukaz; kód z booking_discounts, když ho rezervace nenese.
    IF v_discount_code = '' THEN
      v_discount_code := COALESCE((SELECT string_agg(code, ', ') FROM booking_discounts
                                    WHERE booking_id = NEW.id AND NULLIF(code, '') IS NOT NULL), '');
    END IF;
  ELSIF NEW.subscription_id IS NOT NULL THEN       -- PŘEDPLATNÉ: nájem hrazen předplatným, placené jen dny navíc
    v_items := jsonb_build_array(jsonb_build_object(
      'description', 'Pronájem ' || COALESCE(v_moto_model, 'motorky') || ' (' || COALESCE(v_moto_spz, '') || ') — ' ||
        TO_CHAR(NEW.start_date, 'DD.MM.YYYY') || ' – ' || TO_CHAR(NEW.end_date, 'DD.MM.YYYY') ||
        ' — hrazeno předplatným ' || COALESCE(v_sub_plan, ''),
      'qty', 1, 'unit_price', 0));
    IF ROUND(v_base_rental, 2) <> 0 THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'description', 'Dny navíc nad limit tarifu (' || GREATEST(COALESCE(NEW.subscription_extra_days, 0) - COALESCE(NEW.subscription_extra_waived, 0), 0) || ')',
        'qty', 1, 'unit_price', v_base_rental));
    END IF;
  ELSE
  v_items := jsonb_build_array(jsonb_build_object(
    'description', 'Pronájem ' || COALESCE(v_moto_model, 'motorky') ||
      ' (' || COALESCE(v_moto_spz, '') || ') — ' ||
      TO_CHAR(NEW.start_date, 'DD.MM.YYYY') || ' – ' || TO_CHAR(NEW.end_date, 'DD.MM.YYYY'),
    'qty', 1, 'unit_price', v_base_rental
  ));
  END IF;                                        -- GEAR 20261023db

  IF v_extras > 0 THEN
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Příslušenství a výbava', 'qty', 1, 'unit_price', v_extras));
  END IF;

  IF v_delivery > 0 THEN
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Přistavení / odvoz motorky', 'qty', 1, 'unit_price', v_delivery));
  END IF;

  IF v_discount > 0 THEN
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', CASE WHEN v_gear THEN       -- GEAR 20261023db: promo kódy u výbavy neplatí
                            CASE WHEN v_discount_code <> '' THEN 'Dárkový poukaz (kód: ' || v_discount_code || ')'
                                 ELSE 'Sleva / dárkový poukaz' END
                          WHEN v_discount_code <> '' THEN 'Sleva (kód: ' || v_discount_code || ')'
                          ELSE 'Sleva / voucher' END,
      'qty', 1, 'unit_price', -v_discount));
  END IF;

  IF v_loyalty > 0 THEN
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Věrnostní sleva' ||
        CASE WHEN v_loyalty_pct > 0 THEN ' ' || v_loyalty_pct || ' %' ELSE '' END ||
        ' — rezervace přes aplikaci MotoGo24',
      'qty', 1, 'unit_price', -v_loyalty));
  END IF;

  IF v_late_pickup > 0 THEN
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Sleva 50 % na 1. den (pozdní vyzvednutí)',
      'qty', 1, 'unit_price', -v_late_pickup));
  END IF;

  -- D1: dorovnání na minimální platbu kartou (+) / zaokrouhlení platby kartou na
  -- celé Kč (+ do 1 Kč) / odpuštěná částka do 1 Kč (−)
  IF v_rounding <> 0 THEN
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', CASE WHEN v_rounding >= 1 THEN 'Dorovnání na minimální platbu kartou (15 Kč)'
                          WHEN v_rounding > 0  THEN 'Zaokrouhlení platby kartou na celé koruny'
                          ELSE 'Zaokrouhlení – částka do 1 Kč se neúčtuje' END,
      'qty', 1, 'unit_price', v_rounding));
  END IF;

  -- Odpočet všech přijatých plateb (DP)
  v_items := v_items || COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'description', 'Odpočet dle DP ' || number, 'qty', 1, 'unit_price', -total))
    FROM invoices WHERE booking_id = NEW.id AND type = 'payment_receipt' AND status != 'cancelled'
  ), '[]'::jsonb);

  -- Vrácené peníze (existující dobropisy z úprav / refundů)
  v_items := v_items || COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'description', 'Vráceno dobropisem ' || number, 'qty', 1, 'unit_price', -total))
    FROM invoices WHERE booking_id = NEW.id AND type = 'credit_note' AND status != 'cancelled'
  ), '[]'::jsonb);

  v_total := (SELECT SUM((item->>'unit_price')::numeric * (item->>'qty')::numeric)
              FROM jsonb_array_elements(v_items) AS item);

  -- NOVÉ #3: záporná KF = zákazník přeplatil (záloha > finální cena).
  -- Vystav dobropis na přeplatek a KF dorovnej na 0 (místo záporné KF).
  IF ROUND(v_total::numeric, 2) < 0 THEN
    v_cn_number := next_document_number('DB');
    INSERT INTO invoices (number, type, customer_id, booking_id, items,
      subtotal, tax_amount, total, issue_date, due_date, status, variable_symbol, source)
    VALUES (v_cn_number, 'credit_note', NEW.user_id, NEW.id,
      jsonb_build_array(jsonb_build_object(
        'description', 'Přeplatek – záloha převyšuje finální cenu rezervace',
        'qty', 1, 'unit_price', v_total)),     -- v_total je záporné = částka dobropisu
      v_total, 0, v_total, CURRENT_DATE, CURRENT_DATE, 'issued', v_cn_number, 'final_overpay');

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Vráceno dobropisem ' || v_cn_number, 'qty', 1, 'unit_price', -v_total));
    v_total := (SELECT SUM((item->>'unit_price')::numeric * (item->>'qty')::numeric)
                FROM jsonb_array_elements(v_items) AS item);   -- = 0
  END IF;

  IF ROUND(v_total::numeric, 2) <> 0 THEN
    INSERT INTO debug_log (source, action, component, status, error_message, request_data)
    VALUES (
      'generate_final_invoice_on_complete', 'kf_total_not_zero', 'KF assertion', 'warning',
      'KF total != 0 (booking: ' || NEW.id || ', total: ' || v_total || ' Kč) — chybí DP/dobropis pro plné pokrytí?',
      jsonb_build_object(
        'booking_id', NEW.id, 'kf_number', v_inv_num, 'computed_total', v_total,
        'base_rental', v_base_rental, 'extras', v_extras, 'delivery', v_delivery,
        'discount', v_discount, 'loyalty_discount', v_loyalty,
        'late_pickup_discount', v_late_pickup, 'card_rounding', v_rounding, 'items', v_items,   -- D1
        'sum_dp', (SELECT COALESCE(SUM(total),0) FROM invoices
                    WHERE booking_id=NEW.id AND type='payment_receipt' AND status!='cancelled'),
        'sum_credit_notes', (SELECT COALESCE(SUM(total),0) FROM invoices
                    WHERE booking_id=NEW.id AND type='credit_note' AND status!='cancelled')
      )
    );
    RAISE WARNING 'KF % pro booking % má total=% Kč (očekáváno 0). Zaloggováno do debug_log.',
      v_inv_num, NEW.id, v_total;
  END IF;

  -- P-V (majitel 2026-12-14, P11b 8.2): kód VRACENI jen za první 3 dokončené jízdy zákazníka, nikdy za výpůjčku
  -- z předplatného; řetěz výměny = jedna jízda (navazující část kód nedostane); nepočítá se test, SOS ani předplatné.
  IF NOT v_gear AND NEW.subscription_id IS NULL AND NEW.continues_booking_id IS NULL THEN
    SELECT count(*) INTO v_rides FROM bookings b2
     WHERE b2.user_id = NEW.user_id AND b2.id <> NEW.id AND b2.status = 'completed' AND b2.booking_kind = 'moto'
       AND COALESCE(b2.is_test, false) = false AND COALESCE(b2.sos_replacement, false) = false
       AND b2.subscription_id IS NULL AND b2.continues_booking_id IS NULL;
  END IF;
  IF NOT v_gear AND NEW.subscription_id IS NULL AND NEW.continues_booking_id IS NULL AND COALESCE(v_rides, 0) < 3 THEN   -- P-V
  v_booking_short := UPPER(RIGHT(REPLACE(NEW.id::text, '-', ''), 8));
  v_promo_code    := 'VRACENI-' || v_booking_short;

  INSERT INTO promo_codes (code, type, value, active, valid_from, valid_to, max_uses, used_count)
  VALUES (v_promo_code, 'fixed', 200, true, now(),
          (CURRENT_DATE + INTERVAL '1 year')::timestamptz, 1, 0)
  ON CONFLICT (code) DO NOTHING;
  END IF;                                        -- GEAR 20261023db

  INSERT INTO invoices (
    number, type, customer_id, booking_id, items, subtotal, tax_amount, total,
    issue_date, due_date, status, variable_symbol, source
  )
  VALUES (
    v_inv_num, 'final', NEW.user_id, NEW.id, v_items, v_total, 0, v_total,
    CURRENT_DATE, CURRENT_DATE, 'paid', v_inv_num, 'final_summary'
  );

  RETURN NEW;

EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'generate_final_invoice_on_complete failed for booking %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$function$
;

