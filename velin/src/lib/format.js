// Jeden zápis částky, čísla, data a nájezdu pro celý Velín (dřív asi 60 vlastních funkcí ve 20 variantách).
// Chybějící hodnota = „—“ (nikdy „0 Kč“), nula = „0 Kč“. Haléře jen když nějaké jsou.
const has = (v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v))
const DASH = '—'

/** 1234.5 → „1 234,50 Kč“, 1234 → „1 234 Kč“; `round` = zaokrouhlit na celé koruny (přehledy a grafy). */
export function czk(v, { round = false } = {}) {
  if (!has(v)) return DASH
  const n = round ? Math.round(Number(v)) : Math.round(Number(v) * 100) / 100
  const d = Number.isInteger(n) ? 0 : 2
  return `${(n === 0 ? 0 : n).toLocaleString('cs-CZ', { minimumFractionDigits: d, maximumFractionDigits: d })} Kč`
}

/** 1234.56 → „1 234,6“ (nejvýš `max` desetinných míst). */
export const num = (v, max = 1) => (has(v) ? Number(v).toLocaleString('cs-CZ', { maximumFractionDigits: max }) : DASH)

/** 0.4567 → „46 %“; null → „—“. */
export const pct = (ratio, max = 0) => (has(ratio) ? `${(Number(ratio) * 100).toLocaleString('cs-CZ', { maximumFractionDigits: max })} %` : DASH)

/** Nájezd s jednotkou motorky („12 345 km“ / „87 MH“). */
export const kmText = (v, unit) => (has(v) ? `${Math.round(Number(v)).toLocaleString('cs-CZ')} ${unit === 'mh' ? 'MH' : 'km'}` : DASH)

const toDate = (v) => {
  if (!v) return null
  // samotné datum = místní den (bez posunu časovým pásmem)
  const d = v instanceof Date ? v : new Date(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00` : v)
  return Number.isNaN(d.getTime()) ? null : d
}

/** „29. 12. 2026“ */
export const dateText = (v) => toDate(v)?.toLocaleDateString('cs-CZ') ?? DASH

/** „29. 12. 2026 14:05“ */
export const dateTimeText = (v) => {
  const d = toDate(v)
  return d ? `${d.toLocaleDateString('cs-CZ')} ${d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}` : DASH
}

/** Český tvar podle počtu: plural(3, 'motorka', 'motorky', 'motorek') → „3 motorky“. */
export const plural = (n, one, few, many) => `${Number(n || 0).toLocaleString('cs-CZ')} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`
