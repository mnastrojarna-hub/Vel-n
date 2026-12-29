// Čísla Analýzy nad společným základem lib/metrics (bez Reactu — zkouší se i samostatně).
//
// REZERVACE V OBDOBÍ = zaplacené a nezrušené rezervace (bez testovacích), které v období probíhaly aspoň jedním dnem,
//   nejvýš do dneška. Nikdy podle data vytvoření. PŮJČENÉ DNY = dny z období, kdy byla motorka půjčená (jako vytížení).
import { revenueIn, splitRevenue, fleetUtilization } from '../../lib/metrics'
import { periodWindow, buildFleetTimeline, dayNum, isRetired, MIN_EXPOSURE_DAYS } from '../../lib/branchFleet'
import { isRealizedBooking } from '../../lib/revenueUtils'
import { effBranchId } from '../../lib/bookingBranch'
import { isGearBooking } from '../../lib/bookingKind'
import { isSubBooking } from '../../lib/subBookings'
import { rentalDays } from '../../lib/rentalDays'
import { monthStartIso, monthEndIso } from '../../lib/localDate'
import { effectiveCost } from '../../lib/serviceBook'

// názvy kategorií: první řada = číselník Flotily, druhá = tabulka předpokladů nové pobočky (lib/fleetCalc)
const CATS = {
  cestovni: 'Cestovní', sportovni: 'Sportovní', naked: 'Naked', supermoto: 'Supermoto', chopper: 'Chopper', scootery: 'Skútry', detske: 'Dětské', ostatni: 'Ostatní',
  adventure: 'Cestovní enduro', touring: 'Silniční cestovní', sport: 'Sportovní', retro: 'Retro', enduro: 'Enduro', a2: 'Do 35 kW (A2)',
}
export const catLabel = c => CATS[String(c || '').toLowerCase()] || c || '—'
export const placeLabel = p => (p ? String(p).replace(/_/g, ' ') : '')

export const BOOKINGS_HINT = 'Rezervace = zaplacené a nezrušené rezervace, které ve zvoleném období probíhaly aspoň jedním dnem (nejvýš do dneška). Půjčené dny = kolik dní z období byla motorka opravdu půjčená.'
export const LEFT_HINT = 'Zbývá po servisu = tržba minus cena dokončených servisů ze servisní knihy za stejné období. Není to čistý zisk — pořizovací cena, pojištění, reklama ani nájem v tom nejsou. „Nejvýš“ = u některého servisu chybí cena, skutečné číslo je nižší; cena se doplní v servisní knize motorky.'
export const RETIRED_HINT = 'Trvale vyřazené motorky se neukazují a nepočítají do vytížení ani do průměrů na motorku. Tržby, které vydělaly, v celkové tržbě zůstávají.'

/** Období z výběru jako data dokladů { from, to } ('YYYY-MM-DD' včetně; null = bez omezení). */
export function periodRange(period) {
  if (period?.type === 'month') return { from: monthStartIso(period.year, period.month), to: monthEndIso(period.year, period.month) }
  if (period?.type === 'calendar_year') return { from: `${period.year}-01-01`, to: `${period.year}-12-31` }
  if (period?.type === 'fiscal_year') return { from: `${period.year - 1}-04-01`, to: `${period.year}-03-31` }
  if (period?.type === 'custom') return period.from && period.to ? { from: period.from, to: period.to } : { from: '9999-01-01', to: '9999-01-01' }
  return { from: null, to: null }
}
const inRange = (day, { from, to }) => !!day && (!from || day >= from) && (!to || day <= to)

/** Rezervace probíhající v okně dní (realizované). */
export function runningBookings(bookings, { fromDay, toDay }) {
  return (bookings || []).filter(b => {
    if (!isRealizedBooking(b)) return false
    const s = dayNum(b.start_date), e = dayNum(b.end_date) ?? s
    return s != null && s <= toDay && Math.max(s, e) >= fromDay
  })
}

/** Servisy dokončené v období: { byMoto: { id: { cost, count, missing } }, cost, count, missing } (missing = bez ceny). */
export function serviceCosts(services, range, placeOf = () => null) {
  const mk = () => ({ cost: 0, count: 0, missing: 0 })
  const out = { ...mk(), byMoto: {}, byBranch: {} }
  for (const l of services || []) {
    const day = String(l.completed_date || l.service_date || '').slice(0, 10)
    if (!inRange(day, range)) continue
    const c = effectiveCost(l), place = placeOf(l.moto_id, dayNum(day))
    const groups = [out, l.moto_id && (out.byMoto[l.moto_id] ||= mk()), place && (out.byBranch[place] ||= mk())]
    for (const g of groups) if (g) { g.count++; g.cost += c; if (!c) g.missing++ }
  }
  return out
}

/** Zbývá po servisu. Servis bez ceny číslo neschová (řazení by pak lhalo), jen se u něj napíše „nejvýš“. null = servisy nejsou načtené. */
export const leftOf = (revenue, svc, known = true) => (known ? (revenue || 0) - (svc?.cost || 0) : null)

/** Kolik zákazníci za rezervace opravdu zaplatili (všechny doklady rezervace) → { id: částka }. */
export function paidByBooking(invoices) {
  const m = {}
  for (const r of revenueIn(invoices)) if (r.booking_id) m[r.booking_id] = (m[r.booking_id] || 0) + r.amount
  return m
}

/** Skutečná cena za půjčený den: zaplaceno za rezervace ÷ všechny jejich dny (bez předplatného a výbavy). null = nejsou data. */
export function pricePerDay(list, paid) {
  let sum = 0, days = 0
  for (const b of list) if (!isSubBooking(b) && !isGearBooking(b)) { sum += paid[b.id] || 0; days += rentalDays(b.start_date, b.end_date) }
  return days > 0 ? sum / days : null
}

const group = (list, keyOf) => { const m = {}; for (const x of list) { const k = keyOf(x); if (k) (m[k] ||= []).push(x) } return m }

/** Všechno, co Analýza potřebuje za období, z jednoho výpočtu (stejná čísla na všech záložkách). */
export function periodStats({ fleet, invoices, services }, period, today = dayNum(new Date())) {
  const range = periodRange(period), win = periodWindow(period, fleet.bookings, today)
  const rows = invoices ? revenueIn(invoices, range.from, range.to) : []
  const split = splitRevenue(rows, fleet.bookings, fleet.motorcycles)
  const util = fleetUtilization(fleet, { ...win, today })
  const list = runningBookings(fleet.bookings, win)
  const motoBranch = Object.fromEntries(fleet.motorcycles.map(m => [m.id, m.branch_id]))
  const branchOf = b => effBranchId(b, motoBranch)

  // kde motorka v den servisu stála (mimo okno = dnešní pobočka)
  const tl = buildFleetTimeline({ ...fleet, fromDay: win.fromDay, toDay: win.toDay, today })
  const place = Object.fromEntries(tl.motos.map(t => [t.moto.id, t]))
  const placeOf = (id, d) => { const t = place[id]; return (t && t.loc[d - t.start]) || motoBranch[id] || null }

  // výbava po pobočkách (výpůjčky jen výbavy zvlášť)
  const byId = Object.fromEntries(fleet.bookings.map(b => [b.id, b])), gearByBranch = {}
  for (const r of rows) { const b = byId[r.booking_id]; if (b && isGearBooking(b)) { const k = branchOf(b) || 'none'; gearByBranch[k] = (gearByBranch[k] || 0) + r.amount } }

  const sumOf = o => Object.values(o).reduce((s, v) => s + v, 0)
  const goneIds = new Set(fleet.motorcycles.filter(isRetired).map(m => m.id)), svc = serviceCosts(services, range, placeOf)
  const goneSvc = [...goneIds].map(id => svc.byMoto[id]).filter(Boolean)
  return {
    period, range, win, rows, split, util, list, branchOf, gearByBranch,
    moto: list.filter(b => !isGearBooking(b)), gear: list.filter(isGearBooking),
    byMoto: group(list, b => (isGearBooking(b) ? null : b.moto_id)), byBranch: group(list, branchOf),
    svc, hasRevenue: !!invoices, hasServices: !!services,
    // trvale vyřazené motorky jedním řádkem — aby součet seděl na celkovou tržbu
    retired: { revenue: split.retired, count: list.filter(b => !isGearBooking(b) && goneIds.has(b.moto_id)).length, cost: goneSvc.reduce((a, x) => a + x.cost, 0), missing: goneSvc.reduce((a, x) => a + x.missing, 0) },
    // tržba rezervací bez pobočky / bez motorky (smazaná motorka) — aby součet řádků vždy seděl na celek
    noBranch: split.total - sumOf(split.byBranch) - split.other,
    noMoto: split.total - sumOf(split.byMoto) - split.gear - split.other - split.retired,
  }
}

/** Průměrný počet motorek ve flotile za období; při příliš krátké účasti null (dělit setinou motorky nemá smysl). */
export function avgMotos(u, win) {
  if (!u || !win.days || u.motoDays < Math.min(MIN_EXPOSURE_DAYS, win.days)) return null
  return u.motoDays / win.days
}

/** Srovnání dvou čísel: { label, pct, tone } — jen když jsou obě kladná. */
export function trend(cur, prev) {
  if (!(cur > 0) || !(prev > 0)) return { label: '—', pct: null, tone: 'none' }
  const r = cur / prev - 1
  return { label: r > 0.1 ? 'Roste' : r < -0.05 ? 'Klesá' : 'Stejně', pct: r, tone: r > 0.1 ? 'up' : r < -0.05 ? 'down' : 'same' }
}
