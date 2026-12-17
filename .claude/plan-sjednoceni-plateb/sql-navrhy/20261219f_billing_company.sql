-- =====================================================================
-- 20261219f — Firemní údaje (faktura na firmu) pro všechny druhy nákupu
-- =====================================================================
-- NÁVRH. Vyžaduje 20261219a. Doklady berou odběratele z PROFILU zákazníka (generate-invoice: rezervace,
-- objednávky e-shopu i doklady předplatného) → stačí jedna dvojice RPC nad profilem přihlášeného zákazníka
-- (předplatné web + appka, rezervace motorky v appce, e-shop a koupě poukazu v appce) a RPC nad objednávkou
-- pro nepřihlášený e-shop na webu (shop_orders.customer_company / _ico / _dic už existují).
-- Smlouvy se nemění — jsou dál na fyzickou osobu. Nabídka předplatného nově hlásí klíč company_invoice
-- (false, dokud není zapnutý přepínač checkout_parity_<kanál>). Idempotentní.

CREATE OR REPLACE FUNCTION public.get_my_billing_company()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT jsonb_build_object('success', true, 'company_name', p.company_name, 'ico', p.ico,
                           'dic', p.dic, 'company_address', p.company_address,
                           'has_company', NULLIF(btrim(COALESCE(p.company_name, '')), '') IS NOT NULL
                                       OR NULLIF(btrim(COALESCE(p.ico, '')), '') IS NOT NULL)
                     FROM profiles p WHERE p.id = auth.uid()),
                  jsonb_build_object('success', false, 'error', 'login_required'))
$$;

-- p_clear = true: firemní údaje z profilu smazat (další doklady zase na fyzickou osobu).
-- Jinak prázdné hodnoty existující údaje NEPŘEPÍŠÍ (stejně jako set_web_booking_company).
CREATE OR REPLACE FUNCTION public.set_my_billing_company(
  p_company_name text DEFAULT NULL, p_ico text DEFAULT NULL, p_dic text DEFAULT NULL,
  p_company_address text DEFAULT NULL, p_clear boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid();
  v_name text := NULLIF(left(btrim(COALESCE(p_company_name, '')), 200), '');
  v_ico  text := NULLIF(regexp_replace(COALESCE(p_ico, ''), '\s', '', 'g'), '');
  v_dic  text := NULLIF(upper(regexp_replace(COALESCE(p_dic, ''), '\s', '', 'g')), '');
  v_addr text := NULLIF(left(btrim(COALESCE(p_company_address, '')), 300), '');
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'login_required'); END IF;
  IF COALESCE(p_clear, false) THEN
    UPDATE profiles SET company_name = NULL, ico = NULL, dic = NULL, company_address = NULL WHERE id = v_uid;
    RETURN jsonb_build_object('success', true, 'cleared', true);
  END IF;
  IF v_name IS NULL AND v_ico IS NULL AND v_dic IS NULL AND v_addr IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty');
  END IF;
  IF v_ico IS NOT NULL AND v_ico !~ '^[0-9A-Za-z-]{4,16}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_ico', 'message', 'IČO nemá platný tvar.');
  END IF;
  IF v_dic IS NOT NULL AND v_dic !~ '^[A-Z0-9-]{4,20}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_dic', 'message', 'DIČ nemá platný tvar.');
  END IF;
  UPDATE profiles SET company_name = COALESCE(v_name, company_name), ico = COALESCE(v_ico, ico),
         dic = COALESCE(v_dic, dic), company_address = COALESCE(v_addr, company_address)
   WHERE id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'profile_not_found'); END IF;
  RETURN public.get_my_billing_company();
END $$;

-- Objednávka e-shopu / poukazu: firemní údaje na řádek objednávky (nezaplacená; vlastník, server,
-- nebo do 2 h od založení — stejné pravidlo jako set_shop_order_language pro nepřihlášený web).
CREATE OR REPLACE FUNCTION public.set_shop_order_company(
  p_order_id uuid, p_company_name text, p_ico text DEFAULT NULL, p_dic text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o shop_orders%ROWTYPE;
  v_name text := NULLIF(left(btrim(COALESCE(p_company_name, '')), 200), '');
  v_ico  text := NULLIF(regexp_replace(COALESCE(p_ico, ''), '\s', '', 'g'), '');
  v_dic  text := NULLIF(upper(regexp_replace(COALESCE(p_dic, ''), '\s', '', 'g')), '');
BEGIN
  SELECT * INTO o FROM shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF NOT (COALESCE(auth.role(), '') = 'service_role' OR auth.role() IS NULL OR COALESCE(public.is_admin(), false)
          OR (auth.uid() IS NOT NULL AND o.customer_id = auth.uid())
          OR (o.customer_id IS NULL AND o.created_at > now() - interval '2 hours')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF o.payment_status = 'paid' OR o.subscription_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status');
  END IF;
  IF v_ico IS NOT NULL AND v_ico !~ '^[0-9A-Za-z-]{4,16}$' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_ico'); END IF;
  IF v_dic IS NOT NULL AND v_dic !~ '^[A-Z0-9-]{4,20}$' THEN RETURN jsonb_build_object('success', false, 'error', 'bad_dic'); END IF;
  UPDATE shop_orders SET customer_company = v_name, customer_ico = v_ico, customer_dic = v_dic WHERE id = o.id;
  RETURN jsonb_build_object('success', true, 'company_name', v_name, 'ico', v_ico, 'dic', v_dic);
END $$;

-- Nabídka předplatného: klíč company_invoice (čtou ho web, appka i AI agenti). Úprava platného znění na místě.
DO $do$
DECLARE v_def text; v_old text := E'    ''cancel_pending'', true,';
  v_new text := E'    ''cancel_pending'', true,\n    ''company_invoice'', public._pay_flag(''checkout_parity'', p_source) OR COALESCE(public.is_admin(), false),  -- 2026-12-19: firemní údaje při koupi (set_my_billing_company)\n    ''pay_capabilities'', public.get_payment_capabilities(p_source),';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p
   WHERE p.proname = 'get_subscription_offer' AND p.pronamespace = 'public'::regnamespace;
  IF v_def IS NULL THEN RAISE EXCEPTION '20261219f: get_subscription_offer nenalezena'; END IF;
  IF position('''company_invoice''' IN v_def) > 0 THEN RETURN; END IF;          -- už upraveno
  IF position(v_old IN v_def) = 0 THEN RAISE EXCEPTION '20261219f: v get_subscription_offer chybí kotva cancel_pending'; END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $do$;

REVOKE ALL ON FUNCTION public.get_my_billing_company() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_my_billing_company(text, text, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_shop_order_company(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_billing_company() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_my_billing_company(text, text, text, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_shop_order_company(uuid, text, text, text) TO anon, authenticated, service_role;
