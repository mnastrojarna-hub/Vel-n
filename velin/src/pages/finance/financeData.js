// Finance → Přehled: podklady (vždy VŠECHNY řádky, stránkovaně) a výpočty. Tržba = doklady přes lib/metrics.js,
// takže „Tržby“ za měsíc jsou totéž číslo jako na Dashboardu. Období se počítá v prohlížeči — přepnutí nic nenačítá.
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { loadInvoices, invoiceDay, revenueIn, revenueByMonth, sumAmount } from '../../lib/metrics'
import { classifyEntry, isTestInvoice, isVoidInvoice, summarizeInvoices } from '../../lib/revenueUtils'
import { isGearBooking } from '../../lib/bookingKind'
import { localIso, monthStartIso, monthEndIso } from '../../lib/localDate'

export const PERIODS = [
  { value: 'month', label: 'Tento měsíc' },
  { value: 'prev_month', label: 'Minulý měsíc' },
  { value: 'quarter', label: 'Tento kvartál' },
  { value: 'year', label: 'Tento rok' },
  { value: 'all', label: 'Vše' },
]

/** Období → { from, to, label } ('YYYY-MM-DD' včetně; null = bez hranice). */
export function periodRange(key, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth()
  const d = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('cs-CZ')
  const out = (from, to) => ({ from, to, label: `${d(from)} – ${d(to)}` })
  if (key === 'prev_month') return out(monthStartIso(y, m - 1), monthEndIso(y, m - 1))
  if (key === 'quarter') { const q = Math.floor(m / 3) * 3; return out(monthStartIso(y, q), monthEndIso(y, q + 2)) }
  if (key === 'year') return out(monthStartIso(y, 0), monthEndIso(y, 11))
  if (key === 'all') return { from: null, to: null, label: 'celá historie' }
  return out(monthStartIso(y, m), monthEndIso(y, m))
}
const within = (day, r) => (!r.from || day >= r.from) && (!r.to || day <= r.to)

// Co načíst a jak tomu říkat, když to selže.
const SOURCES = {
  invoices: ['doklady', () => loadInvoices({ types: null })],
  entries: ['účetní záznamy', () => fetchAllRows(() => supabase.from('accounting_entries').select('*').order('date', { ascending: false }).order('id'))],
  orders: ['objednávky e-shopu', () => fetchAllRows(() => supabase.from('shop_orders')
    .select('id, order_number, customer_name, total, payment_status, payment_method, created_at, subscription_id, profiles:customer_id(full_name)').order('created_at', { ascending: false }).order('id'))],
  orderItems: ['položky objednávek', () => fetchAllRows(() => supabase.from('shop_order_items').select('id, order_id, product_sku, total_price').order('id'))],
  vouchers: ['poukazy', () => fetchAllRows(() => supabase.from('vouchers').select('id, order_id').not('order_id', 'is', null).order('id'))],
  gearOrders: ['výpůjčky výbavy', () => fetchAllRows(() => supabase.from('gear_rentals').select('order_id').order('order_id'))],
  bookings: ['rezervace', () => fetchAllRows(() => supabase.from('bookings').select('id, booking_kind').order('id'))],
  codeUsage: ['slevové kódy', () => fetchAllRows(() => supabase.from('promo_code_usage').select('id, discount_applied, used_at').order('id'))],
}

/** → { data: { invoices, entries, … (null = nenačteno) }, failed: [názvy], error } */
export async function loadFinanceData() {
  const keys = Object.keys(SOURCES)
  const res = await Promise.allSettled(keys.map(k => SOURCES[k][1]()))
  const data = {}, failed = []
  let error = null
  res.forEach((r, i) => {
    data[keys[i]] = r.status === 'fulfilled' ? r.value : null
    if (r.status === 'rejected') { failed.push(SOURCES[keys[i]][0]); error ||= r.reason }
  })
  return { data, failed, error }
}

// ── Účetní záznamy: v databázi je typ income / expense; příjem poznáme i podle kategorie (staré záznamy) ──
export const entryKind = (e) => (classifyEntry(e) === 'expense' ? 'expense' : 'revenue')
const entryDay = (e) => String(e.date || e.created_at || '').slice(0, 10)
export const entriesIn = (entries, range) => (entries || []).filter(e => within(entryDay(e), range))
const absSum = (rows) => rows.reduce((s, e) => s + Math.abs(Number(e.amount) || 0), 0)

export const REFUND_CATEGORY = 'refund'
/** Výdaje období: { total, refunds, categories: [[kategorie, částka], …] od největší }. */
export function expensesIn(entries, range) {
  const rows = entriesIn(entries, range).filter(e => entryKind(e) === 'expense')
  const by = {}
  for (const e of rows) { const k = e.category || ''; by[k] = (by[k] || 0) + Math.abs(Number(e.amount) || 0) }
  return { total: absSum(rows), refunds: by[REFUND_CATEGORY] || 0, categories: Object.entries(by).sort((a, b) => b[1] - a[1]) }
}

const VOUCHER_SKU = /^voucher/i
/**
 * Rozdělení tržby: motorky · výbava · e-shop · poukazy · předplatné · ostatní · dobropisy. Součet = tržba (`total`).
 * Objednávka s poukazem i zbožím se dělí podle cen položek; dobropisy jsou zvlášť (se záporným znaménkem).
 */
export function revenueParts(rows, { bookings, orders, orderItems, vouchers, gearOrders }) {
  const kind = Object.fromEntries((bookings || []).map(b => [b.id, isGearBooking(b)]))
  const order = Object.fromEntries((orders || []).map(o => [o.id, o]))
  const gear = new Set((gearOrders || []).map(g => g.order_id))
  const withVoucher = new Set((vouchers || []).map(v => v.order_id))
  const items = {}
  for (const it of orderItems || []) {
    const o = (items[it.order_id] ||= { all: 0, voucher: 0 }), p = Number(it.total_price) || 0
    o.all += p
    if (VOUCHER_SKU.test(it.product_sku || '')) o.voucher += p
  }
  const voucherShare = (id) => {
    const o = items[id]
    if (o?.voucher > 0 && o.all > 0) return Math.min(1, o.voucher / o.all)
    return withVoucher.has(id) ? 1 : 0
  }
  const out = { moto: 0, gear: 0, eshop: 0, vouchers: 0, subscriptions: 0, other: 0, credit: 0, creditCount: 0, total: sumAmount(rows) }
  for (const r of rows) {
    if (r.type === 'credit_note') { out.credit += r.amount; out.creditCount++; continue }
    if (r.booking_id) { out[kind[r.booking_id] ? 'gear' : 'moto'] += r.amount; continue }
    if (!r.order_id) { out.other += r.amount; continue }
    if (order[r.order_id]?.subscription_id) { out.subscriptions += r.amount; continue }
    if (gear.has(r.order_id)) { out.gear += r.amount; continue }
    const v = Math.round(r.amount * voucherShare(r.order_id) * 100) / 100
    out.vouchers += v
    out.eshop += r.amount - v
  }
  return out
}

/** Doklady podle druhu (součet a počet) — bez stornovaných a testovacích. */
export function docTypesIn(invoices, range) {
  const out = {}
  for (const i of invoices || []) {
    if (isVoidInvoice(i) || isTestInvoice(i) || !within(invoiceDay(i), range)) continue
    const k = i.type === 'proforma' ? 'advance' : i.type
    const o = (out[k] ||= { sum: 0, count: 0 })
    o.sum += Number(i.total) || 0; o.count++
  }
  return out
}

/** Všechna čísla Přehledu za období. Část, která se nenačetla, je null (na obrazovce „—“, nikdy 0). */
export function financeOverview(data, range) {
  const { invoices, entries, orders, codeUsage } = data
  const rows = invoices ? revenueIn(invoices, range.from, range.to) : null
  const partsReady = invoices && data.bookings && orders && data.orderItems && data.vouchers && data.gearOrders
  const { unpaid, unpaidCount } = invoices ? summarizeInvoices(invoices) : { unpaid: null, unpaidCount: 0 }
  return {
    revenue: rows ? sumAmount(rows) : null,
    expenses: entries ? expensesIn(entries, range) : null,
    unpaid, unpaidCount,
    parts: partsReady ? revenueParts(rows, data) : null,
    docTypes: invoices ? docTypesIn(invoices, range) : null,
    discounts: codeUsage ? codeUsage.filter(u => within(String(u.used_at || '').slice(0, 10), range)).reduce((s, u) => s + (Number(u.discount_applied) || 0), 0) : null,
    invoiceRows: (invoices || []).filter(i => within(invoiceDay(i), range)),
    orderRows: (orders || []).filter(o => o.payment_status === 'paid' && within(localIso(new Date(o.created_at)), range)),
    entryRows: entriesIn(entries, range).map(e => ({ ...e, _kind: entryKind(e) })),
  }
}

/** Graf: posledních 12 měsíců [{ label, revenue, expense }] — nezávisle na zvoleném období. */
export function financeChart({ invoices, entries }, now = new Date()) {
  if (!invoices || !entries) return []
  const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1))
  const keys = months.map(d => localIso(d).slice(0, 7))
  const revenue = revenueByMonth(invoices, keys)
  return months.map((d, i) => ({
    label: d.toLocaleDateString('cs-CZ', { month: 'short' }),
    revenue: revenue[i],
    expense: absSum(entries.filter(e => entryDay(e).startsWith(keys[i]) && entryKind(e) === 'expense')),
  }))
}

/** Řazení tabulek Přehledu: date_desc | date_asc | amount_desc | amount_asc. */
export function sortRows(rows, sort, dayOf, amountOf) {
  const sign = sort.endsWith('_asc') ? 1 : -1
  const val = sort.startsWith('amount') ? (r) => Number(amountOf(r)) || 0 : (r) => dayOf(r) || ''
  return [...rows].sort((a, b) => { const x = val(a), y = val(b); return x === y ? 0 : (x > y ? 1 : -1) * sign })
}
export { invoiceDay }
