-- Sklad: pohyby se dnes naživo vůbec nezapisují. log_stock_movement posílá typy receipt / issue / correction, ale
-- inventory_movements_type_check povoluje jen in / out / adjustment / transfer; chyba se tiše spolkne. Poznámka se navíc
-- hledala ve sloupci note / notes, tabulka má `reason`. Záložka „Pohyby“ u skladové položky proto zůstává prázdná.
-- Volají ji obrazovky Velínu (výdej, přesuny, oprava stavu) a receive_stock_from_document (naskladnění z dokladu).
-- Stavy zásob funkce nemění — jen píše historii. Chyba zápisu historie nesmí shodit příjem ani výdej (jen varování v logu).
-- Přihlášený zákazník (bez řádku v admin_users) nezapíše nic. Spustitelné opakovaně, staré pohyby nedoplňuje.

CREATE OR REPLACE FUNCTION public.log_stock_movement(p_item uuid, p_type text, p_qty integer, p_note text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_admin() THEN RETURN; END IF;
  BEGIN
    INSERT INTO inventory_movements (inventory_id, type, quantity, reason, performed_by)
    VALUES (p_item,
            CASE p_type WHEN 'receipt' THEN 'in' WHEN 'issue' THEN 'out' WHEN 'correction' THEN 'adjustment' ELSE p_type END,
            p_qty, NULLIF(btrim(p_note), ''), auth.uid());
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'log_stock_movement(%, %, %): %', p_item, p_type, p_qty, SQLERRM;
  END;
END $$;

REVOKE ALL ON FUNCTION public.log_stock_movement(uuid, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_stock_movement(uuid, text, integer, text) TO authenticated, service_role;
