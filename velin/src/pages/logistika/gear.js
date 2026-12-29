// Sklad a výbava — společné slovníky a drobnosti (typy výbavy, stavy chybějících kusů, data).
import { supabase } from '../../lib/supabase'
import { localIso } from '../../lib/localDate'

// Bezpečné volání RPC: chyba i výpadek sítě → null (volající si ošetří)
export async function rpcSafe(fn, args) {
  try { const { data, error } = await supabase.rpc(fn, args); return error ? null : data } catch { return null }
}

// Skladově se NErozlišuje řidič / spolujezdec — fyzické typy výbavy (mají velikost)
const PHYSICAL_GEAR = ['helmet', 'jacket', 'pants', 'boots', 'gloves', 'balaclava']
export const physicalTypes = (types) => (types || []).filter(t => PHYSICAL_GEAR.includes(t.key))

const TYPE_LABELS = { boots: 'Boty', helmet: 'Helma', gloves: 'Rukavice', pants: 'Kalhoty', jacket: 'Bunda', balaclava: 'Kukla' }
export const tlabel = (t) => TYPE_LABELS[t] || t

// Chybějící kus: k vyřízení (= číslo v menu) → rozpracováno → vyřízeno
export const OPEN_STATUS = 'open'
export const WORKING_STATUSES = ['warehouse_filled', 'transfer_requested', 'order_created']
export const DONE_STATUSES = ['resolved', 'dismissed']
export const ACTIVE_STATUSES = [OPEN_STATUS, ...WORKING_STATUSES]
export const STATUS_LABELS = {
  open: 'K vyřízení', warehouse_filled: 'Doplněno ze skladu', transfer_requested: 'Přesun zadán',
  order_created: 'Objednáno', resolved: 'Vyřešeno', dismissed: 'Zamítnuto',
}
export const STATUS_COLORS = {
  open: '#dc2626', warehouse_filled: '#0ea5e9', transfer_requested: '#8b5cf6',
  order_created: '#f59e0b', resolved: '#16a34a', dismissed: '#64748b',
}

// „29. 12.“ — do úzkých sloupců kalendáře
export const fmtDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })
export const todayIso = () => localIso()
export const addDaysIso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return localIso(d) }

// Přepočet chybějících kusů pobočky na celý horizont — jen po akci obsluhy (jinak ho dělá server každou hodinu)
export async function recomputeBranch(branchId) {
  try { await supabase.rpc('detect_gear_shortages_for_window', { p_branch_id: branchId, p_from: todayIso(), p_to: addDaysIso(120) }) } catch { /* přepočte server */ }
}
