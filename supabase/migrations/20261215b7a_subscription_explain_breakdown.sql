-- PŘEDPLATNÉ — vysvětlení ceny a důvody odmítnutí (1/4): rozpis ceny, doprava, kontrola
-- Zadání majitele 2026-12-17: předplatitel všude vidí, co má v rámci předplatného a proč je to zdarma,
-- a každé odmítnutí nese důvod srozumitelný zákazníkovi i obsluze.
-- Nové: _sub_days_cs, _sub_booking_delivery_amount, _sub_delivery_quote, _sub_booking_breakdown,
-- get_subscription_booking_breakdown, subscription_delivery_quote; _subscription_check a subscription_check_booking
-- vrací fakta k odmítnutí (tarif, limity, data, dluh) a závaznou cenu dopravy.
-- Jen nové klíče a texty — stávající klíče, kódy, částky ani vydané doklady se nemění. Idempotentní.


CREATE OR REPLACE FUNCTION public._sub_days_cs(p_n integer)
RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT COALESCE(p_n, 0)::text || CASE WHEN p_n = 1 THEN ' den' WHEN p_n BETWEEN 2 AND 4 THEN ' dny' ELSE ' dní' END
$f$;

-- b7: cena dopravy rezervace = poplatek na rezervaci + řádky přistavení / odvozu v booking_extras (web)
CREATE OR REPLACE FUNCTION public._sub_booking_delivery_amount(p_booking_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT GREATEST(COALESCE(b.delivery_fee, 0), 0)
       + COALESCE((SELECT sum(e.unit_price * GREATEST(COALESCE(e.quantity, 1), 1)) FROM booking_extras e
                    WHERE e.booking_id = b.id AND public._sub_extra_delivery_side(e.name) IS NOT NULL), 0)
    FROM bookings b WHERE b.id = p_booking_id
$f$;

-- b7: cena dopravy sazbou tarifu BEZ zápisu — stejný výpočet jako _sub_delivery_reprice
CREATE OR REPLACE FUNCTION public._sub_delivery_quote(p_booking_id uuid, p_rate numeric, p_base numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE b bookings; v_std numeric[] := public._sub_dlv_std(); v_base numeric := COALESCE(p_base, v_std[1]);
  n int; v_old_fee numeric; v_new_fee numeric; v_old_ext numeric; v_new_ext numeric;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  n := (CASE WHEN public._sub_side_delivery(b.pickup_method, b.pickup_address) THEN 1 ELSE 0 END)
     + (CASE WHEN public._sub_side_delivery(b.return_method, b.return_address) THEN 1 ELSE 0 END);
  v_old_fee := GREATEST(COALESCE(b.delivery_fee, 0), 0);
  SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)), 0) INTO v_old_ext
    FROM booking_extras WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) IS NOT NULL;
  IF b.delivery_km_rate IS NOT NULL OR p_rate IS NULL THEN       -- už přeceněno sazbou tarifu (nebo tarif neznámý) → platí, co je zapsáno
    v_new_fee := v_old_fee; v_new_ext := v_old_ext;
  ELSE
    v_new_fee := CASE WHEN v_old_fee > 0 AND n > 0
                      THEN round(n * v_base + GREATEST(0, v_old_fee - n * v_std[1]) * p_rate / v_std[2]) ELSE v_old_fee END;
    SELECT COALESCE(sum(CASE WHEN COALESCE(unit_price, 0) > 0
                             THEN round(v_base + GREATEST(0, unit_price - v_std[1]) * p_rate / v_std[2]) ELSE COALESCE(unit_price, 0) END
                        * GREATEST(COALESCE(quantity, 1), 1)), 0) INTO v_new_ext
      FROM booking_extras WHERE booking_id = b.id AND public._sub_extra_delivery_side(name) IS NOT NULL;
  END IF;
  RETURN jsonb_build_object('amount', v_new_fee + v_new_ext, 'standard_amount', v_old_fee + v_old_ext, 'sides', n,
    'pickup', public._sub_side_delivery(b.pickup_method, b.pickup_address),
    'return', public._sub_side_delivery(b.return_method, b.return_address),
    'km_rate', COALESCE(b.delivery_km_rate, p_rate), 'base_fee', COALESCE(b.delivery_base_fee, v_base),
    'already_tariff_rate', b.delivery_km_rate IS NOT NULL);
END $f$;

-- b7: jediný závazný rozpis ceny výpůjčky z předplatného (řádky s kódem, částkou, důvodem a českou větou)
CREATE OR REPLACE FUNCTION public._sub_booking_breakdown(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE b bookings; s subscriptions; v_plan text; v_max int; v_dlv numeric; v_dlv_ext numeric; v_gear numeric; v_round numeric;
  v_extra numeric; v_paid_days int; v_waived int; v_lines jsonb; v_gear_rows int; v_sides int; v_days int; v_moto text;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR b.subscription_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO s FROM subscriptions WHERE id = b.subscription_id;
  v_plan := COALESCE(s.plan_name, ''); v_max := s.max_rental_days;
  SELECT model INTO v_moto FROM motorcycles WHERE id = b.moto_id;
  v_days := (b.end_date AT TIME ZONE 'Europe/Prague')::date - (b.start_date AT TIME ZONE 'Europe/Prague')::date + 1;
  SELECT COALESCE(sum(unit_price * GREATEST(COALESCE(quantity, 1), 1)) FILTER (WHERE public._sub_extra_delivery_side(name) IS NOT NULL), 0),
         count(*) FILTER (WHERE public._sub_extra_delivery_side(name) IS NULL)
    INTO v_dlv_ext, v_gear_rows FROM booking_extras WHERE booking_id = b.id;
  v_dlv := GREATEST(COALESCE(b.delivery_fee, 0), 0) + v_dlv_ext;
  v_gear := COALESCE(b.extras_price, 0) - v_dlv_ext;
  v_round := COALESCE(b.card_rounding, 0);
  v_extra := COALESCE(b.total_price, 0) - COALESCE(b.extras_price, 0) - COALESCE(b.delivery_fee, 0) - v_round
             + COALESCE(b.discount_amount, 0) + COALESCE(b.loyalty_discount_amount, 0) + COALESCE(b.late_pickup_discount_amount, 0);
  v_waived := GREATEST(COALESCE(b.subscription_extra_waived, 0), 0);
  v_paid_days := GREATEST(COALESCE(b.subscription_extra_days, 0) - v_waived, 0);
  v_sides := (CASE WHEN public._sub_side_delivery(b.pickup_method, b.pickup_address) THEN 1 ELSE 0 END)
           + (CASE WHEN public._sub_side_delivery(b.return_method, b.return_address) THEN 1 ELSE 0 END);
  v_lines := jsonb_build_array(jsonb_build_object('code', 'rent', 'amount', 0, 'list_price', b.subscription_list_price,
      'days', v_days, 'reason', 'subscription',
      'text_cs', 'Pronájem motorky' || COALESCE(' ' || NULLIF(v_moto, ''), '') || ' (' || public._sub_days_cs(v_days)
                 || ') — zdarma v rámci vašeho předplatného (tarif ' || v_plan || ')'),
    jsonb_build_object('code', 'gear', 'amount', v_gear, 'items', v_gear_rows,
      'reason', CASE WHEN v_gear = 0 THEN 'subscription' ELSE 'paid' END,
      'text_cs', CASE WHEN v_gear = 0 THEN 'Výbava a příslušenství — zdarma v rámci vašeho předplatného (tarif ' || v_plan || ')'
                      ELSE 'Příslušenství a výbava' END));
  IF v_paid_days > 0 OR round(v_extra, 2) <> 0 THEN
    v_lines := v_lines || jsonb_build_object('code', 'extra_days', 'amount', v_extra, 'days', v_paid_days, 'limit_days', v_max,
      'reason', 'over_limit',
      'text_cs', CASE WHEN v_paid_days > 0 THEN 'Dny navíc nad limit tarifu ' || v_plan
                        || COALESCE(' (limit ' || public._sub_days_cs(v_max) || ' na výpůjčku)', '') || ': ' || public._sub_days_cs(v_paid_days)
                        || ' za běžnou denní cenu'
                      ELSE 'Úprava ceny výpůjčky z předplatného (změny rezervace)' END);
  END IF;
  IF v_waived > 0 THEN
    v_lines := v_lines || jsonb_build_object('code', 'extra_days_waived', 'amount', 0, 'days', v_waived, 'limit_days', v_max,
      'reason', 'waived_by_staff',
      'text_cs', 'Dny navíc nad limit tarifu ' || v_plan || ': ' || public._sub_days_cs(v_waived) || ' — prominuto obsluhou, zdarma');
  END IF;
  IF v_dlv <> 0 OR v_sides > 0 THEN
    v_lines := v_lines || jsonb_build_object('code', 'delivery', 'amount', v_dlv, 'sides', v_sides,
      'pickup', public._sub_side_delivery(b.pickup_method, b.pickup_address),
      'return', public._sub_side_delivery(b.return_method, b.return_address),
      'km_rate', COALESCE(b.delivery_km_rate, s.delivery_km_rate), 'base_fee', COALESCE(b.delivery_base_fee, s.delivery_base_fee),
      'reason', CASE WHEN b.delivery_km_rate IS NOT NULL THEN 'tariff_rate' ELSE 'standard_rate' END,
      'text_cs', 'Přistavení / odvoz motorky' || CASE WHEN b.delivery_km_rate IS NOT NULL
                   THEN ' — zvýhodněná sazba tarifu ' || v_plan || ' (' || round(COALESCE(b.delivery_base_fee, s.delivery_base_fee, 0))::text
                        || ' Kč + ' || round(b.delivery_km_rate)::text || ' Kč/km), není součástí předplatného'
                   ELSE ' — není součástí předplatného' END);
  END IF;
  IF round(v_round, 2) <> 0 THEN
    v_lines := v_lines || jsonb_build_object('code', 'rounding', 'amount', v_round, 'reason', 'card_rounding',
      'text_cs', 'Zaokrouhlení / dorovnání platby kartou');
  END IF;
  RETURN jsonb_build_object('booking_id', b.id, 'subscription_id', b.subscription_id, 'subscription_number', s.number,
    'plan_code', s.plan_code, 'plan_name', s.plan_name, 'limit_days', v_max, 'currency', 'CZK',
    'lines', v_lines, 'total', COALESCE(b.total_price, 0), 'list_price', b.subscription_list_price,
    'payment_status', b.payment_status, 'status', b.status,
    'summary_cs', CASE WHEN COALESCE(b.total_price, 0) = 0
       THEN 'Celá výpůjčka je zdarma v rámci vašeho předplatného (tarif ' || v_plan || ').'
       ELSE 'Pronájem a výbava jsou zdarma v rámci vašeho předplatného (tarif ' || v_plan || '); platí se jen položky uvedené s částkou.' END);
END $f$;

-- b7: rozpis pro zákazníka (vlastní rezervace) i obsluhu
CREATE OR REPLACE FUNCTION public.get_subscription_booking_breakdown(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_uid uuid := auth.uid(); v_user uuid; v_sub uuid; v_r jsonb;
BEGIN
  SELECT user_id, subscription_id INTO v_user, v_sub FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR (NOT public._rpc_caller_is_staff() AND (v_uid IS NULL OR v_user IS DISTINCT FROM v_uid)) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF v_sub IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_subscription'); END IF;
  v_r := public._sub_booking_breakdown(p_booking_id);
  RETURN jsonb_build_object('ok', true) || COALESCE(v_r, '{}'::jsonb);
END $f$;

-- b7: závazná cena dopravy sazbou tarifu ze standardní ceny každé strany (formulář před založením rezervace)
CREATE OR REPLACE FUNCTION public.subscription_delivery_quote(p_pickup_fee numeric DEFAULT NULL, p_return_fee numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_uid uuid := auth.uid(); s subscriptions; v_std numeric[] := public._sub_dlv_std(); v_base numeric; v_p numeric; v_r numeric;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated'); END IF;
  s := public._sub_live(v_uid);
  IF s.id IS NULL OR s.status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'code', CASE WHEN s.id IS NULL THEN 'sub_none' ELSE 'sub_not_active' END,
      'params', jsonb_build_object('sub_status', s.status, 'plan_name', s.plan_name));
  END IF;
  v_base := COALESCE(s.delivery_base_fee, v_std[1]);
  v_p := CASE WHEN COALESCE(p_pickup_fee, 0) > 0 THEN round(v_base + GREATEST(0, p_pickup_fee - v_std[1]) * s.delivery_km_rate / v_std[2]) ELSE 0 END;
  v_r := CASE WHEN COALESCE(p_return_fee, 0) > 0 THEN round(v_base + GREATEST(0, p_return_fee - v_std[1]) * s.delivery_km_rate / v_std[2]) ELSE 0 END;
  RETURN jsonb_build_object('ok', true, 'amount', v_p + v_r, 'pickup', v_p, 'return', v_r,
    'standard_amount', GREATEST(COALESCE(p_pickup_fee, 0), 0) + GREATEST(COALESCE(p_return_fee, 0), 0),
    'km_rate', s.delivery_km_rate, 'base_fee', v_base, 'standard_km_rate', v_std[2], 'standard_base_fee', v_std[1],
    'plan_code', s.plan_code, 'plan_name', s.plan_name,
    'self_service_delivery', public._sub_sd_enabled(), 'cz_only', COALESCE((public._sub_cfg()->>'cz_only')::boolean, true));
END $f$;

REVOKE ALL ON FUNCTION public._sub_booking_delivery_amount(uuid), public._sub_delivery_quote(uuid, numeric, numeric),
  public._sub_booking_breakdown(uuid), public.get_subscription_booking_breakdown(uuid),
  public.subscription_delivery_quote(numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sub_booking_delivery_amount(uuid), public._sub_delivery_quote(uuid, numeric, numeric),
  public._sub_booking_breakdown(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_subscription_booking_breakdown(uuid), public.subscription_delivery_quote(numeric, numeric)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._subscription_check(p_user uuid, p_moto uuid, p_start date, p_end date, p_exclude uuid DEFAULT NULL::uuid, p_extra_days integer DEFAULT 0, p_chain uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s subscriptions := public._sub_live(p_user); c jsonb := public._sub_cfg();
  v jsonb; v_code text; v_facts jsonb;   -- b7: fakta k odmítnutí
  v_j jsonb; d date; v_to date; v_next date; v_branch uuid; v_x int; v_price numeric;
BEGIN
  IF s.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code',
      CASE WHEN EXISTS (SELECT 1 FROM subscriptions WHERE user_id = p_user) THEN 'sub_ended' ELSE 'sub_none' END,
      'list_price', CASE WHEN p_moto IS NOT NULL THEN public._moto_dayprice_sum(p_moto, p_start, p_end) END,
      'params', jsonb_build_object('last', public._sub_last_info(p_user)));   -- b7: co bylo s posledním předplatným
  END IF;
  v := public._sub_rules(s, p_moto, p_start, p_end, p_exclude, p_chain, p_extra_days);
  v_code := v->>'code';
  IF p_moto IS NOT NULL THEN
    v := v || jsonb_build_object('list_price', public._moto_dayprice_sum(p_moto, p_start, p_end));
    SELECT branch_id INTO v_branch FROM motorcycles WHERE id = p_moto;
  END IF;
  IF v_code = 'sub_too_long' AND p_moto IS NOT NULL THEN
    v_x := (v->'params'->>'extra_days')::int;
    v_price := public._moto_dayprice_sum(p_moto, p_end - v_x + 1, p_end);
    v := jsonb_set(v, '{params,extra_price}', to_jsonb(v_price));
  END IF;
  IF v_code IN ('sub_pause','sub_pause_between','sub_max_future','sub_not_started','sub_too_long','sub_outside_validity') THEN
    d := GREATEST(public._sub_today() + 1, s.usable_from);
    v_to := LEAST(public._sub_today() + COALESCE((c->>'next_possible_horizon_days')::int, 90),
                  CASE WHEN s.renewal_paid_at IS NOT NULL OR (s.auto_renew AND s.overdue_since IS NULL AND public._sub_sales_active(p_user))
                       THEN s.ends_at + COALESCE((c->>'renewal_booking_days')::int, 60) ELSE s.ends_at END);
    WHILE d <= v_to AND v_next IS NULL LOOP
      IF COALESCE((public._sub_rules(s, p_moto, d, d, p_exclude, NULL, 0)->>'ok')::boolean, false)
         AND (v_branch IS NULL OR NOT COALESCE(public.branch_is_closed(v_branch, d, d), false))
         AND (p_moto IS NOT NULL OR EXISTS (SELECT 1 FROM branches br WHERE br.active IS NOT FALSE
               AND (s.staffed_branches OR br.type = 'samoobslužná') AND NOT COALESCE(public.branch_is_closed(br.id, d, d), false))) THEN
        v_next := d;
      END IF;
      d := d + 1;
    END LOOP;
    v := v || jsonb_build_object('next_possible_date', v_next);
  END IF;
  -- b7: každé odmítnutí nese fakta, ze kterých jde složit věta (stávající klíče params mají přednost)
  IF NOT COALESCE((v->>'ok')::boolean, false) THEN
    v_facts := jsonb_build_object('plan_name', s.plan_name, 'plan_code', s.plan_code, 'sub_status', s.status,
      'limit_days', s.max_rental_days, 'pause_days', s.pause_days, 'max_future', s.max_future_bookings,
      'staffed_branches', s.staffed_branches, 'usable_from', s.usable_from, 'valid_until', s.ends_at,
      'requested_start', p_start, 'requested_end', p_end);
    IF s.status IN ('suspended','defaulted') OR s.overdue_since IS NOT NULL THEN
      v_facts := v_facts || jsonb_build_object('overdue_since', s.overdue_since, 'paid_until', s.paid_until,
        'debt_open', (SELECT COALESCE(sum(amount), 0) FROM subscription_debts WHERE subscription_id = s.id AND status = 'open'));
    END IF;
    v_j := CASE WHEN jsonb_typeof(v->'params') = 'object' THEN v->'params' ELSE '{}'::jsonb END;
    v := v || jsonb_build_object('params', v_facts || v_j);
  END IF;
  RETURN v || jsonb_build_object('subscription_id', s.id, 'plan_code', s.plan_code, 'plan_name', s.plan_name);
END $function$;

-- b7: kontrola před rezervací vrací i sazby dopravy tarifu a (u existující rezervace) závaznou cenu dopravy
CREATE OR REPLACE FUNCTION public.subscription_check_booking(p_moto_id uuid, p_start date, p_end date, p_exclude_booking_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); v jsonb; s subscriptions; b bookings; v_std numeric[] := public._sub_dlv_std(); v_btype text; v_dlv boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated'); END IF;
  IF p_exclude_booking_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bookings WHERE id = p_exclude_booking_id AND user_id = v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  v := public._subscription_check(v_uid, p_moto_id, p_start, p_end, p_exclude_booking_id, 0, NULL);
  -- b7: sazby dopravy tarifu + závazná cena dopravy rezervace (stejný výpočet jako při uplatnění předplatného)
  s := public._sub_live(v_uid);
  IF s.id IS NOT NULL THEN
    v := v || jsonb_build_object('delivery_km_rate', s.delivery_km_rate, 'delivery_base_fee', COALESCE(s.delivery_base_fee, v_std[1]),
      'delivery_standard_km_rate', v_std[2], 'delivery_standard_base_fee', v_std[1], 'limit_days', s.max_rental_days);
    IF p_exclude_booking_id IS NOT NULL THEN
      SELECT * INTO b FROM bookings WHERE id = p_exclude_booking_id;
      v_dlv := public._sub_side_delivery(b.pickup_method, b.pickup_address) OR public._sub_side_delivery(b.return_method, b.return_address);
      SELECT br.type INTO v_btype FROM motorcycles m JOIN branches br ON br.id = m.branch_id WHERE m.id = COALESCE(p_moto_id, b.moto_id);
      v := v || jsonb_build_object('delivery', public._sub_delivery_quote(b.id, s.delivery_km_rate, s.delivery_base_fee),
        'delivery_refusal', CASE
          WHEN NOT v_dlv THEN NULL
          WHEN v_btype = 'samoobslužná' AND NOT public._sub_sd_enabled() THEN 'self_service_no_delivery'
          WHEN COALESCE((public._sub_cfg()->>'cz_only')::boolean, true)
               AND NOT (public._sub_in_cz(b.pickup_lat, b.pickup_lng) AND public._sub_in_cz(b.return_lat, b.return_lng)) THEN 'outside_cz'
        END);
    END IF;
  END IF;
  RETURN v;
END $function$;
