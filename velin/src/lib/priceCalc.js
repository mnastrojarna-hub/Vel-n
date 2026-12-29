// Kalkulace ceny motorky (Analýza → Plánování → Kalkulace cen). JEN ODHAD — skutečný ceník se nemění.
//
//   roční nájezd     = km na půjčený den × půjčené dny za rok
//   náklady za rok   = nájezd × Kč/km (servis) + pojištění a čistírna
//   náklady na návratnost = pořizovací cena + náklady za rok × roky návratnosti
//   základ bez marže = náklady na návratnost ÷ (půjčené dny × roky);  základní cena = základ + marže
//   dny v týdnu: Po = Pá = základní, Út = St ×0,8, Čt ×0,9, So ×1,2, Ne ×1,1
//
// Půjčené dny i km na den jsou SKUTEČNÉ (rezervace, stavy tachometru) — nikdy se nenahrazují průměrem jen proto, že
// vyšly mimo „obvyklý“ rozsah. Málo dat se označí a hodnotu jde zadat ručně; předpoklad z parametrů se použije jen tam,
// kde žádná data nejsou. Motorky na motohodiny: Kč/km u nich nedává smysl, servis za rok je samostatný parametr.
import { buildFleetTimeline, dayNum, dayMonth } from './branchFleet'
import { FLEET_CALC } from './fleetCalc'

const KIDS = FLEET_CALC.categoryParams.detske
export const DEFAULT_PARAMS = {
  kcPerKm: 2,             // servis: Kč za 1 km ročního nájezdu
  mhServiceYear: KIDS.avgServicePerEvent * KIDS.servicesPerYear,   // servis za rok u motorek na motohodiny
  insuranceYear: 13000,   // pojištění + čistírna za rok
  paybackYears: 2,        // za kolik let se má motorka vrátit
  marginPct: 25,          // marže nad základ
  seasonFrom: 4,          // sezóna od měsíce (1–12)
  seasonTo: 10,           // sezóna do měsíce (včetně)
  fallbackRentedDays: 60, // předpoklad půjčených dní za rok, dokud motorka není ani jednou půjčená
  kmPerDay: 250,          // předpoklad km na půjčený den, dokud není ani jedno půjčení se stavy tachometru
  minObsDays: 30,         // pod tolika sledovanými dny „málo dat“
}

export const DAY_COEF = { mon: 1, tue: 0.8, wed: 0.8, thu: 0.9, fri: 1, sat: 1.2, sun: 1.1 }
export const DAY_LABELS = { mon: 'Po', tue: 'Út', wed: 'St', thu: 'Čt', fri: 'Pá', sat: 'So', sun: 'Ne' }

/** Je měsíc (1–12) v sezóně? Zvládá i sezónu přes Nový rok (např. 11–3). */
export function inSeason(month, p) {
  return p.seasonFrom <= p.seasonTo ? (month >= p.seasonFrom && month <= p.seasonTo) : (month >= p.seasonFrom || month <= p.seasonTo)
}

/** Počet dní sezóny v jednom (nepřestupném) roce — základ ročního přepočtu. */
export function seasonDaysPerYear(p) {
  let n = 0
  for (let m = 1; m <= 12; m++) if (inSeason(m, p)) n += new Date(2025, m, 0).getDate()
  return n
}

/** Parametry z formuláře (texty) → čísla; prázdné nebo nesmyslné = výchozí. */
export function cleanParams(form) {
  const p = {}
  for (const [k, def] of Object.entries(DEFAULT_PARAMS)) {
    const v = Number(String(form?.[k] ?? '').replace(',', '.'))
    p[k] = String(form?.[k] ?? '') !== '' && Number.isFinite(v) && v >= 0 ? v : def
  }
  if (!(p.paybackYears > 0)) p.paybackYears = DEFAULT_PARAMS.paybackYears
  for (const k of ['seasonFrom', 'seasonTo']) p[k] = Math.min(12, Math.max(1, Math.round(p[k])))
  return p
}

/**
 * Půjčené dny v sezóně za celou dobu, co je motorka ve flotile: { [motoId]: { rented, available, allRented } }.
 * available = dny sezóny, kdy půjčená být mohla (bez servisu a zavřené pobočky) — stejné pravidlo jako vytížení.
 */
export function seasonUse(fleet, p, today = dayNum(new Date())) {
  let from = today
  for (const m of fleet.motorcycles) { const a = dayNum(m.acquired_at) ?? dayNum(m.created_at); if (a != null && a < from) from = a }
  for (const b of fleet.bookings) { const s = dayNum(b.start_date); if (s != null && s < from) from = s }
  const spans = (rows, key, a, z) => {
    const m = {}
    for (const r of rows || []) { const s = dayNum(r[a]), e = dayNum(r[z]) ?? today; if (r[key] && s != null) (m[r[key]] ||= []).push([s, Math.max(s, e)]) }
    return m
  }
  const closed = spans(fleet.closures, 'branch_id', 'closed_from', 'closed_to'), service = spans(fleet.services, 'moto_id', 'service_date', 'completed_date')
  const hit = (list, d) => !!list && list.some(([s, e]) => d >= s && d <= e)
  const out = {}
  for (const t of buildFleetTimeline({ ...fleet, fromDay: from, toDay: today, today }).motos) {
    const u = (out[t.moto.id] = { rented: 0, available: 0, allRented: 0 })
    for (let i = 0; i < t.loc.length; i++) {
      const d = t.start + i
      if (t.rented[i]) u.allRented++
      if (!inSeason(dayMonth(d), p)) continue
      if (t.rented[i]) { u.rented++; u.available++ }
      else if (!hit(service[t.moto.id], d) && !hit(closed[t.loc[i]], d)) u.available++
    }
  }
  return out
}

const manualNum = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return String(v ?? '').trim() !== '' && Number.isFinite(n) && n > 0 ? n : null }

/**
 * Kalkulace jedné motorky. `use` = řádek seasonUse, `rentals` = půjčení motorky (najezdCalc.rentalReadings),
 * `manual` = { days, km } zadané ručně, `p` = cleanParams. Zdroj hodnoty: rucne | data | malo (málo dat) | odhad.
 */
export function calcMotoPrice(moto, use, rentals, manual, p) {
  const purchase = Number(moto.purchase_price) || 0, mh = moto.tracking_unit === 'mh'
  const season = seasonDaysPerYear(p)

  // půjčené dny za rok
  const daysReal = use && use.available > 0 && use.rented > 0 ? use.rented / use.available * season : null
  const daysManual = manualNum(manual?.days)
  const daysSource = daysManual != null ? 'rucne' : daysReal == null ? 'odhad' : use.available < p.minObsDays ? 'malo' : 'data'
  const rentedDays = Math.min(daysManual ?? daysReal ?? p.fallbackRentedDays, 365)

  // km na půjčený den: rezervace s oběma stavy tachometru; bez nich celý nájezd od koupě ÷ půjčené dny, ale jen když je
  // půjčených dní dost (jinak by přesuny a servis udělaly tisíce km na den)
  const known = (rentals || []).filter(r => r.km != null)
  let kmSum = known.reduce((s, r) => s + r.km, 0), kmDays = known.reduce((s, r) => s + r.days, 0), kmFrom = 'pujceni'
  const driven = (Number(moto.mileage) || 0) - (Number(moto.purchase_mileage) || 0)
  if (!kmDays && driven > 0 && use?.allRented >= Math.max(1, p.minObsDays)) { kmSum = driven; kmDays = use.allRented; kmFrom = 'tachometr' }
  const kmReal = kmDays > 0 ? kmSum / kmDays : null
  const kmManual = manualNum(manual?.km)
  const kmSource = kmManual != null ? 'rucne' : kmReal == null ? 'odhad' : kmDays < p.minObsDays ? 'malo' : 'data'
  const kmPerDay = kmManual ?? kmReal ?? (mh ? null : p.kmPerDay)
  const annualKm = kmPerDay == null ? null : kmPerDay * rentedDays

  const serviceYear = mh ? p.mhServiceYear : annualKm * p.kcPerKm
  const costsYear = serviceYear + p.insuranceYear
  const costsPayback = purchase + costsYear * p.paybackYears
  const ok = purchase > 0 && rentedDays > 0
  const baseNoMargin = ok ? costsPayback / (rentedDays * p.paybackYears) : null
  const base = ok ? baseNoMargin * (1 + p.marginPct / 100) : null
  const currentMon = Number(moto.price_mon ?? moto.price_weekday) || 0
  return {
    ok, purchase, mh, use, daysReal, daysSource, rentedDays, kmReal, kmDays, kmFrom, kmSource, kmPerDay, annualKm,
    serviceYear, costsYear, costsPayback, baseNoMargin, base,
    days: Object.fromEntries(Object.entries(DAY_COEF).map(([k, c]) => [k, ok ? Math.round(base * c) : null])),
    currentMon, diff: ok && currentMon > 0 ? base / currentMon - 1 : null,
  }
}
