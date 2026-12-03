-- =============================================================================
-- 2026-12-04 (c/3): „Přidat kus“ k výpůjčce JEN výbavy — veřejné funkce.
--  • get_gear_add_options(p_booking_id)                      — zákazník (vlastník): co jde přidat,
--    za kolik a které velikosti jsou volné. Jen čte. Existence této funkce = funkce je zapnutá
--    (web i appka podle ní tlačítko „Přidat kus“ ukážou / schovají).
--  • customer_add_gear_item(p_booking_id, p_key, p_size, p_dry_run) — zákazník (vlastník):
--      p_dry_run = true  → jen cena a proveditelnost (volá i edge process-payment před platbou);
--      p_dry_run = false → NEZAPLACENÁ rezervace nebo doplatek 0: kus se zapíše hned;
--                          ZAPLACENÁ rezervace s doplatkem: nic nezapíše, vrátí payment_required
--                          (kus zapíše až apply_paid_gear_add po připsání platby).
--  • apply_paid_gear_add(p_booking_id, p_key, p_size, p_paid, p_card_rounding, p_payment_ref, p_chg_hash)
--    — JEN service_role (edge po platbě kartou / převodem): znovu ověří proveditelnost i cenu,
--    zapíše kus + doplatek (+ dorovnání karty) se značkou platby. Opakování téže platby nic
--    nepřičte (already_applied). Zaplacená částka, která neodpovídá aktuálnímu doplatku
--    (cena se mezitím změnila) → gear_price_changed, nic se nezapíše (peníze se vracejí běžnou
--    cestou nezapsané zaplacené úpravy).
-- Vyžaduje 20261204a (_gear_add_calc) a 20261204b (_gear_add_write). Idempotentní.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_gear_add_options(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); b bookings%ROWTYPE; r gear_rental_prices%ROWTYPE; c jsonb;
  v_sd date; v_ed date; v_ss boolean; v_chk boolean; v_items jsonb := '[]'::jsonb; v_sizes jsonb;
  v_free jsonb := '{}'::jsonb; v_tracked text[] := '{}'; v_days int; v_chg int; v_mode text; v_due numeric;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR b.user_id IS DISTINCT FROM v_uid OR b.booking_kind IS DISTINCT FROM 'gear' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  -- lze vůbec přidávat? (prázdný klíč: not_editable / disabled dřív než kontrola druhu)
  c := public._gear_add_calc(b.id, '', NULL, false, false);
  IF c->>'error' IN ('not_found', 'not_editable', 'disabled') THEN
    RETURN jsonb_build_object('success', true, 'editable', false, 'reason', c->>'error', 'items', '[]'::jsonb);
  END IF;
  v_sd := (b.start_date AT TIME ZONE 'Europe/Prague')::date;
  v_ed := (b.end_date AT TIME ZONE 'Europe/Prague')::date;
  v_ss := public.branch_is_self_service(b.branch_id);
  v_chk := public._gear_stock_check_on('gear_rental');
  IF v_chk THEN   -- volné kusy pobočky v termínu (bez této rezervace) — stejný výpočet jako _gear_stock_shortfall
    SELECT COALESCE(jsonb_object_agg(f.accessory_type || ':' || public._gear_size_key(f.size),
                                     f.free - public._gear_stock_keep_free()), '{}'::jsonb),
           COALESCE(array_agg(DISTINCT f.accessory_type), '{}')
      INTO v_free, v_tracked
      FROM public.gear_stock_free(b.branch_id, v_sd, v_ed, b.id) f WHERE f.tracked;
  END IF;

  FOR r IN SELECT * FROM gear_rental_prices
            WHERE kind = 'item' AND is_active AND key = ANY (ARRAY['helmet', 'jacket', 'pants', 'gloves', 'boots'])
            ORDER BY sort_order, key LOOP
    c := public._gear_add_calc(b.id, r.key, NULL, false, false);
    CONTINUE WHEN c ? 'error';   -- druh už v rezervaci je
    v_days := (c->>'days')::int; v_chg := (c->>'charged_days')::int; v_mode := c->>'mode';
    v_due := (c->>'surcharge')::numeric;
    -- velikosti z ceníku (kus bez velikostní řady = UNI) + volno na pobočce v termínu rezervace
    SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('size', z.size,
             'available', NOT z.ss_out AND NOT z.sold_out,
             'reason', CASE WHEN z.ss_out THEN 'self_service' WHEN z.sold_out THEN 'out_of_stock' END)) ORDER BY z.o), '[]'::jsonb)
      INTO v_sizes
      FROM (SELECT u.size, u.o,
                   v_ss AND NOT public._gear_ss_size_ok(r.key, u.size) AS ss_out,
                   v_chk AND r.key = ANY (v_tracked)
                     AND COALESCE((v_free->>(r.key || ':' || public._gear_size_key(u.size)))::int, 0) < 1 AS sold_out
              FROM unnest(CASE WHEN cardinality(r.sizes) > 0 THEN r.sizes ELSE ARRAY['UNI'] END) WITH ORDINALITY u(size, o)) z;
    v_items := v_items || jsonb_build_array(jsonb_build_object('key', r.key, 'label', r.label,
      'list_price_per_day', c->'list_price_per_day', 'added_per_day', c->'added_per_day', 'new_per_day', c->'new_per_day',
      'surcharge', v_due, 'payment_required', v_mode = 'paid' AND v_due > 0,
      'amount_due', CASE WHEN v_mode = 'paid' THEN v_due ELSE 0 END,
      'forms_set', c->'forms_set', 'set_key', c->'set_key', 'set_label', c->'set_label', 'sizes', v_sizes));
  END LOOP;

  RETURN jsonb_build_object('success', true, 'editable', true, 'booking_id', b.id, 'mode', COALESCE(v_mode,
      CASE WHEN b.payment_status = 'unpaid' THEN 'unpaid' ELSE 'paid' END),
    'days', COALESCE(v_days, (v_ed - v_sd) + 1),
    'charged_days', COALESCE(v_chg, GREATEST(0, (v_ed - GREATEST(v_sd, (now() AT TIME ZONE 'Europe/Prague')::date)) + 1)),
    'old_per_day', COALESCE(b.gear_per_day, 0), 'total', COALESCE(b.total_price, 0),
    'sizes', public._gear_booking_sizes(b.id), 'stock_checked', v_chk, 'self_service', v_ss, 'items', v_items);
END $$;

CREATE OR REPLACE FUNCTION public.customer_add_gear_item(p_booking_id uuid, p_key text, p_size text,
  p_dry_run boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); b bookings%ROWTYPE; c jsonb; w jsonb; v_due numeric; v_pay boolean; v_out jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  IF p_dry_run THEN
    SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  ELSE
    SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  END IF;
  IF NOT FOUND OR b.user_id IS DISTINCT FROM v_uid OR b.booking_kind IS DISTINCT FROM 'gear' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  c := public._gear_add_calc(b.id, p_key, p_size, true, NOT p_dry_run);
  IF c ? 'error' THEN RETURN jsonb_build_object('success', false) || c; END IF;
  v_due := COALESCE((c->>'surcharge')::numeric, 0);
  v_pay := c->>'mode' = 'paid' AND v_due > 0;   -- zaplacená rezervace: kus až po zaplacení doplatku
  v_out := jsonb_build_object('key', c->'key', 'size', c->'size', 'mode', c->'mode',
    'payment_required', v_pay, 'amount_due', CASE WHEN v_pay THEN v_due ELSE 0 END, 'surcharge', v_due,
    'days', c->'days', 'charged_days', c->'charged_days',
    'list_price_per_day', c->'list_price_per_day', 'added_per_day', c->'added_per_day',
    'old_per_day', c->'old_per_day', 'new_per_day', c->'new_per_day',
    'forms_set', c->'forms_set', 'set_key', c->'set_key', 'set_label', c->'set_label',
    'old_total', c->'old_total', 'lines', c->'lines', 'from', c->'from', 'sizes', c->'to');

  IF p_dry_run THEN
    RETURN jsonb_build_object('success', true, 'dry_run', true, 'applied', false,
      'new_total', CASE WHEN c->>'mode' = 'unpaid' THEN (c->>'old_total')::numeric - COALESCE(b.card_rounding, 0) + v_due
                        ELSE (c->>'old_total')::numeric + v_due END) || v_out;
  END IF;
  IF v_pay THEN
    RETURN jsonb_build_object('success', false, 'error', 'payment_required', 'applied', false) || v_out;
  END IF;

  w := public._gear_add_write(b.id, c, 0, '{}'::jsonb, 'web');
  RETURN jsonb_build_object('success', true, 'applied', true, 'new_total', w->'new_total',
    'price_diff', w->'price_diff', 'qr_pending', c->'qr_pending') || v_out;
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false) || public._gear_rpc_failed('customer_add_gear_item', SQLSTATE, SQLERRM,
    jsonb_build_object('booking_id', p_booking_id, 'key', p_key, 'size', p_size, 'dry_run', p_dry_run));
END $$;

CREATE OR REPLACE FUNCTION public.apply_paid_gear_add(p_booking_id uuid, p_key text, p_size text,
  p_paid numeric DEFAULT NULL, p_card_rounding numeric DEFAULT 0, p_payment_ref text DEFAULT NULL,
  p_chg_hash text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE; c jsonb; w jsonb; v_due numeric; v_r numeric := 0;
  v_pref text := NULLIF(btrim(COALESCE(p_payment_ref, '')), ''); v_hash text := NULLIF(btrim(COALESCE(p_chg_hash, '')), '');
BEGIN
  -- Zámek řádku: webhook, complete_extension a fio-sync mohou tutéž platbu dokončovat současně
  -- (druhé volání počká a najde značku platby v historii).
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.booking_kind IS DISTINCT FROM 'gear' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  -- Opakování téže platby (Stripe retry, complete_extension, znovu zpracovaný pohyb Fio) → nic podruhé.
  IF v_pref IS NOT NULL AND EXISTS (
       SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.modification_history) = 'array'
                                               THEN b.modification_history ELSE '[]'::jsonb END) e
        WHERE jsonb_typeof(e) = 'object' AND e->>'payment_ref' = v_pref) THEN
    RETURN jsonb_build_object('success', true, 'already_applied', true, 'net_diff', 0, 'card_rounding', 0,
      'new_total', COALESCE(b.total_price, 0));
  END IF;

  c := public._gear_add_calc(b.id, p_key, p_size, true, true);
  IF c ? 'error' THEN RETURN jsonb_build_object('success', false) || c; END IF;
  IF c->>'mode' IS DISTINCT FROM 'paid' THEN RETURN jsonb_build_object('success', false, 'error', 'not_paid'); END IF;
  v_due := COALESCE((c->>'surcharge')::numeric, 0);

  -- Zaplaceno × aktuální doplatek: přesně, nebo minimum karty (15 Kč za doplatek do 15 Kč),
  -- nebo odpuštěný doplatek do 1 Kč. Cokoli jiného = cena se od nacenění změnila → nezapisovat.
  IF p_paid IS NOT NULL THEN
    v_r := round(p_paid - v_due, 2);
    IF NOT (abs(v_r) < 1 OR (p_paid = 15 AND v_r BETWEEN 0 AND 14) OR (p_paid = 0 AND v_r BETWEEN -1 AND 0)) THEN
      INSERT INTO debug_log(source, action, status, request_data)
      VALUES ('apply_paid_gear_add', 'gear_add_paid_mismatch', 'error',
              jsonb_build_object('booking_id', b.id, 'key', c->'key', 'due', v_due, 'paid', p_paid, 'payment_ref', v_pref));
      RETURN jsonb_build_object('success', false, 'error', 'gear_price_changed', 'amount_due', v_due, 'paid', p_paid);
    END IF;
  ELSIF COALESCE(p_card_rounding, 0) <> 0 THEN
    IF p_card_rounding BETWEEN -1 AND 14 AND v_due + p_card_rounding >= 0 THEN
      v_r := round(p_card_rounding, 2);
    ELSE
      INSERT INTO debug_log(source, action, status, request_data)
      VALUES ('apply_paid_gear_add', 'gear_add_rounding_ignored', 'error',
              jsonb_build_object('booking_id', b.id, 'due', v_due, 'card_rounding', p_card_rounding, 'payment_ref', v_pref));
    END IF;
  END IF;

  w := public._gear_add_write(b.id, c, v_r,
    jsonb_strip_nulls(jsonb_build_object('paid', p_paid, 'payment_ref', v_pref, 'chg_hash', v_hash)),
    CASE WHEN v_pref LIKE 'FIO %' THEN 'bank_transfer' ELSE 'stripe_webhook' END);
  RETURN jsonb_build_object('success', true, 'key', c->'key', 'size', c->'size', 'net_diff', v_due,
    'card_rounding', w->'card_rounding', 'new_total', w->'new_total', 'price_diff', w->'price_diff',
    'forms_set', c->'forms_set');
END $$;

REVOKE ALL ON FUNCTION public.get_gear_add_options(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_gear_add_options(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.customer_add_gear_item(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_add_gear_item(uuid, text, text, boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.apply_paid_gear_add(uuid, text, text, numeric, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_paid_gear_add(uuid, text, text, numeric, numeric, text, text) TO service_role;
