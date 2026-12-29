// Cesta k rezervaci (web i appka): kde zákazníci odpadají. Vše se počítá ze sloupců, které web a appka plní samy.
//
// WEB zakládá řádek po kroku 1 (výběr motorky a termínu); `completed_device` = klepnutí na „Pokračovat k platbě“,
// `checkout_started_at` / `stripe_checkout_url` / `chosen_payment_method` = zvolil platbu. Od 6. 7. 2026 se platí
// PŘED nahráním dokladů, takže „zaplaceno, čeká na doklady“ je běžný krok, ne chyba.
// APPKA zakládá řádek až v kroku platby — opuštění formuláře před platbou se z rezervací nepozná a mezikrok
// „zvolil platbu“ nemá. Platforma se bere z poslední známé instalace zákazníka.
import { supabase } from '../../lib/supabase'
import { fetchAllResult } from '../../lib/branchFleet'
import { PAID_BOOKING_STATUSES } from '../../lib/revenueUtils'
import { computeDocVerification } from '../../lib/docVerification'
import { localIso } from '../../lib/localDate'
import { filterByPeriod } from '../analyza/TimePeriodSelector'

const VERIFICATION_TYPES = ['id_card', 'id_photo', 'passport', 'drivers_license', 'license_photo']
const COLS = {
  web: 'id, user_id, moto_id, created_at, created_device, completed_device, status, payment_status, is_test, checkout_started_at, stripe_checkout_url, confirmed_at, booking_source, chosen_payment_method, pay_channel, docs_completed_at',
  app: 'id, user_id, moto_id, created_at, status, payment_status, is_test, booking_source',
}

/** Stavy se navzájem vylučují; pořadí = pořadí v přehledu. Zařízení / platforma = `groups`. */
export const FUNNEL = {
  web: {
    stages: {
      step2_unpaid: { label: 'Nedokončil přehled a platbu', color: '#dc2626' },
      gateway_unpaid: { label: 'Zvolil platbu, ale nezaplatil', color: '#f59e0b' },
      paid_no_docs: { label: 'Zaplaceno, čeká na doklady', color: '#7c3aed' },
      paid_docs_done: { label: 'Zaplaceno i s doklady (hotovo)', color: '#16a34a' },
    },
    groups: { pc: 'Počítač', mobile: 'Mobil', tablet: 'Tablet', unknown: 'Neznámé' },
  },
  app: {
    stages: {
      cancelled_unpaid: { label: 'Nezaplaceno a zrušeno', color: '#dc2626' },
      pending_unpaid: { label: 'Rozpracováno, nezaplaceno', color: '#f59e0b' },
      paid: { label: 'Zaplaceno', color: '#16a34a' },
    },
    groups: { android: 'Android', ios: 'iPhone', unknown: 'Neznámé' },
  },
}

export async function loadFunnel(source) {
  const [b, p, d, m, i] = await Promise.all([
    fetchAllResult(() => supabase.from('bookings').select(COLS[source]).eq('booking_source', source).order('id')),
    fetchAllResult(() => supabase.from('profiles').select('id, license_number, id_number, license_verified_at, id_verified_at, passport_verified_at, license_expiry, license_group').order('id')),
    fetchAllResult(() => supabase.from('documents').select('user_id, type, file_path, side:metadata->>side').in('type', VERIFICATION_TYPES).order('id')),
    supabase.from('motorcycles').select('id, license_required'),
    source === 'app' ? fetchAllResult(() => supabase.from('app_installations').select('user_id, platform, last_seen_at').order('device_id')) : { data: [] },
  ])
  if (b.error || p.error) throw b.error || p.error
  return { bookings: (b.data || []).filter(x => x.is_test !== true), profiles: p.data || [], documents: d.data || [], motorcycles: m.data || [], installations: i.data || [], partial: !!(d.error || m.error || i.error) }
}

/** Řádek patří do období? S `range` (dny včetně) podle místního dne, jinak podle voliče období Analýzy. */
export const inPeriod = (rows, range, period, field = 'created_at') => (range
  ? rows.filter(r => { const t = new Date(r[field]); if (isNaN(t)) return false; const day = localIso(t); return day >= range.from && day <= range.to })
  : filterByPeriod(rows, period, field))

const known = (v, groups) => { const k = String(v || '').toLowerCase(); return k in groups ? k : 'unknown' }

function platforms(installations) {
  const seen = new Map(), out = new Map()   // zákazník → platforma nejnovější instalace
  for (const x of installations) {
    if (!x.user_id) continue
    const at = x.last_seen_at || ''
    if (!seen.has(x.user_id) || at > seen.get(x.user_id)) { seen.set(x.user_id, at); out.set(x.user_id, known(x.platform, FUNNEL.app.groups)) }
  }
  return out
}

export function computeFunnel(source, raw, rows) {
  const { stages, groups } = FUNNEL[source], S = Object.keys(stages), G = Object.keys(groups)
  const profile = new Map(raw.profiles.map(p => [p.id, p])), moto = new Map(raw.motorcycles.map(m => [m.id, m])), docs = new Map()
  for (const d of raw.documents) if (d.user_id) docs.set(d.user_id, [...(docs.get(d.user_id) || []), d])
  const plat = source === 'app' ? platforms(raw.installations) : null
  const zero = (keys) => Object.fromEntries(keys.map(k => [k, 0]))
  const out = { rows, total: rows.length, byStage: zero(S), stageBy: Object.fromEntries(S.map(s => [s, zero(G)])), unfinishedBy: zero(G), docsDone: 0, paid: 0, paidCancelled: 0, paidNoDocs: 0, gateway: 0 }
  for (const b of rows) {
    const dv = computeDocVerification(docs.get(b.user_id) || [], profile.get(b.user_id), moto.get(b.moto_id)?.license_required)
    const docsDone = dv.isChildMoto ? dv.hasIdentity : (dv.hasIdentity && dv.hasLicense)
    const paid = PAID_BOOKING_STATUSES.includes(b.payment_status)
    let stage, group
    if (source === 'web') {
      const reached = !!(b.checkout_started_at || b.stripe_checkout_url || b.pay_channel === 'qr' || b.pay_channel === 'crypto' || b.chosen_payment_method)
      stage = paid ? (docsDone ? 'paid_docs_done' : 'paid_no_docs') : reached ? 'gateway_unpaid' : 'step2_unpaid'
      group = known(b.completed_device || b.created_device, groups)   // kde byl, když odpadl (krok 2, jinak krok 1)
      if (paid || reached) out.gateway++
    } else {
      stage = paid ? 'paid' : b.status === 'cancelled' ? 'cancelled_unpaid' : 'pending_unpaid'
      group = plat.get(b.user_id) || 'unknown'
    }
    out.byStage[stage]++; out.stageBy[stage][group]++
    if (docsDone) out.docsDone++
    if (paid) { out.paid++; if (b.status === 'cancelled') out.paidCancelled++; if (!docsDone) out.paidNoDocs++ } else out.unfinishedBy[group]++
  }
  out.unfinished = out.total - out.paid
  return out
}
