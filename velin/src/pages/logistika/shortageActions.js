// Chybějící kusy — kroky obsluhy. Pořadí zápisů je závazné: nejdřív odečíst ze skladu, pak přičíst pobočce,
// pak stav, nakonec přepočet. Každá funkce vrací { error } (česká věta) nebo { ok, … }.
import { supabase } from '../../lib/supabase'
import { staffErr } from '../../lib/staffError'
import { accSku, deductFromWarehouse } from '../BranchHelpers'
import { recomputeBranch } from './gear'

/** Doplnit pobočce chybějící kusy z centrálního skladu. */
export async function fillFromWarehouse(it, branchName) {
  const qty = it.deficit_qty
  const ok = await deductFromWarehouse(accSku(it.accessory_type, it.size), qty, branchName)
  if (!ok) return { error: 'Není skladem — použijte přesun z jiné pobočky nebo vytvořte objednávku.' }
  const { data: row, error: readErr } = await supabase.from('branch_accessories').select('id, quantity')
    .eq('branch_id', it.branch_id).eq('type', it.accessory_type).eq('size', it.size).maybeSingle()
  let err = readErr
  if (!err) {
    const r = row
      ? await supabase.from('branch_accessories').update({ quantity: (row.quantity || 0) + qty }).eq('id', row.id)
      : await supabase.from('branch_accessories').insert({ branch_id: it.branch_id, type: it.accessory_type, size: it.size, quantity: qty })
    err = r.error
  }
  if (err) return { error: `Ze skladu se odečetlo ${qty} ks, ale na pobočku se je nepodařilo zapsat. Doplňte je ručně v Pobočky → ${branchName || 'pobočka'} → Výbava. ${staffErr(err)}` }
  const { error } = await supabase.from('gear_shortages').update({ status: 'warehouse_filled', updated_at: new Date().toISOString() }).eq('id', it.id)
  await recomputeBranch(it.branch_id)
  return error ? { error: 'Kusy jsou na pobočce, ale stav se nepodařilo uložit: ' + staffErr(error) } : { ok: true }
}

/** Založit objednávku dodavateli (koncept) na jeden chybějící kus. */
export async function orderShortage(it) {
  const { data, error } = await supabase.rpc('create_gear_purchase_order', { p_shortage_id: it.id, p_qty: null })
  if (error) return { error: 'Objednávku nelze vytvořit: ' + staffErr(error) }
  if (data?.success) return { ok: true, orderNumber: data.order_number }
  if (data?.error === 'no_inventory_item') return { error: `Položka „${data.sku}“ není v centrálním skladu — nejdřív ji založte v záložce Sklad.` }
  if (data?.error === 'no_supplier') return { error: 'U skladové položky chybí dodavatel — doplňte ho v záložce Sklad a zkuste to znovu.' }
  return { error: 'Objednávku nelze vytvořit: ' + staffErr(data, 'neznámá chyba') }
}

/** Objednat všechno, co je k vyřízení a má skladovou položku i dodavatele. */
export async function orderAllShortages() {
  const { data, error } = await supabase.rpc('auto_order_gear_shortages')
  if (error) return { error: 'Objednávky se nepodařilo založit: ' + staffErr(error) }
  const d = data || {}
  return { ok: true, text: [`Založeno objednávek: ${d.created || 0}`, `Připojeno k už existujícím: ${d.skipped_dup || 0}`,
    `Bez skladové položky: ${d.skipped_no_item || 0}`, `Bez dodavatele: ${d.skipped_no_supplier || 0}`].map(t => `• ${t}`).join('\n') }
}

export async function setShortageStatus(it, status) {
  const now = new Date().toISOString()
  const patch = { status, updated_at: now }
  if (status === 'resolved' || status === 'dismissed') patch.resolved_at = now
  const { error } = await supabase.from('gear_shortages').update(patch).eq('id', it.id)
  return error ? { error: 'Stav se nepodařilo uložit: ' + staffErr(error) } : { ok: true }
}
