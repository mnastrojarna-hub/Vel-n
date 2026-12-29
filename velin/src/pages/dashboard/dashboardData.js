// Podklady Dashboardu. Každá část se načítá zvlášť; co selže, je null (na obrazovce „nenačteno“, nikdy nula ani prázdno)
// a její název se vypíše v hlášce nahoře. Tržby = doklady přes lib/metrics (stejná čísla jako Finance a Analýza).
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { loadInvoices, loadFleetData, fleetUtilization, utilizationToday, revenueByMonth } from '../../lib/metrics'
import { expenseEntries, isTestInvoice, receivedInvoiceRows, summarizeInvoices } from '../../lib/revenueUtils'
import { getDisplayStatus } from '../../components/ui/StatusBadge'
import { isGearBooking } from '../../lib/bookingKind'
import { dayNum } from '../../lib/branchFleet'
import { localIso, monthStartIso, monthEndIso } from '../../lib/localDate'

const MONTHS = ['Led', 'Úno', 'Bře', 'Dub', 'Kvě', 'Čvn', 'Čvc', 'Srp', 'Zář', 'Říj', 'Lis', 'Pro']
const MONTHS_FULL = ['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec']

const rows = async (q) => { const { data, error } = await q; if (error) throw error; return data ?? [] }
const live = () => supabase.from('bookings').select('*').not('is_test', 'is', true)   // „*“ jen u dotazů na 5 řádků (sloupce navíc bez závislosti na SQL)
const weekAgo = () => new Date(Date.now() - 7 * 86400000).toISOString()
const dayStart = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.toISOString() }

// klíč: [jak se část jmenuje v hlášce, načtení]
const PARTS = {
  motos: ['motorky', () => rows(supabase.from('motorcycles').select('id, model, spz, status, stk_valid_until, license_required'))],
  bookings: ['rezervace', () => fetchAllRows(() => supabase.from('bookings').select('id, status, start_date, end_date, returned_at, picked_up_at, ended_by_sos')
    .in('status', ['active', 'pending', 'reserved']).not('is_test', 'is', true).order('id'))],
  unread: ['nepřečtené zprávy', async () => {
    const { count, error } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('direction', 'customer').is('read_at', null)
    if (error) throw error
    return count ?? 0
  }],
  stock: ['sklad', () => fetchAllRows(() => supabase.from('inventory').select('id, stock, min_stock').order('id'))],
  events: ['nejbližší události', () => rows(live().or(`start_date.gte.${localIso(new Date())},status.eq.active`).in('status', ['active', 'reserved', 'pending']).order('start_date', { ascending: true }).limit(5))],
  sos: ['SOS incidenty', () => rows(supabase.from('sos_incidents').select('id, type, title, severity, status, created_at').in('status', ['reported', 'acknowledged', 'in_progress']).order('created_at', { ascending: false }))],
  invoices: ['doklady (tržby)', () => loadInvoices({ types: null })],
  entries: ['výdaje', () => {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth()
    return fetchAllRows(() => supabase.from('accounting_entries').select('id, type, amount, category, description').gte('date', monthStartIso(y, m)).lte('date', monthEndIso(y, m)).order('id'))
  }],
  newBookings: ['poslední rezervace', () => rows(live().order('created_at', { ascending: false }).limit(5))],
  mods: ['úpravy rezervací', () => rows(live().neq('modification_history', '[]').order('updated_at', { ascending: false }).limit(5))],
  emails: ['odeslané e-maily', () => rows(supabase.from('sent_emails').select('id, subject, recipient_email, template_slug, status, created_at').order('created_at', { ascending: false }).limit(5))],
  shop: ['objednávky e-shopu', () => rows(supabase.from('shop_orders').select('id, order_number, customer_name, total, status, payment_status, created_at').order('created_at', { ascending: false }).limit(5))],
  messages: ['zprávy', () => rows(supabase.from('messages').select('id, content, created_at, read_at').eq('direction', 'customer').order('created_at', { ascending: false }).limit(4))],
  service: ['servis', () => rows(supabase.from('maintenance_log').select('id, moto_id, service_type, status, service_date, scheduled_date, description, is_urgent').is('completed_date', null).order('service_date', { ascending: true }).limit(5))],
  visitors: ['návštěvnost webu', () => rows(supabase.rpc('get_visitor_stats', { p_from: dayStart(-6), p_to: new Date().toISOString(), p_host: null, p_granularity: 'day' }))],
  ai: ['AI konverzace', () => fetchAllRows(() => supabase.from('ai_public_conversations').select('id, outcome').gte('started_at', weekAgo()).order('id'))],
}

/** Návštěvnost po dnech (posledních 7): { today, yesterday, days: [návštěvníci za den] } — den bez návštěv = 0. */
function visitDays(timeline) {
  const got = Object.fromEntries((timeline || []).map(t => [localIso(new Date(t.bucket)), { visitors: Number(t.visitors || 0), views: Number(t.views || 0) }]))
  const days = [-6, -5, -4, -3, -2, -1, 0].map(n => got[localIso(new Date(dayStart(n)))] || { visitors: 0, views: 0 })
  return { today: days[6], yesterday: days[5], days: days.map(d => d.visitors) }
}

/** Všechno kromě vytížení → { raw: { část: data | null }, names, failed: [názvy], error }. */
export async function loadDashboard() {
  const keys = Object.keys(PARTS), raw = {}, failed = []
  let error = null
  const res = await Promise.allSettled(keys.map(k => PARTS[k][1]()))
  res.forEach((r, i) => {
    raw[keys[i]] = r.status === 'fulfilled' ? r.value : null
    if (r.status === 'rejected') { failed.push(PARTS[keys[i]][0]); error ||= r.reason }
  })
  const ids = [...new Set([raw.events, raw.newBookings, raw.mods].flatMap(l => l || []).map(b => b.user_id).filter(Boolean))]
  let names = {}
  if (ids.length) {
    try { names = Object.fromEntries((await rows(supabase.from('profiles').select('id, full_name').in('id', ids))).map(p => [p.id, p.full_name])) }
    catch (e) { failed.push('jména zákazníků'); error ||= e }
  }
  return { raw, names, failed, error }
}

/** Vytížení: dnes půjčené motorky a tento měsíc. Čte celou historii rezervací, proto se načítá zvlášť a méně často. */
export async function loadUtilization() {
  const fleet = await loadFleetData(), now = new Date(), today = dayNum(now)
  return { today: utilizationToday(fleet, today), month: fleetUtilization(fleet, { fromDay: dayNum(monthStartIso(now.getFullYear(), now.getMonth())), toDay: today, today }).total.ratio }
}

const map = (list, f) => (list ? list.map(f) : null)

/** Z načtených částí čísla a seznamy pro obrazovku (nenačtená část = null). */
export function dashboardView({ raw, names }, now = new Date()) {
  const { motos, bookings, invoices, entries, stock, sos, visitors, ai } = raw
  const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1))
  const revenue = invoices && revenueByMonth(invoices, months.map(d => localIso(d).slice(0, 7)))
  // výdaj = jen záznam typu výdaj (stejně jako Finance → Přehled)
  const expense = entries && expenseEntries(entries).reduce((s, e) => s + Math.abs(Number(e.amount) || 0), 0)
  // počty podle stavu, který obsluha vidí na štítku rezervace
  const shown = bookings && bookings.reduce((m, b) => { const s = getDisplayStatus(b), k = s === 'reserved' ? 'upcoming' : s; m[k] = (m[k] || 0) + 1; return m }, {})
  const fleet = motos && motos.filter(m => m.status !== 'retired')   // trvale vyřazené jen kvůli názvům u starších rezervací
  const model = Object.fromEntries((motos || []).map(m => [m.id, m.model])), stkUntil = localIso(new Date(now.getTime() + 30 * 86400000))
  const enrich = b => ({ ...b, customer_name: names[b.user_id] || null, motorcycle_name: isGearBooking(b) ? 'Jen výbava' : (model[b.moto_id] || null) })
  const withName = i => ({ ...i, customer_name: i.profiles?.full_name })
  return {
    activeMotos: fleet && fleet.filter(m => m.status === 'active').length, totalMotos: fleet && fleet.length,
    inServiceCount: fleet && fleet.filter(m => m.status === 'maintenance').length,
    stkExpiring: fleet && fleet.filter(m => m.license_required !== 'N' && m.stk_valid_until && m.stk_valid_until <= stkUntil),
    statuses: shown,
    // „pod minimem“ jen u položek s nastaveným minimem (> 0) — stejně jako zvonek a stránka Sklad
    lowStock: stock ? stock.filter(i => (i.min_stock || 0) > 0 && i.stock <= i.min_stock).length : 0,
    monthRevenue: revenue && revenue[11], lastMonthRevenue: revenue && revenue[10],
    revenueChart: revenue && months.map((d, i) => ({ label: MONTHS[d.getMonth()], full: `${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`, value: revenue[i] })),
    finance: { revenue: revenue && revenue[11], expense, profit: revenue && entries ? revenue[11] - expense : null, unpaid: invoices && summarizeInvoices(invoices).unpaid },
    // e-shopová platba se dvěma doklady se ukáže jednou
    payments: invoices && receivedInvoiceRows(invoices).slice(0, 5).map(withName),
    docs: invoices && invoices.filter(i => !isTestInvoice(i)).slice(0, 5).map(withName),
    events: map(raw.events, enrich), newBookings: map(raw.newBookings, enrich),
    modifications: raw.mods && raw.mods.map(b => ({ ...enrich(b), lastMod: (Array.isArray(b.modification_history) ? b.modification_history : []).slice(-1)[0] })).filter(b => b.lastMod),
    serviceLogs: map(raw.service, l => ({ ...l, motorcycle_name: model[l.moto_id] || null })),
    unreadMessages: raw.unread, messages: raw.messages, emails: raw.emails, shopOrders: raw.shop,
    sosList: sos, sosCritical: sos ? sos.filter(s => s.severity === 'critical' || s.severity === 'high').length : 0,
    visitors: visitors && visitDays(visitors.timeline),
    ai: ai && { total: ai.length, bookings: ai.filter(c => c.outcome === 'booking_created').length },
  }
}
