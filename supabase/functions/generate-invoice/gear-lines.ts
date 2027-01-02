// ===== generate-invoice/gear-lines.ts =====
// Výpůjčka JEN výbavy (bookings.booking_kind = 'gear', DESIGN-GEAR §3.4, 2026-10-23):
// ZF / DP / rozdílový doklad bez řádku „Pronájem motorky“ a bez přistavení. Položky
// z bookings.gear_lines (tvar _gear_rental_quote().lines: {key, kind set|item, label,
// includes[], sizes{key: velikost}, price_per_day, total}) — „Půjčení výbavy: <název>
// (<velikosti>) — <termín>“, množství = dny (VČETNĚ prvního i posledního dne, jako ceník
// výpůjčky), cena = Kč/den. Nový stupňovaný ceník (2027-01-02, řádek s `price_first`) = JEDEN
// řádek za celou výpůjčku cenou `total`, doplňky (kind 'extra') s počtem kusů — nikdy průměr × dny. Poukaz / dorovnání karty doplní index.ts stejně jako u motorky.
// Nesedí-li součet řádků na cenu rezervace (ruční zásah, úprava), srovná ho řádek korekce
// → doklad vždy = zaplacená částka. Účetní text dokladu zůstává česky (jako motorka).

import { hasTieredLines, isTieredLine, lineQty, lineTotal } from '../_shared/gear-price.ts'

// deno-lint-ignore no-explicit-any
type Any = any
export interface InvoiceItem { description: string; qty: number; unit_price: number }

// Názvy kusů v kompletu (malými písmeny, jako dřívější e-shop doklad výpůjčky).
const PART_CS: Record<string, string> = { helmet: 'helma', jacket: 'bunda', pants: 'kalhoty', gloves: 'rukavice', boots: 'boty' }
export const GEAR_DAY_LABEL = 'Půjčení výbavy'
export const GEAR_SUBJECT = 'výpůjčka výbavy'

export function isGearBooking(b: Any): boolean {
  return !!b && b.booking_kind === 'gear'
}

/** Počet dní výpůjčky včetně prvního i posledního dne (z kalendářních dat). */
export function gearDays(start: unknown, end: unknown): number {
  const s = Date.parse(String(start || '').slice(0, 10) + 'T00:00:00Z')
  const e = Date.parse(String(end || '').slice(0, 10) + 'T00:00:00Z')
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1
  return Math.round((e - s) / 86400000) + 1
}

/** Velikosti řádku: kus → „M“, komplet → „helma M, bunda L, …“ (pořadí dle includes).
 *  Kus nepřevzatý při předání (`not_taken`, submit-handover-protocol; řádek se platí dál) → „nepřevzato“. */
export function gearSizesText(line: Any): string {
  const sizes = (line && typeof line.sizes === 'object' && line.sizes) ? line.sizes as Record<string, unknown> : {}
  const nt: string[] = Array.isArray(line?.not_taken) ? line.not_taken.map(String) : []
  const keys: string[] = Array.isArray(line?.includes) && line.includes.length ? line.includes.map(String)
    : [...Object.keys(sizes), ...nt.filter((k) => !(k in sizes))]
  const parts: string[] = []
  for (const k of keys) {
    const v = nt.includes(k) ? 'nepřevzato' : String(sizes[k] ?? '').trim()
    if (!v) continue
    parts.push(line?.kind === 'set' || keys.length > 1 ? `${PART_CS[k] || k} ${v}` : v)
  }
  return parts.join(', ')
}

const daysCs = (n: number) => `${n} ${n === 1 ? 'den' : n < 5 ? 'dny' : 'dní'}`
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/**
 * Položky pronájmu výbavy pro běžný doklad. `expectedRental` = cena pronájmu před slevami
 * (stejný vzorec jako baseRental u motorky: total − výbava − doprava + slevy − dorovnání).
 */
export function gearInvoiceItems(b: Any, o: { startDate: string; endDate: string; expectedRental: number }): InvoiceItem[] {
  const days = gearDays(b.start_date, b.end_date)
  const period = `${o.startDate} – ${o.endDate}`
  const items: InvoiceItem[] = []
  const lines = Array.isArray(b.gear_lines) ? b.gear_lines : []
  for (const ln of lines) {
    if (!ln || typeof ln !== 'object') continue
    if (isTieredLine(ln)) {
      const total = lineTotal(ln, days), n = lineQty(ln), unit = r2(total / n)
      const exact = r2(unit * n) === total // nedělitelná cena → jedna položka s počtem v popisu
      const szT = gearSizesText(ln), lbl = String(ln.label || ln.key || 'výbava').trim()
      items.push({
        description: `${GEAR_DAY_LABEL}: ${exact || n === 1 ? '' : `${n}× `}${lbl}${szT ? ` (${szT})` : ''} — ${period} (${daysCs(days)})`,
        qty: exact ? n : 1, unit_price: exact ? unit : total,
      })
      continue
    }
    const ppd = Number(ln.price_per_day)
    if (!Number.isFinite(ppd)) continue
    const sz = gearSizesText(ln)
    const label = String(ln.label || ln.key || 'výbava').trim()
    items.push({ description: `${GEAR_DAY_LABEL}: ${label}${sz ? ` (${sz})` : ''} — ${period}`, qty: days, unit_price: r2(ppd) })
  }
  const expected = r2(o.expectedRental)
  if (!items.length) {
    // Bez naceněných řádků (ruční řádek z Velína) — jediný řádek jako u motorky.
    items.push({ description: `${GEAR_DAY_LABEL} — ${period}`, qty: days, unit_price: r2(expected / days) })
    const diff1 = r2(expected - r2(expected / days) * days)
    if (Math.abs(diff1) >= 0.01) items.push({ description: 'Korekce ceny výpůjčky', qty: 1, unit_price: diff1 })
    return items
  }
  const sum = r2(items.reduce((s, it) => s + it.unit_price * it.qty, 0))
  const diff = r2(expected - sum)
  if (Math.abs(diff) >= 0.01) items.push({ description: 'Korekce ceny výpůjčky', qty: 1, unit_price: diff })
  return items
}

/** Zdroj denních cen pro rozpis přidaných/odebraných dnů u rozdílového dokladu (calcPriceBreakdown).
 *  Stupňovaný ceník denní cenu nemá (den navíc stojí jinak než první) → null = jeden řádek doplatku. */
export function gearDaySource(b: Any): Record<string, number> | null {
  if (hasTieredLines(b?.gear_lines)) return null
  const ppd = Number(b?.gear_per_day)
  if (Number.isFinite(ppd) && ppd > 0) return { price_weekday: ppd }
  const lines = Array.isArray(b?.gear_lines) ? b.gear_lines : []
  const sum = lines.reduce((s: number, l: Any) => s + (Number(l?.price_per_day) || 0), 0)
  return sum > 0 ? { price_weekday: sum } : null
}
