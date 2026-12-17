-- =====================================================================
-- 20261219g — „Všude kódy i poukazy“: e-shop a koupě poukazu (appka + web)
-- =====================================================================
-- NÁVRH. Vyžaduje 20261219a. Bez zapnutých přepínačů checkout_parity_* se chová přesně jako dnes
-- (appka: e-shop bere jen slevové kódy, koupě poukazu žádné; web: pokladna e-shopu kódy nemá).
-- Co přibývá po zapnutí:
--   appka (create_shop_order): dárkový poukaz v e-shopu; slevový kód při koupi poukazu (jako web);
--   web: quote_shop_discount + set_shop_order_codes pro pokladnu e-shopu (kódy i poukazy).
-- Napevno (čeká na potvrzení majitele, OTAZKY 1 a 2): poukaz ze Slevomatu jen na půjčení; dárkovým
-- poukazem nejde koupit jiný poukaz. Poukaz se uplatní celý (zbytek hodnoty propadá) — jako u rezervace.
-- Poukaz se označí jako uplatněný až při zaplacení objednávky. Idempotentní.

ALTER TABLE public.vouchers ADD COLUMN IF NOT EXISTS redeemed_order_id uuid REFERENCES public.shop_orders(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.vouchers.redeemed_order_id IS 'Objednávka e-shopu, ve které byl poukaz uplatněn (zapisuje server při zaplacení).';

-- Poukaz čeká v jiné nezaplacené objednávce (v lhůtě na zaplacení) nebo v živé rezervaci?
CREATE OR REPLACE FUNCTION public._shop_voucher_in_use(p_voucher_id uuid, p_exclude_order uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public._web_voucher_in_use(p_voucher_id, NULL) THEN RETURN true; END IF;     -- zamkne řádek poukazu
  RETURN EXISTS (SELECT 1 FROM shop_orders o
                  WHERE o.id IS DISTINCT FROM p_exclude_order
                    AND o.payment_status = 'pending' AND o.status NOT IN ('cancelled', 'refunded', 'returned')
                    AND o.created_at > now() - make_interval(mins => public._pay_hold_minutes('order'))
                    AND jsonb_typeof(o.discount_codes) = 'array'
                    AND EXISTS (SELECT 1 FROM jsonb_array_elements(o.discount_codes) l
                                 WHERE l->>'voucher_id' = p_voucher_id::text));
END $$;

-- Jeden kód, který není slevový kód: smí se v e-shopu uplatnit jako dárkový poukaz?
-- Vrací buď řádek slevy { code, voucher_id, kind, type, value }, nebo { error, code, message }.
CREATE OR REPLACE FUNCTION public._shop_voucher_line(p_code text, p_has_voucher_line boolean,
                                                    p_source text DEFAULT 'app', p_exclude_order uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_code text := upper(btrim(COALESCE(p_code, ''))); v_r jsonb; v vouchers%ROWTYPE;
BEGIN
  IF NOT public._pay_flag('checkout_parity', p_source) THEN            -- dnešní chování a dnešní text
    RETURN jsonb_build_object('error', 'voucher_not_allowed', 'code', v_code,
      'message', 'Dárkový poukaz ani poukaz ze Slevomatu nelze uplatnit v e-shopu — platí jen na půjčení motorky.');
  END IF;
  IF COALESCE(p_has_voucher_line, false) THEN
    RETURN jsonb_build_object('error', 'voucher_not_allowed', 'code', v_code,
      'message', 'Dárkovým poukazem se jiný poukaz zaplatit nedá.');
  END IF;
  v_r := public.validate_voucher_code(v_code);
  IF NOT COALESCE((v_r->>'valid')::boolean, false) OR NULLIF(v_r->>'id', '') IS NULL THEN
    RETURN jsonb_build_object('error', CASE WHEN COALESCE((v_r->>'rate_limited')::boolean, false) THEN 'rate_limited' ELSE 'code_invalid' END,
      'code', v_code, 'message', COALESCE(NULLIF(v_r->>'error', ''), 'Kód neexistuje nebo už neplatí.'));
  END IF;
  SELECT * INTO v FROM vouchers WHERE id = (v_r->>'id')::uuid;
  IF COALESCE(v.source, '') = 'slevomat' THEN
    RETURN jsonb_build_object('error', 'slevomat_not_allowed', 'code', v_code,
      'message', 'Poukaz ze Slevomatu platí jen na půjčení motorky.');
  END IF;
  IF public._shop_voucher_in_use(v.id, p_exclude_order) THEN
    RETURN jsonb_build_object('error', 'voucher_in_use', 'code', v_code,
      'message', 'Tento poukaz už čeká v jiné nezaplacené objednávce nebo rezervaci.');
  END IF;
  RETURN jsonb_build_object('code', v_code, 'voucher_id', v.id, 'kind', 'voucher', 'type', 'fixed',
                            'discount_type', 'fixed', 'value', COALESCE(v.amount, 0));
END $$;

-- Zaplacená objednávka: evidence slevových kódů (dnešní znění) + NOVĚ uplatnění dárkových poukazů
CREATE OR REPLACE FUNCTION public.record_shop_promo_usage_on_paid()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_d jsonb;
  v_pc uuid;
  v_vo uuid;
BEGIN
  IF NEW.discount_codes IS NULL OR jsonb_typeof(NEW.discount_codes) <> 'array' THEN
    RETURN NEW;
  END IF;
  FOR v_d IN SELECT * FROM jsonb_array_elements(NEW.discount_codes) LOOP
    v_vo := NULLIF(v_d->>'voucher_id', '')::uuid;
    IF v_vo IS NOT NULL THEN
      UPDATE vouchers SET status = 'redeemed', redeemed_at = now(), redeemed_by = NEW.customer_id,
             redeemed_for = 'Objednávka ' || COALESCE(NEW.order_number, NEW.id::text), redeemed_order_id = NEW.id, updated_at = now()
       WHERE id = v_vo AND status = 'active';
      IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM vouchers WHERE id = v_vo AND redeemed_order_id = NEW.id) THEN
        -- poukaz mezitím uplatněn jinde → obsluha (objednávka zůstává zaplacená)
        INSERT INTO debug_log (source, action, status, error_message, request_data)
        VALUES ('record_shop_promo_usage_on_paid', 'shop_voucher_conflict', 'warning', 'Poukaz už byl uplatněn jinde',
                jsonb_build_object('order_id', NEW.id, 'voucher_id', v_vo, 'code', v_d->>'code', 'amount', v_d->'amount'));
      END IF;
      CONTINUE;
    END IF;
    v_pc := NULLIF(v_d->>'promo_code_id', '')::uuid;
    CONTINUE WHEN v_pc IS NULL;
    IF NOT EXISTS (SELECT 1 FROM promo_code_usage
                   WHERE shop_order_id = NEW.id AND promo_code_id = v_pc) THEN
      INSERT INTO promo_code_usage (promo_code_id, customer_id, shop_order_id, discount_applied)
      VALUES (v_pc, NEW.customer_id, NEW.id, COALESCE((v_d->>'amount')::numeric, 0));
      UPDATE promo_codes SET used_count = COALESCE(used_count, 0) + 1 WHERE id = v_pc;
    END IF;
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Evidence použití nesmí zablokovat potvrzení zaplacené objednávky.
  RAISE WARNING 'record_shop_promo_usage_on_paid(%): %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$function$;

-- Appka: create_shop_order — tři úpravy platného znění na místě (zbytek funkce se nemění)
DO $do$
DECLARE v_def text;
  a1 text := E'    ELSIF EXISTS (SELECT 1 FROM vouchers WHERE upper(code) = v_code) THEN\n      RETURN jsonb_build_object(''error'',''voucher_not_allowed'',''code'', v_code,\n        ''message'',''Dárkový poukaz ani poukaz ze Slevomatu nelze uplatnit v e-shopu — platí jen na půjčení motorky.'');';
  b1 text := E'    ELSIF EXISTS (SELECT 1 FROM vouchers WHERE upper(code) = v_code) THEN\n      -- 2026-12-19: dárkový poukaz v e-shopu (pravidla v _shop_voucher_line; bez přepínače dnešní odmítnutí)\n      v_res := public._shop_voucher_line(v_code, v_has_voucher_line, ''app'');\n      IF v_res ? ''error'' THEN RETURN v_res; END IF;\n      v_fixed := v_fixed || jsonb_build_array(v_res);';
  a2 text := E'  IF COALESCE(array_length(v_codes, 1), 0) > 0 AND v_has_voucher_line THEN';
  b2 text := E'  IF COALESCE(array_length(v_codes, 1), 0) > 0 AND v_has_voucher_line\n     AND NOT public._pay_flag(''checkout_parity'', ''app'') THEN   -- 2026-12-19: se zapnutým přepínačem kód u koupě poukazu jako na webu';
  a3 text := E'  v_total := GREATEST(v_base - v_discount, 0);\n\n  IF p_shipping_address IS NOT NULL THEN';
  b3 text := E'  v_total := GREATEST(v_base - v_discount, 0);\n  -- 2026-12-19: poukaz zdarma přes kód nevydáváme (jako web: po slevě musí zbýt aspoň 15 Kč)\n  IF v_has_voucher_line AND v_discount > 0 AND v_total < 15 THEN\n    RETURN jsonb_build_object(''error'',''below_minimum'',''min'',15,\n      ''message'',''Po slevě musí zbýt k zaplacení aspoň 15 Kč.'');\n  END IF;\n\n  IF p_shipping_address IS NOT NULL THEN';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p
   WHERE p.proname = 'create_shop_order' AND p.pronamespace = 'public'::regnamespace;
  IF v_def IS NULL THEN RAISE EXCEPTION '20261219g: create_shop_order nenalezena'; END IF;
  IF position('_shop_voucher_line' IN v_def) > 0 THEN RETURN; END IF;             -- už upraveno
  IF position(a1 IN v_def) = 0 OR position(a2 IN v_def) = 0 OR position(a3 IN v_def) = 0 THEN
    RAISE EXCEPTION '20261219g: create_shop_order má jiné znění, než návrh čeká (kotvy % % %)',
      position(a1 IN v_def) > 0, position(a2 IN v_def) > 0, position(a3 IN v_def) > 0;
  END IF;
  EXECUTE replace(replace(replace(v_def, a1, b1), a2, b2), a3, b3);
END $do$;

-- Web (pokladna e-shopu): vyhodnocení kódů nad částkou — slevové kódy i dárkové poukazy
CREATE OR REPLACE FUNCTION public._shop_discount_eval(p_codes text[], p_base numeric, p_source text, p_exclude_order uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_c text; v_ok text[] := '{}'; v_bad jsonb := '[]'::jsonb; v_l jsonb; v_dl jsonb;
BEGIN
  FOREACH v_c IN ARRAY COALESCE(p_codes, '{}'::text[]) LOOP
    v_c := upper(btrim(COALESCE(v_c, '')));
    CONTINUE WHEN v_c = '' OR v_c = ANY (v_ok) OR length(v_c) > 64;
    IF EXISTS (SELECT 1 FROM promo_codes WHERE code = v_c) THEN
      IF EXISTS (SELECT 1 FROM promo_codes WHERE code = v_c AND COALESCE(source, '') = 'slevomat') THEN
        v_bad := v_bad || jsonb_build_object('code', v_c, 'error', 'slevomat_not_allowed', 'message', 'Kód ze Slevomatu platí jen na půjčení motorky.');
      ELSE v_ok := v_ok || v_c; END IF;
    ELSIF EXISTS (SELECT 1 FROM vouchers WHERE upper(code) = v_c) THEN
      v_l := public._shop_voucher_line(v_c, false, p_source, p_exclude_order);
      IF v_l ? 'error' THEN v_bad := v_bad || v_l; ELSE v_ok := v_ok || v_c; END IF;
    ELSE
      v_bad := v_bad || jsonb_build_object('code', v_c, 'error', 'code_invalid', 'message', 'Kód neexistuje nebo už neplatí.');
    END IF;
  END LOOP;
  v_dl := public._web_discount_lines(v_ok, p_base, true);
  RETURN jsonb_build_object('lines', v_dl->'lines', 'discount', (v_dl->>'discount')::numeric,
                            'invalid', v_bad || COALESCE(v_dl->'invalid', '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.quote_shop_discount(p_base numeric, p_codes text[], p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_base numeric := round(GREATEST(COALESCE(p_base, 0), 0), 2); v jsonb; v_total numeric;
  v_src text := CASE WHEN p_source IN ('web', 'app', 'app_ios') THEN p_source ELSE 'web' END;
BEGIN
  IF NOT public._pay_flag('checkout_parity', v_src) THEN
    RETURN jsonb_build_object('success', false, 'error', 'codes_not_available');
  END IF;
  v := public._shop_discount_eval(p_codes, v_base, v_src);
  v_total := GREATEST(v_base - (v->>'discount')::numeric, 0);
  RETURN jsonb_strip_nulls(jsonb_build_object('success', jsonb_array_length(v->'invalid') = 0 AND (v_total = 0 OR v_total >= 15),
    'base', v_base, 'discount', (v->>'discount')::numeric, 'total', v_total, 'discount_codes', v->'lines',
    'invalid', v->'invalid',
    'error', CASE WHEN jsonb_array_length(v->'invalid') > 0 THEN 'bad_code' WHEN v_total > 0 AND v_total < 15 THEN 'below_minimum' END,
    'message', CASE WHEN jsonb_array_length(v->'invalid') > 0 THEN v->'invalid'->0->>'message'
                    WHEN v_total > 0 AND v_total < 15 THEN 'Po slevě musí zbýt k zaplacení aspoň 15 Kč (nebo nic).' END));
END $$;

-- Web: zapsat kódy na NEZAPLACENOU objednávku zboží (hned po create_web_shop_order, před platbou).
-- Celá objednávka pokrytá slevou → potvrdí se hned (stejně jako create_shop_order v appce).
CREATE OR REPLACE FUNCTION public.set_shop_order_codes(p_order_id uuid, p_codes text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o shop_orders%ROWTYPE; v jsonb; v_base numeric; v_disc numeric; v_total numeric; v_promo uuid; v_auto boolean := false;
BEGIN
  IF NOT public._pay_flag('checkout_parity', 'web') THEN
    RETURN jsonb_build_object('success', false, 'error', 'codes_not_available');
  END IF;
  SELECT * INTO o FROM shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF NOT (COALESCE(auth.role(), '') = 'service_role' OR auth.role() IS NULL OR COALESCE(public.is_admin(), false)
          OR (auth.uid() IS NOT NULL AND o.customer_id = auth.uid())
          OR (o.customer_id IS NULL AND o.created_at > now() - interval '2 hours')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF o.payment_status <> 'pending' OR o.status <> 'new' OR o.subscription_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM bank_payment_requests r WHERE r.order_id = o.id AND r.status = 'pending')
     OR EXISTS (SELECT 1 FROM shop_order_items i WHERE i.order_id = o.id AND i.product_id IS NULL) THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');   -- zaplacená / s vyžádaným převodem / poukaz / předplatné
  END IF;
  v_base := COALESCE(o.subtotal, 0) + COALESCE(o.shipping_cost, 0);
  v := public._shop_discount_eval(p_codes, v_base, 'web', o.id);
  IF jsonb_array_length(v->'invalid') > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_code', 'code', v->'invalid'->0->>'code',
                              'message', v->'invalid'->0->>'message', 'invalid', v->'invalid');
  END IF;
  v_disc := (v->>'discount')::numeric; v_total := GREATEST(v_base - v_disc, 0);
  IF v_total > 0 AND v_total < 15 THEN
    RETURN jsonb_build_object('success', false, 'error', 'below_minimum', 'min', 15,
                              'message', 'Po slevě musí zbýt k zaplacení aspoň 15 Kč (nebo nic).');
  END IF;
  SELECT (x->>'promo_code_id')::uuid INTO v_promo FROM jsonb_array_elements(v->'lines') x WHERE x->>'promo_code_id' IS NOT NULL LIMIT 1;
  UPDATE shop_orders SET discount = v_disc, total = v_total, promo_code_id = v_promo,
         discount_codes = CASE WHEN jsonb_array_length(v->'lines') > 0 THEN v->'lines' END
   WHERE id = o.id;
  IF v_total = 0 AND v_disc > 0 THEN
    UPDATE shop_orders SET payment_status = 'paid', payment_method = 'free', confirmed_at = COALESCE(confirmed_at, now()),
           status = CASE WHEN status = 'new' THEN 'confirmed' ELSE status END
     WHERE id = o.id AND payment_status IS DISTINCT FROM 'paid';
    v_auto := true;
  END IF;
  RETURN jsonb_build_object('success', true, 'order_id', o.id, 'subtotal', o.subtotal, 'shipping_cost', o.shipping_cost,
    'discount', v_disc, 'total', v_total, 'discount_codes', v->'lines', 'auto_confirmed', v_auto);
END $$;

REVOKE ALL ON FUNCTION public._shop_voucher_in_use(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._shop_voucher_line(text, boolean, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._shop_discount_eval(text[], numeric, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_shop_promo_usage_on_paid() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quote_shop_discount(numeric, text[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_shop_order_codes(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._shop_voucher_in_use(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public._shop_voucher_line(text, boolean, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public._shop_discount_eval(text[], numeric, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.quote_shop_discount(numeric, text[], text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_shop_order_codes(uuid, text[]) TO anon, authenticated, service_role;
