-- E-shop (majitel 2026-12-29): zrušení objednávky ve Velínu vrátí zboží na sklad.
-- Kusy se odečtou už při vzniku objednávky (create_web_shop_order / create_shop_order). Automatické rušení nezaplacených je
-- vracelo, ruční zrušení ve Velínu ne — sklad tak po každém zrušení ukazoval míň, než kolik ho je.
--  1) admin_cancel_shop_orders — zruší vybrané objednávky a vrátí zboží. Už zrušené, doručené a vrácené přeskočí (dvojí
--     klepnutí tedy nic nevrátí dvakrát). Odeslané zboží se vrací na sklad jen s p_restock_shipped (balík se opravdu vrátil).
--     Peníze ani poukazy neřeší — ty má obsluha vedle v detailu objednávky.
--  2) k jedné objednávce smí být víc dobropisů (víc částečných vratek); ostatní doklady dál po jednom.

CREATE OR REPLACE FUNCTION public.admin_cancel_shop_orders(p_ids uuid[], p_restock_shipped boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o record; it record; v_back boolean; v_qty integer; v_items integer := 0; v_done integer := 0; v_skipped integer := 0;
BEGIN
  IF NOT (COALESCE(public.is_admin(), false) OR auth.role() IS NULL OR auth.role() = 'service_role') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  FOR o IN SELECT id, order_number, status FROM shop_orders WHERE id = ANY(COALESCE(p_ids, '{}'::uuid[])) ORDER BY id FOR UPDATE LOOP
    IF o.status IN ('cancelled', 'delivered', 'returned', 'refunded') THEN v_skipped := v_skipped + 1; CONTINUE; END IF;
    v_back := o.status <> 'shipped' OR COALESCE(p_restock_shipped, false);
    v_qty := 0;
    IF v_back THEN
      FOR it IN SELECT product_id, NULLIF(size, '') AS size, COALESCE(quantity, 0) AS quantity FROM shop_order_items
                 WHERE order_id = o.id AND product_id IS NOT NULL ORDER BY product_id LOOP
        UPDATE products
           SET size_stock = CASE WHEN it.size IS NULL OR COALESCE(array_length(sizes, 1), 0) = 0 THEN size_stock
                                 ELSE jsonb_set(COALESCE(size_stock, '{}'::jsonb), ARRAY[it.size],
                                                to_jsonb(COALESCE((size_stock->>it.size)::integer, 0) + it.quantity)) END,
               stock_quantity = COALESCE(stock_quantity, 0) + it.quantity
         WHERE id = it.product_id;
        v_qty := v_qty + it.quantity;
      END LOOP;
    END IF;
    UPDATE bank_payment_requests SET status = 'cancelled', note = COALESCE(note || ' · ', '') || 'objednávku zrušila obsluha'
     WHERE order_id = o.id AND status = 'pending';
    UPDATE shop_orders
       SET status = 'cancelled', cancelled_at = now(),
           notes = COALESCE(NULLIF(notes, '') || E'\n', '') || 'Zrušila obsluha ' || to_char(now() AT TIME ZONE 'Europe/Prague', 'FMDD. FMMM. YYYY')
                   || CASE WHEN v_qty > 0 THEN '; na sklad se vrátilo ' || v_qty || ' ks.' WHEN NOT v_back THEN '; zboží bylo odeslané, na sklad se nevrátilo.' ELSE '.' END
     WHERE id = o.id;
    INSERT INTO admin_audit_log (admin_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (auth.uid(), 'shop_order_cancelled', 'shop_orders', o.id, jsonb_build_object('status', o.status),
            jsonb_build_object('status', 'cancelled', 'restocked', v_qty, 'order_number', o.order_number));
    v_done := v_done + 1; v_items := v_items + v_qty;
  END LOOP;
  RETURN jsonb_build_object('success', true, 'cancelled', v_done, 'restocked', v_items, 'skipped', v_skipped);
END $$;

REVOKE ALL ON FUNCTION public.admin_cancel_shop_orders(uuid[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancel_shop_orders(uuid[], boolean) TO authenticated, service_role;

DROP INDEX IF EXISTS public.uq_invoices_active_order_type;
CREATE UNIQUE INDEX uq_invoices_active_order_type ON public.invoices USING btree (order_id, type)
  WHERE order_id IS NOT NULL AND status <> 'cancelled' AND type <> 'credit_note';

-- NÁVRAT: DROP FUNCTION public.admin_cancel_shop_orders(uuid[], boolean); index znovu bez podmínky `type <> 'credit_note'`
-- (jen dokud žádná objednávka nemá dva dobropisy).
