-- =============================================================================
-- PŘEDPLATNÉ — slevové kódy a dárkové poukazy při KOUPI předplatného (1/5): sloupce a výpočet (schváleno majitelem 2026-12-17).
-- Zadání majitele 2026-12-17: slevový kód jde uplatnit všude, tedy i na předplatné (kromě kódů ze Slevomatu), stejně tak
-- dárkový poukaz. Sleva platí JEN na první období: roční platba = odečte se z roční ceny (navíc k roční slevě),
-- měsíční platba = procentní kód sníží každou splátku prvního období, pevná částka (kód / poukaz) spotřebuje první
-- splátku, pak druhou atd. Obnovení = plná cena. Vyšší tarif = doplatek z běžných cen, sleva se nepřenáší.
-- Platnost kódů hlídají STEJNÉ funkce jako u rezervací a e-shopu (_web_discount_lines → validate_promo_code /
-- validate_voucher_code vč. limitu pokusů); použití kódu se zapisuje až PŘI ZAPLACENÍ (20261218b).
-- Idempotentní, nemaže data, bez BEGIN/COMMIT. Potřebuje 20261215a01–a39. STATE po nasazení: 1, 2, 3, 6.
-- =============================================================================

-- Sleva na předplatném (zapisuje VÝHRADNĚ server: zákazník ani obsluha nemají na tabulku právo zápisu).
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS discount_codes       jsonb,                               -- [{kind, code, promo_code_id|voucher_id, discount_type, value, amount}]
  ADD COLUMN IF NOT EXISTS discount_total       numeric(12,2) NOT NULL DEFAULT 0,    -- sleva za celé první období
  ADD COLUMN IF NOT EXISTS discount_schedule    jsonb,                               -- [{seq, list, discount, rounding, amount}] (roční = 1 řádek)
  ADD COLUMN IF NOT EXISTS discount_period_no   integer,                             -- období, na které sleva platí (1)
  ADD COLUMN IF NOT EXISTS discount_consumed_at timestamptz;                         -- kdy se kódy zapsaly jako použité (zaplacení)
-- Použití kódu / poukazu na předplatném (Velín: přehled použití)
ALTER TABLE public.promo_code_usage ADD COLUMN IF NOT EXISTS subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_promo_code_usage_subscription ON public.promo_code_usage (subscription_id) WHERE subscription_id IS NOT NULL;
ALTER TABLE public.vouchers ADD COLUMN IF NOT EXISTS subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_vouchers_subscription ON public.vouchers (subscription_id) WHERE subscription_id IS NOT NULL;

-- Vyhodnocení kódů pro předplatné: stejná pravidla jako rezervace / e-shop + zákaz Slevomatu + přesný důvod odmítnutí.
-- Vrací {lines:[{kind, code, promo_code_id|voucher_id, discount_type, value}], invalid:[{code, error, message, min?}]}.
-- Kódy odmítnutí: code_invalid, code_expired, code_exhausted, code_not_yet_valid, voucher_used, slevomat_not_allowed,
-- not_applicable (kód jen na vybrané motorky), min_order, multiple_percent, rate_limited.
CREATE OR REPLACE FUNCTION public._sub_discount_eval(p_codes text[], p_base numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_codes text[] := '{}'; v_ok text[] := '{}'; v_c text; v_bad jsonb := '[]'::jsonb; v_lines jsonb := '[]'::jsonb;
  r jsonb; l jsonb; x jsonb; pc promo_codes; vo vouchers; v_err text; v_msg text;
BEGIN
  FOREACH v_c IN ARRAY COALESCE(p_codes, '{}'::text[]) LOOP
    v_c := upper(btrim(COALESCE(v_c, '')));
    CONTINUE WHEN v_c = '' OR v_c = ANY (v_codes) OR length(v_c) > 64;
    EXIT WHEN COALESCE(array_length(v_codes, 1), 0) >= 10;
    v_codes := v_codes || v_c;
  END LOOP;
  FOREACH v_c IN ARRAY v_codes LOOP
    IF EXISTS (SELECT 1 FROM promo_codes WHERE code = v_c AND source = 'slevomat') THEN
      v_bad := v_bad || jsonb_build_object('code', v_c::text, 'error', 'slevomat_not_allowed',
        'message', 'Kódy ze Slevomatu se na předplatné uplatnit nedají — platí jen na půjčení motorky.');
    ELSE
      v_ok := v_ok || v_c;
    END IF;
  END LOOP;
  r := public._web_discount_lines(v_ok, p_base, true);
  FOR l IN SELECT * FROM jsonb_array_elements(COALESCE(r->'lines', '[]'::jsonb)) LOOP
    IF l->>'kind' = 'voucher' AND EXISTS (SELECT 1 FROM vouchers WHERE id = (l->>'voucher_id')::uuid AND source = 'slevomat') THEN
      v_bad := v_bad || jsonb_build_object('code', l->>'code', 'error', 'slevomat_not_allowed',
        'message', 'Poukazy ze Slevomatu se na předplatné uplatnit nedají — platí jen na půjčení motorky.');
    ELSE
      v_lines := v_lines || jsonb_build_array(l - 'amount');
    END IF;
  END LOOP;
  -- přesný důvod místo obecného „kód není platný“ (texty hlášek vychází z validate_promo_code / validate_voucher_code)
  FOR x IN SELECT * FROM jsonb_array_elements(COALESCE(r->'invalid', '[]'::jsonb)) LOOP
    v_err := x->>'error'; v_msg := COALESCE(x->>'message', '');
    IF v_err = 'code_invalid' THEN
      SELECT * INTO pc FROM promo_codes WHERE code = x->>'code';
      IF FOUND THEN
        v_err := CASE WHEN v_msg ILIKE '%vyčerp%' OR (pc.max_uses IS NOT NULL AND pc.max_uses > 0 AND COALESCE(pc.used_count, 0) >= pc.max_uses) THEN 'code_exhausted'
                      WHEN v_msg ILIKE '%vypršel%' OR (pc.valid_to IS NOT NULL AND pc.valid_to < CURRENT_DATE) THEN 'code_expired'
                      WHEN v_msg ILIKE '%ještě není%' THEN 'code_not_yet_valid' ELSE 'code_invalid' END;
      ELSE
        SELECT * INTO vo FROM vouchers WHERE code = x->>'code';
        IF FOUND THEN
          v_err := CASE WHEN vo.status = 'redeemed' THEN 'voucher_used'
                        WHEN vo.status = 'expired' OR vo.valid_until < CURRENT_DATE THEN 'code_expired'
                        WHEN vo.status = 'active' AND vo.valid_from > CURRENT_DATE THEN 'code_not_yet_valid' ELSE 'code_invalid' END;
        END IF;
      END IF;
      v_msg := CASE v_err WHEN 'code_exhausted' THEN 'Tento kód už byl vyčerpán.' WHEN 'code_expired' THEN 'Platnost kódu vypršela.'
                 WHEN 'code_not_yet_valid' THEN 'Kód ještě neplatí.' WHEN 'voucher_used' THEN 'Tento dárkový poukaz už byl uplatněn.'
                 ELSE 'Kód neexistuje nebo už neplatí.' END;
    ELSIF v_err = 'not_applicable' THEN
      v_msg := 'Tento kód platí jen na půjčení vybraných motorek, ne na předplatné.';
    END IF;
    v_bad := v_bad || ((x - 'error' - 'message') || jsonb_build_object('error', v_err, 'message', v_msg));
  END LOOP;
  RETURN jsonb_build_object('lines', v_lines, 'invalid', v_bad);
END $$;

-- Rozpis slevy na splátky prvního období. p_list = běžná cena jedné platby (roční cena / měsíční splátka), p_n = počet
-- plateb (1 / 12). Procentní kód (nejvýš jeden) = stejné procento z KAŽDÉ platby; pevné částky v zadaném pořadí spotřebují
-- první platbu, pak druhou… Zbytek do 1 Kč se odpouští; platba kartou 1–15 Kč se dorovná na 15 Kč (stejně jako jinde
-- v systému — rozhodnutí 2026-10-16). Vrací {lines (s amount), schedule, discount, total, first_amount}.
CREATE OR REPLACE FUNCTION public._sub_discount_plan(p_list numeric, p_n integer, p_channel text, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE n int := GREATEST(COALESCE(p_n, 1), 1); cur numeric[]; i int; l jsonb; v_out jsonb := '[]'::jsonb; v_amt numeric; v_use numeric;
  v_rem numeric; v_pct boolean := false; v_sched jsonb := '[]'::jsonb; v_disc numeric := 0; v_total numeric := 0; v_round numeric; v_due numeric;
BEGIN
  cur := array_fill(COALESCE(p_list, 0), ARRAY[n]);
  FOR l IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb)) LOOP       -- procentní kód první, z plné ceny
    CONTINUE WHEN l->>'discount_type' <> 'percent' OR v_pct;
    v_pct := true;
    v_use := LEAST(round(p_list * GREATEST((l->>'value')::numeric, 0) / 100), p_list);
    FOR i IN 1..n LOOP cur[i] := cur[i] - v_use; END LOOP;
    v_out := v_out || jsonb_build_array(l || jsonb_build_object('amount', v_use * n, 'per_payment', v_use));
  END LOOP;
  FOR l IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb)) LOOP       -- pevné částky a poukazy na zbytek
    CONTINUE WHEN l->>'discount_type' = 'percent';
    v_rem := GREATEST((l->>'value')::numeric, 0); v_amt := 0;
    FOR i IN 1..n LOOP
      EXIT WHEN v_rem <= 0;
      v_use := LEAST(v_rem, cur[i]);
      cur[i] := cur[i] - v_use; v_rem := v_rem - v_use; v_amt := v_amt + v_use;
    END LOOP;
    v_out := v_out || jsonb_build_array(l || jsonb_build_object('amount', v_amt));
  END LOOP;
  FOR i IN 1..n LOOP
    v_due := cur[i];
    v_round := CASE WHEN v_due > 0 AND v_due <= 1 THEN -v_due
                    WHEN p_channel = 'card' AND v_due > 1 AND v_due < 15 THEN 15 - v_due ELSE 0 END;
    v_sched := v_sched || jsonb_build_object('seq', i, 'list', p_list, 'discount', p_list - v_due, 'rounding', v_round, 'amount', v_due + v_round);
    v_disc := v_disc + (p_list - v_due); v_total := v_total + v_due + v_round;
  END LOOP;
  RETURN jsonb_build_object('lines', v_out, 'schedule', v_sched, 'discount', v_disc, 'total', v_total,
    'first_amount', (v_sched->0->>'amount')::numeric);
END $$;

-- Platí pro běžící období předplatného sleva z koupě?
CREATE OR REPLACE FUNCTION public._sub_discount_on(s subscriptions)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT s.discount_schedule IS NOT NULL AND COALESCE(s.discount_total, 0) > 0
     AND COALESCE(s.discount_period_no, 1) = CASE WHEN s.status = 'pending' THEN 1 ELSE COALESCE(s.period_no, 1) END
$$;

-- Kolik se platí za splátku p_seq běžícího období (měsíční platba). Bez slevy = běžná splátka. Sleva je uložená jako
-- částka v Kč → po změně ceny tarifu obsluhou zůstává stejná.
CREATE OR REPLACE FUNCTION public._sub_inst_amount(s subscriptions, p_seq integer)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN s.billing = 'monthly' AND public._sub_discount_on(s) THEN
    COALESCE((SELECT GREATEST(s.monthly_price - COALESCE((e->>'discount')::numeric, 0), 0) + COALESCE((e->>'rounding')::numeric, 0)
                FROM jsonb_array_elements(s.discount_schedule) e WHERE (e->>'seq')::int = p_seq LIMIT 1), s.monthly_price)
    ELSE s.monthly_price END
$$;

-- Součet p_n splátek od splátky p_from (dlužné splátky, zesplatnění)
CREATE OR REPLACE FUNCTION public._sub_inst_sum(s subscriptions, p_from integer, p_n integer)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(sum(public._sub_inst_amount(s, g)), 0) FROM generate_series(p_from, p_from + GREATEST(COALESCE(p_n, 0), 0) - 1) g
$$;

-- Kolik celých splátek od p_from pokryje částka p_amount (ruční zápis platby, platba mimo Stripe)
CREATE OR REPLACE FUNCTION public._sub_inst_count(s subscriptions, p_from integer, p_amount numeric)
RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE n int := 0; v_left numeric := COALESCE(p_amount, 0); i int := p_from; a numeric;
BEGIN
  WHILE i <= 12 LOOP
    a := public._sub_inst_amount(s, i);
    EXIT WHEN v_left < a - 0.5;
    v_left := v_left - a; n := n + 1; i := i + 1;
    EXIT WHEN v_left <= 0.5;
  END LOOP;
  RETURN n;
END $$;

-- První platba (koupě): roční = cena období po slevě, měsíční = první splátka
CREATE OR REPLACE FUNCTION public._sub_first_due(s subscriptions)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN s.billing = 'monthly' THEN public._sub_inst_amount(s, 1)
              WHEN public._sub_discount_on(s) THEN COALESCE((s.discount_schedule->0->>'amount')::numeric, s.price_period)
              ELSE s.price_period END
$$;

-- Kolik slevy ještě zbývá na nezaplacených splátkách (upozornění před přechodem na vyšší tarif)
CREATE OR REPLACE FUNCTION public._sub_discount_left(s subscriptions)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN s.billing = 'monthly' AND public._sub_discount_on(s) THEN
    COALESCE((SELECT sum(COALESCE((e->>'discount')::numeric, 0)) FROM jsonb_array_elements(s.discount_schedule) e
               WHERE (e->>'seq')::int > COALESCE(s.installments_paid, 0)), 0) ELSE 0 END
$$;

-- Přehled slevy pro zákazníka i obsluhu (Moje předplatné, detail ve Velínu, e-maily, doklady)
CREATE OR REPLACE FUNCTION public._sub_discount_info(s subscriptions)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN s.discount_schedule IS NULL OR jsonb_array_length(COALESCE(s.discount_codes, '[]'::jsonb)) = 0 THEN NULL ELSE jsonb_build_object(
    'codes', COALESCE(s.discount_codes, '[]'::jsonb), 'total', s.discount_total, 'period_no', COALESCE(s.discount_period_no, 1),
    'active', public._sub_discount_on(s), 'consumed_at', s.discount_consumed_at,
    'list_price', CASE WHEN s.billing = 'annual' THEN s.price_period ELSE s.monthly_price * 12 END,
    'price_after', CASE WHEN s.billing = 'annual' THEN s.price_period ELSE s.monthly_price * 12 END - s.discount_total
                   + COALESCE((SELECT sum(COALESCE((e->>'rounding')::numeric, 0)) FROM jsonb_array_elements(s.discount_schedule) e), 0),
    'remaining', public._sub_discount_left(s),
    -- přechodem na vyšší tarif zbývající sleva zanikla (20261218e)
    'ended_by_upgrade', EXISTS (SELECT 1 FROM jsonb_array_elements(s.discount_schedule) e WHERE COALESCE((e->>'ended')::boolean, false)),
    'schedule', s.discount_schedule) END
$$;

-- Nabídka ceny s kódy (zákazník před koupí; edge před založením koupě). Nic nezapisuje.
-- Vrací {success, plan_code, plan_name, billing, pay_channel, currency, list_price, discount, total, first_amount,
--        codes:[řádky slev s amount], schedule:[{seq, list, discount, rounding, amount}], invalid:[]};
-- neplatný kód → success:false, error:<důvod prvního neplatného kódu>, bad_code:<kód>, message, invalid[] + cena bez
-- neplatných kódů (klient neplatný kód odebere a ukáže důvod).
CREATE OR REPLACE FUNCTION public.subscription_quote(p_plan text, p_billing text, p_pay_channel text DEFAULT 'card',
  p_codes text[] DEFAULT NULL, p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pl subscription_plans; v_disc numeric := COALESCE((public._sub_cfg()->>'annual_discount_pct')::numeric, 0);
  v_chan text := CASE WHEN p_billing = 'monthly' THEN 'card' ELSE COALESCE(p_pay_channel, 'card') END;
  v_list numeric; n int; e jsonb; p jsonb; r jsonb; b jsonb;
BEGIN
  IF auth.uid() IS NULL AND NOT public._sub_is_service() THEN RETURN jsonb_build_object('success', false, 'error', 'unauthenticated'); END IF;
  SELECT * INTO pl FROM subscription_plans WHERE code = p_plan AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'plan_unavailable'); END IF;
  IF p_billing NOT IN ('monthly','annual') OR v_chan NOT IN ('card','bank','crypto') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  v_list := CASE WHEN p_billing = 'annual' THEN public._sub_annual_price(pl.monthly_price, v_disc) ELSE pl.monthly_price END;
  n := CASE WHEN p_billing = 'annual' THEN 1 ELSE 12 END;
  e := public._sub_discount_eval(p_codes, v_list * n);
  p := public._sub_discount_plan(v_list, n, v_chan, e->'lines');
  r := jsonb_build_object('plan_code', pl.code, 'plan_name', pl.name, 'billing', p_billing, 'pay_channel', v_chan, 'currency', 'CZK',
    'monthly_price', pl.monthly_price, 'annual_discount_pct', v_disc, 'list_price', v_list * n, 'payments', n,
    'discount', p->'discount', 'total', p->'total', 'first_amount', p->'first_amount', 'codes', p->'lines',
    'schedule', p->'schedule', 'invalid', e->'invalid');
  IF jsonb_array_length(e->'invalid') > 0 THEN
    b := e->'invalid'->0;
    RETURN r || jsonb_build_object('success', false, 'error', b->>'error', 'bad_code', b->>'code', 'message', b->>'message')
             || CASE WHEN b ? 'min' THEN jsonb_build_object('params', jsonb_build_object('min', b->'min')) ELSE '{}'::jsonb END;
  END IF;
  RETURN r || jsonb_build_object('success', true);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['_sub_discount_eval(text[], numeric)','_sub_discount_plan(numeric, integer, text, jsonb)',
    '_sub_discount_on(subscriptions)','_sub_inst_amount(subscriptions, integer)','_sub_inst_sum(subscriptions, integer, integer)',
    '_sub_inst_count(subscriptions, integer, numeric)','_sub_first_due(subscriptions)','_sub_discount_left(subscriptions)',
    '_sub_discount_info(subscriptions)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.subscription_quote(text, text, text, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.subscription_quote(text, text, text, text[], text) TO authenticated, service_role;
