-- „Chybí kus“ → objednávka výbavy: funkce zapisovaly do sloupců, které tabulky nemají (order_number, item_id),
-- takže objednávka nikdy nevznikla. Oprava = správný sloupec inventory_id, číslo objednávky do poznámky,
-- „odesláno“ = stav ordered. Vzniká dál jen koncept; dodavateli se nic neposílá.
CREATE OR REPLACE FUNCTION public._create_gear_po(p_shortage_id uuid, p_qty integer DEFAULT NULL) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare v_sh record; v_inv record; v_qty int; v_order uuid; v_num text;
begin
  select * into v_sh from gear_shortages where id=p_shortage_id;
  if not found then return jsonb_build_object('success',false,'error','not_found'); end if;
  v_qty := coalesce(p_qty, v_sh.deficit_qty);
  if v_qty <= 0 then return jsonb_build_object('success',false,'error','no_deficit'); end if;
  select * into v_inv from inventory where sku='prislusenstvi-'||v_sh.accessory_type||'-'||v_sh.size limit 1;
  if not found then return jsonb_build_object('success',false,'error','no_inventory_item',
    'sku','prislusenstvi-'||v_sh.accessory_type||'-'||v_sh.size); end if;
  if v_inv.supplier_id is null then return jsonb_build_object('success',false,'error','no_supplier',
    'inventory_item_id',v_inv.id); end if;

  v_num := 'PO-'||to_char(now(),'YYYYMMDD-HH24MISS')||'-'||substr(md5(random()::text),1,4);
  insert into purchase_orders(supplier_id, status, total_amount, notes)
    values(v_inv.supplier_id, 'draft', v_qty*coalesce(v_inv.unit_price,0),
      v_num||' · Auto z deficitu výbavy: '||v_sh.accessory_type||' '||v_sh.size) returning id into v_order;
  insert into purchase_order_items(order_id, inventory_id, quantity, unit_price)
    values(v_order, v_inv.id, v_qty, coalesce(v_inv.unit_price,0));
  update gear_shortages set status='order_created', purchase_order_id=v_order, updated_at=now() where id=p_shortage_id;
  return jsonb_build_object('success',true,'order_id',v_order,'order_number',v_num);
end $$;

DO $do$
DECLARE d text := pg_get_functiondef('public.auto_order_gear_shortages()'::regprocedure);
BEGIN
  IF position('inv.id=poi.item_id' IN d) > 0 THEN
    EXECUTE replace(replace(d, 'inv.id=poi.item_id', 'inv.id=poi.inventory_id'),
      $a$po.status in ('draft','sent')$a$, $b$po.status in ('draft','pending_approval','approved','ordered')$b$);
  ELSIF position('inv.id=poi.inventory_id' IN d) = 0 THEN
    RAISE EXCEPTION 'auto_order_gear_shortages: nenalezen řádek k úpravě';
  END IF;
END $do$;
