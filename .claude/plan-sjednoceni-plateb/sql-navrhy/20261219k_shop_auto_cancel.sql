-- =====================================================================
-- 20261219k — Sjednocení plateb: automatické zrušení nezaplacené objednávky e-shopu + vrácení zboží na sklad
-- =====================================================================
-- NÁVRH (nepatří do supabase/migrations, dokud majitel neřekne „ano“). Potřebuje 20261219a.
-- Důvod: zboží se odečítá ze skladu už při objednání (create_shop_order / create_web_shop_order) a nezaplacenou
-- objednávku dnes nic neruší. Při lhůtě 3 h místo 7 dní by takových objednávek přibylo.
-- VÝCHOZÍ STAV = VYPNUTO: nastavení app_settings.shop_auto_cancel neexistuje → funkce nic nedělá. Zapíná obsluha
-- ve Velínu → Finance → Banka (admin_set_shop_auto_cancel). Rezerva po lhůtě 24–168 h (výchozí 24 h, pokryje
-- převod z jiné banky i nejdelší platnost platební stránky Stripe 24 h).
-- Ruší jen: stav 'new', platba 'pending', bez předplatného (to má vlastní frontu), starší než lhůta + rezerva,
-- a bez rozběhnuté platby (zaplacený / ještě platný požadavek na převod, zachycená nebo zaplacená krypto platba).
-- Vrací zboží přesně tak, jak ho create_shop_order odečetla (velikost → size_stock i stock_quantity).
-- Otevřené požadavky na převod se zruší → platba, která dorazí později, jde k obsluze (Finance → Banka).
-- Zákazníkovi se e-mail neposílá (shodně s dnešním ručním zrušením ve Velínu). Idempotentní.

CREATE OR REPLACE FUNCTION public.auto_cancel_unpaid_shop_orders()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_set jsonb; v_grace integer; v_hold integer; v_cut timestamptz; o record; it record; v_n integer := 0;
BEGIN
  SELECT value INTO v_set FROM app_settings WHERE key = 'shop_auto_cancel';
  IF v_set IS NULL OR jsonb_typeof(v_set->'enabled') IS DISTINCT FROM 'boolean' OR NOT (v_set->>'enabled')::boolean THEN
    RETURN jsonb_build_object('success', true, 'skipped', 'disabled', 'cancelled', 0);
  END IF;
  v_grace := LEAST(GREATEST(COALESCE(CASE WHEN jsonb_typeof(v_set->'grace_hours') = 'number'
                                          THEN round((v_set->>'grace_hours')::numeric)::integer END, 24), 24), 168);
  v_hold := public._pay_hold_minutes('order');
  v_cut := now() - make_interval(mins => v_hold) - make_interval(hours => v_grace);

  FOR o IN
    SELECT so.id, so.order_number FROM shop_orders so
     WHERE so.status = 'new' AND so.payment_status = 'pending' AND so.subscription_id IS NULL
       AND so.created_at < v_cut
       AND NOT EXISTS (SELECT 1 FROM bank_payment_requests r WHERE r.order_id = so.id
                         AND (r.status = 'paid' OR (r.status = 'pending' AND r.expires_at > now() - make_interval(hours => v_grace))))
       AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests c WHERE c.order_id = so.id
                         AND (c.status IN ('detected', 'paid', 'review')
                              OR (c.status = 'pending' AND c.expires_at > now() - make_interval(hours => v_grace))))
     ORDER BY so.created_at
     LIMIT 200
     FOR UPDATE OF so SKIP LOCKED
  LOOP
    FOR it IN SELECT product_id, size, quantity FROM shop_order_items WHERE order_id = o.id AND product_id IS NOT NULL LOOP
      IF it.size IS NOT NULL THEN
        UPDATE products SET
          size_stock = jsonb_set(COALESCE(size_stock, '{}'::jsonb), ARRAY[it.size],
                                 to_jsonb(COALESCE((size_stock->>it.size)::integer, 0) + COALESCE(it.quantity, 0))),
          stock_quantity = COALESCE(stock_quantity, 0) + COALESCE(it.quantity, 0)
         WHERE id = it.product_id;
      ELSE
        UPDATE products SET stock_quantity = COALESCE(stock_quantity, 0) + COALESCE(it.quantity, 0) WHERE id = it.product_id;
      END IF;
    END LOOP;

    UPDATE bank_payment_requests
       SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'objednávka automaticky zrušena (nezaplaceno)'
     WHERE order_id = o.id AND status = 'pending';

    UPDATE shop_orders
       SET status = 'cancelled', cancelled_at = now(),
           notes = COALESCE(NULLIF(notes, '') || E'\n', '')
                   || 'Automaticky zrušeno — nezaplaceno do ' || public._pay_hold_label(v_hold)
                   || ' (+ ' || v_grace || ' h rezerva); zboží vráceno na sklad.'
     WHERE id = o.id;
    v_n := v_n + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'cancelled', v_n, 'hold_minutes', v_hold, 'grace_hours', v_grace);
END $$;

-- Velín → Finance → Banka. p_enabled false = vypnout (nastavení zůstane kvůli rezervě), NULL = smazat.
CREATE OR REPLACE FUNCTION public.admin_set_shop_auto_cancel(p_enabled boolean, p_grace_hours integer DEFAULT 24)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_old jsonb; v_new jsonb;
BEGIN
  IF NOT (COALESCE(public.is_admin(), false) OR auth.role() IS NULL OR auth.role() = 'service_role') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF p_grace_hours IS NULL OR p_grace_hours < 24 OR p_grace_hours > 168 THEN
    RETURN jsonb_build_object('success', false, 'error', 'out_of_range', 'min', 24, 'max', 168);
  END IF;
  SELECT value INTO v_old FROM app_settings WHERE key = 'shop_auto_cancel';
  IF p_enabled IS NULL THEN
    DELETE FROM app_settings WHERE key = 'shop_auto_cancel';
  ELSE
    v_new := jsonb_build_object('enabled', p_enabled, 'grace_hours', p_grace_hours);
    INSERT INTO app_settings (key, value, updated_at) VALUES ('shop_auto_cancel', v_new, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  END IF;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, old_data, new_data)
  VALUES (auth.uid(), 'shop_auto_cancel_set', 'app_settings', v_old, v_new);
  RETURN jsonb_build_object('success', true, 'enabled', COALESCE(p_enabled, false), 'grace_hours', p_grace_hours);
END $$;

REVOKE ALL ON FUNCTION public.auto_cancel_unpaid_shop_orders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_shop_auto_cancel(boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auto_cancel_unpaid_shop_orders() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_shop_auto_cancel(boolean, integer) TO authenticated, service_role;

-- Každých 15 minut; bez nastavení nic nedělá.
DO $$
BEGIN
  BEGIN PERFORM cron.unschedule('shop-auto-cancel'); EXCEPTION WHEN OTHERS THEN NULL; END;
  PERFORM cron.schedule('shop-auto-cancel', '*/15 * * * *', $cron$ SELECT public.auto_cancel_unpaid_shop_orders(); $cron$);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'cron.schedule selhalo (pg_cron nedostupné?): %', SQLERRM;
END $$;
