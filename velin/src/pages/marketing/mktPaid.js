// Zaplacené rezervace a návštěvnost webu — jedno počítání pro všechny pohledy Výsledků.
import { supabase } from '../../lib/supabase'
import { fetchAllResult } from '../../lib/branchFleet'
import { isRealizedBooking } from '../../lib/revenueUtils'
import { withSubCols, isSubBooking } from '../../lib/subBookings'

export const PAID_HINT = 'Zaplacená rezervace = zaplacená, nezrušená a ne testovací. Počítá se ke dni, kdy vznikla. Výpůjčky z předplatného se počítají zvlášť.'
/** Dny 'YYYY-MM-DD' (oba včetně) → okamžiky pro dotaz. Konec je začátek dalšího dne (nic nevypadne ani nepřebývá). */
export function dayBounds({ from, to }) {
  const end = new Date(`${to}T00:00:00`); end.setDate(end.getDate() + 1)
  return { from: new Date(`${from}T00:00:00`).toISOString(), to: end.toISOString() }
}
/** Funkce nebo tabulka v databázi ještě není. */
export const notDeployed = (e) => !!e && (['PGRST205', 'PGRST202', '42P01', '42883'].includes(e.code) || /schema cache|does not exist/.test(e.message || ''))

const empty = () => ({ count: 0, paid: 0, revenue: 0, sub: 0 })
/**
 * Rezervace vzniklé v období podle toho, kde vznikly: { web, app, other, total, cancelledPaid }.
 * Rezervace bez známého původu (nebo založená ve Velínu) patří do `other`, ne do appky.
 */
export async function loadPaid(range) {
  const b = dayBounds(range)
  const r = await withSubCols(x => fetchAllResult(() => supabase.from('bookings')
    .select('id, total_price, payment_status, status, booking_source, created_at, is_test' + x).gte('created_at', b.from).lt('created_at', b.to).order('id')))
  if (r.error) return { ok: false, error: r.error }
  const out = { web: empty(), app: empty(), other: empty(), total: empty(), cancelledPaid: 0 }
  for (const row of r.data || []) {
    if (row.is_test === true) continue
    const ok = isRealizedBooking(row), sub = ok && isSubBooking(row)
    if (row.status === 'cancelled' && isRealizedBooking({ ...row, status: 'reserved' })) out.cancelledPaid++
    for (const g of [out.total, out[row.booking_source === 'web' ? 'web' : row.booking_source === 'app' ? 'app' : 'other']]) {
      g.count++
      if (sub) g.sub++
      else if (ok) { g.paid++; g.revenue += Number(row.total_price) || 0 }
    }
  }
  return { ok: true, data: out }
}

/** Návštěvnost webu — všude jen z téhle funkce (lidé = get_visitor_stats, `robots` = roboti zvlášť, get_robot_stats). → { ok, data } | { ok:false, missing, error } */
export async function loadVisits(range, { host = null, gran = 'day', robots = false } = {}) {
  const b = dayBounds(range)
  // Pojistka: kdyby dotaz visel, neukazovat kolečko donekonečna.
  const late = new Promise(res => setTimeout(() => res({ error: { message: 'Načítání trvalo příliš dlouho.' } }), 25000))
  try {
    const r = await Promise.race([supabase.rpc(robots ? 'get_robot_stats' : 'get_visitor_stats', { p_from: b.from, p_to: b.to, p_host: host, p_granularity: gran }), late])
    return r.error ? { ok: false, missing: notDeployed(r.error), error: r.error } : { ok: true, data: r.data || null }
  } catch (e) { return { ok: false, error: e } }
}
