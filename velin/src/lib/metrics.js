// JEDEN výpočet tržeb a vytížení pro celý Velín (Dashboard, Finance, Flotila, Analýza, Statistiky, pobočky).
//
// TRŽBA = doklady: přijaté platby (DP + KF + e-shop) − dobropisy, podle DATA DOKLADU (rozhodnutí majitele 2026-12-29).
//   Rozpad na motorku / pobočku = přes rezervaci dokladu; doklad bez rezervace (e-shop, poukaz, předplatné) = „ostatní“.
// VYTÍŽENÍ = dny, kdy byla motorka půjčená / dny, kdy půjčená být mohla: byla ve flotile, nebyla v servisu a pobočka
//   neměla zavřeno. Půjčený den se počítá vždy (i kdyby spadl do uzavírky nebo servisu). Vozíky ne. Nejvýš do dneška.
import { supabase } from './supabase'
import { fetchAllRows, loadMotoMoves, buildFleetTimeline, dayNum, isRetired } from './branchFleet'
import { revenueRows, INVOICE_PAID_TYPES } from './revenueUtils'
import { effBranchId } from './bookingBranch'
import { isGearBooking } from './bookingKind'

export const REVENUE_HINT = 'Tržba = přijaté platby podle dokladů minus dobropisy, podle data dokladu. Stejné číslo jako ve Finance.'
export const UTIL_HINT = 'Vytížení = kolik dní byla motorka půjčená z dní, kdy půjčená být mohla (byla ve flotile, nebyla v servisu a pobočka neměla zavřeno).'

const INVOICE_COLS = 'id, number, type, status, total, issue_date, created_at, booking_id, order_id, customer_id, bookings:booking_id(is_test), profiles:customer_id(full_name, is_test_account)'

/** Den dokladu 'YYYY-MM-DD' (datum vystavení; záloha = den vytvoření). */
export const invoiceDay = (i) => String(i?.issue_date || i?.created_at || '').slice(0, 10)

/** Všechny doklady (stránkovaně, od nejnovějších). `types` = jen dané typy; výchozí = jen doklady tvořící tržbu. */
export function loadInvoices({ types = INVOICE_PAID_TYPES } = {}) {
  return fetchAllRows(() => {
    let q = supabase.from('invoices').select(INVOICE_COLS)
    if (types) q = q.in('type', types)
    return q.order('created_at', { ascending: false }).order('id')
  })
}

/** Řádky tržby s částkou a dnem; `from` / `to` = 'YYYY-MM-DD' včetně. Dvojí e-shop doklad se vyřadí PŘED výběrem období. */
export function revenueIn(invoices, from = null, to = null) {
  return revenueRows(invoices).map(i => ({ ...i, amount: Number(i.total) || 0, day: invoiceDay(i) }))
    .filter(r => (!from || r.day >= from) && (!to || r.day <= to))
}
export const sumAmount = (rows) => (rows || []).reduce((s, r) => s + r.amount, 0)

/** Tržba po měsících: monthKeys = ['2026-01', …] → [částka, …]. */
export function revenueByMonth(invoices, monthKeys) {
  const m = Object.fromEntries(monthKeys.map(k => [k, 0]))
  for (const r of revenueIn(invoices)) { const k = r.day.slice(0, 7); if (k in m) m[k] += r.amount }
  return monthKeys.map(k => m[k])
}

/**
 * Rozpad tržby podle rezervací. `rows` z revenueIn, `bookings` = všechny rezervace (id, moto_id, branch_id, booking_kind …).
 * → { total, byBooking, byMoto, byBranch, byCustomer, gear (výpůjčky jen výbavy), other (e-shop, poukazy, předplatné), otherRows,
 *   retired (trvale vyřazené motorky — v total a byBranch zůstávají, v byMoto nejsou), retiredByBranch }
 */
export function splitRevenue(rows, bookings, motorcycles = []) {
  const byId = Object.fromEntries((bookings || []).map(b => [b.id, b]))
  const motoBranch = Object.fromEntries((motorcycles || []).map(m => [m.id, m.branch_id]))
  const gone = new Set((motorcycles || []).filter(isRetired).map(m => m.id))
  const out = { total: 0, byBooking: {}, byMoto: {}, byBranch: {}, byCustomer: {}, gear: 0, other: 0, otherRows: [], retired: 0, retiredByBranch: {} }
  const add = (o, k, v) => { if (k) o[k] = (o[k] || 0) + v }
  for (const r of rows || []) {
    out.total += r.amount
    const b = byId[r.booking_id]
    add(out.byCustomer, r.customer_id || b?.user_id, r.amount)
    if (!r.booking_id) { out.other += r.amount; out.otherRows.push(r); continue }
    add(out.byBooking, r.booking_id, r.amount)
    if (!b) { out.other += r.amount; out.otherRows.push(r); continue }
    add(out.byBranch, effBranchId(b, motoBranch), r.amount)
    if (isGearBooking(b)) out.gear += r.amount
    else if (gone.has(b.moto_id)) { out.retired += r.amount; add(out.retiredByBranch, effBranchId(b, motoBranch), r.amount) }
    else add(out.byMoto, b.moto_id, r.amount)
  }
  return out
}

/** Podklady pro vytížení: motorky, rezervace, přesuny, uzavírky a skutečné servisy. `bookingCols` = sloupce navíc. */
export async function loadFleetData({ bookingCols = '', motoCols = '' } = {}) {
  const [motorcycles, bookings, moves, closures, services] = await Promise.all([
    fetchAllRows(() => supabase.from('motorcycles').select('id, model, brand, spz, category, branch_id, status, acquired_at, created_at, is_trailer, tracking_unit' + motoCols).order('id')),
    fetchAllRows(() => supabase.from('bookings').select('id, user_id, moto_id, trailer_moto_id, branch_id, booking_kind, start_date, end_date, total_price, status, payment_status, created_at, is_test' + bookingCols)
      .not('is_test', 'is', true).order('id')),
    loadMotoMoves(),
    fetchAllRows(() => supabase.from('branch_closures').select('branch_id, closed_from, closed_to').order('id')),
    fetchAllRows(() => supabase.from('maintenance_log').select('id, moto_id, service_date, completed_date, status').in('status', ['in_service', 'completed']).order('id')),
  ])
  return { motorcycles, bookings, moves, closures, services }
}

const emptyUtil = () => ({ motoDays: 0, rentedDays: 0, serviceDays: 0, closedDays: 0, availableDays: 0, ratio: null })

/**
 * Vytížení v okně dní (z periodWindow). → { total, byMoto, byBranch, byCategory }; každý díl
 * { motoDays, rentedDays, serviceDays, closedDays, availableDays, ratio } (ratio 0–1, bez dat null).
 */
export function fleetUtilization(data, { fromDay, toDay, today = dayNum(new Date()) }) {
  const tl = buildFleetTimeline({ ...data, fromDay, toDay: Math.min(toDay, today), today })
  const span = (rows, key, a, z) => {
    const m = {}
    for (const r of rows || []) { const s = dayNum(r[a]), e = dayNum(r[z]) ?? today; if (r[key] && s != null) (m[r[key]] ||= []).push([s, Math.max(s, e)]) }
    return m
  }
  const closed = span(data.closures, 'branch_id', 'closed_from', 'closed_to')
  const inService = span(data.services, 'moto_id', 'service_date', 'completed_date')
  const hit = (list, d) => !!list && list.some(([s, e]) => d >= s && d <= e)
  const out = { total: emptyUtil(), byMoto: {}, byBranch: {}, byCategory: {} }
  for (const t of tl.motos) {
    const svc = inService[t.moto.id]
    const groups = [out.total, (out.byMoto[t.moto.id] ||= emptyUtil()), (out.byCategory[(t.moto.category || 'naked').toLowerCase()] ||= emptyUtil())]
    for (let i = 0; i < t.loc.length; i++) {
      const d = t.start + i, b = t.loc[i]
      const kind = t.rented[i] ? 'rentedDays' : hit(svc, d) ? 'serviceDays' : hit(closed[b], d) ? 'closedDays' : null
      for (const g of b ? [...groups, (out.byBranch[b] ||= emptyUtil())] : groups) {
        g.motoDays++
        if (kind) g[kind]++
        if (!kind || kind === 'rentedDays') g.availableDays++
      }
    }
  }
  for (const g of [out.total, ...Object.values(out.byMoto), ...Object.values(out.byBranch), ...Object.values(out.byCategory)]) {
    g.ratio = g.availableDays > 0 ? g.rentedDays / g.availableDays : null
  }
  return out
}

/** Kolik motorek je půjčených právě dnes a kolik jich dnes půjčit šlo (Dashboard). */
export function utilizationToday(data, today = dayNum(new Date())) {
  const u = fleetUtilization(data, { fromDay: today, toDay: today, today }).total
  return { rented: u.rentedDays, available: u.availableDays, inService: u.serviceDays, closed: u.closedDays, ratio: u.ratio }
}
