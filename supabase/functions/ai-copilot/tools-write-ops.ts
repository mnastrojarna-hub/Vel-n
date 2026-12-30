// Write tools: Finance, Service, HR, E-shop, CMS, Tester
import { isMissingGearColumn } from '../_shared/agent-knowledge/gear-booking.ts';
export async function execWriteOps(name, input, sb, dryRun) {
  switch(name){
    // === FINANCE ===
    case 'update_invoice_status':
      {
        const { invoice_id, status, paid_date } = input;
        const { data: inv } = await sb.from('invoices').select('id, number, status, total').eq('id', invoice_id).single();
        if (!inv) return {
          error: 'Faktura nenalezena'
        };
        const summary = `Změna stavu faktury ${inv.number}: "${inv.status}" → "${status}"`;
        if (dryRun) return {
          status: 'preview',
          summary,
          current: inv
        };
        const upd = {
          status
        };
        if (paid_date) upd.paid_date = paid_date;
        const { error } = await sb.from('invoices').update(upd).eq('id', invoice_id);
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    case 'create_accounting_entry':
      {
        const { type, amount, description, category } = input;
        const summary = `Vytvoření účetního záznamu: ${type} ${amount} Kč — ${description || 'bez popisu'}`;
        if (dryRun) return {
          status: 'preview',
          summary,
          data: input
        };
        // category je v DB NOT NULL — bez fallbacku insert spadne
        const { error } = await sb.from('accounting_entries').insert({
          type,
          amount,
          description,
          category: category || 'ostatní',
          date: new Date().toISOString().slice(0, 10),
          created_at: new Date().toISOString()
        });
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    case 'match_delivery_note':
      {
        const { delivery_note_id, invoice_id, confidence } = input;
        const summary = `Párování dodacího listu s fakturou (confidence: ${confidence || 'manual'})`;
        if (dryRun) return {
          status: 'preview',
          summary,
          data: input
        };
        const now = new Date().toISOString();
        const [r1, r2] = await Promise.all([
          sb.from('delivery_notes').update({
            matched_invoice_id: invoice_id,
            match_method: 'ai',
            match_confidence: confidence || 1,
            matched_at: now
          }).eq('id', delivery_note_id),
          sb.from('invoices').update({
            matched_delivery_note_id: delivery_note_id
          }).eq('id', invoice_id)
        ]);
        if (r1.error) return {
          error: r1.error.message
        };
        if (r2.error) return {
          error: r2.error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    // === SERVICE ===
    case 'create_service_order':
      {
        const { moto_id, description, status: st } = input;
        const { data: moto } = await sb.from('motorcycles').select('id, model, spz').eq('id', moto_id).single();
        if (!moto) return {
          error: 'Motorka nenalezena'
        };
        const summary = `Vytvoření servisní objednávky pro ${moto.model} (${moto.spz})`;
        if (dryRun) return {
          status: 'preview',
          summary,
          motorcycle: moto
        };
        const { data, error } = await sb.from('service_orders').insert({
          moto_id,
          type: 'repair',
          notes: description || null,
          status: st || 'pending',
          created_at: new Date().toISOString()
        }).select().single();
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary,
          order_id: data?.id
        };
      }
    case 'update_service_order':
      {
        const { order_id, status: st, notes } = input;
        const { data: order } = await sb.from('service_orders').select('id, status, moto_id').eq('id', order_id).single();
        if (!order) return {
          error: 'Servisní objednávka nenalezena'
        };
        const summary = `Změna stavu servisní objednávky: "${order.status}" → "${st || order.status}"`;
        if (dryRun) return {
          status: 'preview',
          summary,
          current: order
        };
        const upd = {};
        if (st) upd.status = st;
        if (notes) upd.notes = notes;
        const { error } = await sb.from('service_orders').update(upd).eq('id', order_id);
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    case 'create_maintenance_log':
      {
        const { moto_id, service_type, description, cost, technician_id, labor_hours } = input;
        const { data: moto } = await sb.from('motorcycles').select('id, model, spz, mileage').eq('id', moto_id).single();
        if (!moto) return {
          error: 'Motorka nenalezena'
        };
        const summary = `Zápis servisu ${service_type} pro ${moto.model} (${moto.spz})${cost ? ` — ${cost} Kč` : ''}`;
        if (dryRun) return {
          status: 'preview',
          summary,
          motorcycle: moto
        };
        const { error } = await sb.from('maintenance_log').insert({
          moto_id,
          service_type,
          description,
          cost: cost || 0,
          technician_id,
          labor_hours: labor_hours || 0,
          km_at_service: moto.mileage,
          service_date: new Date().toISOString().slice(0, 10)
        });
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    // === HR ===
    case 'create_attendance':
      {
        const { employee_id, date, check_in, check_out, status: st } = input;
        const summary = `Zápis docházky: ${date} — ${st}`;
        if (dryRun) return {
          status: 'preview',
          summary,
          data: input
        };
        const { error } = await sb.from('emp_attendance').upsert({
          employee_id,
          date,
          check_in,
          check_out,
          status: st
        }, {
          onConflict: 'employee_id,date'
        });
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    case 'manage_vacation':
      {
        const { employee_id, start_date, end_date, type: vType, status: vStatus, action } = input;
        if (action === 'create') {
          const summary = `Vytvoření žádosti o dovolenou: ${start_date} — ${end_date} (${vType || 'vacation'})`;
          if (dryRun) return {
            status: 'preview',
            summary,
            data: input
          };
          const days = start_date && end_date ? Math.ceil((new Date(end_date).getTime() - new Date(start_date).getTime()) / 86400000) + 1 : 1;
          const { error } = await sb.from('emp_vacations').insert({
            employee_id,
            start_date,
            end_date,
            days,
            type: vType || 'vacation',
            status: 'pending'
          });
          if (error) return {
            error: error.message
          };
          return {
            status: 'executed',
            summary
          };
        }
        if (action === 'approve' || action === 'reject') {
          const vacId = input.vacation_id;
          if (!vacId) return {
            error: 'vacation_id je povinný pro approve/reject'
          };
          const { data: vac } = await sb.from('emp_vacations').select('id, status, employee_id').eq('id', vacId).single();
          if (!vac) return {
            error: 'Dovolená nenalezena'
          };
          const summary = `${action === 'approve' ? 'Schválení' : 'Zamítnutí'} dovolené #${vacId.slice(-6)}`;
          if (dryRun) return {
            status: 'preview',
            summary,
            current: vac
          };
          const { error } = await sb.from('emp_vacations').update({
            status: action === 'approve' ? 'approved' : 'rejected'
          }).eq('id', vacId);
          if (error) return {
            error: error.message
          };
          return {
            status: 'executed',
            summary
          };
        }
        return {
          error: `Nepodporovaná akce: ${action}`
        };
      }
    case 'manage_shifts':
      {
        const { employee_id, date, shift_type, branch_id } = input;
        const summary = `Plánování směny: ${date} — ${shift_type}`;
        if (dryRun) return {
          status: 'preview',
          summary,
          data: input
        };
        const { error } = await sb.from('emp_shifts').upsert({
          employee_id,
          date,
          shift_type,
          branch_id
        }, {
          onConflict: 'employee_id,date'
        });
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    // === ESHOP ===
    case 'update_shop_order':
      {
        const { order_id, status: st, notes } = input;
        const { data: order } = await sb.from('shop_orders').select('id, order_number, status').eq('id', order_id).single();
        if (!order) return {
          error: 'Objednávka nenalezena'
        };
        const summary = `Změna stavu objednávky ${order.order_number}: "${order.status}" → "${st}"`;
        if (dryRun) return {
          status: 'preview',
          summary,
          current: order
        };
        const upd = {
          status: st
        };
        if (notes) upd.notes = notes;
        const { error } = await sb.from('shop_orders').update(upd).eq('id', order_id);
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    case 'update_product':
      {
        const { product_id, ...fields } = input;
        const { data: prod } = await sb.from('products').select('id, name, price, stock_quantity').eq('id', product_id).single();
        if (!prod) return {
          error: 'Produkt nenalezen'
        };
        const changes = Object.keys(fields).filter((k)=>fields[k] !== undefined);
        const summary = `Úprava produktu "${prod.name}": ${changes.join(', ')}`;
        if (dryRun) return {
          status: 'preview',
          summary,
          current: prod,
          changes: fields
        };
        const { error } = await sb.from('products').update(fields).eq('id', product_id);
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    case 'create_promo_code':
      {
        const { code, type: pType, discount_value, max_uses, valid_to } = input;
        const summary = `Vytvoření promo kódu "${code}": ${pType} ${discount_value}${pType === 'percent' ? '%' : ' Kč'}`;
        if (dryRun) return {
          status: 'preview',
          summary,
          data: input
        };
        // Reálné sloupce: value + active (NE discount_value/is_active)
        const { error } = await sb.from('promo_codes').insert({
          code,
          type: pType,
          value: discount_value,
          max_uses: max_uses || 100,
          valid_to,
          active: true
        });
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    // === PROCUREMENT ===
    case 'create_purchase_order':
      {
        const { supplier_id, items, notes } = input;
        const { data: supplier } = supplier_id ? await sb.from('suppliers').select('id, name').eq('id', supplier_id).single() : {
          data: null
        };
        const summary = `Vytvoření nákupní objednávky${supplier ? ` pro ${supplier.name}` : ''}`;
        if (dryRun) return {
          status: 'preview',
          summary,
          supplier,
          items
        };
        const { data: po, error } = await sb.from('purchase_orders').insert({
          supplier_id,
          notes,
          status: 'draft',
          created_at: new Date().toISOString()
        }).select().single();
        if (error) return {
          error: error.message
        };
        if (items && Array.isArray(items)) {
          for (const it of items){
            const { error: itemErr } = await sb.from('purchase_order_items').insert({
              order_id: po.id,
              inventory_id: it.inventory_id || it.item_id,
              quantity: it.quantity,
              unit_price: it.unit_price ?? 0
            });
            if (itemErr) return {
              error: `Objednávka založena bez položky: ${itemErr.message}`,
              order_id: po.id
            };
          }
        }
        return {
          status: 'executed',
          summary,
          order_id: po.id
        };
      }
    case 'create_inventory_movement':
      {
        const { item_id, type: mType, quantity, notes } = input;
        const { data: item } = await sb.from('inventory').select('id, name, stock').eq('id', item_id).single();
        if (!item) return {
          error: 'Skladová položka nenalezena'
        };
        const summary = `Pohyb skladu: ${mType} ${quantity}× "${item.name}" (aktuální: ${item.stock})`;
        if (dryRun) return {
          status: 'preview',
          summary,
          current: item
        };
        // Sloupce a typy podle tabulky: inventory_id, reason, type in / out / adjustment
        const dbType = mType === 'receipt' ? 'in' : mType === 'issue' ? 'out' : 'adjustment';
        const { error } = await sb.from('inventory_movements').insert({
          inventory_id: item_id,
          type: dbType,
          quantity,
          reason: notes || null
        });
        if (error) return {
          error: error.message
        };
        const newStock = mType === 'receipt' ? item.stock + quantity : item.stock - quantity;
        await sb.from('inventory').update({
          stock: newStock
        }).eq('id', item_id);
        return {
          status: 'executed',
          summary
        };
      }
    // === CMS ===
    case 'update_app_setting':
      {
        const { key, value } = input;
        const summary = `Změna nastavení "${key}"`;
        // Tajné a přístupové klíče asistent nemění (audit 2026-12-25).
        if (/^(service_role_key|cms_admin_token)$/.test(String(key || '').trim())) return {
          error: 'Toto nastavení nelze měnit přes asistenta.'
        };
        if (dryRun) return {
          status: 'preview',
          summary,
          key,
          new_value: value
        };
        let parsedValue;
        try {
          parsedValue = JSON.parse(value);
        } catch  {
          parsedValue = value;
        }
        const { error } = await sb.from('app_settings').upsert({
          key,
          value: parsedValue
        }, {
          onConflict: 'key'
        });
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    case 'update_feature_flag':
      {
        const { flag_name, enabled } = input;
        const summary = `Feature flag "${flag_name}": ${enabled ? 'ZAPNUTO' : 'VYPNUTO'}`;
        if (dryRun) return {
          status: 'preview',
          summary
        };
        const { data: byKey } = await sb.from('feature_flags').select('id').eq('key', flag_name).limit(1);
        const flagId = byKey?.[0]?.id;
        if (!flagId) return {
          error: `Feature flag "${flag_name}" nenalezen`
        };
        const { error } = await sb.from('feature_flags').update({
          enabled
        }).eq('id', flagId);
        if (error) return {
          error: error.message
        };
        return {
          status: 'executed',
          summary
        };
      }
    // === TESTER ===
    case 'generate_test_report':
      {
        const { scope, depth } = input;
        const summary = `Testovací report: ${scope} (${depth || 'standard'})`;
        // Tester always runs (no dryRun needed - read-only analysis)
        const checks = [];
        if (scope === 'all' || scope === 'bookings') {
          const { count: orphaned } = await sb.from('bookings').select('id', {
            count: 'exact',
            head: true
          }).is('user_id', null);
          // Výpůjčka JEN VÝBAVY (booking_kind='gear') nemá motorku záměrně — do anomálie „bez motorky“ nepatří.
          const noMotoR = await sb.from('bookings').select('id', {
            count: 'exact',
            head: true
          }).is('moto_id', null).neq('booking_kind', 'gear');
          // Bez migrace 20261023a (sloupec booking_kind chybí) gear řádky neexistují → počet jako dřív.
          const { count: noMoto } = noMotoR.error && isMissingGearColumn(noMotoR.error) ? await sb.from('bookings').select('id', {
            count: 'exact',
            head: true
          }).is('moto_id', null) : noMotoR;
          const { count: gearOnly } = await sb.from('bookings').select('id', {
            count: 'exact',
            head: true
          }).eq('booking_kind', 'gear');
          checks.push({
            area: 'bookings',
            orphaned_bookings: orphaned || 0,
            no_moto_bookings: noMoto || 0,
            gear_only_bookings: gearOnly || 0
          });
        }
        if (scope === 'all' || scope === 'fleet') {
          const { count: noPrice } = await sb.from('motorcycles').select('id', {
            count: 'exact',
            head: true
          }).is('price_weekday', null).neq('status', 'retired');
          const { count: noBranch } = await sb.from('motorcycles').select('id', {
            count: 'exact',
            head: true
          }).is('branch_id', null).neq('status', 'retired');
          checks.push({
            area: 'fleet',
            no_price: noPrice || 0,
            no_branch: noBranch || 0
          });
        }
        if (scope === 'all' || scope === 'finance') {
          // „Nezaplaceno" = zálohovky (advance/proforma) bez zrušení — status 'unpaid' v DB neexistuje
          const { count: unpaid } = await sb.from('invoices').select('id', {
            count: 'exact',
            head: true
          }).in('type', [
            'advance',
            'proforma',
            'shop_proforma'
          ]).not('status', 'in', '(cancelled,refunded,paid)');
          checks.push({
            area: 'finance',
            proforma_awaiting_payment: unpaid || 0
          });
        }
        return {
          status: 'executed',
          summary,
          checks
        };
      }
    case 'check_data_integrity':
      {
        const { table } = input;
        const issues = [];
        if (table === 'all' || table === 'bookings') {
          // Překryv motorky — jen řádky S motorkou (výpůjčka jen výbavy má moto_id NULL a překryv s ní je povolený)
          const { data: dups } = await sb.from('bookings').select('id, user_id, moto_id, start_date, end_date, status').in('status', [
            'active',
            'reserved'
          ]).not('moto_id', 'is', null).order('moto_id');
          const seen = {};
          for (const b of dups || []){
            const k = `${b.moto_id}_${b.start_date}`;
            if (seen[k]) issues.push({
              type: 'overlap',
              table: 'bookings',
              ids: [
                seen[k],
                b.id
              ]
            });
            seen[k] = b.id;
          }
        }
        if (table === 'all' || table === 'profiles') {
          const { count: noName } = await sb.from('profiles').select('id', {
            count: 'exact',
            head: true
          }).is('full_name', null);
          if ((noName || 0) > 0) issues.push({
            type: 'missing_data',
            table: 'profiles',
            field: 'full_name',
            count: noName
          });
        }
        return {
          status: 'executed',
          summary: `Kontrola integrity: ${table}`,
          issues,
          issues_count: issues.length
        };
      }
    default:
      return null;
  }
}
