-- VÝMĚNA MOTORKY (běžná rezervace) — zákazník nezapíše výměnu s doplatkem bez platby + doklad na celou strženou částku
-- (zadání majitele 2026-12-17, „Dokonči to“).
-- 1) split_booking_moto_swap: volající, který není obsluha ani server (service_role), dostane u OSTRÉHO běhu s doplatkem
--    nad 1 Kč {success:false, error:'payment_required', net, threshold} a nic se nezmění. Hranice 1 Kč = pravidlo D1
--    (doplatek do 1 Kč se neúčtuje). Suchý běh, výměna bez doplatku, vratka (p_settle_refund), obsluha i zápis po platbě
--    (edge pod service_role s p_payment_ref / p_paid) beze změny. Doplatek do 1 Kč zapsaný přímo zákazníkem se
--    odpustí stejně jako při zápisu serverem (cena se nezvýší o nezaplacené haléře).
-- 2) Rozdělení: záznam 'moto_swap_shorten' nově nese i dorovnání platby kartou (card_rounding) a skutečně strženou
--    částku (price_diff = net + dorovnání) — dosud je nesl jen záznam výměny celé rezervace.
-- 3) trg_send_booking_modified_email: doklad o platbě k výměně se vystaví na skutečně strženou částku (price_diff),
--    ne jen na net — dorovnání na minimální platbu kartou (15 Kč) tak má doklad; odpuštěný doplatek do 1 Kč doklad nemá.
-- Těla vycházejí ze stavu po 20261215b7d. Idempotentní.

CREATE OR REPLACE FUNCTION public.split_booking_moto_swap(p_booking_id uuid, p_new_moto_id uuid, p_swap_date date, p_swap_time text DEFAULT NULL::text, p_dry_run boolean DEFAULT false, p_settle_refund boolean DEFAULT false, p_card_rounding numeric DEFAULT 0, p_paid numeric DEFAULT NULL::numeric, p_payment_ref text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid      uuid := auth.uid();
  -- service_role (webhook/backend) smí commit — auth.uid() je NULL, ale JWT
  -- role klíče je 'service_role'; klientské anon/authenticated to mít nemohou.
  v_admin    boolean := is_admin() OR COALESCE((NULLIF(current_setting('request.jwt.claims', true), ''))::jsonb->>'role','') = 'service_role';
  b          bookings;
  v_conflict int;
  v_a_removed numeric;
  v_b_total   numeric;
  v_net       numeric;
  v_new_id    uuid;
  v_full_swap boolean;      -- výměna od PRVNÍHO dne rezervace
  v_replace   boolean;      -- plná výměna u 'reserved' → in-place změna moto_id
  v_a_end     date;         -- nový konec původní rezervace A (split větev)
  -- Strop vratky dle skutečně zaplacené ceny (rev.4 2026-07-31b).
  v_a_full       numeric;   -- ceníková hodnota CELÉHO termínu staré motorky
  v_paid_rental  numeric;   -- skutečně zaplacený pronájem (bez dopravy/výbavy)
  v_removed_paid numeric;   -- poměrná zaplacená část za odebrané dny
  v_a_credit     numeric;   -- finální dobropisovaná hodnota odebraných dní
  -- Late-pickup sleva 50 % na 1. den (rev.8 2026-09-04).
  v_swap_time  time;        -- p_swap_time::time (NULL = beze změny času)
  v_old_late   numeric;     -- REÁLNĚ uložená sleva rezervace (ne přepočet)
  v_a_late_new numeric := 0;-- sleva zkrácené A (split; replace/kolaps ⇒ 0)
  v_b_late     numeric := 0;-- sleva nové rezervace B / replacnuté rezervace
  v_a_loss     numeric;     -- netto hodnota odebraná z A (vč. změny late)
  -- Věrnostní sleva (JEN booking_source='app', aktuální rank zákazníka).
  v_loy_level int := 0;
  v_loy_pct   int := 0;
  v_b_disc    numeric := 0;   -- sleva na cenu B
  v_a_disc    numeric := 0;   -- sleva na odebrané dny A (net vypořádání)
  -- Vratka po commitu (rev.7 2026-08-22).
  v_refund    numeric := 0;
  v_manual    boolean := false;
  v_url text; v_key text; v_email text; v_name text; v_moto text;
  -- rev.12 (D1/D6 2026-10-16): dorovnání na minimální platbu kartou (+) /
  -- odpuštěný doplatek do 1 Kč (−) a značka zaplacené výměny. Jen server/Velín.
  v_round   numeric := 0;
  v_r       numeric;
  v_pref    text := CASE WHEN p_dry_run THEN NULL ELSE NULLIF(btrim(COALESCE(p_payment_ref, '')), '') END;
  v_done    jsonb;
  -- ODVOZ (2026-12-17): sjednaný odvoz na konci výpůjčky přechází při rozdělení z A na B
  v_rd      boolean := false;   -- rezervace má sjednaný odvoz (způsob 'delivery' nebo adresa)
  v_rs      numeric := 0;       -- podíl delivery_fee za odvoz
  v_rx      numeric := 0;       -- řádky „Vrácení motorky…“ v booking_extras (web)
BEGIN
  -- rev.12 (D6 2026-10-16): COMMIT zamkne řádek rezervace HNED na začátku.
  -- Webhook (payment_intent.succeeded) a appka (complete_extension) zapisují
  -- tutéž zaplacenou výměnu současně: bez zámku obě volání přečetla starý řádek,
  -- obě prošla kontrolou payment_ref i invalid_new_moto a druhé pak přičetlo
  -- doplatek + dorovnání k ceně PODRUHÉ (ověřeno na lokální PG: 3000 → 3030
  -- místo 3015). Se zámkem druhé volání počká, přečte zapsaný řádek a vrátí
  -- already_applied. Dry-run (nacenění) nic nezapisuje → bez zámku.
  IF p_dry_run THEN
    SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  ELSE
    SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  END IF;
  IF b.id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF NOT v_admin AND (v_uid IS NULL OR b.user_id IS DISTINCT FROM v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF public._sd_prefill_lock(p_booking_id, NULL, p_new_moto_id, NULL, NULL, NULL) IS NOT NULL THEN   -- PŘEDPLATNÉ (P11b 6.3): předvyplněno = převzato
    RETURN jsonb_build_object('success', false, 'error', public._sd_prefill_lock(p_booking_id, NULL, p_new_moto_id, NULL, NULL, NULL));
  END IF;
  -- PŘEDPLATNÉ: výpůjčka z předplatného → subscription_swap_moto (0 Kč, jen rozdíl placených dnů navíc)
  IF b.subscription_id IS NOT NULL THEN
    RETURN public.subscription_swap_moto(p_booking_id, p_new_moto_id, p_swap_date, p_swap_time, p_dry_run, p_paid, p_payment_ref);
  END IF;
  -- rev.12 (D6 2026-10-16): značka zaplacené výměny (payment_ref = PaymentIntent /
  -- odpuštění) zapisuje jen server/Velín. Opakovaný COMMIT téže platby (webhook ↔
  -- complete_extension ↔ process-payment, Stripe retry) se NEprovede podruhé —
  -- ani když rezervace mezitím jezdí na jiné motorce (bezplatná výměna, Velín).
  IF NOT v_admin THEN v_pref := NULL; END IF;
  IF v_pref IS NOT NULL THEN
    SELECT e INTO v_done FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(b.modification_history) = 'array' THEN b.modification_history ELSE '[]'::jsonb END) e
     WHERE e->>'payment_ref' = v_pref LIMIT 1;
    IF v_done IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'already_applied', true,
        'mode', CASE WHEN v_done->>'type' = 'moto_swap_shorten' THEN 'split' ELSE 'replace' END,
        'new_booking_id', CASE WHEN v_done->>'type' = 'moto_swap_shorten'
          THEN (SELECT s.id FROM bookings s WHERE s.continues_booking_id = p_booking_id
                 ORDER BY s.created_at DESC LIMIT 1)
          ELSE p_booking_id END,
        'card_rounding', COALESCE((v_done->>'card_rounding')::numeric, 0));
    END IF;
  END IF;
  IF b.status NOT IN ('reserved', 'active') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  IF b.payment_status NOT IN ('paid', 'partial_refund', 'refund_pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_paid');
  END IF;
  IF p_new_moto_id IS NULL OR p_new_moto_id = b.moto_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_new_moto');
  END IF;
  -- rev.10 2026-09-21 (20260921h): rezervace s vozíkem nesmí přejet na motorku ze
  -- SAMOOBSLUŽNÉ pobočky — u REPLACE i u SPLITu. rev.9 blokovala jen REPLACE
  -- (datově u SPLITu vozík zůstává na rezervaci A), jenže FYZICKY s vozíkem
  -- zákazník dojede na samoobslužnou pobočku, kde ho nemá kdo převzít (pevná
  -- sestava 7 kójí + šatna, výdej 24/7 kódem). Mezi ranými validacemi → vrací se
  -- i v p_dry_run, tedy PŘED platbou (web i appka mají kód namapovaný).
  -- rev.11 2026-09-22 (20260922a): `NOT v_admin` — stejná politika jako trigger
  -- trg_check_trailer_overlap (is_admin / service_role vyjmuti). Každý ZÁKAZNICKÝ
  -- dry-run (web, appka, process-payment pod JWT volajícího) dál blokuje PŘED
  -- platbou; jen COMMIT po zaplacení (webhook-receiver pod service_role) v závodu
  -- „motorka přesunuta na samoobsluhu mezi dry-runem a webhookem" projde, aby
  -- zákazník nezůstal se strženými penězi a neprovedenou výměnou. Vozík u takové
  -- rezervace řeší obsluha (Velín u úpravy rezervace varuje).
  IF NOT v_admin AND b.trailer_moto_id IS NOT NULL AND public.moto_is_self_service(p_new_moto_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'trailer_staffed_only');
  END IF;
  -- Povolený rozsah: KTERÝKOLI den rezervace včetně prvního a posledního.
  IF p_swap_date < b.start_date::date OR p_swap_date > b.end_date::date THEN
    RETURN jsonb_build_object('success', false, 'error', 'swap_date_out_of_range');
  END IF;
  v_full_swap := (p_swap_date = b.start_date::date);
  -- Plná výměna jen od dneška (retroaktivní kompletní náhrada nedává smysl).
  IF v_full_swap AND p_swap_date < CURRENT_DATE THEN
    RETURN jsonb_build_object('success', false, 'error', 'swap_date_out_of_range');
  END IF;
  v_replace := v_full_swap AND b.status = 'reserved';
  -- Plná výměna u aktivní (převzato dnes): A si nechá den jako den předání,
  -- jinak standardně den před výměnou.
  v_a_end := CASE WHEN v_full_swap THEN p_swap_date ELSE p_swap_date - 1 END;
  IF EXISTS (SELECT 1 FROM bookings s WHERE s.continues_booking_id = p_booking_id AND s.status <> 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_split');
  END IF;

  -- ŘP kontrola VLASTNÍKA rezervace (OR-match license_groups, fallback
  -- [license_required]). Admin / service_role neblokujeme.
  IF NOT v_admin THEN
    DECLARE
      v_groups   text[];
      v_user_lic text[];
    BEGIN
      SELECT COALESCE(NULLIF(m.license_groups, '{}'::text[]),
                      ARRAY[COALESCE(m.license_required::text, 'A')])
        INTO v_groups FROM motorcycles m WHERE m.id = p_new_moto_id;
      IF v_groups IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_new_moto');
      END IF;
      IF NOT ('N' = ANY(v_groups)) THEN
        SELECT license_group INTO v_user_lic FROM profiles WHERE id = b.user_id;
        IF v_user_lic IS NULL OR NOT EXISTS (
          SELECT 1 FROM unnest(v_groups) g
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
  END IF;

  -- Dostupnost NOVÉ motorky pro [swap_date .. end], MIMO tuto rezervaci.
  SELECT count(*) INTO v_conflict FROM (
    SELECT 1 FROM bookings ob
    WHERE ob.moto_id = p_new_moto_id AND ob.id <> p_booking_id
      AND ob.status IN ('pending','reserved','active')
      AND daterange(ob.start_date::date, ob.end_date::date, '[]')
          && daterange(p_swap_date, b.end_date::date, '[]')
    UNION ALL
    SELECT 1 FROM maintenance_log m
    WHERE m.moto_id = p_new_moto_id AND m.service_date IS NOT NULL AND m.completed_date IS NULL
      AND COALESCE(m.status,'') NOT IN ('completed','cancelled')
      AND daterange(m.service_date::date, COALESCE(m.scheduled_date, m.service_date)::date, '[]')
          && daterange(p_swap_date, b.end_date::date, '[]')
  ) x;
  IF v_conflict > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'new_moto_unavailable');
  END IF;

  -- Ceníkové hodnoty: odebrané dny staré motorky a nová motorka za [swap..end].
  v_a_removed := _moto_dayprice_sum(b.moto_id, p_swap_date, b.end_date::date);
  v_b_total   := _moto_dayprice_sum(p_new_moto_id, p_swap_date, b.end_date::date);

  -- ── Late-pickup (rev.8): stará hodnota = ULOŽENÁ; nové hodnoty = přepočet ──
  v_swap_time := NULLIF(btrim(COALESCE(p_swap_time, '')), '')::time;
  v_old_late  := COALESCE(b.late_pickup_discount_amount, 0);
  -- Sleva nové rezervace B (u replace: replacnuté rezervace) — čas vyzvednutí
  -- B je p_swap_time, jinak původní čas rezervace.
  v_b_late := public._late_pickup_discount(
    p_new_moto_id, p_swap_date::timestamptz, b.end_date,
    COALESCE(v_swap_time, b.pickup_time));
  -- Sleva zkrácené A po splitu (kolaps pod 2 dny ⇒ helper vrací 0);
  -- u replace stará motorka mizí celá ⇒ 0.
  IF NOT v_replace THEN
    v_a_late_new := public._late_pickup_discount(
      b.moto_id, b.start_date, v_a_end::timestamptz, b.pickup_time);
  END IF;
  -- Netto hodnota odebraná z A = (stará netto A) − (nová netto A)
  --   = (v_a_full − uložená late) − ((v_a_full − v_a_removed) − v_a_late_new)
  --   = v_a_removed − v_old_late + v_a_late_new.
  -- Pokrývá replace (v_a_late_new=0, removed=celá A), split uprostřed
  -- (v_a_late_new ≈ v_old_late → loss = removed) i kolaps A pod 2 dny
  -- (v_a_late_new=0 → vratka snížená o ztracenou slevu).
  v_a_loss := GREATEST(v_a_removed - v_old_late + v_a_late_new, 0);

  -- Věrnostní sleva JEN pro app rezervace (aktuální rank zákazníka). Level = %:
  --   level = min(20, ceil((počet dokončených app rezervací + 1)/2)); % = discount_percent.
  -- Základ pro % je cena PO late slevě (parita se vznikem rezervace i core).
  IF b.booking_source = 'app' THEN
    v_loy_level := LEAST(20, CEIL((_loyalty_qualifying_count(b.user_id) + 1) / 2.0))::int;
    SELECT COALESCE(discount_percent, 0) INTO v_loy_pct FROM loyalty_levels WHERE level = v_loy_level;
    v_loy_pct := COALESCE(v_loy_pct, 0);
    v_b_disc := round((v_b_total - v_b_late) * v_loy_pct / 100.0);
    v_a_disc := round(v_a_loss * v_loy_pct / 100.0);
  END IF;

  -- STROP VRATKY: odebraná netto hodnota se dobropisuje max. do výše poměrné
  -- části SKUTEČNĚ zaplacené ceny pronájmu (promo/voucher/slevy → zákazník
  -- nesmí dostat zpět víc, než reálně zaplatil). Poměr netto-k-netto:
  -- zaplacený pronájem už uloženou late slevu obsahuje.
  v_a_full := _moto_dayprice_sum(b.moto_id, b.start_date::date, b.end_date::date);
  v_paid_rental := GREATEST(COALESCE(b.total_price, 0) - COALESCE(b.delivery_fee, 0) - COALESCE(b.extras_price, 0), 0);
  v_removed_paid := CASE WHEN (v_a_full - v_old_late) > 0
    THEN LEAST(round(v_paid_rental * v_a_loss / (v_a_full - v_old_late)), v_paid_rental)
    ELSE 0 END;
  v_a_credit := LEAST(v_a_loss - v_a_disc, v_removed_paid);

  -- Net = (cena B po late + věrnostní slevě) − dobropisovaná hodnota odebrané A.
  v_net := (v_b_total - v_b_late - v_b_disc) - v_a_credit;
  -- Vratka (net<0) k vypořádání po commitu; hint pro UI: bez Stripe platby
  -- půjde o manuální vratku převodem na účet (autoritativně řeší process-refund).
  v_refund := CASE WHEN p_settle_refund AND v_net < -0.5 THEN -v_net ELSE 0 END;
  v_manual := (b.stripe_payment_intent_id IS NULL AND b.stripe_session_id IS NULL);

  -- rev.12 (D1 2026-10-16): server (webhook-receiver / process-payment pod
  -- service_role) nebo Velín předá SKUTEČNĚ zaplacenou částku p_paid (Kč) →
  -- dorovnání r = zaplaceno − net (net přepočtený TEĎ, ne z dry-runu v době
  -- platby). Platí jen v mezích: |r| < 1 (platba v celých Kč), 15 Kč za doplatek
  -- 1–15 Kč (r 0…14), 0 Kč za doplatek do 1 Kč (r −1…0). Jinak se cena mezi
  -- naceněním a zápisem změnila → dorovnání se neuplatní a obsluha dostane záznam
  -- swap_paid_mismatch (zaplaceno ≠ cena). Bez p_paid (starší volání) platí
  -- p_card_rounding v mezích −1 … +14 Kč. Zákaznický JWT nic z toho neuplatní.
  IF v_admin AND NOT p_dry_run THEN
    IF p_paid IS NOT NULL THEN
      v_r := round(p_paid - v_net, 2);
      IF v_r <> 0 THEN
        IF abs(v_r) < 1 OR (p_paid = 15 AND v_r BETWEEN 0 AND 14) OR (p_paid = 0 AND v_r BETWEEN -1 AND 0) THEN
          v_round := v_r;
        ELSE
          BEGIN
            INSERT INTO debug_log(source, action, status, error_message, request_data)
            VALUES ('split_booking_moto_swap', 'swap_paid_mismatch', 'error',
                    'Zaplacená částka výměny neodpovídá aktuální ceně — zkontrolujte doplatek/vratku',
                    jsonb_build_object('booking_id', p_booking_id, 'net', v_net, 'paid', p_paid, 'payment_ref', v_pref));
          EXCEPTION WHEN OTHERS THEN NULL;
          END;
        END IF;
      END IF;
    ELSIF COALESCE(p_card_rounding, 0) <> 0 THEN
      IF p_card_rounding BETWEEN -1 AND 14 AND v_net + p_card_rounding >= 0 THEN
        v_round := p_card_rounding;
      ELSE
        BEGIN
          INSERT INTO debug_log(source, action, status, request_data)
          VALUES ('split_booking_moto_swap', 'swap_rounding_ignored', 'warning',
                  jsonb_build_object('booking_id', p_booking_id, 'net', v_net, 'card_rounding', p_card_rounding));
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;
    END IF;
  END IF;

  -- ODVOZ (2026-12-17, rozhodnutí majitele): při ROZDĚLENÍ končí část A den před výměnou a vrací se na pobočce,
  -- sjednaný odvoz (způsob, adresa, souřadnice, poplatek) nese část B = konec celé výpůjčky. Poplatek se jen přesune
  -- (součet cen A + B se nemění). Výměna celé nevyzvednuté rezervace (replace) se nedělí → beze změny.
  IF NOT v_replace THEN
    v_rd := public._sub_side_delivery(b.return_method, b.return_address);
    IF v_rd THEN
      v_rs := LEAST(public._sub_return_share(b), GREATEST(COALESCE(b.delivery_fee, 0), 0));
      SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) INTO v_rx FROM booking_extras
       WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) = 'return';
      v_rx := LEAST(v_rx, GREATEST(COALESCE(b.extras_price, 0), 0));
    END IF;
  END IF;

  -- b8 PLATBA: zákazník (ani anonym) nezapíše výměnu s doplatkem bez platby — doplatek se platí přes platbu, která
  -- výměnu zapíše sama pod service_role. Do 1 Kč se doplatek neúčtuje (D1) → projde jako dosud. Nic se nezměnilo.
  IF NOT v_admin AND NOT p_dry_run AND v_net > 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'payment_required', 'net', v_net, 'threshold', 1,
      'params', jsonb_build_object('net', v_net, 'threshold', 1));
  END IF;
  -- b8: doplatek do 1 Kč zapsaný přímo zákazníkem se odpouští stejně jako při zápisu serverem (D1: zaplaceno 0 →
  -- dorovnání −net) — cena se nezvýší o nezaplacené haléře a nevznikne na ně doklad
  IF NOT v_admin AND NOT p_dry_run AND v_net > 0 AND v_net <= 1 THEN v_round := -v_net; END IF;

  IF p_dry_run THEN
    RETURN jsonb_build_object(
      'success', true, 'dry_run', true,
      'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx,   -- ODVOZ
      'net', v_net,
      'mode', CASE WHEN v_replace THEN 'replace' ELSE 'split' END,
      'a_removed', v_a_credit, 'b_total', (v_b_total - v_b_late - v_b_disc),
      'loyalty_percent', v_loy_pct, 'loyalty_level', v_loy_level,
      'late_pickup_from', v_old_late,
      'late_pickup_to', CASE WHEN v_replace THEN v_b_late ELSE v_a_late_new END,
      'late_pickup_b', v_b_late,
      'refund_manual', v_manual,
      'a_new_end', CASE WHEN v_replace THEN NULL ELSE v_a_end END,
      'b_start', p_swap_date, 'b_end', b.end_date::date
    );
  END IF;

  -- COMMIT — REPLACE větev: výměna od prvního dne u 'reserved' (nic nepřevzato)
  -- = jen výměna motorky a ceny v TÉŽE rezervaci, žádný split. Mail o úpravě +
  -- rozdílový doklad + app zprávu odešle trg_booking_modified_email (moto_id/cena).
  IF v_replace THEN
    UPDATE bookings SET
      moto_id = p_new_moto_id,
      pickup_time = COALESCE(v_swap_time, pickup_time),
      total_price = GREATEST(total_price + v_net + v_round, 0),               -- rev.12
      card_rounding = COALESCE(card_rounding, 0) + v_round,                  -- rev.12
      late_pickup_discount_amount = v_b_late,
      modification_history = COALESCE(modification_history, '[]'::jsonb) || (jsonb_build_object(
        'at', now(), 'type', 'moto_swap_replace', 'from_moto_id', b.moto_id,
        'new_moto_id', p_new_moto_id, 'net', v_net, 'price_diff', v_net + v_round,
        'from_late_pickup', v_old_late, 'to_late_pickup', v_b_late, 'source', 'moto_swap')
        || CASE WHEN v_round <> 0 THEN jsonb_build_object('card_rounding', v_round) ELSE '{}'::jsonb END   -- rev.12
        || CASE WHEN v_pref IS NOT NULL THEN jsonb_build_object('payment_ref', v_pref) ELSE '{}'::jsonb END)
    WHERE id = p_booking_id;

    -- Vratka AŽ PO úspěšném commitu (rev.7) — process-refund si PI dohledá
    -- ze stripe_session_id; bez Stripe platby vystaví dobropis + 'refund_pending'.
    IF v_refund > 0 THEN
      BEGIN
        SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
        SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
        IF COALESCE(v_url,'') <> '' AND COALESCE(v_key,'') <> '' THEN
          PERFORM net.http_post(
            url := v_url || '/functions/v1/process-refund',
            headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
            body := jsonb_build_object('booking_id', p_booking_id, 'amount', v_refund, 'reason', 'moto_swap', 'source', 'edit')
          );
        ELSE
          INSERT INTO debug_log(source, action, status, error_message, request_data)
          VALUES ('split_booking_moto_swap','refund_dispatch_skipped_no_settings','error',
                  'app_settings supabase_url/service_role_key missing',
                  jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
        END IF;
      EXCEPTION WHEN OTHERS THEN
        INSERT INTO debug_log(source, action, status, error_message, request_data)
        VALUES ('split_booking_moto_swap','refund_dispatch_failed','error',SQLERRM,
                jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
      END;
    END IF;

    RETURN jsonb_build_object('success', true, 'new_booking_id', p_booking_id, 'net', v_net,
      'mode', 'replace', 'refund_amount', v_refund, 'refund_manual', v_manual,
      'card_rounding', v_round);
  END IF;

  -- COMMIT — SPLIT (doplatek net>0 vypořádá frontend PŘED commitem; vratku
  -- net<0 dispatchne tato RPC po commitu při p_settle_refund=TRUE):
  -- 1) Zkrať původní rezervaci (jen data; účetní rozpad ZF/DP/KF NEŘEŠÍ tato RPC).
  --    late sloupec = přepočet pro zkrácený rozsah (kolaps pod 2 dny ⇒ 0).
  UPDATE bookings SET
    end_date = v_a_end,
    original_end_date = COALESCE(original_end_date, end_date),
    total_price = GREATEST(total_price - v_a_credit - v_rs - v_rx, 0),      -- ODVOZ: poplatek za odvoz jde na B
    delivery_fee = GREATEST(COALESCE(delivery_fee, 0) - v_rs, 0),
    extras_price = GREATEST(COALESCE(extras_price, 0) - v_rx, 0),
    return_method = CASE WHEN v_rd THEN 'store' ELSE return_method END,
    return_address = CASE WHEN v_rd THEN NULL ELSE return_address END,
    return_lat = CASE WHEN v_rd THEN NULL ELSE return_lat END,
    return_lng = CASE WHEN v_rd THEN NULL ELSE return_lng END,
    late_pickup_discount_amount = v_a_late_new,
    modification_history = COALESCE(modification_history, '[]'::jsonb) || (jsonb_build_object(
      'at', now(), 'type', 'moto_swap_shorten', 'to_end', v_a_end,
      'new_moto_id', p_new_moto_id, 'net', v_net,
      'from_late_pickup', v_old_late, 'to_late_pickup', v_a_late_new, 'source', 'moto_swap')
      || CASE WHEN v_rd THEN jsonb_build_object('return_delivery_moved', true, 'return_fee_moved', v_rs + v_rx) ELSE '{}'::jsonb END   -- ODVOZ
      || CASE WHEN v_round <> 0 THEN jsonb_build_object('card_rounding', v_round, 'price_diff', v_net + v_round) ELSE '{}'::jsonb END   -- b8: stržená částka
      || CASE WHEN v_pref IS NOT NULL THEN jsonb_build_object('payment_ref', v_pref) ELSE '{}'::jsonb END)   -- rev.12
  WHERE id = p_booking_id;

  -- 2) Vytvoř druhou rezervaci B jako ZAPLACENOU (doplatek už vypořádán / vratka
  --    se dispatchne níže). Overlap s A pustí výjimka check_user_booking_overlap
  --    (continues_booking_id). B nese vlastní late slevu (čas vyzvednutí B
  --    >= 12:00 a B na 2+ dny) — cena i sloupec konzistentně; INSERT trigger
  --    trg_validate_late_pickup nadlimit jen ořeže.
  INSERT INTO bookings (
    user_id, moto_id, start_date, end_date, pickup_time, return_time,
    status, payment_status, total_price, card_rounding, delivery_fee,
    extras_price, return_method, return_address, return_lat, return_lng,     -- ODVOZ
    loyalty_level, loyalty_percent, loyalty_discount_amount,
    late_pickup_discount_amount,
    booking_source, continues_booking_id, notes
  ) VALUES (
    b.user_id, p_new_moto_id, p_swap_date, b.end_date, COALESCE(v_swap_time, b.pickup_time), b.return_time,
    'reserved', 'paid', GREATEST(v_b_total - v_b_late - v_b_disc + v_round, 0) + v_rs + v_rx, v_round,   -- rev.12 + ODVOZ
    v_rs,
    v_rx, CASE WHEN v_rd THEN COALESCE(b.return_method, 'store') ELSE 'store' END, CASE WHEN v_rd THEN b.return_address END,
    CASE WHEN v_rd THEN b.return_lat END, CASE WHEN v_rd THEN b.return_lng END,
    NULLIF(v_loy_level, 0), NULLIF(v_loy_pct, 0), v_b_disc,
    v_b_late,
    COALESCE(b.booking_source, 'web'), p_booking_id,
    'Výměna motorky — navazuje na rezervaci ' || upper(right(p_booking_id::text, 8))
  ) RETURNING id INTO v_new_id;
  IF v_rd THEN       -- ODVOZ: řádek „Vrácení motorky…“ (web) patří konci výpůjčky → k části B
    UPDATE booking_extras SET booking_id = v_new_id WHERE booking_id = p_booking_id AND public._sub_extra_delivery_side(name) = 'return';
  END IF;

  -- 3) Vratka AŽ PO úspěšném commitu (rev.7) — na PŮVODNÍ rezervaci A.
  IF v_refund > 0 THEN
    BEGIN
      SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
      SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
      IF COALESCE(v_url,'') <> '' AND COALESCE(v_key,'') <> '' THEN
        PERFORM net.http_post(
          url := v_url || '/functions/v1/process-refund',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
          body := jsonb_build_object('booking_id', p_booking_id, 'amount', v_refund, 'reason', 'moto_swap', 'source', 'edit')
        );
      ELSE
        INSERT INTO debug_log(source, action, status, error_message, request_data)
        VALUES ('split_booking_moto_swap','refund_dispatch_skipped_no_settings','error',
                'app_settings supabase_url/service_role_key missing',
                jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('split_booking_moto_swap','refund_dispatch_failed','error',SQLERRM,
              jsonb_build_object('booking_id',p_booking_id,'refund',v_refund));
    END;
  END IF;

  -- 4) Rozešli „reserved" mail (+ smlouva) pro B server-side → web i app stejně.
  --    Best-effort, izolovaně — nikdy neshodí commit.
  BEGIN
    SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
    SELECT value #>> '{}' INTO v_key FROM app_settings WHERE key = 'service_role_key';
    SELECT p.email, p.full_name, m.model INTO v_email, v_name, v_moto
    FROM profiles p, motorcycles m WHERE p.id = b.user_id AND m.id = p_new_moto_id;
    IF COALESCE(v_url,'') <> '' AND COALESCE(v_key,'') <> '' AND COALESCE(v_email,'') <> '' THEN
      PERFORM net.http_post(
        url := v_url || '/functions/v1/send-booking-email',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
        body := jsonb_build_object(
          'type', 'booking_reserved', 'booking_id', v_new_id,
          'customer_email', v_email, 'customer_name', COALESCE(v_name,''),
          'motorcycle', COALESCE(v_moto,''),
          'start_date', p_swap_date, 'end_date', b.end_date::date,
          'source', COALESCE(b.booking_source,'web')
        )
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO debug_log(source, action, status, error_message, request_data)
    VALUES ('split_booking_moto_swap','reserved_mail_dispatch_failed','error', SQLERRM,
            jsonb_build_object('new_booking_id', v_new_id));
  END;

  RETURN jsonb_build_object('success', true, 'new_booking_id', v_new_id, 'net', v_net,
    'mode', 'split', 'refund_amount', v_refund, 'refund_manual', v_manual,
    'card_rounding', v_round, 'return_delivery_moved', v_rd, 'return_fee_moved', v_rs + v_rx);   -- ODVOZ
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
        -- b8: kladný doplatek = skutečně stržená částka (net + dorovnání platby kartou); odpuštěný doplatek do 1 Kč = 0
        IF v_net > 0 AND (v_last ? 'price_diff') THEN v_net := GREATEST(COALESCE((v_last->>'price_diff')::numeric, v_net), 0); END IF;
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
