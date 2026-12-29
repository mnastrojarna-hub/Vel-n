// Dotaz seznamu rezervací: VŠECHNY filtry běží na serveru před stránkováním, takže stránky i počet nahoře sedí.
// Výjimka = délka pronájmu (server ji neumí spočítat): načte se lehký seznam všech vyhovujících, délka se dopočítá
// (rentalDays — stejně jako sloupec Dní) a teprve z něj se vybere stránka.
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'
import { branchOrFilter } from '../../lib/bookingBranch'
import { applyKindFilter } from '../../lib/bookingKind'
import { rentalDays } from '../../lib/rentalDays'
import { revenueRows } from '../../lib/revenueUtils'
import { applySubFilter } from '../subscriptions/subscriptionBookings'
import { probeSubscriptions } from '../subscriptions/subscriptionProbe'
import { statusOrFilter, paymentOrFilter } from './bookingDisplayStatus'

const NONE = '00000000-0000-0000-0000-000000000000'
const PROFILE_COLS = 'full_name, email, phone, country, license_group, id_number, license_number, id_verified_at, license_verified_at, passport_verified_at, is_test_account, date_of_birth, license_expiry, license_verified_until'
const like = (s) => `%${String(s).trim().replace(/[\\%_]/g, m => `\\${m}`)}%`
const localDay = (iso, plus = 0) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d + plus).toISOString() }
const must = (res) => { if (res.error) throw res.error; return res.data || [] }

/** Hledání (zákazník / model) a pobočka → podmínky přes cizí klíče; vložené tabulky PostgREST v jednom .or() neumí. */
async function resolveIds(filters) {
  const term = filters.search ? `%${filters.search}%` : null
  const [motos, profs, branchMotos] = await Promise.all([
    term ? supabase.from('motorcycles').select('id').ilike('model', term).then(must) : null,
    term ? supabase.from('profiles').select('id').ilike('full_name', term).then(must) : null,
    filters.branch ? supabase.from('motorcycles').select('id').eq('branch_id', filters.branch).then(must) : null,
  ])
  let searchOr = null
  if (term) {
    const parts = []
    if (motos.length) parts.push(`moto_id.in.(${motos.map(m => m.id).join(',')})`)
    if (profs.length) parts.push(`user_id.in.(${profs.map(p => p.id).join(',')})`)
    searchOr = parts.join(',') || `id.eq.${NONE}`
  }
  return { searchOr, branchOr: filters.branch ? branchOrFilter(filters.branch, branchMotos.map(m => m.id)) : null }
}

/** Dotaz se všemi filtry. `cols` = vlastní sloupce rezervace; `openRefundIds` = pole, nebo null bez RPC vratek. */
function build(filters, ids, openRefundIds, cols, options) {
  const f = filters
  const byProfile = f.customer || f.country || f.licenseGroup, byMoto = f.motoModel
  const light = cols !== '*'
  // !inner = řádek bez shody ve vložené tabulce se nevrátí (a nepočítá do počtu)
  const select = [cols,
    (!light || byMoto) && `motorcycles!moto_id${byMoto ? '!inner' : ''}(${light ? 'id' : 'model, spz, branch_id, license_required, license_groups'})`,
    (!light || byProfile) && `profiles${byProfile ? '!inner' : ''}(${light ? 'id' : PROFILE_COLS})`].filter(Boolean).join(', ')
  let q = supabase.from('bookings').select(select, options)
  // každé .or() je samostatná podmínka, mezi sebou platí „a zároveň“
  const status = statusOrFilter(f.statuses), payment = paymentOrFilter(f.paymentStatuses, openRefundIds)
  for (const cond of [status, payment, ids.searchOr, ids.branchOr]) if (cond) q = q.or(cond)
  if (f.refundDue && openRefundIds) q = q.in('id', openRefundIds.length ? openRefundIds : [NONE])
  if (f.dateFrom) q = q.gte('start_date', localDay(f.dateFrom))
  if (f.dateTo) q = q.lt('end_date', localDay(f.dateTo, 1))
  if (f.priceMin) q = q.gte('total_price', Number(f.priceMin))
  if (f.priceMax) q = q.lte('total_price', Number(f.priceMax))
  if (f.futureOnly) { const n = new Date(); q = q.gte('start_date', new Date(n.getFullYear(), n.getMonth(), n.getDate()).toISOString()) }
  if (f.hideTest) q = q.not('is_test', 'is', true)
  if (f.customer) q = q.ilike('profiles.full_name', like(f.customer))
  if (f.country) q = q.eq('profiles.country', f.country)
  if (f.licenseGroup) q = q.contains('profiles.license_group', [f.licenseGroup])
  if (f.motoModel) q = q.ilike('motorcycles.model', like(f.motoModel))
  return applySubFilter(applyKindFilter(q, f.kind), f.kind)
    .order(f.sortBy, { ascending: f.sortDir === 'asc' }).order('id')
}

/** Jedna stránka seznamu → { data, count, error }. */
export async function loadBookingsPage({ filters, page, perPage, openRefundIds = null }) {
  if (filters.kind === 'sub') await probeSubscriptions()
  const ids = await resolveIds(filters)
  const from = (page - 1) * perPage
  const min = Number(filters.durationMin) || 0, max = Number(filters.durationMax) || Infinity
  if (!min && max === Infinity) return build(filters, ids, openRefundIds, '*', { count: 'exact' }).range(from, from + perPage - 1)
  const all = (await fetchAllRows(() => build(filters, ids, openRefundIds, 'id, start_date, end_date')))
    .filter(b => { const d = rentalDays(b.start_date, b.end_date); return d >= min && d <= max })
  const pageIds = all.slice(from, from + perPage).map(b => b.id)
  if (!pageIds.length) return { data: [], count: all.length, error: null }
  const rows = must(await supabase.from('bookings')
    .select(`*, motorcycles!moto_id(model, spz, branch_id, license_required, license_groups), profiles(${PROFILE_COLS})`).in('id', pageIds))
  const byId = new Map(rows.map(r => [r.id, r]))
  return { data: pageIds.map(id => byId.get(id)).filter(Boolean), count: all.length, error: null }
}

/** Kolik je na rezervace opravdu zaplaceno podle dokladů (DP + KF − dobropisy) → { booking_id: částka }; bez dokladu chybí. */
export async function loadPaidTotals(bookingIds) {
  if (!bookingIds.length) return {}
  const rows = await fetchAllRows(() => supabase.from('invoices').select('id, booking_id, order_id, type, status, total')
    .in('booking_id', bookingIds).order('id'))
  const out = {}
  for (const i of revenueRows(rows)) out[i.booking_id] = (out[i.booking_id] || 0) + (Number(i.total) || 0)
  return out
}
