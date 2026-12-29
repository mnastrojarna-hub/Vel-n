// Nájezd: najeto za půjčení = stav při VRÁCENÍ − stav při PŘEVZETÍ téže rezervace. Km mezi vrácením a dalším převzetím
// (přesuny, servis) jsou zvlášť. Chybí-li některý stav, nic se nedopočítává (null = „—“).
// Převzetí = bookings.mileage_start (předávací protokol), vrácení = přijatý stav z displeje jednotky
// (moto_odometer_readings kind return), jinak bookings.mileage_end.
import { isRealizedBooking } from '../../lib/revenueUtils'
import { isGearBooking } from '../../lib/bookingKind'
import { rentalDays } from '../../lib/rentalDays'
import { dayNum } from '../../lib/branchFleet'

const pos = (v) => (Number(v) > 0 ? Number(v) : null)

/** Půjčení se stavy tachometru: [{ b, moto_id, start, end, km, day, back }], podle motorek a data. */
export function rentalReadings(bookings, returns, motorcycles) {
  const ret = {}
  for (const r of returns || []) if (r.booking_id) ret[r.booking_id] = Number(r.km)   // od nejstaršího → zůstane nejnovější
  const bought = Object.fromEntries((motorcycles || []).map(m => [m.id, Number(m.purchase_mileage) || 0]))
  return (bookings || []).filter(b => b.moto_id && isRealizedBooking(b) && !isGearBooking(b) && (b.mileage_start > 0 || b.status === 'completed'))
    .map(b => {
      const start = pos(b.mileage_start), end = pos(ret[b.id] ?? b.mileage_end)
      // převzetí zapsané bez nákupních km (nižší než stav při nákupu) nebo vrácení pod převzetím = vadné čtení
      const good = start != null && end != null && end >= start && !(start < bought[b.moto_id] && end >= bought[b.moto_id])
      return { b, moto_id: b.moto_id, user_id: b.user_id, start, end, km: good ? end - start : null, day: dayNum(b.start_date), back: b.status === 'completed', days: rentalDays(b.start_date, b.end_date) }
    }).sort((a, z) => a.moto_id.localeCompare(z.moto_id) || a.day - z.day)
}

/** Mezery mezi po sobě jdoucími půjčeními motorky: { moto_id, day (další převzetí), km | null, total | null }. */
export function betweenRentals(list) {
  const out = []
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], z = list[i]
    if (a.moto_id !== z.moto_id || z.start == null) continue
    out.push({ moto_id: z.moto_id, day: z.day, km: a.km != null && z.start >= a.end ? z.start - a.end : null, total: a.start != null && z.start >= a.start ? z.start - a.start : null })
  }
  return out
}

const sum = (list, f) => list.reduce((s, x) => s + (f(x) ?? 0), 0)

/** Souhrn seznamu půjčení: { rentals (vrácených), known (se dvěma stavy), km | null, days (jen známých) }. */
export function rentalSum(list) {
  const back = list.filter(r => r.back), known = back.filter(r => r.km != null)
  return { rentals: back.length, known: known.length, km: known.length ? sum(known, r => r.km) : null, days: sum(known, r => r.days) }
}

/** Nájezd jedné motorky pro její detail (stejná pravidla jako Analýza → Motorky → Nájezd); neznámé = null. */
export function motoKmStats(moto, bookings, returns) {
  const r = rentalSum(rentalReadings(bookings, returns, [moto])), now = Number(moto.mileage) || null
  const driven = now == null ? null : Math.max(0, now - (Number(moto.purchase_mileage) || 0))
  const acquired = dayNum(moto.acquired_at), days = acquired ? dayNum(new Date()) - acquired : 0
  return { driven, perCalDay: driven != null && days > 0 ? driven / days : null, perRentalDay: r.days ? r.km / r.days : null, known: r.known, rentals: r.rentals }
}

/** Souhrn mezer: { km | null, total | null } (total = od převzetí k dalšímu převzetí, i s přesuny). */
export function gapSum(gaps) {
  const k = gaps.filter(g => g.km != null), t = gaps.filter(g => g.total != null)
  return { km: k.length ? sum(k, g => g.km) : null, total: t.length ? sum(t, g => g.total) : null }
}
