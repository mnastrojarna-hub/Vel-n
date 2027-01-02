// Stupňovaný ceník výpůjčky JEN výbavy a doplňková výbava (2027-01-02, SQL 20270110b–e).
// Cena za D dní = 1. den + 2.–7. den × min(D−1, 6) + od 8. dne × max(D−7, 0) — zrcadlo SQL _gear_tier_total,
// _gear_line_total a _gear_lines_total. Řádek rezervace bez price_first = dřívější lineární cena za den.
// Závazná cena je vždy ze serveru (quote_gear_booking / admin_update_gear_booking); tady jen zobrazení a odhad.
import { czk } from './format'

const has = v => v !== null && v !== undefined && v !== ''
const num = v => Number(v) || 0

export function tierTotal(first, next, long, days) {
  const d = Number(days) || 0
  if (d < 1) return 0
  const n = has(next) ? num(next) : num(first)
  const l = has(long) ? num(long) : n
  return num(first) + n * Math.min(d - 1, 6) + l * Math.max(d - 7, 0)
}

/** Má ceník (gear_rental_prices) už sloupce stupňovaných cen? Před nasazením SQL ne → cena za den × dny. */
export const hasTiers = prices => (Array.isArray(prices) ? prices : []).some(p => p && 'price_next_day' in p)

/** Řádek ceníku za D dní. */
export const priceRowTotal = (p, days) => tierTotal(p?.price_per_day, p?.price_next_day, p?.price_long_day, days)

/** „690 Kč první den, každý další den +300 Kč (od 8. dne +150 Kč)“; stejná cena všech dnů → „200 Kč/den“. */
export function tierText(first, next, long) {
  const n = has(next) ? num(next) : num(first)
  const l = has(long) ? num(long) : n
  if (n === num(first) && l === n) return `${czk(num(first))}/den`
  return `${czk(num(first))} první den, každý další den +${czk(n)}${l !== n ? ` (od 8. dne +${czk(l)})` : ''}`
}
export const priceRowText = p => tierText(p?.price_per_day, p?.price_next_day, p?.price_long_day)

// ── řádky rezervace (bookings.gear_lines / quote lines) ──
export const isTierLine = l => !!l && typeof l === 'object' && 'price_first' in l
const lineQty = l => Math.max(1, num(l?.qty) || 1)

export function gearLineTotal(l, days) {
  return lineQty(l) * (isTierLine(l) ? tierTotal(l.price_first, l.price_next, l.price_long, days) : num(l?.price_per_day) * Math.max(0, Number(days) || 0))
}
/** Sazba řádku slovy; u nových řádků NIKDY price_per_day (to je jen průměr na den). */
export const gearLinePriceText = l => (isTierLine(l) ? tierText(l.price_first, l.price_next, l.price_long) : `${czk(l?.price_per_day)}/den`)

/** Mezisoučet výbavy: součet řádků; dřívější objednávka (bez price_first) = uložená cena za den × dny. */
export function gearSubtotal(lines, perDay, days) {
  const list = (Array.isArray(lines) ? lines : []).filter(l => l && typeof l === 'object')
  if (!list.some(isTierLine)) return num(perDay) * days
  return list.reduce((s, l) => s + gearLineTotal(l, days), 0)
}

// ── doplňková výbava: [{key, size, qty}] ──
export const EXTRA_LABELS = {
  raincoat: 'Nepromoky', back_protector: 'Páteřák', tankbag_small: 'Tankvak malý',
  tankbag_large: 'Tankvak velký', cargo_net: 'Síť na zavazadla', disc_lock: 'Kotoučový zámek',
}
export const NO_SIZE = 'UNI'

/** Doplňky rezervace s názvem (řádek objednávky → známý název → klíč). */
export function bookingExtras(b) {
  const lines = Array.isArray(b?.gear_lines) ? b.gear_lines : []
  return (Array.isArray(b?.gear_extras) ? b.gear_extras : []).filter(e => e?.key && num(e.qty) > 0).map(e => ({
    key: e.key, size: e.size || NO_SIZE, qty: num(e.qty),
    label: lines.find(l => l?.kind === 'extra' && l.key === e.key)?.label || EXTRA_LABELS[e.key] || e.key,
  }))
}
/** „Nepromoky L × 2“ */
export function extraText(e, label = e.label || EXTRA_LABELS[e.key] || e.key) {
  return `${label}${e.size && e.size !== NO_SIZE ? ` ${e.size}` : ''}${e.qty > 1 ? ` × ${e.qty}` : ''}`
}
/** Tvar pro RPC (bez velikosti = null). */
export const extrasPayload = list => (list || []).filter(e => e.qty > 0)
  .map(e => ({ key: e.key, size: e.size && e.size !== NO_SIZE ? e.size : null, qty: e.qty }))

/** Doplňky z naceněných řádků serveru → hodnota sloupce bookings.gear_extras. */
export const extrasFromLines = lines => (Array.isArray(lines) ? lines : []).filter(l => l?.kind === 'extra')
  .map(l => ({ key: l.key, size: l.size || NO_SIZE, qty: lineQty(l) }))

/** Přehled změn pro historii / e-mail (zrcadlo SQL _gear_extras_sizes): {tankbag_small:'1×', raincoat:'L'} */
export function extrasMap(list) {
  const out = {}
  for (const e of list || []) {
    const q = num(e.qty) || 1
    const t = !e.size || e.size === NO_SIZE ? `${q}×` : q === 1 ? e.size : `${q}× ${e.size}`
    out[e.key] = out[e.key] ? `${out[e.key]}, ${t}` : t
  }
  return out
}
