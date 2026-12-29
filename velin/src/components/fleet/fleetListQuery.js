// Dotaz seznamu flotily: všechny filtry (i „Dnes obsazené“ a období) platí PŘED stránkováním, aby seděly stránky i počet.
// Řazení podle vytížení počítá prohlížeč (lib/metrics.js) přes VŠECHNY vyhovující motorky, ne jen přes stránku.
import { supabase } from '../../lib/supabase'
import { fetchAllRows, dayNum } from '../../lib/branchFleet'
import { loadFleetData, fleetUtilization } from '../../lib/metrics'
import { NONE_ID, orLike, dayStart } from '../../pages/booking/queryParts'

export const UTIL_DAYS = 90
const SORT = { model: ['model', true], manual: ['sort_order', true], acquired_desc: ['acquired_at', false], acquired_asc: ['acquired_at', true], mileage_desc: ['mileage', false], mileage_asc: ['mileage', true] }

/** Vytížení motorek za posledních 90 dní → { moto_id: { ratio, rentedDays, availableDays, … } }. */
export async function loadUtilization() {
  const today = dayNum(new Date())
  return fleetUtilization(await loadFleetData(), { fromDay: today - UTIL_DAYS + 1, toDay: today, today }).byMoto
}

/** Motorky (i vozíky) obsazené v rozmezí dní včetně. Testovací rezervace SE počítají — kalendář motorky opravdu blokují. */
export async function occupiedMotoIds(from, to) {
  const rows = await fetchAllRows(() => supabase.from('bookings').select('id, moto_id, trailer_moto_id')
    .in('status', ['pending', 'active', 'reserved']).lt('start_date', dayStart(to, 1)).gte('end_date', dayStart(from)).order('id'))
  return new Set(rows.flatMap(b => [b.moto_id, b.trailer_moto_id]).filter(Boolean))
}

/** Jedna stránka → { data, count }. `getUtil` = funkce vracející (sdílený) slib s vytížením. */
export async function loadFleetPage({ filters: f, page, perPage, todayIso, getUtil }) {
  const sets = await Promise.all([
    f.occupiedToday ? occupiedMotoIds(todayIso, todayIso) : null,
    f.occupiedFrom && f.occupiedTo ? occupiedMotoIds(f.occupiedFrom, f.occupiedTo) : null,
  ])
  const only = sets.filter(Boolean).reduce((a, s) => (a ? new Set([...a].filter(x => s.has(x))) : s), null)
  const build = (options) => {
    let q = supabase.from('motorcycles').select('*, branches(name), image_url, images', options)
    if (f.statuses?.length > 0) q = q.in('status', f.statuses)
    else if (f.status) q = q.eq('status', f.status)
    else q = q.neq('status', 'retired')   // trvale vyřazené jen na vyžádání (filtr Stav)
    if (f.branch) q = q.eq('branch_id', f.branch)
    if (f.category) q = q.eq('category', f.category)
    if (f.search?.trim()) q = q.or(orLike(['model', 'spz'], f.search))
    if (only) q = q.in('id', only.size ? [...only] : [NONE_ID])
    const [col, ascending] = SORT[f.sort] || SORT.model
    q = q.order(col, { ascending, nullsFirst: false })
    return (col === 'model' ? q : q.order('model')).order('id')
  }
  const from = (page - 1) * perPage
  if (f.sort !== 'utilization') {
    const { data, count, error } = await build({ count: 'exact' }).range(from, from + perPage - 1)
    if (error) throw error
    return { data: data || [], count: count || 0 }
  }
  const [all, util] = await Promise.all([fetchAllRows(() => build()), getUtil()])
  const r = (m) => util[m.id]?.ratio ?? -1   // bez dat (vozík, celé období v servisu) na konec
  all.sort((a, b) => r(b) - r(a))
  return { data: all.slice(from, from + perPage), count: all.length }
}
