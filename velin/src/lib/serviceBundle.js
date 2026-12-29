import { supabase } from './supabase'
import { TASK_BY_ID } from '../components/fleet/serviceCatalog'
import { todayIso, tomorrowIso, audit, confirmServiceStart, withBigServiceChecks } from './serviceBook'

// Sdružování servisních úkonů (zadání majitele: „servisy sdružovat, dělat najednou, ne po drobkách“).
// Společný servis = vše po termínu + vše, co je potřeba do 1 000 km (stav z get_service_due, jen podle km).
// Je-li mezi úkony velký servis, přidají se body kontroly bez km intervalu (withBigServiceChecks).

/** rows = řádky get_service_due jedné motorky → null, nebo { items: [rows], overdue, km (stav tachometru, při kterém servis udělat) } */
export function computeBundle(rows) {
  const items = (rows || []).filter(r => !r.open_log_id && (r.state === 'overdue' || r.state === 'due_soon'))
    .sort((a, b) => a.km_remaining - b.km_remaining)
  if (items.length === 0) return null
  const cur = items[0].current_km ?? 0
  return { items, overdue: items[0].state === 'overdue', km: Math.max(cur, items[0].next_km ?? cur) }
}

/** Založí JEDEN plánovaný servisní záznam se všemi úkony sdruženého servisu. Vrací null, když obsluha zruší. */
export async function planServiceBundle(motoId, rows, { date, note } = {}) {
  const items = await withBigServiceChecks(motoId, rows.map(r => ({ label: TASK_BY_ID[r.task_key]?.label || r.label, done: false, note: '', key: r.task_key || undefined })))
  const service_date = date || tomorrowIso()
  if (!(await confirmServiceStart(motoId, service_date, 'Společný servis'))) return null
  const future = service_date > todayIso()
  const { data, error } = await supabase.from('maintenance_log').insert({
    moto_id: motoId, service_type: 'regular', status: future ? 'pending' : 'in_service',
    service_date, scheduled_date: service_date, items,
    description: note || `Společný plánovaný servis (${items.length} úkonů): ${items.map(i => i.label).join(', ')}`,
  }).select('id').single()
  if (error) throw error
  await audit('service_bundle_planned', { moto_id: motoId, log_id: data?.id, tasks: rows.map(r => r.task_key) })
  return data
}

/** Řádky get_service_due seskupené podle skupiny katalogu (pořadí katalogu), pro přehledovou tabulku. */
export function groupDueByCatalogGroup(rows) {
  const order = {}
  let i = 0
  for (const t of Object.values(TASK_BY_ID)) if (!(t.group in order)) order[t.group] = { key: t.group, label: t.groupLabel, idx: i++ }
  const map = {}
  for (const r of rows || []) {
    const t = TASK_BY_ID[r.task_key]
    const g = t ? order[t.group] : { key: 'custom', label: 'Vlastní plány', idx: 999 }
    if (!map[g.key]) map[g.key] = { ...g, rows: [] }
    map[g.key].rows.push(r)
  }
  return Object.values(map).sort((a, b) => a.idx - b.idx)
}
