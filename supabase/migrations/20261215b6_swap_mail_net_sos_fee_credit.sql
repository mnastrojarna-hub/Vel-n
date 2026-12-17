-- =============================================================================
-- MotoGo24 — výměna motorky: přesunuté peníze nejsou vratka (mail „rezervace upravena“) + SOS náhrada: přesun adresy
-- odvozu se neplatí podruhé (2026-12-17). Pokyn majitele 2026-12-17 („oprav, aby to sedělo a bylo to všechno v pohodě“).
--
-- 1) trg_send_booking_modified_email: u výměny motorky rozdělením (záznam 'moto_swap_shorten' — běžná i předplatné)
--    je `price_difference` jen skutečný pohyb peněz = `net` ze záznamu (záporný = vratka, kladný = doplatek, jinak 0).
--    Dřív to byl celý pokles ceny části A (peníze přesunuté do části B) → zákazníkovi „vratku dokončuje obsluha“
--    a obsluze mail o chybějící vratce, ačkoli se nic nevracelo; doplatek za dražší motorku naopak neměl doklad
--    o platbě. Payload navíc (jen u výměny): swap_split, swap_moved_amount, swap_net, swap_new_motorcycle; klíče
--    return_moved* z 20261215b4 zůstávají. Zpráva do aplikace říká totéž. Ostatní úpravy beze změny.
-- 2) _booking_extras_delivery: u SOS náhradní rezervace se poplatek za odvoz zaplacený na původní rezervaci
--    (záznam 'sos_return_leg_carried', 20261215b4) počítá jako už zaplacená položka — přesun adresy doplácí jen
--    rozdíl, zrušení odvozu z náhradní rezervace nic nevrací. Jiné rezervace beze změny.
-- Těla = stav po 20261215a01–a39, b1–b4 + bloky „VÝMĚNA“ / „SOS“. Práva zůstávají (CREATE OR REPLACE). Idempotentní.
-- STATE 3, 6.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._booking_extras_delivery(p_booking_id uuid, p_side text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT SUM(GREATEST(COALESCE(e.unit_price, 0), 0) * GREATEST(COALESCE(e.quantity, 1), 1))
    FROM booking_extras e
   WHERE e.booking_id = p_booking_id
     AND CASE p_side
           WHEN 'pickup' THEN e.name ILIKE ANY (ARRAY['Přistavení motorky%', 'Motorradlieferung%', 'Motorcycle delivery%',
                 'Entrega de la moto%', 'Livraison de la moto%', 'Bezorging motor%', 'Dostawa motocykla%', 'Доставка мотоцикла%'])
           WHEN 'return' THEN e.name ILIKE ANY (ARRAY['Vrácení motorky%', 'Motorradabholung%', 'Motorcycle return%',
                 'Devolución de la moto%', 'Récupération de la moto%', 'Ophalen motor%', 'Zwrot motocykla%', 'Повернення мотоцикла%'])
           ELSE false END), 0)
    -- SOS (20261215b6): náhradní motorka nese sjednaný odvoz, jehož poplatek zůstal zaplacený na PŮVODNÍ rezervaci
    -- (20261215b4, záznam 'sos_return_leg_carried'). Počítá se stejně jako položka webu: při přesunu adresy se doplácí
    -- jen rozdíl proti němu a při zrušení odvozu se z náhradní rezervace nevrací (nikdy ho nenesla).
    + CASE WHEN p_side = 'return' THEN COALESCE((
        SELECT GREATEST(COALESCE((x.e->>'return_fee_paid_on_original')::numeric, 0), 0)
          FROM bookings b,
               jsonb_array_elements(CASE WHEN jsonb_typeof(b.modification_history) = 'array' THEN b.modification_history ELSE '[]'::jsonb END)
                 WITH ORDINALITY AS x(e, i)
         WHERE b.id = p_booking_id AND b.sos_replacement IS TRUE
           AND jsonb_typeof(x.e) = 'object' AND x.e->>'type' = 'sos_return_leg_carried'
         ORDER BY x.i DESC LIMIT 1), 0) ELSE 0 END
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
