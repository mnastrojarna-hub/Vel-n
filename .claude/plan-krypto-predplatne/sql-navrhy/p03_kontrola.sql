-- =============================================================================
-- PŘEDPLATNÉ p03: JEDNA kontrola pravidel čerpání (P1 §5, P2 §2, P10 §2–3, P11a 1.2–1.4, P11b 5.1–5.2, 5.7, 8.3)
-- _sub_rules = pravidla pro jedno předplatné a rozsah; _subscription_check = obal (+ běžná cena, nejbližší termín);
-- subscription_check_booking = náhled pro web / appku. Potřebuje p01, p02.
-- Dny = data v čase Prahy (klienti posílají datum, ne čas).
-- =============================================================================

-- Co obsluha NIKDY nepřebije (p_override): motorka neexistuje / není v provozu, zákazník nemá řidičské oprávnění.
-- NULL = v pořádku. Volá _sub_rules i větve vědomého přebití (použití předplatného, úprava výpůjčky obsluhou).
CREATE OR REPLACE FUNCTION public._sub_moto_block(p_user uuid, p_moto uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; v_held text[]; v_groups text[];
BEGIN
  IF p_moto IS NULL THEN RETURN NULL; END IF;
  SELECT mm.status, mm.license_groups, mm.license_required INTO m FROM motorcycles mm WHERE mm.id = p_moto;
  IF NOT FOUND OR m.status::text NOT IN ('active','maintenance') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sub_moto_unavailable');
  END IF;
  v_groups := COALESCE(NULLIF(m.license_groups, '{}'::text[]), ARRAY[COALESCE(m.license_required::text, 'A')]);
  IF NOT ('N' = ANY(v_groups)) THEN
    SELECT license_group INTO v_held FROM profiles WHERE id = p_user;
    IF NOT public._license_groups_cover(v_held, v_groups) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'sub_license', 'params', jsonb_build_object('required', v_groups));
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public._sub_rules(s public.subscriptions, p_moto uuid, p_start date, p_end date,
  p_exclude uuid DEFAULT NULL, p_chain uuid DEFAULT NULL, p_extra_days integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c jsonb := public._sub_cfg(); v_today date := public._sub_today();
  m record; v_hard jsonb;
  v_max int := s.max_rental_days; v_pause int := s.pause_days; v_staffed boolean := s.staffed_branches;
  v_future int := s.max_future_bookings; v_limit date := s.ends_at; v_cond boolean := false;
  v_root uuid; v_os date := p_start; v_oe date := p_end; v_ox int := COALESCE(p_extra_days, 0); v_others_x int := 0;
  v_cnt int; r record; v_need date; v_rides jsonb;
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'sub_none'); END IF;
  IF s.status = 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'sub_pending'); END IF;
  IF s.status IN ('suspended','defaulted') THEN RETURN jsonb_build_object('ok', false, 'code', 'sub_payment_overdue'); END IF;
  IF s.status <> 'active' THEN RETURN jsonb_build_object('ok', false, 'code', 'sub_ended'); END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN RETURN jsonb_build_object('ok', false, 'code', 'invalid_range'); END IF;

  -- začátek čerpání (P11b 5.1) a platnost; za koncem období jen s obnovením (P10 §3, P11b 5.2, 8.3)
  IF p_start < s.usable_from THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sub_not_started', 'params', jsonb_build_object('date', s.usable_from));
  END IF;
  IF p_start < COALESCE(s.valid_from, s.starts_at) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sub_outside_validity', 'params', jsonb_build_object('ends_at', s.ends_at));
  END IF;
  IF s.renewal_paid_at IS NOT NULL THEN
    v_limit := (s.ends_at + make_interval(months => COALESCE((c->>'period_months')::int, 12)))::date;
  ELSIF s.auto_renew AND s.overdue_since IS NULL AND public._sub_sales_active(s.user_id) THEN
    v_limit := s.ends_at + COALESCE((c->>'renewal_booking_days')::int, 60);
  END IF;
  IF p_end > v_limit THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sub_outside_validity',
      'params', jsonb_build_object('ends_at', s.ends_at, 'limit', v_limit, 'auto_renew', s.auto_renew));
  END IF;
  v_cond := p_end > s.ends_at AND s.renewal_paid_at IS NULL;
  -- za koncem období platí tarif dalšího období (next_plan_code)
  IF p_start > s.ends_at AND s.next_plan_code IS NOT NULL AND s.next_plan_code <> s.plan_code THEN
    SELECT max_rental_days, pause_days, staffed_branches, max_future_bookings
      INTO v_max, v_pause, v_staffed, v_future FROM subscription_plans WHERE code = s.next_plan_code;
  END IF;

  -- motorka: existence, řidičské oprávnění (P11a 1.2 — sub_license), pobočka dle tarifu
  IF p_moto IS NOT NULL THEN
    v_hard := public._sub_moto_block(s.user_id, p_moto);
    IF v_hard IS NOT NULL THEN RETURN v_hard; END IF;
    SELECT br.type AS btype INTO m FROM motorcycles mm LEFT JOIN branches br ON br.id = mm.branch_id WHERE mm.id = p_moto;
    IF m.btype = 'obslužná' AND NOT v_staffed THEN
      RETURN jsonb_build_object('ok', false, 'code', 'sub_branch', 'params', jsonb_build_object('plan', s.plan_name));
    END IF;
  END IF;

  -- jízdy předplatného (řetěz výměny / SOS = jedna jízda); vlastní jízda = kořen p_chain / p_exclude
  IF COALESCE(p_chain, p_exclude) IS NOT NULL THEN v_root := public._sub_ride_root(COALESCE(p_chain, p_exclude)); END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(y)), '[]'::jsonb) INTO v_rides FROM (
    SELECT x.root, min(x.s_day) AS s_day, max(x.e_day) AS e_day, max(x.ret_day) AS ret_day,
           sum(x.extra)::int AS extra, bool_or(x.live) AS live
      FROM (SELECT public._sub_ride_root(b.id) AS root,
                   (b.start_date AT TIME ZONE 'Europe/Prague')::date AS s_day,
                   (b.end_date AT TIME ZONE 'Europe/Prague')::date AS e_day,
                   public._sub_return_day(b.id) AS ret_day, b.subscription_extra_days AS extra,
                   b.status IN ('pending','reserved','active') AS live
              FROM bookings b
             -- R1-8: pauza i počet budoucích výpůjček přes VŠECHNA předplatná zákazníka (odstoupení + nová koupě pauzu nenuluje)
             WHERE (b.subscription_id = s.id OR b.subscription_id IN (SELECT x.id FROM subscriptions x WHERE x.user_id = s.user_id))
               AND b.id IS DISTINCT FROM p_exclude
               AND (b.status IN ('pending','reserved','active','completed')
                    OR (b.status = 'cancelled' AND b.subscription_pause_counts))) x
     GROUP BY x.root) y;
  SELECT LEAST(p_start, min(t.s_day)), GREATEST(p_end, max(t.e_day)), COALESCE(sum(t.extra), 0)::int
    INTO v_os, v_oe, v_others_x
    FROM jsonb_to_recordset(v_rides) AS t(root uuid, s_day date, e_day date, ret_day date, extra int, live boolean)
   WHERE t.root = v_root;
  v_os := COALESCE(v_os, p_start); v_oe := COALESCE(v_oe, p_end);
  SELECT COALESCE(jsonb_agg(e), '[]'::jsonb) INTO v_rides FROM jsonb_array_elements(v_rides) e
   WHERE (e->>'root')::uuid IS DISTINCT FROM v_root;

  -- délka (dny zaplacené navíc se do limitu nepočítají — P10 §4, P11a 3.4)
  IF (v_oe - v_os + 1) - v_ox - v_others_x > v_max THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sub_too_long', 'params', jsonb_build_object(
      'max_days', v_max, 'days', v_oe - v_os + 1, 'extra_days', (v_oe - v_os + 1) - v_max - v_others_x));
  END IF;
  -- budoucí výpůjčky (jen nezrušené, jízda = 1)
  IF v_os > v_today THEN
    SELECT count(*) INTO v_cnt FROM jsonb_to_recordset(v_rides) AS t(s_day date, live boolean) WHERE t.live AND t.s_day > v_today;
    IF v_cnt >= v_future THEN
      RETURN jsonb_build_object('ok', false, 'code', 'sub_max_future', 'params', jsonb_build_object('max', v_future));
    END IF;
  END IF;
  -- pauza: po dřívější jízdě od jejího vrácení; před pozdější jízdou do jejího začátku
  SELECT max(t.ret_day) INTO v_need FROM jsonb_to_recordset(v_rides) AS t(s_day date, ret_day date) WHERE t.s_day <= v_os;
  IF v_need IS NOT NULL AND v_os < v_need + v_pause + 1 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sub_pause',
      'params', jsonb_build_object('date', v_need + v_pause + 1, 'pause_days', v_pause));
  END IF;
  FOR r IN SELECT t.s_day FROM jsonb_to_recordset(v_rides) AS t(s_day date) WHERE t.s_day > v_os ORDER BY t.s_day LOOP
    IF r.s_day < v_oe + v_pause + 1 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'sub_pause_between',
        'params', jsonb_build_object('pause_days', v_pause, 'next_booking_start', r.s_day));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'conditional', v_cond, 'conditional_until', CASE WHEN v_cond THEN s.ends_at END,
    'days', v_oe - v_os + 1, 'max_days', v_max);
END $$;

-- Kolik dnů jízdy přesahuje limit tarifu — STEJNÝ výpočet jako pravidlo délky v _sub_rules, ale bez ohledu na ostatní
-- pravidla a stav předplatného. Slouží výjimce obsluhy: dny nad limit se zapíší jako odpuštěné (P13 audit 1).
CREATE OR REPLACE FUNCTION public._sub_extra_need(s public.subscriptions, p_start date, p_end date,
  p_exclude uuid DEFAULT NULL, p_chain uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_max int := s.max_rental_days; v_root uuid; v_os date; v_oe date; v_x int;
BEGIN
  IF s.id IS NULL OR p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN RETURN 0; END IF;
  IF p_start > s.ends_at AND s.next_plan_code IS NOT NULL AND s.next_plan_code <> s.plan_code THEN
    SELECT max_rental_days INTO v_max FROM subscription_plans WHERE code = s.next_plan_code;
  END IF;
  IF COALESCE(p_chain, p_exclude) IS NOT NULL THEN v_root := public._sub_ride_root(COALESCE(p_chain, p_exclude)); END IF;
  SELECT min((b.start_date AT TIME ZONE 'Europe/Prague')::date), max((b.end_date AT TIME ZONE 'Europe/Prague')::date),
         COALESCE(sum(b.subscription_extra_days), 0)::int
    INTO v_os, v_oe, v_x
    FROM bookings b
   WHERE v_root IS NOT NULL
     AND (b.subscription_id = s.id OR b.subscription_id IN (SELECT x.id FROM subscriptions x WHERE x.user_id = s.user_id))
     AND b.id IS DISTINCT FROM p_exclude
     AND (b.status IN ('pending','reserved','active','completed') OR (b.status = 'cancelled' AND b.subscription_pause_counts))
     AND public._sub_ride_root(b.id) = v_root;
  RETURN GREATEST(0, (GREATEST(p_end, COALESCE(v_oe, p_end)) - LEAST(p_start, COALESCE(v_os, p_start)) + 1) - v_max - COALESCE(v_x, 0));
END $$;

-- Obal: předplatné zákazníka + běžná cena + nejbližší možný termín (jednodenní výpůjčka; uzavírky poboček)
CREATE OR REPLACE FUNCTION public._subscription_check(p_user uuid, p_moto uuid, p_start date, p_end date,
  p_exclude uuid DEFAULT NULL, p_extra_days integer DEFAULT 0, p_chain uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s subscriptions := public._sub_live(p_user); c jsonb := public._sub_cfg();
  v jsonb; v_code text; d date; v_to date; v_next date; v_branch uuid; v_x int; v_price numeric;
BEGIN
  IF s.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code',
      CASE WHEN EXISTS (SELECT 1 FROM subscriptions WHERE user_id = p_user) THEN 'sub_ended' ELSE 'sub_none' END,
      'list_price', CASE WHEN p_moto IS NOT NULL THEN public._moto_dayprice_sum(p_moto, p_start, p_end) END);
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
  RETURN v || jsonb_build_object('subscription_id', s.id, 'plan_code', s.plan_code, 'plan_name', s.plan_name);
END $$;

-- Náhled pro formulář rezervace / úpravy (přihlášený zákazník; p_exclude = upravovaná vlastní rezervace)
CREATE OR REPLACE FUNCTION public.subscription_check_booking(p_moto_id uuid, p_start date, p_end date,
  p_exclude_booking_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated'); END IF;
  IF p_exclude_booking_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bookings WHERE id = p_exclude_booking_id AND user_id = v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN public._subscription_check(v_uid, p_moto_id, p_start, p_end, p_exclude_booking_id, 0, NULL);
END $$;

REVOKE ALL ON FUNCTION public._sub_rules(public.subscriptions, uuid, date, date, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._sub_extra_need(public.subscriptions, date, date, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._sub_moto_block(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sub_moto_block(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public._subscription_check(uuid, uuid, date, date, uuid, integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._subscription_check(uuid, uuid, date, date, uuid, integer, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.subscription_check_booking(uuid, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subscription_check_booking(uuid, date, date, uuid) TO authenticated, service_role;
