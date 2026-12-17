-- PŘEDPLATNÉ — vysvětlení ceny a důvody odmítnutí (4/4): texty konečné faktury a zprávy o úpravě
-- Zadání majitele 2026-12-17: předplatitel všude vidí, co má v rámci předplatného a proč je to zdarma,
-- a každé odmítnutí nese důvod srozumitelný zákazníkovi i obsluze.
-- generate_final_invoice_on_complete: řádky výpůjčky z předplatného říkají, co je zdarma a proč, a za co se platí;
-- trg_send_booking_modified_email: zpráva i payload u výpůjčky z předplatného. Vyžaduje 20261215b7a.
-- Dříve vystavené doklady se nepřepisují (mění se jen texty nově vystavených).
-- Jen nové klíče a texty — stávající klíče, kódy, částky ani vydané doklady se nemění. Idempotentní.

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
  v_sub_max int; v_sub_w int; v_sub_p int; v_sub_dx numeric; v_sub_gr int;   -- b7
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
    SELECT plan_name, max_rental_days INTO v_sub_plan, v_sub_max FROM subscriptions WHERE id = NEW.subscription_id;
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
        ' — zdarma v rámci vašeho předplatného (tarif ' || COALESCE(v_sub_plan, '') || ')',   -- b7
      'qty', 1, 'unit_price', 0));
    -- b7: placené dny navíc s důvodem, odpuštěné dny zvlášť za 0 Kč, výbava zdarma
    v_sub_w := GREATEST(COALESCE(NEW.subscription_extra_waived, 0), 0);
    v_sub_p := GREATEST(COALESCE(NEW.subscription_extra_days, 0) - v_sub_w, 0);
    IF ROUND(v_base_rental, 2) <> 0 THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'description', CASE WHEN v_sub_p > 0 THEN 'Dny navíc nad limit tarifu ' || COALESCE(v_sub_plan, '')
            || COALESCE(' (limit ' || public._sub_days_cs(v_sub_max) || ' na výpůjčku)', '') || ': ' || public._sub_days_cs(v_sub_p)
            || ' za běžnou denní cenu'
          ELSE 'Úprava ceny výpůjčky z předplatného (změny rezervace)' END,
        'qty', 1, 'unit_price', v_base_rental));
    END IF;
    IF v_sub_w > 0 THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'description', 'Dny navíc nad limit tarifu ' || COALESCE(v_sub_plan, '') || ': ' || public._sub_days_cs(v_sub_w)
          || ' — prominuto obsluhou, zdarma', 'qty', 1, 'unit_price', 0));
    END IF;
    SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)) FILTER (WHERE public._sub_extra_delivery_side(name) IS NOT NULL), 0),
           count(*) FILTER (WHERE public._sub_extra_delivery_side(name) IS NULL)
      INTO v_sub_dx, v_sub_gr FROM booking_extras WHERE booking_id = NEW.id;
    IF COALESCE(v_sub_gr, 0) > 0 AND ROUND(v_extras - COALESCE(v_sub_dx, 0), 2) = 0 THEN
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'description', 'Výbava a příslušenství — zdarma v rámci vašeho předplatného (tarif ' || COALESCE(v_sub_plan, '') || ')',
        'qty', 1, 'unit_price', 0));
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
      'description', CASE WHEN NEW.subscription_id IS NOT NULL AND NOT v_gear AND ROUND(v_extras - COALESCE(v_sub_dx, 0), 2) = 0   -- b7
          THEN 'Přistavení / odvoz motorky' || CASE WHEN NEW.delivery_km_rate IS NOT NULL
                 THEN ' — zvýhodněná sazba tarifu ' || COALESCE(v_sub_plan, '') || ' (' || round(COALESCE(NEW.delivery_base_fee, 0))::text
                      || ' Kč + ' || round(NEW.delivery_km_rate)::text || ' Kč/km), není součástí předplatného'
                 ELSE ' — není součástí předplatného' END
          ELSE 'Příslušenství a výbava' END, 'qty', 1, 'unit_price', v_extras));
  END IF;

  IF v_delivery > 0 THEN
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'description', 'Přistavení / odvoz motorky' || CASE WHEN NEW.subscription_id IS NULL OR v_gear THEN ''   -- b7
          WHEN NEW.delivery_km_rate IS NOT NULL
            THEN ' — zvýhodněná sazba tarifu ' || COALESCE(v_sub_plan, '') || ' (' || round(COALESCE(NEW.delivery_base_fee, 0))::text
                 || ' Kč + ' || round(NEW.delivery_km_rate)::text || ' Kč/km), není součástí předplatného'
          ELSE ' — není součástí předplatného' END, 'qty', 1, 'unit_price', v_delivery));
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
$function$;

CREATE OR REPLACE FUNCTION public.trg_send_booking_modified_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url text;
  v_key text;
  v_profile profiles%ROWTYPE;
  v_moto_old text;
  v_moto_new text;
  v_already_sent boolean;
  v_changed boolean;
  v_payload jsonb;
  v_price_diff numeric;
  v_app_msg text;
  v_sub_plan text; v_sub_max int;   -- b7: výpůjčka z předplatného
  v_last jsonb; v_ret_moved boolean := false; v_fee_moved numeric := 0; v_moto_b text;   -- ODVOZ (2026-12-17)
  v_swap boolean := false; v_net numeric := 0; v_diff numeric; v_moved numeric := 0;       -- VÝMĚNA (20261215b6)
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_status_change','info',
            jsonb_build_object('booking_id',NEW.id,'old_status',OLD.status,'new_status',NEW.status));
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('reserved','active') THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_status_not_eligible','info',
            jsonb_build_object('booking_id',NEW.id,'status',NEW.status));
    RETURN NEW;
  END IF;

  v_changed :=
       NEW.moto_id        IS DISTINCT FROM OLD.moto_id
    OR NEW.start_date     IS DISTINCT FROM OLD.start_date
    OR NEW.end_date       IS DISTINCT FROM OLD.end_date
    OR NEW.total_price    IS DISTINCT FROM OLD.total_price
    OR NEW.pickup_method  IS DISTINCT FROM OLD.pickup_method
    OR NEW.pickup_address IS DISTINCT FROM OLD.pickup_address
    OR NEW.pickup_time    IS DISTINCT FROM OLD.pickup_time
    OR NEW.return_method  IS DISTINCT FROM OLD.return_method
    OR NEW.return_address IS DISTINCT FROM OLD.return_address
    OR NEW.return_time    IS DISTINCT FROM OLD.return_time;

  IF NOT v_changed THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_no_field_change','info',
            jsonb_build_object(
              'booking_id',NEW.id,
              'old',jsonb_build_object('moto',OLD.moto_id,'start',OLD.start_date,'end',OLD.end_date,'total',OLD.total_price,'pickup_method',OLD.pickup_method,'pickup_time',OLD.pickup_time,'return_method',OLD.return_method,'return_time',OLD.return_time),
              'new',jsonb_build_object('moto',NEW.moto_id,'start',NEW.start_date,'end',NEW.end_date,'total',NEW.total_price,'pickup_method',NEW.pickup_method,'pickup_time',NEW.pickup_time,'return_method',NEW.return_method,'return_time',NEW.return_time)
            ));
    RETURN NEW;
  END IF;

  SELECT model INTO v_moto_old FROM motorcycles WHERE id = OLD.moto_id;
  SELECT model INTO v_moto_new FROM motorcycles WHERE id = NEW.moto_id;

  SELECT * INTO v_profile FROM profiles WHERE id = NEW.user_id;

  -- VÝMĚNA (20261215b6): výměna motorky rozdělením (záznam 'moto_swap_shorten' z téhož zápisu — běžná i u předplatného)
  -- cenu této části jen ZKRÁTÍ: zbytek pronájmu (a od 20261215b2 i sjednaný odvoz) je dál veden v navazující rezervaci
  -- s novou motorkou. Peníze, které se jen přesunuly, NEJSOU vratka. Skutečný pohyb peněz u výměny je `net` ze záznamu:
  -- net < 0 = vratka (dobropis vystavuje process-refund, důvod moto_swap), net > 0 = doplatek zaplacený před zápisem
  -- (doklad o platbě vystaví mail jako u každé úpravy s doplatkem), jinak 0. Bez záznamu výměny beze změny.
  BEGIN
    IF NEW.modification_history IS DISTINCT FROM OLD.modification_history AND jsonb_typeof(NEW.modification_history) = 'array' THEN
      v_last := NEW.modification_history -> -1;
      IF v_last->>'type' = 'moto_swap_shorten' THEN
        v_swap := true;
        v_net := COALESCE((v_last->>'net')::numeric, 0);
        IF abs(v_net) < 0.5 THEN v_net := 0; END IF;
        SELECT model INTO v_moto_b FROM motorcycles WHERE id = (v_last->>'new_moto_id')::uuid;
        IF v_last->>'return_delivery_moved' = 'true' THEN                                    -- ODVOZ (20261215b4)
          v_ret_moved := true;
          v_fee_moved := GREATEST(COALESCE((v_last->>'return_fee_moved')::numeric, 0), 0);
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_swap := false; v_net := 0; v_ret_moved := false; v_fee_moved := 0;
  END;
  v_diff := CASE WHEN v_swap THEN v_net ELSE COALESCE(NEW.total_price,0) - COALESCE(OLD.total_price,0) END;
  -- kolik z ceny této části přešlo do navazující rezervace (bez skutečné vratky)
  v_moved := CASE WHEN v_swap THEN GREATEST(COALESCE(OLD.total_price,0) - COALESCE(NEW.total_price,0) + LEAST(v_net, 0), 0) ELSE 0 END;

  v_payload := jsonb_build_object(
    'booking_id', NEW.id,
    'customer_email', COALESCE(v_profile.email,''),
    'customer_name', COALESCE(v_profile.full_name,''),
    'source', COALESCE(NEW.booking_source,'app'),
    'motorcycle', COALESCE(v_moto_new,''),
    'start_date', NEW.start_date,
    'end_date', NEW.end_date,
    'total_price', NEW.total_price,
    'price_difference', v_diff,   -- VÝMĚNA: u výměny rozdělením jen skutečný doplatek / vratka (net)
    'pickup_method', COALESCE(NEW.pickup_method,''),
    'pickup_address', COALESCE(NEW.pickup_address,''),
    'pickup_time', COALESCE(NEW.pickup_time::text,''),
    'return_method', COALESCE(NEW.return_method,''),
    'return_address', COALESCE(NEW.return_address,''),
    'return_time', COALESCE(NEW.return_time::text,''),
    'original_motorcycle', COALESCE(v_moto_old,''),
    'original_start_date', OLD.start_date,
    'original_end_date', OLD.end_date,
    'original_total_price', OLD.total_price,
    'original_pickup_method', COALESCE(OLD.pickup_method,''),
    'original_pickup_address', COALESCE(OLD.pickup_address,''),
    'original_pickup_time', COALESCE(OLD.pickup_time::text,''),
    'original_return_method', COALESCE(OLD.return_method,''),
    'original_return_address', COALESCE(OLD.return_address,''),
    'original_return_time', COALESCE(OLD.return_time::text,'')
  );
  IF NEW.subscription_id IS NOT NULL THEN   -- b7: mail smí říct, že úprava je v rámci předplatného
    v_payload := v_payload || jsonb_build_object('subscription', true, 'subscription_plan',
      COALESCE((SELECT plan_name FROM subscriptions WHERE id = NEW.subscription_id), ''));
  END IF;
  IF v_swap THEN        -- VÝMĚNA: jen u výměny rozdělením (jinak payload beze změny)
    v_payload := v_payload || jsonb_build_object('swap_split', true, 'swap_moved_amount', v_moved, 'swap_net', v_net,
      'swap_new_motorcycle', COALESCE(v_moto_b, ''));
  END IF;
  IF v_ret_moved THEN   -- ODVOZ: jen u výměny s přesunutým odvozem (jinak payload beze změny)
    v_payload := v_payload || jsonb_build_object('return_moved', true,
      'return_moved_address', COALESCE(OLD.return_address, ''), 'return_moved_motorcycle', COALESCE(v_moto_b, ''),
      'return_moved_fee', v_fee_moved);
  END IF;

  -- NOVÉ (2026-07-27): úprava s nezaplaceným doplatkem → mail ODLOŽIT.
  -- Payload se uschová a odešle ho confirm_booking_surcharge po potvrzení platby
  -- (zákazník mezitím dostane výzvu k platbě ze šablony booking_qr_payment přes
  -- edge fn qr-payment v režimu surcharge). Interní UPDATE nemění žádné sledované
  -- pole → rekurze se zastaví na skipped_no_field_change.
  IF COALESCE(NEW.mod_surcharge_due, 0) > 0 THEN
    BEGIN
      UPDATE bookings SET mod_email_payload = v_payload WHERE id = NEW.id;
      INSERT INTO debug_log(source, action, status, request_data)
      VALUES ('trg_booking_modified_email','deferred_surcharge_pending','info',
              jsonb_build_object('booking_id',NEW.id,'surcharge_due',NEW.mod_surcharge_due));
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('trg_booking_modified_email','deferred_payload_store_failed','error',SQLERRM,
              jsonb_build_object('booking_id',NEW.id));
    END;
    RETURN NEW;
  END IF;

  -- 2026-10-16 (D1, 20261112a04): deduplikace JEN u zápisu, který NEMĚNÍ cenu
  -- (druhý zápis téže úpravy — web: RPC + přímý zápis času). Zápis se změnou ceny
  -- mail + rozdílový doklad (DP / dobropis) dostane vždy: dřív druhá změna ceny do
  -- 5 min (web zapíše termín, webhook pak cenu; dvě placené úpravy po sobě;
  -- dorovnání na 15 Kč zapsané zvlášť) doklad vůbec neměla.
  IF NEW.total_price IS NOT DISTINCT FROM OLD.total_price THEN
    SELECT EXISTS(
      SELECT 1 FROM message_log
       WHERE booking_id = NEW.id AND template_slug LIKE 'booking_modified%'
         AND status = 'sent' AND created_at > now() - interval '5 minutes' LIMIT 1
    ) INTO v_already_sent;
    -- 2026-10-01: message_log zapíše až edge funkce (asynchronně po commitu), takže
    -- druhý UPDATE téže úpravy hned po prvním (web: RPC + přímý zápis času) ho
    -- ještě neviděl → zákazník dostal 2 maily. Synchronní stopa = vlastní řádek
    -- 'http_post_queued' v debug_log (commitnutý s prvním UPDATE).
    IF NOT v_already_sent THEN
      SELECT EXISTS(
        SELECT 1 FROM debug_log
         WHERE created_at > now() - interval '60 seconds'
           AND source = 'trg_booking_modified_email' AND action = 'http_post_queued'
           AND request_data->>'booking_id' = NEW.id::text LIMIT 1
      ) INTO v_already_sent;
    END IF;
    IF v_already_sent THEN
      INSERT INTO debug_log(source, action, status, request_data)
      VALUES ('trg_booking_modified_email','skipped_dedup_5min','info',
              jsonb_build_object('booking_id',NEW.id));
      RETURN NEW;
    END IF;
  -- Výjimka: customer_remove_gear_item zapíše před svým UPDATE stopu 'http_post_queued'
  -- s via = 'gear_remove' a mail (s řádkem kusů) + zprávu do appky pošle sám → trigger
  -- ji musí respektovat i při změně ceny, jinak 2 maily a 2 zprávy.
  ELSIF EXISTS(
    SELECT 1 FROM debug_log
     WHERE created_at > now() - interval '60 seconds'
       AND source = 'trg_booking_modified_email' AND action = 'http_post_queued'
       AND request_data->>'booking_id' = NEW.id::text
       AND request_data->>'via' = 'gear_remove' LIMIT 1
  ) THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_gear_remove_marker','info',
            jsonb_build_object('booking_id',NEW.id));
    RETURN NEW;
  END IF;

  SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
  SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
  IF v_url IS NULL OR v_url = '' OR v_key IS NULL OR v_key = '' THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','app_settings_missing','error','supabase_url or service_role_key empty',
            jsonb_build_object('booking_id',NEW.id,'has_url',v_url IS NOT NULL,'has_key',v_key IS NOT NULL));
    RETURN NEW;
  END IF;

  IF v_profile.id IS NULL OR v_profile.email IS NULL OR v_profile.email = '' THEN
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','skipped_no_email','info',
            jsonb_build_object('booking_id',NEW.id,'user_id',NEW.user_id));
    RETURN NEW;
  END IF;

  -- KROK 1: hardcoded mail — isolated tak, aby selhání KROKU 2 NEROLLBACKLO http_post
  BEGIN
    PERFORM net.http_post(
      url     := v_url || '/functions/v1/send-booking-email',
      headers := jsonb_build_object('Content-Type','application/json',
                                     'Authorization','Bearer '||v_key),
      body    := v_payload || jsonb_build_object('type','booking_modified')
    );
    INSERT INTO debug_log(source, action, status, request_data)
    VALUES ('trg_booking_modified_email','http_post_queued','info',
            jsonb_build_object('booking_id',NEW.id,'recipient',v_profile.email));
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','http_post_failed','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  END;

  -- KROK 2: dispatch custom šablon — isolated v vlastním BEGIN/EXCEPTION
  BEGIN
    PERFORM dispatch_email_event('booking_updated', v_payload);
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','dispatch_event_failed','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  END;

  -- KROK 3 (2026-06-11): in-app zpráva → appka Zprávy + FCM push
  BEGIN
    v_price_diff := v_diff;   -- VÝMĚNA
    IF NEW.subscription_id IS NOT NULL THEN   -- b7
      SELECT plan_name, max_rental_days INTO v_sub_plan, v_sub_max FROM subscriptions WHERE id = NEW.subscription_id;
    END IF;
    v_app_msg := 'Vaše rezervace č. ' || UPPER(RIGHT(NEW.id::text, 8)) || ' byla upravena.'
      || CASE WHEN NEW.start_date::date <> OLD.start_date::date OR NEW.end_date::date <> OLD.end_date::date
           THEN ' Nový termín: ' || TO_CHAR(NEW.start_date,'DD.MM.YYYY') || ' – ' || TO_CHAR(NEW.end_date,'DD.MM.YYYY') || '.'
           ELSE '' END
      || CASE WHEN NEW.moto_id IS DISTINCT FROM OLD.moto_id
           THEN ' Nová motorka: ' || COALESCE(v_moto_new,'') || '.'
           ELSE '' END
      || CASE WHEN v_price_diff > 0
           THEN ' Doplatek ' || ROUND(v_price_diff)::text || ' Kč — doklad o platbě najdete v aplikaci v Profilu → Faktury a vyúčtování.'
           WHEN v_price_diff < 0
           THEN ' Vracíme ' || ROUND(ABS(v_price_diff))::text || ' Kč zpět na kartu — dobropis najdete v aplikaci v Profilu → Faktury a vyúčtování.'
           ELSE '' END
      || CASE WHEN NEW.subscription_id IS NULL THEN ''                                          -- b7
           WHEN v_price_diff > 0 THEN ' Doplatek je za dny navíc nad limit tarifu ' || COALESCE(v_sub_plan, '')
                || COALESCE(' (' || public._sub_days_cs(v_sub_max) || ' na výpůjčku)', '') || '; pronájem v rozsahu tarifu zůstává zdarma v rámci vašeho předplatného.'
           WHEN v_price_diff < 0 THEN ' Vracíme částku za odebrané placené dny navíc; pronájem v rozsahu tarifu je zdarma v rámci vašeho předplatného.'
           ELSE ' Úprava je zdarma v rámci vašeho předplatného (tarif ' || COALESCE(v_sub_plan, '') || ').' END
      || CASE WHEN v_swap AND v_moved > 0                                                       -- VÝMĚNA
           THEN ' Zbytek pronájmu je teď veden v navazující rezervaci s novou motorkou' || COALESCE(' ' || NULLIF(v_moto_b, ''), '')
                || ' — část ceny ' || ROUND(v_moved)::text || ' Kč přešla tam, nejde o vratku.'
           ELSE '' END
      || CASE WHEN v_ret_moved                                                                 -- ODVOZ
           THEN ' Sjednaný odvoz motorky z vaší adresy platí dál — vztahuje se teď na navazující rezervaci s novou motorkou'
                || COALESCE(' ' || NULLIF(v_moto_b, ''), '') || '. Tuto motorku vracíte na pobočce.'
           ELSE '' END
      || ' Upravenou rezervaci najdete v záložce Rezervace, aktualizovanou smlouvu v Profilu → Dokumenty a smlouvy. Kopii jsme poslali i e-mailem.';
    INSERT INTO admin_messages (user_id, title, message, type)
    VALUES (NEW.user_id, 'Rezervace upravena', v_app_msg, 'info');
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','app_message_failed','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  END;

  RETURN NEW;

EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('trg_booking_modified_email','trigger_outer_exception','error',SQLERRM,
            jsonb_build_object('booking_id',NEW.id));
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END;
$function$;
