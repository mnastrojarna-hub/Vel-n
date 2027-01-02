// Doplňková výbava (gear_extras, gear_extras_stock — SQL 20270110c). Tabulka před nasazením SQL nemusí
// existovat → loadExtras vrátí null a záložka „Doplňky“ se vůbec neukáže.
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { SELF_SERVICE_BRANCH_TYPE } from '../../lib/latePickup'
import { NO_SIZE } from '../../lib/gearPricing'

const missingTable = e => ['42P01', 'PGRST205'].includes(e?.code) || /does not exist|could not find the table/i.test(e?.message || '')

export async function loadExtras() {
  const { data, error } = await supabase.from('gear_extras').select('*').order('sort_order').order('key')
  if (error) { if (missingTable(error)) return null; throw error }
  return data || []
}

/** Obslužné pobočky (samoobslužné doplňky nevydávají) a počty kusů {`pobočka|klíč|velikost`: ks}. */
export async function loadStock() {
  const [br, st] = await Promise.all([
    supabase.from('branches').select('id, name, type').eq('active', true).order('name'),
    supabase.from('gear_extras_stock').select('branch_id, key, size, quantity'),
  ])
  if (br.error || st.error) throw br.error || st.error
  return {
    branches: (br.data || []).filter(b => b.type !== SELF_SERVICE_BRANCH_TYPE),
    counts: Object.fromEntries((st.data || []).map(r => [stockKey(r.branch_id, r.key, r.size), r.quantity])),
  }
}

export const stockKey = (branchId, key, size) => `${branchId}|${key}|${size}`
export const extraSizes = x => (x.sizes?.length ? x.sizes : [NO_SIZE])

export async function saveExtra(key, payload) {
  const res = await debugAction('gear_extras.update', 'GearExtraModal', () =>
    supabase.from('gear_extras').update({ ...payload, updated_at: new Date().toISOString() }).eq('key', key).select('key'), { key, ...payload })
  if (res?.error) throw new Error(res.error.message)
  if (!res?.data?.length) throw new Error('Nic se neuložilo — nejspíš na to nemáte oprávnění.')
}

export async function saveStock(rows) {
  const at = new Date().toISOString()
  const res = await debugAction('gear_extras_stock.upsert', 'GearExtrasStock', () =>
    supabase.from('gear_extras_stock').upsert(rows.map(r => ({ ...r, updated_at: at })), { onConflict: 'branch_id,key,size' }), { rows })
  if (res?.error) throw new Error(res.error.message)
}
