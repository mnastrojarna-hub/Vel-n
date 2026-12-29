import { localIso } from '../../lib/localDate'
import { dateText } from '../../lib/format'
import { rangeOf, shift, addDays, daysIn } from './visitPeriod'

// Návštěvnost: co je ve zvoleném dni / týdnu / měsíci / roce a co bylo v předchozím stejném období.
// Otisk návštěvníka se každý den mění, proto se lidé za víc dní sčítají po dnech (kdo přišel dvakrát, je tam dvakrát).
export const byMonth = p => p.unit === 'rok' || (p.unit === 'vlastni' && daysIn(rangeOf(p)) > 62)

/** Co načíst do grafu: zvolené období a předchozí stejné; u jednoho dne posledních 7 dní. */
export function contextOf(p) {
  const r = rangeOf(p)
  if (p.unit === 'den') return { from: addDays(p.at, -6), to: r.to, gran: 'day' }
  return { from: p.unit === 'vlastni' ? r.from : rangeOf(shift(p, -1)).from, to: r.to, gran: byMonth(p) ? 'month' : 'day' }
}

const sum = rows => rows.reduce((a, r) => ({ views: a.views + r.views, visitors: a.visitors + r.visitors }), { views: 0, visitors: 0 })
const parse = timeline => (timeline || []).map(r => ({ day: localIso(new Date(r.bucket)), views: Number(r.views || 0), visitors: Number(r.visitors || 0) }))

/** Řádky „po dnech“ / „po měsících“ bez budoucnosti; den bez návštěv = 0. U jednoho dne posledních 7 dní. */
export function rowsOf(p, timeline) {
  const ctx = contextOf(p), from = p.unit === 'den' ? ctx.from : rangeOf(p).from, today = localIso(), to = ctx.to < today ? ctx.to : today
  const got = Object.fromEntries(parse(timeline).map(r => [ctx.gran === 'month' ? r.day.slice(0, 7) : r.day, r])), out = []
  for (let d = from; d <= to;) {
    const month = ctx.gran === 'month', date = new Date(`${d}T12:00:00`), r = got[month ? d.slice(0, 7) : d]
    out.push({ at: d, views: r?.views || 0, visitors: r?.visitors || 0,
      label: month ? date.toLocaleDateString('cs-CZ', { month: 'short' }) : p.unit === 'mesic' ? String(date.getDate()) : `${date.toLocaleDateString('cs-CZ', { weekday: 'short' })} ${date.getDate()}. ${date.getMonth() + 1}.`,
      name: month ? date.toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' }) : `${date.toLocaleDateString('cs-CZ', { weekday: 'long' })} ${dateText(date)}` })
    d = month ? localIso(new Date(date.getFullYear(), date.getMonth() + 1, 1)) : addDays(d, 1)
  }
  return out
}

/** Předchozí stejné období { views, visitors }; null = nedá se srovnat (vlastní období, nebo před začátkem ověřování lidí). */
export function prevOf(p, timeline, since) {
  if (p.unit === 'vlastni') return null
  const r = rangeOf(shift(p, -1))
  return since && r.from < since ? null : sum(parse(timeline).filter(x => x.day >= r.from && x.day <= r.to))
}

/** Kolik kterých dnů období mělo (bez budoucích a bez dnů před začátkem měření) — pro průměry na den. */
export function dayCounts(range, since) {
  const today = localIso(), from = since && since > range.from ? since : range.from, to = range.to < today ? range.to : today, dow = {}
  let days = 0
  for (let d = from; d <= to; d = addDays(d, 1)) { const k = new Date(`${d}T12:00:00`).getDay() || 7; dow[k] = (dow[k] || 0) + 1; days++ }
  return { days, dow }
}
