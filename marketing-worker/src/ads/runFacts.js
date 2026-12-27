// Podklady pro vyhodnocení kampaní, které reklamní systém sám neřekne: jak moc kampaň naráží na denní
// rozpočet a kolik zaplacených rezervací z ní skutečně přišlo podle vlastního systému (návštěvy webu,
// počítá se i bez souhlasu s cookies — tabulka mkt_booking_sources). Čisté funkce jsou testované.
import { sb } from '../db.js'

const avg = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null)
const PAID = new Set(['paid', 'partial_refund'])

/**
 * Čerpání denního rozpočtu za posledních 7 dní s provozem.
 * @param {object[]} rows denní řádky jedné kampaně seřazené podle dne (cost_czk, meta.is.lost_budget)
 * @param {number|null} budget dnešní denní rozpočet
 */
export function budgetUse(rows, budget) {
  const live = rows.filter((r) => Number(r.cost_czk) > 0).slice(-7)
  if (!live.length || !(budget > 0)) return null
  const spent = avg(live.map((r) => Number(r.cost_czk)))
  const lost = live.map((r) => r.meta?.is?.lost_budget).filter((v) => typeof v === 'number')
  const share = live.map((r) => r.meta?.is?.share).filter((v) => typeof v === 'number')
  return { days: live.length, avg_daily_cost: Math.round(spent), spent_pct_of_budget: Math.round((spent / budget) * 100),
    days_at_limit: live.filter((r) => Number(r.cost_czk) >= budget * 0.95).length,
    lost_to_budget_pct: lost.length ? Math.round(avg(lost) * 100) : null, search_share_pct: share.length ? Math.round(avg(share) * 100) : null }
}

const WEEK = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne']

/**
 * Útrata podle dne v týdnu (dny s provozem z předaného období) — které dny jsou silné a jestli v nich
 * kampaň naráží na denní rozpočet. Majitel: klíčové dny (hlavně pátek a pondělí) nesmí rozpočet brzdit.
 */
export function weekdayUse(rows, budget) {
  const by = new Map()
  for (const r of rows || []) {
    const cost = Number(r.cost_czk)
    if (!(cost > 0)) continue
    const d = WEEK[(new Date(`${r.day}T12:00:00Z`).getUTCDay() + 6) % 7]
    const x = by.get(d) || { day: d, days: 0, cost: 0, at_limit: 0, conv: 0 }
    x.days += 1; x.cost += cost; x.conv += Number(r.conversions) || 0
    if (budget > 0 && cost >= budget * 0.95) x.at_limit += 1
    by.set(d, x)
  }
  if (by.size < 3) return null
  return WEEK.filter((d) => by.has(d)).map((d) => { const x = by.get(d); return { day: d, days: x.days, avg_cost: Math.round(x.cost / x.days), at_limit: x.at_limit, conversions: Math.round(x.conv * 10) / 10 } })
}

/** Řádky zdrojů rezervací → součty podle kampaně (utm_campaign) a zdroje. Zkušební rezervace se nepočítají. */
export function sumOwn(rows) {
  const by = new Map()
  for (const r of rows || []) {
    const b = Array.isArray(r.bookings) ? r.bookings[0] : r.bookings
    if (!b || b.is_test === true) continue
    const key = `${r.utm_source || ''}|${r.utm_medium || ''}|${r.utm_campaign || ''}`
    const x = by.get(key) || { source: r.utm_source || '', medium: r.utm_medium || '', campaign: r.utm_campaign || '', bookings: 0, paid: 0, revenue: 0 }
    x.bookings += 1
    if (PAID.has(String(b.payment_status))) { x.paid += 1; x.revenue += Math.round(Number(b.total_price) || 0) }
    by.set(key, x)
  }
  return [...by.values()].filter((x) => x.source || x.campaign).sort((a, b) => b.revenue - a.revenue)
}

/** Rezervace podle kampaně z vlastního systému od daného dne; null = přehled není k dispozici (chybí tabulka). */
export async function ownResults(fromDay) {
  const r = await sb.from('mkt_booking_sources').select('utm_source, utm_medium, utm_campaign, bookings!inner(payment_status, total_price, is_test, created_at)')
    .gte('bookings.created_at', `${fromDay}T00:00:00Z`).limit(5000)
  return r.error ? null : sumOwn(r.data)
}

/** Hledané výrazy z posledního stažení (každé stažení ukládá součet za 14 dní) — bez opakování, nejdražší napřed. */
export function latestTerms(rows, limit = 150) {
  const seen = new Set(), out = []
  for (const t of [...(rows || [])].sort((a, b) => (a.day === b.day ? Number(b.cost_czk) - Number(a.cost_czk) : a.day < b.day ? 1 : -1))) {
    const key = `${t.account_id}|${t.parent_id}|${t.name}`
    if (seen.has(key)) continue
    seen.add(key); out.push(t)
  }
  return out.sort((a, b) => Number(b.cost_czk) - Number(a.cost_czk)).slice(0, limit)
}
