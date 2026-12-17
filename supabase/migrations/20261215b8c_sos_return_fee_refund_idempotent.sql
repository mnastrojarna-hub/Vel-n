-- SOS NÁHRADNÍ MOTORKA — úpravy sjednaného odvozu a opakované volání obsluhy (zadání majitele 2026-12-17, „Dokonči to“).
-- Poplatek za odvoz zůstal zaplacený na PŮVODNÍ rezervaci (20261215b4); náhradní ho „drží“ jako kredit.
-- 1) Zrušení odvozu na náhradní rezervaci: stejně jako u běžné rezervace se poplatek vrací — z PŮVODNÍ rezervace
--    (tam je platba i doklady): její cena a delivery_fee se sníží a process-refund dostane vratku. Vrací se jen část
--    vedená v delivery_fee původní rezervace (položka webu v booking_extras se při zrušení nevrací ani u běžné
--    rezervace), nejvýš tolik, kolik původní rezervace drží, a jen jednou (záznam 'sos_return_fee_refunded').
-- 2) Opětovné přidání / přesun odvozu: doplácí se jen rozdíl proti kreditu, který zbývá (po vratce je kredit 0
--    → platí se celá cena, nic není zdarma dvakrát).
-- 3) sos_swap_bookings: opakované volání OBSLUHY pro TENTÝŽ incident vrátí existující náhradní rezervaci
--    (bookings.sos_incident_id zapisuje jen tato funkce) — nezaloží náhradu náhrady. Nový incident na náhradní
--    rezervaci funguje dál.
-- Těla vycházejí ze stavu po 20261215b7d. Idempotentní.

-- kredit = poplatek zaplacený na původní rezervaci − co už se z něj vrátilo
CREATE OR REPLACE FUNCTION public._sos_return_fee_credit(p_booking_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT GREATEST(0, COALESCE((
    SELECT COALESCE((SELECT GREATEST(COALESCE((x.e->>'return_fee_paid_on_original')::numeric, 0), 0)
                       FROM jsonb_array_elements(h.a) WITH ORDINALITY AS x(e, i)
                      WHERE jsonb_typeof(x.e) = 'object' AND x.e->>'type' = 'sos_return_leg_carried'
                      ORDER BY x.i DESC LIMIT 1), 0)
         - COALESCE((SELECT sum(GREATEST(COALESCE((x.e->>'amount')::numeric, 0), 0))
                       FROM jsonb_array_elements(h.a) AS x(e)
                      WHERE jsonb_typeof(x.e) = 'object' AND x.e->>'type' = 'sos_return_fee_refunded'), 0)
      FROM bookings b
      CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(b.modification_history) = 'array' THEN b.modification_history ELSE '[]'::jsonb END AS a) h
     WHERE b.id = p_booking_id AND b.sos_replacement IS TRUE), 0))
$f$;
REVOKE ALL ON FUNCTION public._sos_return_fee_credit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sos_return_fee_credit(uuid) TO service_role;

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
    + CASE WHEN p_side = 'return' THEN public._sos_return_fee_credit(p_booking_id) ELSE 0 END   -- b8: zbývající kredit
$function$;

CREATE OR REPLACE FUNCTION public._apply_booking_changes_core(p_user_id uuid, p_booking_id uuid, p_new_start date, p_new_end date, p_new_moto_id uuid, p_new_pickup_method text, p_new_pickup_address text, p_new_pickup_lat double precision, p_new_pickup_lng double precision, p_new_pickup_fee numeric, p_new_return_method text, p_new_return_address text, p_new_return_lat double precision, p_new_return_lng double precision, p_new_return_fee numeric, p_reason text, p_dry_run boolean, p_source text, p_new_pickup_time time without time zone DEFAULT NULL::time without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_b               bookings%ROWTYPE;
  v_old_moto        motorcycles%ROWTYPE;
  v_new_moto        motorcycles%ROWTYPE;
  v_use_moto        motorcycles%ROWTYPE;
  v_fs date := NULL;  v_fe date := NULL;
  v_old_dates_total numeric := 0;
  v_new_dates_total numeric := 0;
  v_dates_diff      numeric := 0;
  v_moto_diff       numeric := 0;
  v_pickup_fee_diff numeric := 0;
  v_return_fee_diff numeric := 0;
  v_gross_diff      numeric := 0;
  v_net_diff        numeric := 0;
  v_refund          numeric := 0;
  v_storno_pct      int := 100;
  v_free_cancel     boolean := false;  -- PŘEDPLATNÉ (P13 A1)
  v_now             timestamptz := now();
  v_overlap_count   int;
  v_user_lic        text[];
  v_lic_required    text;
  v_d               date;
  v_dow             int;
  v_p_old           numeric;
  v_p_new           numeric;
  v_history_entry   jsonb;
  v_is_active       boolean;
  v_payment_required boolean := false;
  v_changed         boolean := false;
  v_dtype           text;
  v_calc            jsonb;
  v_new_total       numeric;
  v_new_discount    numeric;
  v_url             text;
  v_key             text;
  v_old_late        numeric := 0;
  v_new_late        numeric := 0;
  v_eff_pickup      time;
  v_pickup_changed  boolean := false;
  v_loy_level       int := 0;
  v_loy_pct         numeric := 0;
  v_loy_disc        numeric := 0;
  v_new_on_old_total numeric := 0;   -- nový rozsah oceněný ceníkem STARÉ motorky
  v_new_late_old    numeric := 0;    -- late sleva nového rozsahu dle STARÉ motorky
  v_late_unrefunded numeric := 0;    -- 2026-10-01h: neproplacená část získané late slevy (storno)
  v_late_store      numeric := 0;    -- late sleva, která se ULOŽÍ (= skutečně přiznaná)
  v_moto_swapped    boolean := false;
  v_refund_reason   text;
  -- 2026-10-01: přistavení/odvoz po stranách (incident „vratka −11 Kč")
  v_old_pd          boolean;          -- vyzvednutí BYLO přistavením
  v_old_rd          boolean;          -- vrácení BYLO odvozem z adresy
  v_new_pd          boolean;
  v_new_rd          boolean;
  v_pick_loc_changed boolean := false;
  v_ret_loc_changed  boolean := false;
  v_pick_side_changed boolean := false;
  v_ret_side_changed  boolean := false;
  v_old_fee         numeric := 0;
  v_old_pfee        numeric := 0;
  v_old_rfee        numeric := 0;
  v_new_pfee        numeric := 0;
  v_new_rfee        numeric := 0;
  v_new_delivery_fee numeric;
  v_wp              numeric;
  v_wr              numeric;
  v_hp              numeric;
  v_hr              numeric;
  v_split_est       boolean := false;   -- podíly stran jen odhadnuté
  v_ext_p           numeric := 0;       -- poplatek strany v booking_extras (web)
  v_ext_r           numeric := 0;
  v_gear            boolean := false;   -- 2026-10-23e: výpůjčka výbavy (booking_kind='gear')
  v_chk             jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthenticated');
  END IF;

  SELECT * INTO v_b FROM bookings WHERE id = p_booking_id;
  -- 2026-10-23e: NULL-bezpečně (rezervace bez vlastníka nepatří nikomu)
  IF NOT FOUND OR v_b.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF v_b.status NOT IN ('reserved','active') OR v_b.payment_status NOT IN ('paid','partial_refund','refund_pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;

  v_is_active := (v_b.status = 'active');
  v_gear := (v_b.booking_kind = 'gear');
  v_eff_pickup := COALESCE(p_new_pickup_time, v_b.pickup_time);
  v_pickup_changed := (p_new_pickup_time IS NOT NULL AND p_new_pickup_time IS DISTINCT FROM v_b.pickup_time);

  v_fs := COALESCE(p_new_start, v_b.start_date);
  v_fe := COALESCE(p_new_end,   v_b.end_date);
  IF v_is_active AND v_fs <> v_b.start_date THEN
    RETURN jsonb_build_object('success', false, 'error', 'active_start_locked');
  END IF;
  IF v_fs > v_fe THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_range');
  END IF;
  -- 2026-10-01h: vyzvednutí už proběhlo → čas vyzvednutí se nemění (jinak by
  -- posun na ≥ 12:00 po převzetí vrátil 50 % 1. dne jako slevu za pozdní
  -- vyzvednutí, které se nekonalo)
  IF v_is_active AND v_pickup_changed THEN
    RETURN jsonb_build_object('success', false, 'error', 'active_pickup_time_locked');
  END IF;
  -- 2026-10-23e: výpůjčka výbavy nemá motorku — žádná výměna ani přidání
  IF v_gear AND p_new_moto_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'gear_no_moto');
  END IF;

  SELECT * INTO v_old_moto FROM motorcycles WHERE id = v_b.moto_id;
  IF p_new_moto_id IS NOT NULL AND p_new_moto_id <> v_b.moto_id THEN
    IF v_is_active THEN
      RETURN jsonb_build_object('success', false, 'error', 'active_moto_locked');
    END IF;
    -- 2026-09-12: i 'maintenance' (web /upravit-rezervaci i appka je nabízejí —
    -- servisní dny blokuje kontrola maintenance_log níže; dřív server vracel
    -- moto_not_found a web výměnu neprovedl).
    SELECT * INTO v_new_moto FROM motorcycles WHERE id = p_new_moto_id AND status IN ('active','maintenance');
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'moto_not_found');
    END IF;
    -- rev. 2026-09-21: vozík vydává jen OBSLUŽNÁ pobočka, takže rezervace
    -- s přiřazeným vozíkem nesmí přejet na motorku ze samoobslužné.
    -- Umístění je ZÁMĚRNÉ: mezi ranými validacemi, tedy PŘED `IF p_dry_run OR
    -- v_payment_required THEN RETURN` i před jakýmkoli zápisem. Web
    -- (/upravit-rezervaci → „Změna motorky") posílá nejdřív dry-run, pak
    -- zákazníka na Stripe a změnu commituje AŽ PO platbě (a to přímým
    -- UPDATE, který se `_apply_booking_changes_core` ani nedotkne) — kontrola
    -- proto MUSÍ padnout už v dry-runu, jinak by se strhly peníze a změna se
    -- stejně nesměla provést. Stejná úvaha jako u `split_booking_moto_swap`
    -- rev.9 (20260921d) a důvod, proč `20260921c` `moto_id` z triggeru
    -- `trg_check_trailer_overlap` odebralo.
    IF v_b.trailer_moto_id IS NOT NULL AND public.moto_is_self_service(p_new_moto_id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'trailer_staffed_only');
    END IF;
    -- OR-match přes VŠECHNY přijímané skupiny ŘP (license_groups; fallback
    -- [license_required]) — parita s katalogem/appkou.
    DECLARE
      v_groups text[] := (SELECT COALESCE(NULLIF(m.license_groups, '{}'::text[]),
                                          ARRAY[COALESCE(m.license_required::text, 'A')])
                            FROM motorcycles m WHERE m.id = v_new_moto.id);
    BEGIN
      IF NOT ('N' = ANY(COALESCE(v_groups, ARRAY['A']))) THEN
        SELECT license_group INTO v_user_lic FROM profiles WHERE id = p_user_id;
        IF v_user_lic IS NULL OR NOT EXISTS (
          SELECT 1 FROM unnest(COALESCE(v_groups, ARRAY['A'])) g
          WHERE v_user_lic && CASE g
            WHEN 'AM' THEN ARRAY['AM','A1','A2','A','B']
            WHEN 'A1' THEN ARRAY['A1','A2','A']
            WHEN 'A2' THEN ARRAY['A2','A']
            WHEN 'A'  THEN ARRAY['A']
            WHEN 'B'  THEN ARRAY['B']
            ELSE ARRAY[g]
          END
        ) THEN
          RETURN jsonb_build_object('success', false, 'error', 'license_insufficient');
        END IF;
      END IF;
    END;
    v_use_moto := v_new_moto;
    v_moto_swapped := true;
  ELSE
    v_use_moto := v_old_moto;
  END IF;

  IF p_new_start IS NOT NULL OR p_new_end IS NOT NULL OR (p_new_moto_id IS NOT NULL AND p_new_moto_id <> v_b.moto_id) THEN
    SELECT COUNT(*) INTO v_overlap_count FROM bookings b2
      WHERE b2.moto_id = v_use_moto.id
        AND b2.id <> p_booking_id
        AND b2.status IN ('pending','reserved','active')
        AND NOT (b2.end_date < v_fs OR b2.start_date > v_fe);
    IF v_overlap_count > 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'overlap');
    END IF;
    -- Plánovaný SERVIS blokuje termín i server-side (stejná logika jako
    -- split_booking_moto_swap).
    SELECT COUNT(*) INTO v_overlap_count FROM maintenance_log m
      WHERE m.moto_id = v_use_moto.id
        AND m.service_date IS NOT NULL AND m.completed_date IS NULL
        AND COALESCE(m.status,'') NOT IN ('completed','cancelled')
        AND daterange(m.service_date::date, COALESCE(m.scheduled_date, m.service_date)::date, '[]')
            && daterange(v_fs, v_fe, '[]');
    IF v_overlap_count > 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'overlap');
    END IF;
  END IF;
  -- 2026-10-23e: výbava — přidané dny: uzavírka pobočky, max. délka, sklad (bez sebe)
  IF v_gear AND (v_fs <> v_b.start_date::date OR v_fe <> v_b.end_date::date) THEN
    v_chk := public._gear_change_dates_check(v_b.id, v_fs, v_fe);
    IF v_chk IS NOT NULL THEN RETURN v_chk; END IF;
  END IF;

  v_d := v_b.start_date;
  WHILE v_d <= v_b.end_date LOOP
    v_dow := EXTRACT(ISODOW FROM v_d)::int;
    v_p_old := CASE v_dow
      WHEN 1 THEN COALESCE(v_old_moto.price_mon, v_old_moto.price_weekday, 0)
      WHEN 2 THEN COALESCE(v_old_moto.price_tue, v_old_moto.price_weekday, 0)
      WHEN 3 THEN COALESCE(v_old_moto.price_wed, v_old_moto.price_weekday, 0)
      WHEN 4 THEN COALESCE(v_old_moto.price_thu, v_old_moto.price_weekday, 0)
      WHEN 5 THEN COALESCE(v_old_moto.price_fri, v_old_moto.price_weekday, 0)
      WHEN 6 THEN COALESCE(v_old_moto.price_sat, v_old_moto.price_weekend, 0)
      WHEN 7 THEN COALESCE(v_old_moto.price_sun, v_old_moto.price_weekend, 0)
    END;
    v_old_dates_total := v_old_dates_total + v_p_old;
    v_d := v_d + 1;
  END LOOP;

  v_d := v_fs;
  WHILE v_d <= v_fe LOOP
    v_dow := EXTRACT(ISODOW FROM v_d)::int;
    v_p_new := CASE v_dow
      WHEN 1 THEN COALESCE(v_use_moto.price_mon, v_use_moto.price_weekday, 0)
      WHEN 2 THEN COALESCE(v_use_moto.price_tue, v_use_moto.price_weekday, 0)
      WHEN 3 THEN COALESCE(v_use_moto.price_wed, v_use_moto.price_weekday, 0)
      WHEN 4 THEN COALESCE(v_use_moto.price_thu, v_use_moto.price_weekday, 0)
      WHEN 5 THEN COALESCE(v_use_moto.price_fri, v_use_moto.price_weekday, 0)
      WHEN 6 THEN COALESCE(v_use_moto.price_sat, v_use_moto.price_weekend, 0)
      WHEN 7 THEN COALESCE(v_use_moto.price_sun, v_use_moto.price_weekend, 0)
    END;
    v_new_dates_total := v_new_dates_total + v_p_new;
    v_d := v_d + 1;
  END LOOP;

  -- Nový rozsah oceněný ceníkem STARÉ motorky — základ rozdílu TERMÍNU
  -- (storno se krátí jen odebrané dny, ne rozdíl ceníku motorek).
  v_d := v_fs;
  WHILE v_d <= v_fe LOOP
    v_dow := EXTRACT(ISODOW FROM v_d)::int;
    v_p_old := CASE v_dow
      WHEN 1 THEN COALESCE(v_old_moto.price_mon, v_old_moto.price_weekday, 0)
      WHEN 2 THEN COALESCE(v_old_moto.price_tue, v_old_moto.price_weekday, 0)
      WHEN 3 THEN COALESCE(v_old_moto.price_wed, v_old_moto.price_weekday, 0)
      WHEN 4 THEN COALESCE(v_old_moto.price_thu, v_old_moto.price_weekday, 0)
      WHEN 5 THEN COALESCE(v_old_moto.price_fri, v_old_moto.price_weekday, 0)
      WHEN 6 THEN COALESCE(v_old_moto.price_sat, v_old_moto.price_weekend, 0)
      WHEN 7 THEN COALESCE(v_old_moto.price_sun, v_old_moto.price_weekend, 0)
    END;
    v_new_on_old_total := v_new_on_old_total + v_p_old;
    v_d := v_d + 1;
  END LOOP;
  -- 2026-10-23e: výbava — cena dne = gear_per_day (ceník motorky neexistuje)
  IF v_gear THEN
    v_old_dates_total  := COALESCE(v_b.gear_per_day, 0) * ((v_b.end_date::date - v_b.start_date::date) + 1);
    v_new_dates_total  := COALESCE(v_b.gear_per_day, 0) * ((v_fe - v_fs) + 1);
    v_new_on_old_total := v_new_dates_total;
  END IF;

  -- ── LATE PICKUP ── stará = REÁLNĚ uložená hodnota (ne přepočet — jinak by
  -- legacy rezervace bez late vykázala fantomový rozdíl); nová = přepočet pro
  -- nový obsah + efektivní čas vyzvednutí.
  v_old_late     := COALESCE(v_b.late_pickup_discount_amount, 0);
  v_new_late     := public._late_pickup_discount(v_use_moto.id, v_fs, v_fe, v_eff_pickup);
  v_new_late_old := CASE WHEN v_moto_swapped
                         THEN public._late_pickup_discount(v_old_moto.id, v_fs, v_fe, v_eff_pickup)
                         ELSE v_new_late END;

  -- ── ROZDÍL TERMÍNU (ceník STARÉ motorky) — jen tahle část podléhá stornu ──
  v_dates_diff := (v_new_on_old_total - v_new_late_old) - (v_old_dates_total - v_old_late);
  -- ── ROZDÍL VÝMĚNY MOTORKY na novém rozsahu (nový − starý ceník) — 100 % v
  -- obou směrech, storno se NEvztahuje (2026-09-12, parita split_booking_moto_swap
  -- a Velín; incident C69236EB: levnější motorka <48 h před startem → storno 0 %
  -- → rozdíl 0 Kč → žádný dobropis). ──
  v_moto_diff := CASE WHEN v_moto_swapped
                      THEN (v_new_dates_total - v_new_late) - (v_new_on_old_total - v_new_late_old)
                      ELSE 0 END;
  IF v_dates_diff < 0 THEN
    -- 2026-10-23e: pásmo od teď do AKTUÁLNÍHO začátku (před změnou) v čase
    -- vyzvednutí, Praha (dřív k NOVÉMU začátku v 00:00 UTC) — §1.11 majitele.
    v_storno_pct := public._refund_tier_pct(v_b.start_date, LEAST(v_b.refund_pickup_time, v_b.pickup_time), v_now);
    -- 2026-08-22c: STROP PO POSUNU TERMÍNU — jakmile byl start rezervace
    -- kdykoli posunut, vratka za odebrané dny už nikdy není 100 %
    -- (viz _storno_cap_after_move; vždy přísnější sazba pro zákazníka).
    v_storno_pct := LEAST(v_storno_pct, public._storno_cap_after_move(
      v_b.modification_history, v_b.original_start_date::date, v_b.start_date::date));
    -- PŘEDPLATNÉ (P13 A1, C1): předplatitel u neaktivní rezervace motorky = vždy 100 % (pásma se nepoužijí)
    IF public._sub_free_cancel(v_b) THEN v_storno_pct := 100; v_free_cancel := true; END IF;
    -- 2026-10-01h: získaná late sleva (pozdější čas vyzvednutí) je ve vratce
    -- krácena stornem → uloží se jen přiznaná část (dřív se uložila celá:
    -- faktura pak ukazovala nafouknutý pronájem a kiosk by čekal do 12:00
    -- kvůli slevě, kterou zákazník nedostal). Neproplacená část = storno
    -- z té části zisku, kterou nevyrovnaly přidané dny.
    v_late_unrefunded := ROUND(LEAST(GREATEST(0, v_new_late_old - v_old_late), -v_dates_diff)
                               * (100 - v_storno_pct) / 100.0);
    v_dates_diff := ROUND(v_dates_diff * v_storno_pct / 100.0);
  END IF;
  v_late_store := GREATEST(0, v_new_late - v_late_unrefunded);

  -- ── PŘISTAVENÍ / ODVOZ — po stranách, server je autoritativní ──────────────
  -- 2026-10-01 (incident: aktivní rezervace, přistavení X, zákaznice přidala
  -- odvoz Y → web poslal p_new_pickup_fee=0 za zamčenou stranu vyzvednutí a
  -- jádro připsalo CELÉ staré delivery_fee vyzvednutí → rozdíl Y−X = −11 Kč
  -- = VRATKA místo doplatku Y, delivery_fee přepsáno na Y). Nově:
  --  • přistavení = metoda 'delivery' NEBO vyplněná adresa (web/AI rezervace
  --    nechávají 'store' + adresu — shodně s generate-document a appkou);
  --    adresa poslaná k pobočkové straně ji dělá přistavením (zpoplatní se);
  --  • NEZMĚNĚNÁ strana si nechává svůj podíl delivery_fee — klientem poslaný
  --    poplatek se u ní ignoruje (0, přepočet trasy, cokoli);
  --  • přesun = `_delivery_place_moved` (stejná definice jako DB pojistka);
  --    přesun NIKDY nevrací peníze (GPS posílá klient, šly by podvrhnout) —
  --    jen doplatek, když je nové místo dražší;
  --  • aktivní rezervace: vyzvednutí už proběhlo → strana vyzvednutí je
  --    neměnná (pokus o změnu = active_pickup_locked, poplatek se ignoruje);
  --  • nově přidaná strana stojí aspoň podlahu _delivery_fee_floor (1000 Kč
  --    + 40 Kč × vzdušná čára od Mezné − 2 km; silniční trasa není kratší);
  --  • odebraná strana vrací svůj podíl; je-li rozdělení obou stran jen
  --    ODHAD, nejvýš podlahu té strany (skutečný poplatek je vždy ≥ podlaha);
  --  • nové delivery_fee = staré + rozdíly změněných stran (zbytek zůstává).
  IF (p_new_pickup_lat IS NOT NULL AND NOT (p_new_pickup_lat BETWEEN -90 AND 90))
     OR (p_new_pickup_lng IS NOT NULL AND NOT (p_new_pickup_lng BETWEEN -180 AND 180))
     OR (p_new_return_lat IS NOT NULL AND NOT (p_new_return_lat BETWEEN -90 AND 90))
     OR (p_new_return_lng IS NOT NULL AND NOT (p_new_return_lng BETWEEN -180 AND 180)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_location');
  END IF;
  v_old_pd := (v_b.pickup_method = 'delivery' OR public._addr_norm(v_b.pickup_address) IS NOT NULL);
  v_old_rd := (v_b.return_method = 'delivery' OR public._addr_norm(v_b.return_address) IS NOT NULL);
  -- Metoda NULL nebo shodná s uloženou = druh se mění jen přidanou adresou
  -- (web posílá u volby „pobočka" uloženou metodu, např. 'store' i u
  -- přistavení přes adresu); jiná metoda rozhoduje sama.
  v_new_pd := CASE WHEN p_new_pickup_method IS NULL OR p_new_pickup_method IS NOT DISTINCT FROM v_b.pickup_method
                   THEN v_old_pd OR public._addr_norm(p_new_pickup_address) IS NOT NULL
                   ELSE p_new_pickup_method = 'delivery' END;
  v_new_rd := CASE WHEN p_new_return_method IS NULL OR p_new_return_method IS NOT DISTINCT FROM v_b.return_method
                   THEN v_old_rd OR public._addr_norm(p_new_return_address) IS NOT NULL
                   ELSE p_new_return_method = 'delivery' END;
  IF v_old_pd AND v_new_pd THEN
    v_pick_loc_changed := public._delivery_place_moved(
      v_b.pickup_address, v_b.pickup_lat, v_b.pickup_lng,
      COALESCE(p_new_pickup_address, v_b.pickup_address), p_new_pickup_lat, p_new_pickup_lng);
  END IF;
  IF v_old_rd AND v_new_rd THEN
    v_ret_loc_changed := public._delivery_place_moved(
      v_b.return_address, v_b.return_lat, v_b.return_lng,
      COALESCE(p_new_return_address, v_b.return_address), p_new_return_lat, p_new_return_lng);
  END IF;
  v_pick_side_changed := (v_new_pd IS DISTINCT FROM v_old_pd) OR v_pick_loc_changed;
  v_ret_side_changed  := (v_new_rd IS DISTINCT FROM v_old_rd) OR v_ret_loc_changed;
  -- 2026-10-23e: výbava se vydává jen na pobočce (CHECK bookings_gear_shape)
  IF v_gear AND (v_pick_side_changed OR v_ret_side_changed) THEN
    RETURN jsonb_build_object('success', false, 'error', 'gear_no_delivery');
  END IF;
  IF v_is_active AND v_pick_side_changed THEN
    RETURN jsonb_build_object('success', false, 'error', 'active_pickup_locked');
  END IF;
  -- Přidaná / přesunutá strana BEZ GPS nejde ocenit: podlaha bez souřadnic je
  -- jen základ 1000 Kč a poplatek od volajícího se nedá ověřit (AI agent GPS
  -- neposílá a cenu odhaduje model) → změnu místa na adresu dělá web/appka,
  -- které počítají trasu. Odebrání strany (→ pobočka) GPS nepotřebuje.
  IF (v_pick_side_changed AND v_new_pd AND (p_new_pickup_lat IS NULL OR p_new_pickup_lng IS NULL))
     OR (v_ret_side_changed AND v_new_rd AND (p_new_return_lat IS NULL OR p_new_return_lng IS NULL)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'location_requires_route',
      'message', 'Přistavení nebo vrácení na novou adresu se počítá podle trasy — změňte ho prosím na webu motogo24.cz (Upravit rezervaci) nebo v aplikaci MotoGo24.');
  END IF;

  -- Podíly starého delivery_fee po stranách (DB drží jen součet). Obě strany
  -- přistavením → přesné rozdělení z poslední úpravy v historii, jinak odhad.
  v_old_fee := GREATEST(COALESCE(v_b.delivery_fee, 0), 0);
  IF v_old_pd AND v_old_rd THEN
    -- Přesný podíl z poslední úpravy (od 2026-10-01 historie nese
    -- pickup_fee_to/return_fee_to + fee_split_exact) — platí, jen když byl
    -- přesný a součet sedí na současné delivery_fee (nikdo ji mezitím nezměnil).
    BEGIN
      SELECT (x.e->>'pickup_fee_to')::numeric, (x.e->>'return_fee_to')::numeric
        INTO v_hp, v_hr
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_b.modification_history) = 'array'
                                       THEN v_b.modification_history ELSE '[]'::jsonb END)
             WITH ORDINALITY AS x(e, i)
       WHERE jsonb_typeof(x.e) = 'object' AND x.e ? 'pickup_fee_to' AND x.e ? 'return_fee_to'
         AND x.e->>'fee_split_exact' = 'true'
       ORDER BY x.i DESC LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_hp := NULL; v_hr := NULL;
    END;
    IF v_hp IS NOT NULL AND v_hr IS NOT NULL AND v_hp >= 0 AND v_hr >= 0 AND v_hp + v_hr = v_old_fee THEN
      v_old_pfee := v_hp;
      v_old_rfee := v_hr;
    ELSE
      -- Odhad v poměru podlah dle uložených GPS, bez nich půl na půl.
      v_split_est := true;
      IF v_b.pickup_lat IS NOT NULL AND v_b.pickup_lng IS NOT NULL
         AND v_b.return_lat IS NOT NULL AND v_b.return_lng IS NOT NULL THEN
        v_wp := public._delivery_fee_floor(v_b.pickup_lat, v_b.pickup_lng, 0);
        v_wr := public._delivery_fee_floor(v_b.return_lat, v_b.return_lng, 0);
      ELSE
        v_wp := 1; v_wr := 1;
      END IF;
      v_old_pfee := ROUND(v_old_fee * v_wp / (v_wp + v_wr));
      v_old_rfee := v_old_fee - v_old_pfee;
      -- Odebírá se právě jedna strana → vrací se nejvýš její podlaha
      -- (skutečná cena strany je vždy ≥ podlaha; přeplatek odhadu ne).
      IF NOT v_new_pd AND v_new_rd THEN
        v_old_pfee := LEAST(v_old_pfee, public._delivery_fee_floor(v_b.pickup_lat, v_b.pickup_lng, 2));
        v_old_rfee := v_old_fee - v_old_pfee;
      ELSIF v_new_pd AND NOT v_new_rd THEN
        v_old_rfee := LEAST(v_old_rfee, public._delivery_fee_floor(v_b.return_lat, v_b.return_lng, 2));
        v_old_pfee := v_old_fee - v_old_rfee;
      END IF;
    END IF;
  ELSIF v_old_pd THEN
    v_old_pfee := v_old_fee;
  ELSIF v_old_rd THEN
    v_old_rfee := v_old_fee;
  END IF;
  -- Web rezervace mají poplatek za přistavení v booking_extras (delivery_fee 0):
  -- u přesunuté strany s nulovým podílem se doplácí jen rozdíl proti němu.
  IF v_pick_loc_changed AND v_old_pfee = 0 THEN
    v_ext_p := public._booking_extras_delivery(v_b.id, 'pickup');
  END IF;
  IF v_ret_loc_changed AND v_old_rfee = 0 THEN
    v_ext_r := public._booking_extras_delivery(v_b.id, 'return');
  END IF;

  v_new_pfee := CASE
    WHEN NOT v_pick_side_changed THEN v_old_pfee
    WHEN NOT v_new_pd THEN 0
    -- přesun: nikdy pod dosavadní cenu strany (podíl + položka webu)
    WHEN v_pick_loc_changed THEN v_old_pfee
         + GREATEST(0, GREATEST(ROUND(COALESCE(p_new_pickup_fee, 0)),
                                public._delivery_fee_floor(p_new_pickup_lat, p_new_pickup_lng, 2))
                       - (v_old_pfee + v_ext_p))
    -- nově přidaná strana: cena klienta, nejméně podlaha
    ELSE GREATEST(ROUND(COALESCE(p_new_pickup_fee, 0)),
                  public._delivery_fee_floor(p_new_pickup_lat, p_new_pickup_lng, 2))
    END;
  v_new_rfee := CASE
    WHEN NOT v_ret_side_changed THEN v_old_rfee
    WHEN NOT v_new_rd THEN 0
    WHEN v_ret_loc_changed THEN v_old_rfee
         + GREATEST(0, GREATEST(ROUND(COALESCE(p_new_return_fee, 0)),
                                public._delivery_fee_floor(p_new_return_lat, p_new_return_lng, 2))
                       - (v_old_rfee + v_ext_r))
    -- b8 SOS: nově přidaný odvoz na náhradní rezervaci — doplácí se jen rozdíl proti poplatku, který zůstal
    -- zaplacený na původní rezervaci (kredit; u ostatních rezervací 0 → beze změny)
    ELSE GREATEST(0, GREATEST(ROUND(COALESCE(p_new_return_fee, 0)),
                  public._delivery_fee_floor(p_new_return_lat, p_new_return_lng, 2))
                  - public._sos_return_fee_credit(v_b.id))
    END;
  v_pickup_fee_diff  := v_new_pfee - v_old_pfee;
  v_return_fee_diff  := v_new_rfee - v_old_rfee;
  v_new_delivery_fee := GREATEST(0, COALESCE(v_b.delivery_fee, 0) + v_pickup_fee_diff + v_return_fee_diff);

  -- ── VĚRNOSTNÍ SLEVA (2026-08-06) — JEN app rezervace, JEN kladný rozdíl
  -- pronájmu (doplatek za přidané dny / dražší motorku). Aktuální rank
  -- zákazníka, stejný vzorec jako split_booking_moto_swap. Delivery poplatky
  -- slevě nepodléhají (parita se vznikem rezervace).
  IF COALESCE(v_b.booking_source, 'web') = 'app' AND NOT v_gear AND (v_dates_diff + v_moto_diff) > 0 THEN
    v_loy_level := LEAST(20, CEIL((_loyalty_qualifying_count(v_b.user_id) + 1) / 2.0))::int;
    SELECT COALESCE(discount_percent, 0) INTO v_loy_pct FROM loyalty_levels WHERE level = v_loy_level;
    v_loy_pct := COALESCE(v_loy_pct, 0);
    v_loy_disc := ROUND((v_dates_diff + v_moto_diff) * v_loy_pct / 100.0);
  END IF;

  v_gross_diff := v_dates_diff - v_loy_disc + v_moto_diff + v_pickup_fee_diff + v_return_fee_diff;

  -- typ slevy a multi-rozklad řeší _recalc_booking_discount (krok 3c)
  v_calc  := public._recalc_booking_discount(v_b.id, v_b.total_price, v_b.discount_amount, v_gross_diff, false);
  v_net_diff     := (v_calc->>'net_diff')::numeric;
  v_new_total    := (v_calc->>'new_total')::numeric;
  v_new_discount := (v_calc->>'new_discount')::numeric;

  v_changed := (
    v_fs <> v_b.start_date OR v_fe <> v_b.end_date
    OR (p_new_moto_id IS NOT NULL AND p_new_moto_id <> v_b.moto_id)
    OR v_pickup_changed
    OR v_pick_side_changed OR v_ret_side_changed
    OR (NOT v_is_active AND p_new_pickup_method IS NOT NULL AND p_new_pickup_method IS DISTINCT FROM v_b.pickup_method)
    OR (NOT v_is_active AND p_new_pickup_address IS NOT NULL AND p_new_pickup_address IS DISTINCT FROM v_b.pickup_address)
    OR (p_new_return_method IS NOT NULL AND p_new_return_method IS DISTINCT FROM v_b.return_method)
    OR (p_new_return_address IS NOT NULL AND p_new_return_address IS DISTINCT FROM v_b.return_address)
  );
  IF NOT v_changed THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_change');
  END IF;

  v_payment_required := (v_net_diff > 0);
  v_refund := CASE WHEN v_net_diff < 0 THEN -v_net_diff ELSE 0 END;

  IF p_dry_run OR v_payment_required THEN
    RETURN jsonb_build_object(
      'success', true, 'payment_required', v_payment_required,
      'net_diff', v_net_diff, 'refund_amount', v_refund,
      'new_total', v_new_total, 'new_discount', v_new_discount,
      'new_delivery_fee', CASE WHEN v_pick_side_changed OR v_ret_side_changed THEN v_new_delivery_fee ELSE COALESCE(v_b.delivery_fee, 0) END,
      'location_changed', (v_pick_side_changed OR v_ret_side_changed),
      'loyalty_discount', v_loy_disc, 'loyalty_percent', v_loy_pct, 'loyalty_level', v_loy_level,
      'breakdown', jsonb_build_object(
        'dates_diff', v_dates_diff, 'moto_diff', v_moto_diff,
        'pickup_fee_diff', v_pickup_fee_diff, 'return_fee_diff', v_return_fee_diff,
        'pickup_fee_from', v_old_pfee, 'pickup_fee_to', v_new_pfee,
        'return_fee_from', v_old_rfee, 'return_fee_to', v_new_rfee,
        'fee_split_exact', (NOT v_split_est OR NOT (v_new_pd AND v_new_rd)),
        'gross_diff', v_gross_diff, 'discount_type', v_dtype, 'storno_pct', v_storno_pct,
        'late_pickup_from', v_old_late, 'late_pickup_to', v_late_store,
        'loyalty_discount', v_loy_disc, 'loyalty_percent', v_loy_pct
      )
    );
  END IF;

  v_history_entry := jsonb_build_object(
    'at', v_now,
    'from_start', v_b.start_date, 'from_end', v_b.end_date,
    'to_start', v_fs, 'to_end', v_fe,
    'from_moto', v_b.moto_id, 'to_moto', v_use_moto.id,
    'from_pickup_method', v_b.pickup_method,
    'to_pickup_method', CASE WHEN v_is_active THEN v_b.pickup_method ELSE p_new_pickup_method END,
    'from_pickup_address', v_b.pickup_address,
    'to_pickup_address', CASE WHEN v_is_active THEN v_b.pickup_address ELSE p_new_pickup_address END,
    'from_return_method', v_b.return_method, 'to_return_method', p_new_return_method,
    'from_return_address', v_b.return_address, 'to_return_address', p_new_return_address,
    'from_pickup_time', v_b.pickup_time::text, 'to_pickup_time', v_eff_pickup::text,
    'net_diff', v_net_diff, 'gross_diff', v_gross_diff,
    'dates_diff', v_dates_diff, 'moto_diff', v_moto_diff,
    'refund_amount', v_refund, 'storno_pct', v_storno_pct,
    'refund_ref', public._refund_tier_ref(v_b.start_date, LEAST(v_b.refund_pickup_time, v_b.pickup_time)),
    'discount_type', v_dtype, 'from_discount', v_b.discount_amount, 'to_discount', v_new_discount,
    'from_late_pickup', v_old_late, 'to_late_pickup', v_late_store,
    'loyalty_surcharge_discount', v_loy_disc, 'loyalty_percent', v_loy_pct,
    'price_diff', v_net_diff,
    'from_delivery_fee', v_b.delivery_fee,
    'to_delivery_fee', CASE WHEN v_pick_side_changed OR v_ret_side_changed THEN v_new_delivery_fee ELSE v_b.delivery_fee END,
    'pickup_fee_from', v_old_pfee, 'pickup_fee_to', v_new_pfee,
    'return_fee_from', v_old_rfee, 'return_fee_to', v_new_rfee,
    -- přesné rozdělení = žádný odhad, nebo po změně zbyla nejvýš jedna
    -- strana přistavením (její podíl = celé delivery_fee)
    'fee_split_exact', (NOT v_split_est OR NOT (v_new_pd AND v_new_rd)),
    'reason', p_reason, 'source', COALESCE(p_source, 'web_customer')
  );
  IF v_free_cancel THEN v_history_entry := v_history_entry || jsonb_build_object('free_cancel', true); END IF;   -- PŘEDPLATNÉ

  IF v_gear THEN PERFORM set_config('motogo.gear_rpc', '1', true); END IF;
  UPDATE bookings SET
    original_start_date = COALESCE(original_start_date, start_date),
    original_end_date   = COALESCE(original_end_date,   end_date),
    start_date          = v_fs,
    end_date            = v_fe,
    moto_id             = v_use_moto.id,
    pickup_time         = COALESCE(p_new_pickup_time, pickup_time),
    -- Aktivní rezervace: vyzvednutí proběhlo → sloupce vyzvednutí se nemění.
    -- Strana na pobočce nemá adresu ani GPS (jinak by ji generate-document,
    -- appka i Velín dál četly jako přistavení). GPS se píší u nové strany, při
    -- přesunu (bez GPS = NULL, staré patřily původní adrese) a k doplnění
    -- chybějících; u nezměněné strany zůstávají uložené (bez driftu špendlíku).
    pickup_method       = CASE WHEN v_is_active THEN pickup_method ELSE COALESCE(p_new_pickup_method, pickup_method) END,
    pickup_address      = CASE WHEN v_is_active THEN pickup_address
                               WHEN NOT v_new_pd THEN NULL
                               ELSE COALESCE(p_new_pickup_address, pickup_address) END,
    pickup_lat          = CASE WHEN v_is_active THEN pickup_lat
                               WHEN NOT v_new_pd THEN NULL
                               WHEN NOT v_old_pd OR v_pick_loc_changed OR pickup_lat IS NULL OR pickup_lng IS NULL THEN p_new_pickup_lat
                               ELSE pickup_lat END,
    pickup_lng          = CASE WHEN v_is_active THEN pickup_lng
                               WHEN NOT v_new_pd THEN NULL
                               WHEN NOT v_old_pd OR v_pick_loc_changed OR pickup_lat IS NULL OR pickup_lng IS NULL THEN p_new_pickup_lng
                               ELSE pickup_lng END,
    return_method       = COALESCE(p_new_return_method, return_method),
    return_address      = CASE WHEN NOT v_new_rd THEN NULL
                               ELSE COALESCE(p_new_return_address, return_address) END,
    return_lat          = CASE WHEN NOT v_new_rd THEN NULL
                               WHEN NOT v_old_rd OR v_ret_loc_changed OR return_lat IS NULL OR return_lng IS NULL THEN p_new_return_lat
                               ELSE return_lat END,
    return_lng          = CASE WHEN NOT v_new_rd THEN NULL
                               WHEN NOT v_old_rd OR v_ret_loc_changed OR return_lat IS NULL OR return_lng IS NULL THEN p_new_return_lng
                               ELSE return_lng END,
    -- delivery_fee počítá VÝHRADNĚ server (staré + rozdíly změněných stran).
    delivery_fee        = CASE WHEN v_pick_side_changed OR v_ret_side_changed
                               THEN v_new_delivery_fee ELSE delivery_fee END,
    total_price         = v_new_total,
    discount_amount     = v_new_discount,
    late_pickup_discount_amount = v_late_store,
    loyalty_discount_amount = CASE WHEN v_loy_disc > 0
                                   THEN COALESCE(loyalty_discount_amount, 0) + v_loy_disc
                                   ELSE loyalty_discount_amount END,
    loyalty_level       = CASE WHEN v_loy_disc > 0 THEN v_loy_level ELSE loyalty_level END,
    loyalty_percent     = CASE WHEN v_loy_disc > 0 THEN v_loy_pct   ELSE loyalty_percent END,
    gear_lines          = CASE WHEN v_gear THEN public._gear_lines_for_days(gear_lines, (v_fe - v_fs) + 1)
                               ELSE gear_lines END,
    modification_history = COALESCE(modification_history, '[]'::jsonb) || v_history_entry
  WHERE id = p_booking_id;

  -- Dispatch VŽDY když je co vracet — process-refund si PI dohledá ze
  -- stripe_session_id, a bez Stripe platby vystaví dobropis + 'refund_pending'.
  IF v_refund > 0 THEN
    -- Důvod vratky = kód pro položku dobropisu (process-refund reasonTextFor):
    -- jen výměna motorky → „Výměna motorky", změna termínu → „Zkrácení
    -- rezervace", jinak „Úprava rezervace". p_reason je volný text zákazníka
    -- (web textarea) — do dokladu nepatří, zůstává jen v historii.
    v_refund_reason := CASE
      WHEN v_moto_swapped AND v_fs = v_b.start_date AND v_fe = v_b.end_date THEN 'moto_swap'
      WHEN v_fs <> v_b.start_date OR v_fe <> v_b.end_date THEN 'edit_shortening'
      ELSE 'edit' END;
    BEGIN
      SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
      SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
      IF v_url IS NOT NULL AND v_url <> '' AND v_key IS NOT NULL AND v_key <> '' THEN
        PERFORM net.http_post(
          url := v_url || '/functions/v1/process-refund',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('booking_id', p_booking_id, 'amount', v_refund, 'reason', v_refund_reason, 'source', 'edit')
        );
      ELSE
        INSERT INTO debug_log(source, action, status, error_message, request_data)
        VALUES ('_apply_booking_changes_core','refund_dispatch_skipped_no_settings','error',
                'app_settings supabase_url/service_role_key missing',
                jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('_apply_booking_changes_core','refund_dispatch_failed','error',SQLERRM,
              jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
    END;
  END IF;

  RETURN jsonb_build_object(
    'success', true, 'payment_required', false,
    'net_diff', v_net_diff, 'refund_amount', v_refund,
    'new_total', v_new_total, 'new_discount', v_new_discount,
    'new_delivery_fee', CASE WHEN v_pick_side_changed OR v_ret_side_changed THEN v_new_delivery_fee ELSE COALESCE(v_b.delivery_fee, 0) END,
    'location_changed', (v_pick_side_changed OR v_ret_side_changed),
    'loyalty_discount', v_loy_disc, 'loyalty_percent', v_loy_pct, 'loyalty_level', v_loy_level,
    'breakdown', jsonb_build_object(
      'dates_diff', v_dates_diff, 'moto_diff', v_moto_diff,
      'pickup_fee_diff', v_pickup_fee_diff, 'return_fee_diff', v_return_fee_diff,
      'pickup_fee_from', v_old_pfee, 'pickup_fee_to', v_new_pfee,
      'return_fee_from', v_old_rfee, 'return_fee_to', v_new_rfee,
      'fee_split_exact', (NOT v_split_est OR NOT (v_new_pd AND v_new_rd)),
      'gross_diff', v_gross_diff, 'discount_type', v_dtype, 'storno_pct', v_storno_pct,
      'late_pickup_from', v_old_late, 'late_pickup_to', v_late_store,
      'loyalty_discount', v_loy_disc, 'loyalty_percent', v_loy_pct
    )
  );
END;
$function$;

-- zrušení odvozu na náhradní rezervaci → vratka poplatku z původní rezervace (jednou, nejvýš co drží)
CREATE OR REPLACE FUNCTION public._sos_return_leg_removed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE o bookings; v_c numeric; v_ref numeric; v_url text; v_key text;
BEGIN
  IF NEW.sos_replacement IS NOT TRUE OR NEW.replacement_for_booking_id IS NULL OR NEW.status::text NOT IN ('reserved', 'active')
     OR NOT public._sub_side_delivery(OLD.return_method, OLD.return_address)
     OR public._sub_side_delivery(NEW.return_method, NEW.return_address) THEN
    RETURN NULL;
  END IF;
  v_c := public._sos_return_fee_credit(NEW.id);
  IF v_c <= 0 THEN RETURN NULL; END IF;
  SELECT * INTO o FROM bookings WHERE id = NEW.replacement_for_booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- jen část vedená v delivery_fee (jako u běžné rezervace), nejvýš cena původní rezervace
  v_ref := LEAST(v_c, GREATEST(COALESCE(o.delivery_fee, 0), 0), GREATEST(COALESCE(o.total_price, 0), 0));
  IF v_ref <= 0 THEN RETURN NULL; END IF;
  UPDATE bookings SET total_price = total_price - v_ref, delivery_fee = delivery_fee - v_ref,
         modification_history = COALESCE(modification_history, '[]'::jsonb) || jsonb_build_object('at', now(),
           'type', 'sos_return_fee_refunded', 'source', 'sos', 'amount', v_ref, 'replacement_booking_id', NEW.id)
   WHERE id = o.id;
  UPDATE bookings SET modification_history = COALESCE(modification_history, '[]'::jsonb) || jsonb_build_object('at', now(),
           'type', 'sos_return_fee_refunded', 'source', 'sos', 'amount', v_ref, 'original_booking_id', o.id)
   WHERE id = NEW.id;
  BEGIN
    SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
    SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
    IF COALESCE(v_url, '') <> '' AND COALESCE(v_key, '') <> '' THEN
      PERFORM net.http_post(url := v_url || '/functions/v1/process-refund',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
        body := jsonb_build_object('booking_id', o.id, 'amount', v_ref, 'reason', 'edit', 'source', 'edit'));
    ELSE
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('_sos_return_leg_removed', 'refund_dispatch_skipped_no_settings', 'error',
              'app_settings supabase_url/service_role_key missing', jsonb_build_object('booking_id', o.id, 'amount', v_ref));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('_sos_return_leg_removed', 'refund_dispatch_failed', 'error', SQLERRM, jsonb_build_object('booking_id', o.id, 'amount', v_ref));
  END;
  BEGIN
    INSERT INTO admin_messages (user_id, title, message, type)
    VALUES (NEW.user_id, 'Odvoz motorky zrušen', 'Zrušili jste odvoz náhradní motorky z adresy — motorku vrátíte na pobočce. Poplatek za odvoz '
      || round(v_ref)::text || ' Kč zaplacený u původní rezervace vám vracíme; dobropis najdete v Profilu → Faktury a vyúčtování.', 'info');
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION public._sos_return_leg_removed() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sos_return_leg_removed ON public.bookings;
CREATE TRIGGER trg_sos_return_leg_removed AFTER UPDATE OF return_method, return_address ON public.bookings
  FOR EACH ROW WHEN (NEW.sos_replacement IS TRUE) EXECUTE FUNCTION public._sos_return_leg_removed();

CREATE OR REPLACE FUNCTION public.sos_swap_bookings(p_incident_id uuid, p_replacement_moto_id uuid, p_replacement_model text DEFAULT NULL::text, p_delivery_fee numeric DEFAULT 0, p_daily_price numeric DEFAULT 0, p_is_free boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_incident record;
  v_booking record;
  v_original_end date;
  v_new_booking_id uuid;
  v_remaining_days int;
  v_total_price numeric;
  v_today date := CURRENT_DATE;
  v_already_ended boolean := false;
  v_debug text := '';
  v_payment payment_status;
  v_status booking_status := 'active';
  v_uid uuid := auth.uid();                              -- 2026-10-11
  v_staff boolean := public._rpc_caller_is_staff();      -- 2026-10-11
  v_bk bookings; v_rd boolean := false; v_fee_kept numeric := 0; v_moved boolean := false;   -- ODVOZ (2026-12-17)
BEGIN
  SELECT * INTO v_incident FROM sos_incidents WHERE id = p_incident_id;
  -- 2026-10-11: zákazník jen vlastní otevřený incident (anon nikdy)
  IF NOT v_staff THEN
    IF v_uid IS NULL OR v_incident.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_incident.status IN ('resolved'::sos_status, 'closed'::sos_status) THEN
      RAISE EXCEPTION 'Incident je uzavřen — náhradní motorku vyřídí operátor MotoGo24.';
    END IF;
    -- cenu u zákazníka určuje server: náhrada z appky je vždy zdarma
    p_is_free := true; p_daily_price := 0; p_delivery_fee := 0;
  END IF;
  IF v_incident IS NULL THEN
    RETURN jsonb_build_object('error', 'Incident not found', 'step', 'find_incident');
  END IF;

  -- 1. Active paid booking for today
  SELECT * INTO v_booking FROM bookings
    WHERE user_id = v_incident.user_id
      AND status IN ('active'::booking_status, 'pending'::booking_status, 'reserved'::booking_status)
      AND payment_status = 'paid'::payment_status
      AND start_date::date <= v_today
      AND end_date::date >= v_today
    ORDER BY start_date DESC LIMIT 1;
  IF v_booking IS NOT NULL THEN v_debug := 'found_via_active_paid'; END IF;

  -- 2. Any non-cancelled/completed booking
  IF v_booking IS NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE user_id = v_incident.user_id
        AND status NOT IN ('cancelled'::booking_status, 'completed'::booking_status)
        AND start_date::date <= v_today
        AND end_date::date >= v_today
      ORDER BY start_date DESC LIMIT 1;
    IF v_booking IS NOT NULL THEN v_debug := 'found_via_any_active'; END IF;
  END IF;

  -- 3. By incident booking_id
  IF v_booking IS NULL AND v_incident.booking_id IS NOT NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE id = v_incident.booking_id
        AND status NOT IN ('cancelled'::booking_status, 'completed'::booking_status);
    IF v_booking IS NOT NULL THEN v_debug := 'found_via_incident_booking_id'; END IF;
  END IF;

  -- 4. Already ended by SOS
  IF v_booking IS NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE user_id = v_incident.user_id
        AND ended_by_sos = true
        AND status = 'completed'::booking_status
        AND end_date::date >= v_today - 1
      ORDER BY end_date DESC, created_at DESC LIMIT 1;
    IF v_booking IS NOT NULL THEN
      v_already_ended := true;
      v_debug := 'found_via_ended_by_sos';
    END IF;
  END IF;

  -- 5. By incident booking_id (any non-cancelled)
  IF v_booking IS NULL AND v_incident.booking_id IS NOT NULL THEN
    SELECT * INTO v_booking FROM bookings
      WHERE id = v_incident.booking_id AND status != 'cancelled'::booking_status;
    IF v_booking IS NOT NULL THEN
      IF v_booking.status = 'completed'::booking_status AND v_booking.ended_by_sos = true THEN
        v_already_ended := true;
      END IF;
      v_debug := 'found_via_incident_booking_id_any';
    END IF;
  END IF;

  IF v_booking IS NULL THEN
    RETURN jsonb_build_object(
      'error', 'No booking found for user',
      'step', 'find_booking',
      'user_id', v_incident.user_id,
      'incident_booking_id', v_incident.booking_id
    );
  END IF;

  -- 2026-10-11: sos_incidents.booking_id zákazník zapisuje sám (RLS) — cizí
  -- rezervace přes kroky 3/5 se nesmí ukončit
  IF NOT v_staff AND v_booking.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  -- 2026-10-11: opakované volání appky (dvojklik / retry) najde krokem 1 už
  -- náhradní rezervaci TOHOTO incidentu → vrátit ji, nezakládat řetěz náhrad
  -- b8: totéž pro obsluhu — náhradní rezervace TOHOTO incidentu se vrátí (nový incident má jiné id → založí se)
  IF v_booking.sos_replacement IS TRUE AND v_booking.sos_incident_id = p_incident_id THEN
    RETURN jsonb_build_object(
      'success', true,
      'original_booking_id', v_booking.replacement_for_booking_id,
      'replacement_booking_id', v_booking.id,
      'remaining_days', 1,
      'total_price', 0,
      'already_existed', true,
      'debug', 'double_swap_protection'
    );
  END IF;

  -- Double-swap protection
  IF EXISTS (
    SELECT 1 FROM bookings
    WHERE replacement_for_booking_id = v_booking.id
      AND sos_replacement = true
      AND status != 'cancelled'::booking_status
  ) THEN
    SELECT id INTO v_new_booking_id FROM bookings
      WHERE replacement_for_booking_id = v_booking.id
        AND sos_replacement = true
        AND status != 'cancelled'::booking_status
      LIMIT 1;
    RETURN jsonb_build_object(
      'success', true,
      'original_booking_id', v_booking.id,
      'replacement_booking_id', v_new_booking_id,
      'remaining_days', 1,
      'total_price', 0,
      'already_existed', true,
      'debug', 'double_swap_protection'
    );
  END IF;

  -- Calculate dates
  v_original_end := COALESCE(v_booking.original_end_date, v_booking.end_date)::date;
  IF v_original_end < v_today THEN
    v_original_end := v_today;
  END IF;
  v_remaining_days := GREATEST(1, (v_original_end - v_today) + 1);

  -- 2026-10-11: zákazník jen volnou motorku (SOS náhrada je vyjmutá z
  -- check_booking_overlap — bez této kontroly by vzal i motorku jiného zákazníka)
  IF NOT v_staff AND (
       p_replacement_moto_id IS NULL
       OR p_replacement_moto_id = v_booking.moto_id
       OR NOT EXISTS (SELECT 1 FROM motorcycles m
                       WHERE m.id = p_replacement_moto_id
                         AND m.status IN ('active'::moto_status, 'maintenance'::moto_status))
       OR NOT public.check_moto_availability(p_replacement_moto_id, v_today::timestamptz,
                                             v_original_end::timestamptz, v_booking.id)
       OR EXISTS (SELECT 1 FROM public.get_moto_booked_dates(p_replacement_moto_id) d
                   WHERE d.start_date <= v_original_end AND d.end_date >= v_today)) THEN
    RAISE EXCEPTION 'Vybraná motorka není do konce pronájmu volná — vyberte prosím jinou.';
  END IF;

  -- PŘEDPLATNÉ: náhrada výpůjčky z předplatného je vždy zdarma a patří do téže jízdy (zápisy s příznakem)
  IF v_booking.subscription_id IS NOT NULL THEN
    p_is_free := true; p_daily_price := 0; p_delivery_fee := 0;
    PERFORM public._sub_rpc(true);
  END IF;
  v_total_price := CASE WHEN p_is_free THEN 0 ELSE (p_daily_price * v_remaining_days + p_delivery_fee) END;

  -- Payment status as proper ENUM
  v_payment := CASE WHEN p_is_free THEN 'paid'::payment_status ELSE 'unpaid'::payment_status END;

  -- ODVOZ (2026-12-17): sjednaný odvoz (způsob, adresa, souřadnice, čas) přechází na náhradní motorku. Poplatek za
  -- odvoz zůstává zaplacený na PŮVODNÍ rezervaci (náhradní rezervace nemá konečnou fakturu) — neúčtuje se podruhé.
  BEGIN
    SELECT * INTO v_bk FROM bookings WHERE id = v_booking.id;
    v_rd := public._sub_side_delivery(v_bk.return_method, v_bk.return_address);
    IF v_rd THEN
      v_fee_kept := LEAST(public._sub_return_share(v_bk), GREATEST(COALESCE(v_bk.delivery_fee, 0), 0))
        + LEAST(COALESCE((SELECT sum(COALESCE(unit_price, 0) * GREATEST(COALESCE(quantity, 1), 1)) FROM booking_extras
                           WHERE booking_id = v_bk.id AND public._sub_extra_delivery_side(name) = 'return'), 0),
                GREATEST(COALESCE(v_bk.extras_price, 0), 0));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_rd := COALESCE(v_rd, false); v_fee_kept := 0;
  END;

  -- Step 1: End original booking
  IF NOT v_already_ended THEN
    BEGIN
      UPDATE bookings SET
        original_end_date = CASE WHEN original_end_date IS NULL THEN end_date ELSE original_end_date END,
        end_date = v_today,
        status = 'completed'::booking_status,
        ended_by_sos = true,
        sos_incident_id = p_incident_id
      WHERE id = v_booking.id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'sos_swap: original booking update failed: %', SQLERRM;
      BEGIN
        UPDATE bookings SET
          status = 'completed'::booking_status,
          ended_by_sos = true
        WHERE id = v_booking.id;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'sos_swap: even minimal update failed: %', SQLERRM;
      END;
    END;
  END IF;

  -- Step 2: Create replacement booking
  BEGIN
    INSERT INTO bookings (
      user_id, moto_id, start_date, end_date, pickup_time,
      status, payment_status, total_price, delivery_fee,
      sos_replacement, replacement_for_booking_id, sos_incident_id,
      notes, booking_source, picked_up_at,
      return_method, return_address, return_lat, return_lng, return_time, modification_history   -- ODVOZ
    ) VALUES (
      v_incident.user_id,
      p_replacement_moto_id,
      v_today,
      v_original_end,
      '09:00',
      v_status,
      v_payment,
      v_total_price,
      CASE WHEN p_is_free THEN 0 ELSE p_delivery_fee END,
      true,
      v_booking.id,
      p_incident_id,
      '[SOS] Náhradní motorka. Incident: ' || p_incident_id::text,
      'app',
      NOW(),
      CASE WHEN v_rd THEN COALESCE(v_bk.return_method, 'delivery') ELSE 'store' END,       -- ODVOZ: bez odvozu výchozí hodnoty
      CASE WHEN v_rd THEN v_bk.return_address END, CASE WHEN v_rd THEN v_bk.return_lat END,
      CASE WHEN v_rd THEN v_bk.return_lng END, CASE WHEN v_rd THEN v_bk.return_time END,
      CASE WHEN v_rd THEN jsonb_build_array(jsonb_build_object('at', now(), 'type', 'sos_return_leg_carried', 'source', 'sos',
             'from_booking', v_booking.id, 'incident_id', p_incident_id, 'return_delivery_moved', true,
             'return_fee_moved', 0, 'return_fee_paid_on_original', v_fee_kept))
           ELSE '[]'::jsonb END
    )
    RETURNING id INTO v_new_booking_id;
    IF v_booking.subscription_id IS NOT NULL THEN   -- PŘEDPLATNÉ
      UPDATE bookings SET subscription_id = v_booking.subscription_id, payment_method = 'subscription',
             subscription_list_price = public._moto_dayprice_sum(p_replacement_moto_id, v_today, v_original_end),
             delivery_km_rate = v_booking.delivery_km_rate, delivery_base_fee = v_booking.delivery_base_fee,
             delivery_origin_branch_id = v_booking.delivery_origin_branch_id
       WHERE id = v_new_booking_id;
      PERFORM public._sub_rpc(false);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public._sub_rpc(false);   -- PŘEDPLATNÉ: příznak zápisu nesmí přežít chybu vložení (R1-24)
    RETURN jsonb_build_object(
      'error', 'Replacement booking INSERT failed: ' || SQLERRM,
      'step', 'insert_replacement',
      'original_booking_id', v_booking.id,
      'replacement_moto_id', p_replacement_moto_id,
      'dates', v_today::text || ' → ' || v_original_end::text,
      'debug', v_debug,
      'partial', true
    );
  END;

  -- ODVOZ: původní (ukončená) rezervace už žádný čekající odvoz nenese — až po úspěšném založení náhradní, aby se
  -- odvoz neztratil. Cena ani poplatek původní rezervace se nemění. Chyba = odvoz zůstane na obou (zapíše se do logu).
  IF v_rd THEN
    BEGIN
      IF v_booking.subscription_id IS NOT NULL THEN PERFORM public._sub_rpc(true); END IF;
      UPDATE bookings SET return_method = 'store', return_address = NULL, return_lat = NULL, return_lng = NULL,
        modification_history = (CASE WHEN jsonb_typeof(modification_history) = 'array' THEN modification_history ELSE '[]'::jsonb END)
          || jsonb_build_object('at', now(), 'type', 'sos_return_leg_moved', 'source', 'sos', 'incident_id', p_incident_id,
               'to_booking', v_new_booking_id, 'new_moto_id', p_replacement_moto_id, 'return_delivery_moved', true,
               'return_fee_moved', 0, 'return_fee_kept', v_fee_kept, 'from_return_method', v_bk.return_method,
               'from_return_address', v_bk.return_address)
      WHERE id = v_booking.id;
      IF v_booking.subscription_id IS NOT NULL THEN PERFORM public._sub_rpc(false); END IF;
      v_moved := true;
    EXCEPTION WHEN OTHERS THEN
      PERFORM public._sub_rpc(false);
      BEGIN
        INSERT INTO debug_log(source, action, status, error_message, request_data)
        VALUES ('sos_swap_bookings', 'return_leg_clear_failed', 'error', SQLERRM,
                jsonb_build_object('original_booking_id', v_booking.id, 'replacement_booking_id', v_new_booking_id));
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END;
    BEGIN   -- zpráva zákazníkovi do aplikace: odvoz platí dál, nic se nedoplácí
      INSERT INTO admin_messages (user_id, title, message, type)
      VALUES (v_incident.user_id, 'Odvoz motorky platí dál',
        'Sjednaný odvoz motorky z adresy ' || COALESCE(v_bk.return_address, '') || ' platí i pro náhradní motorku'
        || COALESCE(' ' || NULLIF(btrim(p_replacement_model), ''), '') || '. Poplatek za odvoz už máte zaplacený, nic se nedoplácí.', 'info');
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;

  -- Step 3: Update incident
  UPDATE sos_incidents SET
    original_booking_id = v_booking.id,
    replacement_booking_id = v_new_booking_id,
    original_moto_id = v_booking.moto_id,
    replacement_moto_id = p_replacement_moto_id
  WHERE id = p_incident_id;

  -- Step 4: Original moto to maintenance
  UPDATE motorcycles SET status = 'maintenance'::moto_status
  WHERE id = v_booking.moto_id;

  RETURN jsonb_build_object(
    'success', true,
    'original_booking_id', v_booking.id,
    'replacement_booking_id', v_new_booking_id,
    'remaining_days', v_remaining_days,
    'total_price', v_total_price,
    'original_end_date', v_original_end,
    'debug', v_debug
  ) || CASE WHEN v_rd THEN jsonb_build_object('return_delivery_moved', true, 'return_leg_cleared', v_moved) ELSE '{}'::jsonb END;   -- ODVOZ
END;
$function$;
