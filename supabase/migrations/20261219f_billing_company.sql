-- =====================================================================
-- 20261219f — Firemní údaje (faktura na firmu) pro všechny druhy nákupu
-- =====================================================================
-- Schváleno majitelem 2026-12-18. Vyžaduje 20261219a. Doklady berou odběratele z PROFILU zákazníka (generate-invoice: rezervace,
-- objednávky e-shopu i doklady předplatného) → stačí jedna dvojice RPC nad profilem přihlášeného zákazníka
-- (předplatné web + appka, rezervace motorky v appce, e-shop a koupě poukazu v appce) a RPC nad objednávkou
-- pro nepřihlášený e-shop na webu (shop_orders.customer_company / _ico / _dic už existují).
-- Smlouvy se nemění — jsou dál na fyzickou osobu. Nabídka předplatného nově hlásí klíč company_invoice
-- (false, dokud není zapnutý přepínač checkout_parity_<kanál>). Idempotentní; žádná úprava funkce „na místě“.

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
  -- web i appka posílají vždy všechny čtyři údaje: prázdné pole = údaj smazat (DIČ, adresa)
  UPDATE profiles SET company_name = v_name, ico = v_ico, dic = v_dic, company_address = v_addr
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

-- Nabídka předplatného: klíče company_invoice + pay_capabilities (čtou je web, appka i AI agenti).
-- CELÉ znění = stav po 20261218e (sub_discount_views) + dva nové klíče. Záměrně ne úprava „na místě“:
-- odlišné živé znění by migraci shodilo a zablokovalo autodeploy. Kdyby mezi tím vznikla novější migrace,
-- která get_subscription_offer mění, převezmi před schválením její znění a oba klíče do něj doplň.
CREATE OR REPLACE FUNCTION public.get_subscription_offer(p_source text DEFAULT 'web'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c jsonb := public._sub_cfg(); v_disc numeric := COALESCE((c->>'annual_discount_pct')::numeric, 8);
BEGIN
  RETURN jsonb_build_object(
    'sales_open', public._sub_sales_open(p_source, auth.uid()),
    'annual_discount_pct', v_disc,
    'period_months', COALESCE((c->>'period_months')::int, 12),
    'withdrawal_days', COALESCE((c->>'withdrawal_days')::int, 14),
    'cz_only', COALESCE((c->>'cz_only')::boolean, true),
    -- 2026-12-17: podmínky, které web / appka / AI agenti dřív psali natvrdo (Velín → Předplatné → Nastavení)
    'late_cancel_hours', COALESCE((c->>'late_cancel_hours')::int, 48),
    'self_service_delivery', public._sub_sd_enabled(),
    'renewal_notice_days', COALESCE(c->'renewal_notice_days', '[30,7]'::jsonb),
    'renewal_charge_days_before', COALESCE((c->>'renewal_charge_days_before')::int, 3),
    'overdue_grace_days', COALESCE((c->>'overdue_grace_days')::int, 3),
    'switch_grace_days', COALESCE((c->>'switch_grace_days')::int, 3),
    'free_cancel', true,          -- P13 A1 / F-APP4: storno zdarma platí pro všechny tarify
    'discount_codes', true,       -- 2026-12-18: koupě přijímá slevové kódy a dárkové poukazy (subscription_quote)
    'cancel_pending', true,       -- 2026-12-18: nezaplacenou koupi zákazník zruší sám (subscription_cancel_pending)
    -- 2026-12-19: firemní údaje při koupi (set_my_billing_company) + co kanál umí u plateb
    'company_invoice', public._pay_flag('checkout_parity', p_source) OR COALESCE(public.is_admin(), false),
    'pay_capabilities', public.get_payment_capabilities(p_source),
    'currency', 'CZK',
    'plans', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'code', p.code, 'name', p.name, 'monthly_price', p.monthly_price,
        'monthly_total', p.monthly_price * 12,
        'annual_price', round(p.monthly_price * 12 * (1 - v_disc / 100)),
        'annual_saving', p.monthly_price * 12 - round(p.monthly_price * 12 * (1 - v_disc / 100)),
        'max_rental_days', p.max_rental_days, 'pause_days', p.pause_days, 'staffed_branches', p.staffed_branches,
        'max_future_bookings', p.max_future_bookings, 'delivery_km_rate', p.delivery_km_rate,
        'delivery_base_fee', p.delivery_base_fee, 'translations', p.translations,
        'sold_out', (p.max_active_count IS NOT NULL AND (SELECT count(*) FROM subscriptions x WHERE x.plan_code = p.code
                      AND x.status IN ('pending','active','suspended','defaulted')) >= p.max_active_count),
        'branches', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', br.id, 'name', br.name, 'city', br.city, 'type', br.type)
                                ORDER BY br.name) FROM branches br
                               WHERE br.active IS NOT FALSE AND (p.staffed_branches OR br.type = 'samoobslužná')), '[]'::jsonb))
        ORDER BY p.sort_order) FROM subscription_plans p WHERE p.is_active), '[]'::jsonb));
END $function$;

REVOKE ALL ON FUNCTION public.get_my_billing_company() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_my_billing_company(text, text, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_shop_order_company(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_billing_company() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_my_billing_company(text, text, text, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_shop_order_company(uuid, text, text, text) TO anon, authenticated, service_role;
