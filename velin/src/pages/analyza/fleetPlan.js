// Výpočty Plánování (odhad): doporučené složení flotily, přesuny, sezónnost a kandidáti na dokoupení / vyřazení.
// Vstup jsou skutečná čísla z periodStats (tržba z dokladů, vytížení = fleetUtilization); pravidla doporučení jsou odhad.
import { buildFleetTimeline, dayNum, dayMonth, isRetired, MIN_EXPOSURE_DAYS } from '../../lib/branchFleet'

export const SLOTS = 8   // na kolik motorek se doporučené složení pobočky počítá
const cat = m => (m?.category || '').toLowerCase()

/** Pobočka × kategorie za období: { [pobočka]: { [kategorie]: { motoDays, rentedDays, availableDays, revenue, ratio, now } } }. */
export function branchCategories(s, fleet) {
  const out = {}, motos = Object.fromEntries(fleet.motorcycles.filter(m => !isRetired(m)).map(m => [m.id, m]))
  const get = (b, c) => ((out[b] ||= {})[c] ||= { cat: c, motoDays: 0, rentedDays: 0, availableDays: 0, revenue: 0, ratio: null, now: 0 })
  for (const [d, t] of eachDay(s, fleet)) {
    const c = cat(t.moto), b = t.loc[d - t.start]
    if (!b || !c) continue
    const g = get(b, c), off = t.off(d)
    g.motoDays++
    if (t.rented[d - t.start]) { g.rentedDays++; g.availableDays++ } else if (!off) g.availableDays++
  }
  // tržba pobočky a kategorie z dokladů rezervací (jen motorky, bez výpůjček výbavy)
  const bookings = Object.fromEntries(fleet.bookings.map(b => [b.id, b]))
  for (const r of s.rows) {
    const b = bookings[r.booking_id], m = b && b.booking_kind !== 'gear' ? motos[b.moto_id] : null, br = b && s.branchOf(b)
    if (m && br && cat(m)) get(br, cat(m)).revenue += r.amount
  }
  for (const m of fleet.motorcycles) if (m.branch_id && !m.is_trailer && !isRetired(m) && cat(m)) get(m.branch_id, cat(m)).now++
  for (const cs of Object.values(out)) for (const g of Object.values(cs)) g.ratio = g.availableDays > 0 ? g.rentedDays / g.availableDays : null
  return out
}

// Den po dni celá flotila; off(d) = motorka v servisu nebo zavřená pobočka (stejně jako vytížení).
function* eachDay(s, fleet) {
  const today = dayNum(new Date())
  const span = (rows, key, a, z) => { const m = {}; for (const r of rows || []) { const f = dayNum(r[a]), e = dayNum(r[z]) ?? today; if (r[key] && f != null) (m[r[key]] ||= []).push([f, Math.max(f, e)]) } return m }
  const closed = span(fleet.closures, 'branch_id', 'closed_from', 'closed_to'), service = span(fleet.services, 'moto_id', 'service_date', 'completed_date')
  const hit = (l, d) => !!l && l.some(([a, z]) => d >= a && d <= z)
  for (const t of buildFleetTimeline({ ...fleet, fromDay: s.win.fromDay, toDay: s.win.toDay, today }).motos) {
    const x = { ...t, off: d => hit(service[t.moto.id], d) || hit(closed[t.loc[d - t.start]], d) }
    for (let i = 0; i < t.loc.length; i++) yield [t.start + i, x]
  }
}

/** Tržba na motorku = tržba ÷ průměrný počet motorek v období; pod měsíc stání se dělí aspoň „jedním motoměsícem“. */
export function perMotoOf(revenue, motoDays, days) {
  if (!days || (!motoDays && !revenue)) return null
  return revenue / Math.max(motoDays / days, Math.min(MIN_EXPOSURE_DAYS, days) / days)
}

/** Doporučené složení pro SLOTS motorek: podle tržby na motorku × vytížení, jen kategorie s vytížením nad 40 %. */
export function optimalFleet(cats) {
  const good = cats.filter(c => (c.ratio || 0) > 0.4 && c.perMoto > 0).map(c => ({ cat: c.cat, score: c.perMoto * c.ratio })).sort((a, b) => b.score - a.score)
  const total = good.reduce((s, c) => s + c.score, 0)
  if (!total) return null
  const plan = good.slice(0, SLOTS).map(c => ({ ...c, raw: c.score / total * SLOTS, n: Math.max(1, Math.floor(c.score / total * SLOTS)) }))
  let left = SLOTS - plan.reduce((s, c) => s + c.n, 0)
  for (const c of [...plan].sort((a, b) => (b.raw % 1) - (a.raw % 1))) if (left > 0) { c.n++; left-- }
  for (const c of [...plan].reverse()) while (left < 0 && c.n > 1) { c.n--; left++ }
  return Object.fromEntries(plan.map(c => [c.cat, c.n]))
}

const SEASONS = m => (m >= 6 && m <= 8 ? 'leto' : (m >= 3 && m <= 5) || m === 9 || m === 10 ? 'jaro_podzim' : 'zima')
/** Vytížení pobočka × kategorie v létě, na jaře a na podzim a v zimě (jen co bylo aspoň jednou půjčené). */
export function seasonRows(s, fleet, branchName) {
  const m = {}
  for (const [d, t] of eachDay(s, fleet)) {
    const c = cat(t.moto), b = t.loc[d - t.start]
    if (!b || !c) continue
    const e = (m[`${b}_${c}`] ||= { id: `${b}_${c}`, branch: branchName(b), cat: c, a: {}, r: {} }), sn = SEASONS(dayMonth(d)), on = t.rented[d - t.start]
    if (on) e.r[sn] = (e.r[sn] || 0) + 1
    if (on || !t.off(d)) e.a[sn] = (e.a[sn] || 0) + 1
  }
  return Object.values(m).filter(e => Object.keys(e.r).length > 0).map(e => {
    const u = k => (e.a[k] ? (e.r[k] || 0) / e.a[k] : null), row = { id: e.id, branch: e.branch, cat: e.cat, leto: u('leto'), jaro_podzim: u('jaro_podzim'), zima: u('zima') }
    const known = ['leto', 'jaro_podzim', 'zima'].filter(k => row[k] != null).sort((x, y) => row[y] - row[x]), top = known[0], low = known[known.length - 1]
    const swings = known.length > 1 && row[top] > 0.75 && row[low] < 0.45
    return { ...row, swings, advice: known.length < 2 ? 'Zatím jen jedno období' : !swings ? 'Vyrovnané' : { leto: 'Posílit v létě', jaro_podzim: 'Posílit na jaře a na podzim', zima: 'Posílit v zimě' }[top] }
  })
}

/** Přesuny: jednotlivé motorky (málo vytížené → pobočka, kde stejná kategorie jede přes 75 %) a po kategoriích. */
export function moveTips(s, fleet, branches, byCat) {
  const name = id => branches.find(b => b.id === id)?.name || '—'
  const enough = (b, c) => { const g = byCat[b]?.[c]; return g && g.motoDays >= MIN_EXPOSURE_DAYS && g.ratio != null ? g : null }
  const single = []
  for (const m of fleet.motorcycles) {
    const c = cat(m), u = s.util.byMoto[m.id]
    if (m.is_trailer || isRetired(m) || !c || !u || u.ratio == null || u.ratio >= 0.6) continue
    const best = branches.filter(b => b.id !== m.branch_id && b.active !== false).map(b => ({ b, r: enough(b.id, c)?.ratio || 0 })).filter(x => x.r > 0.75).sort((x, y) => y.r - x.r)[0]
    if (best) single.push({ id: `${m.id}_${best.b.id}`, moto: m, cat: c, from: name(m.branch_id), fromRatio: u.ratio, to: best.b.name, toRatio: best.r })
  }
  const bulk = []
  for (const c of new Set(fleet.motorcycles.map(cat).filter(Boolean))) {
    for (const a of branches) for (const b of branches) {
      const x = enough(a.id, c), y = enough(b.id, c)
      if (a.id === b.id || !x || !y || x.ratio >= 0.5 || x.now < 2 || y.ratio <= 0.8) continue
      bulk.push({ id: `${c}_${a.id}_${b.id}`, cat: c, fromId: a.id, toId: b.id, from: a.name, fromRatio: x.ratio, to: b.name, toRatio: y.ratio, count: Math.floor(x.now / 2) })
    }
  }
  return { single, bulk }
}

/** Modely k dokoupení a motorky ke zvážení vyřazení. Vráceno = tržba po odečtení servisu za období ÷ pořizovací cena. */
export function buyAndRetire(s, fleet) {
  const motos = fleet.motorcycles.filter(m => !m.is_trailer && !isRetired(m) && s.util.byMoto[m.id]).map(m => {
    const revenue = s.split.byMoto[m.id] || 0, svc = s.svc.byMoto[m.id], price = Number(m.purchase_price) || 0
    const profit = s.hasServices && !svc?.missing ? revenue - (svc?.cost || 0) : null
    return { m, revenue, util: s.util.byMoto[m.id], ratio: s.util.byMoto[m.id].ratio, back: price > 0 && profit != null ? profit / price : null, count: (s.byMoto[m.id] || []).length }
  })
  const groups = {}
  for (const x of motos) (groups[`${x.m.brand || ''} ${x.m.model}`.trim()] ||= []).push(x)
  const avg = (l, f) => { const v = l.map(f).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
  const models = Object.entries(groups).map(([k, l]) => {
    const ratio = avg(l, x => x.ratio), back = avg(l, x => x.back), days = l.reduce((a, x) => a + x.util.motoDays, 0)
    const advice = days < MIN_EXPOSURE_DAYS || ratio == null ? 'Málo dat' : ratio > 0.6 && (back == null || back > 0) ? 'Dokoupit' : ratio > 0.4 ? 'Sledovat' : 'Nedokupovat'
    return { id: k, model: k, cat: cat(l[0].m), pieces: l.length, ratio, back, count: avg(l, x => x.count), advice }
  })
  const retire = motos.filter(x => x.util.motoDays >= MIN_EXPOSURE_DAYS && ((x.ratio != null && x.ratio < 0.4) || x.back < 0)).sort((a, b) => a.ratio - b.ratio)
  return { models, retire }
}
