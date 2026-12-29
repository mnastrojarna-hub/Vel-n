// Dotaz seznamu zákazníků. Počet rezervací, průměrná částka a délka = ZAPLACENÉ, nezrušené, bez testovacích
// (isRealizedBooking), přes všechny rezervace zákazníka (čte se po stránkách, ne jen prvních 1 000 řádků).
// Řazení a filtr podle počtu / průměru platí pro VŠECHNY zákazníky: sečtou se všechny rezervace a teprve pak se vybere stránka.
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { rentalDays } from '../../lib/rentalDays'
import { effBranch } from '../../lib/bookingBranch'
import { isRealizedBooking, PAID_BOOKING_STATUSES } from '../../lib/revenueUtils'
import { orLike, likeTerm, dayStart, must } from '../booking/queryParts'

export const STATS_HINT = 'Zaplacené, nezrušené rezervace, bez testovacích'
const BY_BOOKINGS = ['bookings_count', 'avg_price']

function build(f, cols, options) {
  let q = supabase.from('profiles').select(cols, options)
  if (f.search?.trim()) q = q.or(orLike(['full_name', 'email', 'phone'], f.search))
  if (f.city) q = q.ilike('city', likeTerm(f.city))
  if (f.country) q = q.eq('country', f.country)
  if (f.licenseGroups?.length > 0) q = q.overlaps('license_group', f.licenseGroups)
  else if (f.licenseGroup) q = q.contains('license_group', [f.licenseGroup])
  if (f.registrationSource) q = q.eq('registration_source', f.registrationSource)
  if (f.regFrom) q = q.gte('created_at', dayStart(f.regFrom))
  if (f.regTo) q = q.lt('created_at', dayStart(f.regTo, 1))
  const byRow = !BY_BOOKINGS.includes(f.sortBy)
  return q.order(byRow ? f.sortBy : 'full_name', { ascending: byRow ? f.sortDir === 'asc' : true, nullsFirst: false }).order('id')
}

/** Součty za všechny zákazníky → { user_id: { count, sum } }. */
async function allTotals() {
  const rows = await fetchAllRows(() => supabase.from('bookings').select('id, user_id, total_price, status, payment_status, is_test')
    .neq('status', 'cancelled').in('payment_status', PAID_BOOKING_STATUSES).not('is_test', 'is', true).order('id'))
  const out = {}
  rows.filter(isRealizedBooking).forEach(b => { const s = (out[b.user_id] ||= { count: 0, sum: 0 }); s.count++; s.sum += Number(b.total_price) || 0 })
  return out
}

/** Jedna stránka → { data, count }. */
export async function loadCustomersPage({ filters: f, page, perPage }) {
  const from = (page - 1) * perPage
  const min = f.minBookings === '' || f.minBookings == null ? null : Number(f.minBookings)
  const max = f.maxBookings === '' || f.maxBookings == null ? null : Number(f.maxBookings)
  if (min == null && max == null && !BY_BOOKINGS.includes(f.sortBy)) {
    const { data, count, error } = await build(f, '*', { count: 'exact' }).range(from, from + perPage - 1)
    if (error) throw error
    return { data: data || [], count: count || 0 }
  }
  const [ids, totals] = await Promise.all([fetchAllRows(() => build(f, 'id, full_name')), allTotals()])
  const cnt = (id) => totals[id]?.count || 0
  const list = ids.map(r => r.id).filter(id => (min == null || cnt(id) >= min) && (max == null || cnt(id) <= max))
  if (BY_BOOKINGS.includes(f.sortBy)) {
    const v = (id) => (f.sortBy === 'bookings_count' ? cnt(id) : cnt(id) ? totals[id].sum / cnt(id) : null)
    // bez zaplacené rezervace (průměr neexistuje) vždy na konec
    list.sort((a, b) => { const x = v(a), y = v(b); return x == null || y == null ? (x == null) - (y == null) : f.sortDir === 'asc' ? x - y : y - x })
  }
  const pageIds = list.slice(from, from + perPage)
  if (!pageIds.length) return { data: [], count: list.length }
  const byId = new Map(must(await supabase.from('profiles').select('*').in('id', pageIds)).map(r => [r.id, r]))
  return { data: pageIds.map(id => byId.get(id)).filter(Boolean), count: list.length }
}

const top = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null

/** Údaje z rezervací pro zákazníky na stránce → { user_id: { count, other, avgPrice, avgDays, topMoto, topBranch, bookings } }. */
export async function loadCustomerStats(ids) {
  if (!ids.length) return {}
  const rows = await fetchAllRows(() => supabase.from('bookings')
    .select('id, user_id, total_price, start_date, end_date, status, payment_status, is_test, booking_kind, moto_id, branch_id, branch:branches!bookings_branch_id_fkey(name), motorcycles!moto_id(model, license_required, license_groups, branches(name))')
    .in('user_id', ids).order('id'))
  const out = {}
  for (const id of ids) {
    const mine = rows.filter(b => b.user_id === id), paid = mine.filter(isRealizedBooking)
    const motos = {}, branches = {}
    paid.forEach(b => {
      if (b.motorcycles?.model) motos[b.motorcycles.model] = (motos[b.motorcycles.model] || 0) + 1
      const br = effBranch(b)?.name   // pobočka rezervace (kde převzal), bez ní pobočka motorky
      if (br) branches[br] = (branches[br] || 0) + 1
    })
    const mean = (fn) => (paid.length ? paid.reduce((s, b) => s + fn(b), 0) / paid.length : null)
    out[id] = { count: paid.length, other: mine.length - paid.length, bookings: mine, topMoto: top(motos), topBranch: top(branches),
      avgPrice: mean(b => Number(b.total_price) || 0), avgDays: mean(b => rentalDays(b.start_date, b.end_date)) }
  }
  return out
}
