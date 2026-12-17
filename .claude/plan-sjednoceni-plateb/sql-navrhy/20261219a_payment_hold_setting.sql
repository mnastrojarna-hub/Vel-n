-- =====================================================================
-- 20261219a — Sjednocení plateb: JEDNA lhůta na zaplacení + schopnosti kanálu
-- =====================================================================
-- NÁVRH (nepatří do supabase/migrations, dokud majitel neřekne „ano“).
-- Po nasazení se NIC nemění: nastavení app_settings.payment_hold neexistuje → _pay_hold_minutes()
-- vrací dnešní lhůty (rezervace web 4 h, appka 30 min, doplatek 60 min, e-shop / poukaz 7 dní) a
-- přepínače kanálů jsou vypnuté. Jednotnou lhůtu (výchozí 180 min) zapíná až admin_set_payment_hold()
-- z Velínu → Finance → Banka (nebo samostatný krok po nasazení edge funkcí a webu s texty z expires_at).
-- Idempotentní.

-- Přepínače kanálů (výchozí VYPNUTO; vzor crypto_payments_* / subscription_*)
INSERT INTO feature_flags (key, enabled, description) VALUES
  ('bank_payments_app', false, 'Platba QR / převodem v aplikaci (Android i základ pro iOS) + 3h okno na zaplacení a e-mail „nedokončená rezervace“ z appky. Zapnout až po vydání appky, která QR umí.'),
  ('bank_payments_app_ios', false, 'Platba QR / převodem v aplikaci pro iOS (platí jen spolu s bank_payments_app).'),
  ('checkout_parity_web', false, 'Web: slevové kódy a dárkové poukazy v pokladně e-shopu + firemní údaje u e-shopu a předplatného. Zapnout až po nahrání webu.'),
  ('checkout_parity_app', false, 'Appka: kódy i poukazy ve všech políčkách (výbava, e-shop, koupě poukazu) + firemní údaje. Zapnout až po vydání appky.'),
  ('checkout_parity_app_ios', false, 'Totéž pro iOS (platí jen spolu s checkout_parity_app).')
ON CONFLICT (key) DO NOTHING;

-- Je kanál pro danou rodinu přepínačů zapnutý? (bank_payments na webu = vždy ano — dnešní stav)
CREATE OR REPLACE FUNCTION public._pay_flag(p_family text, p_source text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN p_family NOT IN ('bank_payments', 'checkout_parity') THEN false
    WHEN p_source = 'web' THEN p_family = 'bank_payments'
         OR EXISTS (SELECT 1 FROM feature_flags WHERE key = p_family || '_web' AND enabled)
    WHEN p_source = 'app' THEN EXISTS (SELECT 1 FROM feature_flags WHERE key = p_family || '_app' AND enabled)
    WHEN p_source = 'app_ios' THEN EXISTS (SELECT 1 FROM feature_flags WHERE key = p_family || '_app' AND enabled)
         AND EXISTS (SELECT 1 FROM feature_flags WHERE key = p_family || '_app_ios' AND enabled)
    ELSE false END
$$;

-- Jednotná lhůta je zapnutá (existuje platné nastavení)?
CREATE OR REPLACE FUNCTION public._pay_hold_unified()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM app_settings WHERE key = 'payment_hold'
                   AND jsonb_typeof(value->'hold_minutes') = 'number'
                   AND (value->>'hold_minutes')::numeric BETWEEN 30 AND 2880)
$$;

-- Lhůta v minutách. p_kind: 'booking' (web rezervace / výbava), 'booking_app' (appka bez vyžádaného okna),
-- 'change' (doplatek úpravy, přidat kus), 'order' (e-shop, poukaz, předplatné). S nastavením = jedna hodnota
-- pro vše kromě 'booking_app' (stará appka si rezervaci po 30 min ruší sama → nevyžádané okno zůstává 30 min).
CREATE OR REPLACE FUNCTION public._pay_hold_minutes(p_kind text)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v integer;
BEGIN
  IF p_kind = 'booking_app' THEN RETURN 30; END IF;
  IF public._pay_hold_unified() THEN
    SELECT round((value->>'hold_minutes')::numeric)::integer INTO v FROM app_settings WHERE key = 'payment_hold';
    RETURN v;
  END IF;
  RETURN CASE p_kind WHEN 'booking' THEN 240 WHEN 'change' THEN 60 WHEN 'order' THEN 10080 ELSE 240 END;
END $$;

-- „3 hodin“ / „30 minut“ — do důvodu automatického zrušení a textů
CREATE OR REPLACE FUNCTION public._pay_hold_label(p_minutes integer)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN p_minutes IS NULL THEN ''
    WHEN p_minutes % 1440 = 0 AND p_minutes >= 2880 THEN (p_minutes / 1440)::text || ' dnů'
    WHEN p_minutes % 60 = 0 THEN (p_minutes / 60)::text || CASE WHEN p_minutes = 60 THEN ' hodiny' ELSE ' hodin' END
    ELSE p_minutes::text || ' minut' END
$$;

-- Veřejné čtení: co kanál umí (web / appka / AI agenti). Nic citlivého; platební údaje tu NEJSOU.
CREATE OR REPLACE FUNCTION public.get_payment_capabilities(p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_src text := CASE WHEN p_source IN ('web', 'app', 'app_ios') THEN p_source ELSE 'web' END;
  v_uni boolean := public._pay_hold_unified();
  v_admin boolean := COALESCE(public.is_admin(), false);          -- zkouška před zapnutím (vzor krypto)
  v_bank boolean; v_par boolean; v_app boolean := v_src <> 'web';
BEGIN
  -- appka: převod jen s jednotnou lhůtou (bez ní by server držel rezervaci 30 min)
  v_bank := CASE WHEN v_app THEN v_uni AND (public._pay_flag('bank_payments', v_src) OR v_admin) ELSE true END;
  v_par  := public._pay_flag('checkout_parity', v_src) OR v_admin;
  RETURN jsonb_build_object(
    'source', v_src,
    'hold', jsonb_build_object('unified', v_uni,
      'booking_minutes', CASE WHEN v_app AND NOT v_bank THEN 30 ELSE public._pay_hold_minutes('booking') END,
      'change_minutes', public._pay_hold_minutes('change'),
      'order_minutes', public._pay_hold_minutes('order')),
    'bank_transfer', jsonb_build_object('enabled', v_bank,
      'booking', v_bank, 'gear', v_bank, 'change', v_bank, 'gear_add', v_bank, 'shop', v_bank, 'voucher', v_bank,
      'subscription_annual', v_bank, 'subscription_payment', v_bank,
      'subscription_monthly', false, 'subscription_booking', false, 'sos', false),
    -- e-mail „nedokončená rezervace“: web vždy; appka jen s vyžádaným oknem (viz booking_pay_window)
    'abandoned_email', CASE WHEN v_app THEN v_bank ELSE true END,
    'company_invoice', jsonb_build_object(
      'booking', CASE WHEN v_app THEN v_par ELSE true END, 'gear', true,
      'voucher', CASE WHEN v_app THEN v_par ELSE true END, 'shop', v_par, 'subscription', v_par),
    -- políčko „kód“: co bere (promo = slevový kód, voucher = dárkový poukaz, slevomat = poukaz Slevomat)
    'codes', jsonb_build_object(
      'booking', jsonb_build_object('promo', true, 'voucher', true, 'slevomat', true),
      'gear', jsonb_build_object('promo', CASE WHEN v_app THEN v_par ELSE true END, 'voucher', true, 'slevomat', false),
      'shop', jsonb_build_object('promo', CASE WHEN v_app THEN true ELSE v_par END, 'voucher', v_par, 'slevomat', false),
      'voucher_order', jsonb_build_object('promo', CASE WHEN v_app THEN v_par ELSE true END, 'voucher', false, 'slevomat', false),
      'subscription', jsonb_build_object('promo', true, 'voucher', true, 'slevomat', false),
      'change', jsonb_build_object('promo', false, 'voucher', false, 'slevomat', false)));
END $$;

-- Nastavení lhůty z Velínu → Finance → Banka (30 min … 48 h). p_minutes NULL = vypnout jednotnou lhůtu.
CREATE OR REPLACE FUNCTION public.admin_set_payment_hold(p_minutes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_old jsonb;
BEGIN
  -- obsluha Velínu, server, nebo přímé připojení k DB (bez JWT)
  IF NOT (COALESCE(public.is_admin(), false) OR auth.role() IS NULL OR auth.role() = 'service_role') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  SELECT value INTO v_old FROM app_settings WHERE key = 'payment_hold';
  IF p_minutes IS NULL THEN
    DELETE FROM app_settings WHERE key = 'payment_hold';
  ELSIF p_minutes < 30 OR p_minutes > 2880 THEN
    RETURN jsonb_build_object('success', false, 'error', 'out_of_range', 'min', 30, 'max', 2880);
  ELSE
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ('payment_hold', jsonb_build_object('hold_minutes', p_minutes), now())
    ON CONFLICT (key) DO UPDATE SET value = COALESCE(app_settings.value, '{}'::jsonb) || EXCLUDED.value, updated_at = now();
  END IF;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, old_data, new_data)
  VALUES (auth.uid(), 'payment_hold_set', 'app_settings', v_old, jsonb_build_object('hold_minutes', p_minutes));
  RETURN jsonb_build_object('success', true, 'hold_minutes', p_minutes, 'unified', public._pay_hold_unified());
END $$;

REVOKE ALL ON FUNCTION public._pay_flag(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pay_hold_unified() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pay_hold_minutes(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pay_hold_label(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_payment_capabilities(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_payment_hold(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._pay_flag(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public._pay_hold_unified() TO service_role;
GRANT EXECUTE ON FUNCTION public._pay_hold_minutes(text) TO service_role;
GRANT EXECUTE ON FUNCTION public._pay_hold_label(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_payment_capabilities(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_payment_hold(integer) TO authenticated, service_role;
