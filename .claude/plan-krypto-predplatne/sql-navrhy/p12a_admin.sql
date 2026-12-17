-- =============================================================================
-- PŘEDPLATNÉ p12a: obsluha ve Velínu (P2 §5 admin_subscription_*, P2 §4). Vše jen is_admin(), každá změna = událost.
-- Velín čte tabulky přímo (RLS _admin_select); tyto funkce jen zapisují.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._sub_admin_guard()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
END $$;

-- Ruční založení (hotově / převodem mimo systém): p_paid = zaplaceno hned → aktivace
CREATE OR REPLACE FUNCTION public.admin_subscription_create(p_user uuid, p_plan text, p_billing text, p_pay_channel text,
  p_paid boolean DEFAULT false, p_amount numeric DEFAULT NULL, p_method text DEFAULT 'bank', p_early_start boolean DEFAULT false,
  p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; a jsonb;
BEGIN
  PERFORM public._sub_admin_guard();
  r := public.subscription_create_pending(p_user, p_plan, p_billing, p_pay_channel, 'velin', 'cs',
         jsonb_build_object('early_start', p_early_start, 'by_admin', auth.uid()));
  IF NOT COALESCE((r->>'success')::boolean, false) THEN RETURN r; END IF;
  UPDATE subscriptions SET note = p_note WHERE id = (r->>'subscription_id')::uuid;
  IF p_paid THEN
    a := public.subscription_activate((r->>'subscription_id')::uuid, p_method, COALESCE(p_amount, (r->>'first_amount')::numeric),
           NULL, NULL, NULL, now());
    r := r || jsonb_build_object('activation', a);
  END IF;
  RETURN r;
END $$;

-- Akce: suspend | resume | end | cancel (end/cancel ruší budoucí výpůjčky zdarma)
CREATE OR REPLACE FUNCTION public.admin_subscription_action(p_id uuid, p_action text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; b record;
BEGIN
  PERFORM public._sub_admin_guard();
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  IF p_action = 'suspend' AND s.status = 'active' THEN
    -- R1-9: značka „pozastavila obsluha“ — platba ji sama nezruší, jen akce resume
    UPDATE subscriptions SET status = 'suspended', suspended_at = now(), admin_suspended = true, updated_at = now() WHERE id = p_id;
  ELSIF p_action = 'resume' AND s.status IN ('suspended','defaulted') THEN
    -- dluh na splátkách tím nemizí: hodinová úloha ho z paid_until pozná znovu (R1-7) — řeší se platbou / „zaplaceno ručně“
    UPDATE subscriptions SET status = 'active', suspended_at = NULL, overdue_since = NULL, admin_suspended = false,
           defaulted_at = NULL, updated_at = now() WHERE id = p_id;
  ELSIF p_action IN ('end','cancel') AND s.status IN ('pending','active','suspended','defaulted') THEN
    FOR b IN SELECT id FROM bookings WHERE subscription_id = p_id AND status IN ('pending','reserved') LOOP
      PERFORM public._sub_cancel_booking(b.id, 'admin_' || p_action);
    END LOOP;
    UPDATE subscriptions SET status = CASE WHEN p_action = 'end' THEN 'ended' ELSE 'cancelled' END, auto_renew = false,
           cancel_reason = COALESCE(p_note, 'admin'), ended_at = now(), updated_at = now() WHERE id = p_id;
    UPDATE shop_orders SET status = 'cancelled', cancelled_at = now()
     WHERE subscription_id = p_id AND payment_status = 'pending' AND status NOT IN ('cancelled','refunded');
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  PERFORM public._sub_event(p_id, 'admin_' || p_action, jsonb_build_object('note', p_note,
    'stripe_subscription_id', s.stripe_subscription_id), NULL, p_action IN ('end','cancel'));
  PERFORM public._sub_codes_sync(p_id);
  RETURN jsonb_build_object('success', true);
END $$;

-- Úprava kopie parametrů / platnosti (prodloužení, změna tarifu bez platby, usable_from, auto_renew).
-- Hodnoty se ověřují PŘED zápisem jako u tarifu (stejné rozsahy, dny jen celá čísla): `invalid_input` + `field` + `reason`
-- (not_a_number | not_an_integer | out_of_range | not_a_boolean | not_a_date); při odmítnutí se nezapíše nic.
-- Klíč s hodnotou null = beze změny (jen delivery_base_fee: null = běžný základ).
CREATE OR REPLACE FUNCTION public.admin_subscription_update(p_id uuid, p_fields jsonb, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s subscriptions; pl subscription_plans; f jsonb := COALESCE(p_fields, '{}'::jsonb); r record; k text; v_txt text;
  v_num numeric; v_d date;
BEGIN
  PERFORM public._sub_admin_guard();
  IF jsonb_typeof(f) <> 'object' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', 'fields'); END IF;
  SELECT * INTO s FROM subscriptions WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_lock(s.user_id);
  SELECT * INTO s FROM subscriptions WHERE id = p_id FOR UPDATE;
  FOR r IN SELECT * FROM (VALUES ('max_rental_days', 1, 60, true), ('pause_days', 0, 120, true), ('max_future_bookings', 1, 20, true),
                                 ('delivery_km_rate', 0, 999999, false), ('delivery_base_fee', 0, 99999999, false)) t(k, lo, hi, is_int) LOOP
    IF NOT f ? r.k OR jsonb_typeof(f->r.k) = 'null' THEN CONTINUE; END IF;
    v_txt := btrim(COALESCE(f->>r.k, ''));
    IF jsonb_typeof(f->r.k) NOT IN ('number','string') OR v_txt !~ '^-?[0-9]+([.][0-9]+)?$' THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', r.k, 'reason', 'not_a_number');
    END IF;
    v_num := v_txt::numeric;
    IF r.is_int AND v_num <> trunc(v_num) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', r.k, 'reason', 'not_an_integer');
    END IF;
    IF v_num < r.lo OR v_num > r.hi THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', r.k, 'reason', 'out_of_range',
        'min', r.lo, 'max', r.hi);
    END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['staffed_branches','auto_renew'] LOOP
    IF f ? k AND jsonb_typeof(f->k) NOT IN ('boolean','null') AND lower(COALESCE(f->>k, '')) NOT IN ('true','false') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'not_a_boolean');
    END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['ends_at','usable_from'] LOOP
    IF NOT f ? k OR jsonb_typeof(f->k) = 'null' THEN CONTINUE; END IF;
    BEGIN
      IF COALESCE(f->>k, '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN RAISE EXCEPTION 'bad date'; END IF;
      v_d := (f->>k)::date;
    EXCEPTION WHEN OTHERS THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'not_a_date');
    END;
    IF k = 'ends_at' AND v_d < COALESCE(s.starts_at, v_d) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'out_of_range');
    END IF;
  END LOOP;
  IF f ? 'plan_code' AND jsonb_typeof(f->'plan_code') <> 'null' THEN
    SELECT * INTO pl FROM subscription_plans WHERE code = f->>'plan_code';
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
    s.plan_code := pl.code; s.plan_name := pl.name; s.max_rental_days := pl.max_rental_days; s.pause_days := pl.pause_days;
    s.staffed_branches := pl.staffed_branches; s.max_future_bookings := pl.max_future_bookings;
    s.delivery_km_rate := pl.delivery_km_rate; s.delivery_base_fee := pl.delivery_base_fee;
  END IF;
  BEGIN
    UPDATE subscriptions SET plan_code = s.plan_code, plan_name = s.plan_name,
      max_rental_days = COALESCE((f->>'max_rental_days')::numeric::int, s.max_rental_days),
      pause_days = COALESCE((f->>'pause_days')::numeric::int, s.pause_days),
      staffed_branches = COALESCE((f->>'staffed_branches')::boolean, s.staffed_branches),
      max_future_bookings = COALESCE((f->>'max_future_bookings')::numeric::int, s.max_future_bookings),
      delivery_km_rate = COALESCE((f->>'delivery_km_rate')::numeric, s.delivery_km_rate),
      delivery_base_fee = CASE WHEN f ? 'delivery_base_fee' THEN (f->>'delivery_base_fee')::numeric ELSE s.delivery_base_fee END,
      ends_at = COALESCE((f->>'ends_at')::date, s.ends_at),
      paid_until = CASE WHEN s.billing = 'annual' AND (f->>'ends_at') IS NOT NULL THEN (f->>'ends_at')::date ELSE s.paid_until END,
      usable_from = COALESCE((f->>'usable_from')::date, s.usable_from),
      auto_renew = COALESCE((f->>'auto_renew')::boolean, s.auto_renew),
      note = COALESCE(p_note, note), updated_at = now()
    WHERE id = p_id;
  EXCEPTION WHEN check_violation OR not_null_violation OR invalid_text_representation OR numeric_value_out_of_range
              OR datetime_field_overflow OR invalid_datetime_format THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', 'fields', 'reason', 'out_of_range');
  END;
  PERFORM public._sub_event(p_id, 'admin_update', jsonb_build_object('fields', f, 'note', p_note), NULL, false);
  PERFORM public._sub_codes_sync(p_id);       -- posun konce období mění, které výpůjčky jsou podmíněné
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_subscription_debt_write_off(p_debt_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub uuid;
BEGIN
  PERFORM public._sub_admin_guard();
  UPDATE subscription_debts SET status = 'written_off', note = COALESCE(p_note, note) WHERE id = p_debt_id AND status = 'open'
  RETURNING subscription_id INTO v_sub;
  IF v_sub IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_event(v_sub, 'admin_debt_write_off', jsonb_build_object('debt_id', p_debt_id, 'note', p_note), NULL, false);
  RETURN jsonb_build_object('success', true);
END $$;

-- Potvrzení odeslané vratky (převod / krypto ručně) nebo označení selhání
CREATE OR REPLACE FUNCTION public.admin_subscription_refund_done(p_refund_id uuid, p_status text DEFAULT 'sent', p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub uuid;
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_status NOT IN ('sent','failed','cancelled') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  UPDATE subscription_refunds SET status = p_status, sent_at = CASE WHEN p_status = 'sent' THEN now() END, sent_by = auth.uid(),
         note = COALESCE(p_note, note) WHERE id = p_refund_id AND status IN ('pending','failed')
  RETURNING subscription_id INTO v_sub;
  IF v_sub IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  PERFORM public._sub_event(v_sub, 'refund_' || p_status, jsonb_build_object('refund_id', p_refund_id), NULL, p_status = 'sent');
  RETURN jsonb_build_object('success', true);
END $$;

-- Tarify a nastavení (app_settings.subscription se slučuje; netajné hodnoty). R2-13: chybějící / nesmyslná hodnota
-- = čistý kód `invalid_input` + `field`, nikdy syrová chyba databáze.
CREATE OR REPLACE FUNCTION public.admin_subscription_save_plan(p_code text, p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f jsonb := COALESCE(p_fields, '{}'::jsonb); v_new boolean; k text; v_col text; v_con text;
BEGIN
  PERFORM public._sub_admin_guard();
  IF jsonb_typeof(f) <> 'object' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', 'fields'); END IF;
  IF COALESCE(p_code, '') !~ '^[a-z0-9_]{2,30}$' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', 'code'); END IF;
  v_new := NOT EXISTS (SELECT 1 FROM subscription_plans WHERE code = p_code);
  -- povinná pole: u nového tarifu musí být, u existujícího nesmí být smazaná (null / prázdná)
  FOREACH k IN ARRAY ARRAY['monthly_price','max_rental_days','pause_days','delivery_km_rate'] LOOP
    IF (v_new AND NULLIF(btrim(COALESCE(f->>k, '')), '') IS NULL) OR (NOT v_new AND f ? k AND NULLIF(btrim(COALESCE(f->>k, '')), '') IS NULL) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'required');
    END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['name','max_future_bookings','staffed_branches','is_active','sort_order'] LOOP
    IF f ? k AND NULLIF(btrim(COALESCE(f->>k, '')), '') IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'required');
    END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['monthly_price','max_rental_days','pause_days','delivery_km_rate','max_future_bookings','max_active_count',
                           'delivery_base_fee','sort_order'] LOOP
    IF f ? k AND NULLIF(btrim(COALESCE(f->>k, '')), '') IS NOT NULL AND (f->>k) !~ '^-?[0-9]+([.][0-9]+)?$' THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'not_a_number');
    END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['max_rental_days','pause_days','max_future_bookings','max_active_count','sort_order'] LOOP
    IF f ? k AND NULLIF(btrim(COALESCE(f->>k, '')), '') IS NOT NULL AND (f->>k)::numeric <> trunc((f->>k)::numeric) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'not_an_integer');
    END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['staffed_branches','is_active'] LOOP
    IF f ? k AND jsonb_typeof(f->k) <> 'boolean' AND lower(f->>k) NOT IN ('true','false') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k, 'reason', 'not_a_boolean');
    END IF;
  END LOOP;
  IF f ? 'translations' AND jsonb_typeof(f->'translations') NOT IN ('object','null') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', 'translations');
  END IF;
  BEGIN
    IF v_new THEN
      INSERT INTO subscription_plans (code, name, monthly_price, max_rental_days, pause_days, staffed_branches, max_future_bookings,
        max_active_count, delivery_km_rate, delivery_base_fee, is_active, sort_order, translations)
      VALUES (p_code, COALESCE(f->>'name', upper(p_code)), (f->>'monthly_price')::numeric, round((f->>'max_rental_days')::numeric)::int,
        round((f->>'pause_days')::numeric)::int, COALESCE((f->>'staffed_branches')::boolean, false), COALESCE(round((f->>'max_future_bookings')::numeric)::int, 3),
        round((f->>'max_active_count')::numeric)::int, (f->>'delivery_km_rate')::numeric, (f->>'delivery_base_fee')::numeric,
        COALESCE((f->>'is_active')::boolean, true), COALESCE(round((f->>'sort_order')::numeric)::int, 0),
        COALESCE(NULLIF(f->'translations', 'null'::jsonb), '{}'::jsonb));
    ELSE       -- existující tarif: jen poslaná pole (NOT NULL sloupce by INSERT … ON CONFLICT odmítl dřív, než by došlo na úpravu)
      UPDATE subscription_plans p SET
        name = COALESCE(f->>'name', p.name),
        monthly_price = COALESCE((f->>'monthly_price')::numeric, p.monthly_price),
        max_rental_days = COALESCE(round((f->>'max_rental_days')::numeric)::int, p.max_rental_days),
        pause_days = COALESCE(round((f->>'pause_days')::numeric)::int, p.pause_days),
        staffed_branches = COALESCE((f->>'staffed_branches')::boolean, p.staffed_branches),
        max_future_bookings = COALESCE(round((f->>'max_future_bookings')::numeric)::int, p.max_future_bookings),
        max_active_count = CASE WHEN f ? 'max_active_count' THEN round((f->>'max_active_count')::numeric)::int ELSE p.max_active_count END,
        delivery_km_rate = COALESCE((f->>'delivery_km_rate')::numeric, p.delivery_km_rate),
        delivery_base_fee = CASE WHEN f ? 'delivery_base_fee' THEN (f->>'delivery_base_fee')::numeric ELSE p.delivery_base_fee END,
        is_active = COALESCE((f->>'is_active')::boolean, p.is_active),
        sort_order = COALESCE(round((f->>'sort_order')::numeric)::int, p.sort_order),
        translations = COALESCE(NULLIF(f->'translations', 'null'::jsonb), p.translations), updated_at = now()
      WHERE p.code = p_code;
    END IF;
  EXCEPTION WHEN check_violation OR not_null_violation OR invalid_text_representation OR numeric_value_out_of_range
              OR string_data_right_truncation THEN
    GET STACKED DIAGNOSTICS v_col = COLUMN_NAME, v_con = CONSTRAINT_NAME;
    -- hodnota mimo povolený rozsah (cena > 0, dny 1–60, pauza 0–120 …)
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'reason', 'out_of_range',
      'field', COALESCE(NULLIF(v_col, ''), NULLIF(regexp_replace(COALESCE(v_con, ''), '^subscription_plans_|_check$', '', 'g'), ''), 'fields'));
  END;
  RETURN jsonb_build_object('success', true, 'code', p_code, 'created', v_new);
END $$;

-- R1-12: ukládají se jen hodnoty správného typu (číslo 0–100000 / ano-ne / pole čísel); jinak invalid_input + field.
CREATE OR REPLACE FUNCTION public._sub_cfg_valid(p_def jsonb, p_val jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE x jsonb;
BEGIN
  IF p_val IS NULL OR jsonb_typeof(p_val) <> jsonb_typeof(p_def) THEN RETURN false; END IF;
  IF jsonb_typeof(p_val) = 'number' THEN RETURN (p_val #>> '{}')::numeric BETWEEN 0 AND 100000; END IF;
  IF jsonb_typeof(p_val) = 'array' THEN
    FOR x IN SELECT * FROM jsonb_array_elements(p_val) LOOP
      IF jsonb_typeof(x) <> 'number' OR NOT (x #>> '{}')::numeric BETWEEN 0 AND 100000 THEN RETURN false; END IF;
    END LOOP;
  END IF;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;

CREATE OR REPLACE FUNCTION public.admin_subscription_save_settings(p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d jsonb := public._sub_cfg_defaults(); k text; v jsonb; k2 text; v2 jsonb;
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'object' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  FOR k, v IN SELECT * FROM jsonb_each(p_value) LOOP
    IF k = 'dunning' THEN
      IF jsonb_typeof(v) <> 'object' THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k); END IF;
      FOR k2, v2 IN SELECT * FROM jsonb_each(v) LOOP
        IF (d->'dunning') ? k2 AND NOT public._sub_cfg_valid(d->'dunning'->k2, v2) THEN
          RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', 'dunning.' || k2);
        END IF;
      END LOOP;
    ELSIF d ? k THEN
      IF NOT public._sub_cfg_valid(d->k, v) OR (k = 'period_months' AND (v #>> '{}')::numeric < 1)
         OR (k = 'annual_discount_pct' AND (v #>> '{}')::numeric > 100) THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_input', 'field', k);
      END IF;
    END IF;
  END LOOP;
  IF p_value ? 'dunning' THEN      -- dunning se slučuje po klíčích (ne celý objekt přepsat)
    p_value := jsonb_set(p_value, '{dunning}', COALESCE((SELECT CASE WHEN jsonb_typeof(value->'dunning') = 'object' THEN value->'dunning' END
                                                           FROM app_settings WHERE key = 'subscription'), '{}'::jsonb) || (p_value->'dunning'));
  END IF;
  INSERT INTO app_settings (key, value) VALUES ('subscription', p_value)
  ON CONFLICT (key) DO UPDATE SET value = CASE WHEN jsonb_typeof(app_settings.value) = 'object' THEN app_settings.value ELSE '{}'::jsonb END || p_value;
  RETURN jsonb_build_object('success', true, 'value', public._sub_cfg());
END $$;

CREATE OR REPLACE FUNCTION public.admin_subscription_tester(p_user uuid, p_add boolean, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_add THEN INSERT INTO subscription_testers (user_id, note) VALUES (p_user, p_note) ON CONFLICT (user_id) DO UPDATE SET note = EXCLUDED.note;
  ELSE DELETE FROM subscription_testers WHERE user_id = p_user; END IF;
  RETURN jsonb_build_object('success', true);
END $$;

-- Úprava výpůjčky z předplatného obsluhou: stejné kontroly; p_override vědomě přebije pravidla tarifu (dostupnost ne)
CREATE OR REPLACE FUNCTION public.admin_subscription_change_booking(p_booking_id uuid, p_new_start date DEFAULT NULL,
  p_new_end date DEFAULT NULL, p_new_moto_id uuid DEFAULT NULL, p_dry_run boolean DEFAULT true, p_override boolean DEFAULT false,
  p_note text DEFAULT NULL, p_new_pickup_time time DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM public._sub_admin_guard();
  IF p_override AND NULLIF(btrim(COALESCE(p_note, '')), '') IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'note_required'); END IF;
  v := public._subscription_change_core(p_booking_id, p_new_start, p_new_end, p_new_moto_id, p_dry_run, p_new_pickup_time,
    NULL, NULL, p_override, p_note, 'admin');
  -- R2-13: výslovně říct, zda se něco zapsalo (změna vyžadující platbu zákazníka se NEzapíše)
  IF NOT COALESCE((v->>'success')::boolean, false) THEN RETURN v || jsonb_build_object('saved', false); END IF;
  IF COALESCE(p_dry_run, true) THEN RETURN v || jsonb_build_object('saved', false, 'dry_run', true); END IF;
  IF COALESCE((v->>'payment_required')::boolean, false) THEN
    RETURN v || jsonb_build_object('saved', false, 'payment_required', true, 'amount', COALESCE((v->>'net_diff')::numeric, 0));
  END IF;
  RETURN v || jsonb_build_object('saved', true);
END $$;

DO $$
DECLARE f text;
BEGIN
  REVOKE ALL ON FUNCTION public._sub_admin_guard() FROM PUBLIC, anon, authenticated;
  REVOKE ALL ON FUNCTION public._sub_cfg_valid(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public._sub_admin_guard(), public._sub_cfg_valid(jsonb, jsonb) TO service_role;
  FOREACH f IN ARRAY ARRAY['admin_subscription_create(uuid, text, text, text, boolean, numeric, text, boolean, text)',
    'admin_subscription_action(uuid, text, text)','admin_subscription_update(uuid, jsonb, text)',
    'admin_subscription_debt_write_off(uuid, text)','admin_subscription_refund_done(uuid, text, text)',
    'admin_subscription_save_plan(text, jsonb)','admin_subscription_save_settings(jsonb)','admin_subscription_tester(uuid, boolean, text)',
    'admin_subscription_change_booking(uuid, date, date, uuid, boolean, boolean, text, time)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
