// ===== _shared/crypto/math.ts =====
// Přesná desetinná aritmetika částek v minci (bez plovoucí čárky — BigInt v nejmenších jednotkách).
// Autoritativní výpočet částky požadavku a vratky dělá SQL (create_crypto_payment_request, crypto_refund_open);
// tady je TÁŽ pravidla pro edge (formát částek, převody jednotek ze sítě, rozhodnutí v testech) — K1 §3, §4, §7.

const pow10 = (n: number) => 10n ** BigInt(n)

/** Desetinné číslo (číslo / řetězec) → celé jednotky na `dec` míst; zaokrouhlení podle `mode`. */
export function toUnits(v: number | string, dec: number, mode: 'floor' | 'ceil' | 'round' = 'round'): bigint {
  const s = typeof v === 'number' ? numStr(v) : String(v).trim()
  const m = s.match(/^(-?)(\d*)(?:\.(\d*))?$/)
  if (!m) throw new Error('bad_number')
  const neg = m[1] === '-'
  const int = m[2] || '0', frac = m[3] || ''
  const head = BigInt(int + frac.slice(0, dec).padEnd(dec, '0'))
  const rest = frac.slice(dec).replace(/0+$/, '')
  let u = head
  if (rest) {
    const up = mode === 'ceil' ? !neg : mode === 'floor' ? neg : rest[0] >= '5'
    if (up) u += 1n
  }
  return neg ? -u : u
}

/** Celé jednotky → desetinný řetězec s přesně `dec` místy („0.001230“). */
export function fromUnits(u: bigint, dec: number): string {
  const neg = u < 0n
  const a = (neg ? -u : u).toString().padStart(dec + 1, '0')
  const s = dec > 0 ? a.slice(0, a.length - dec) + '.' + a.slice(a.length - dec) : a
  return (neg ? '-' : '') + s
}

/** Number bez exponentu (1e-7 → „0.0000001“). */
export function numStr(n: number): string {
  if (!Number.isFinite(n)) throw new Error('bad_number')
  const s = String(n)
  if (!/e/i.test(s)) return s
  return n.toFixed(20).replace(/0+$/, '').replace(/\.$/, '')
}

/** Částka v minci = Kč / kurz zaokrouhleno NAHORU na `dec` míst (zákazník nikdy nezaplatí méně). */
export function quoteAmount(czk: number, rateCzk: number, dec: number): string {
  // přesně: ceil(czk * 10^dec / rate) — kurz i Kč převedeme na celá čísla se společným měřítkem
  const S = 10
  const c = toUnits(czk, S), r = toUnits(rateCzk, S)
  if (r <= 0n || c <= 0n) throw new Error('bad_input')
  const num = c * pow10(dec)
  const q = num / r + (num % r === 0n ? 0n : 1n)
  return fromUnits(q, dec)
}

/** Jedinečná částka u pevné adresy: posun o nejmenší krok nahoru, dokud koliduje se sledovanou. */
export function uniqueAmount(base: string, dec: number, taken: Iterable<string | number>, maxTries = 200): string | null {
  const used = new Set<bigint>()
  for (const t of taken) used.add(toUnits(t, dec))
  let u = toUnits(base, dec, 'ceil')
  for (let i = 0; i <= maxTries; i++, u += 1n) if (!used.has(u)) return fromUnits(u, dec)
  return null
}

/** Nedoplatek v toleranci (výchozí 1 %)? received ≥ expected × (1 − tol/100). */
export function withinTolerance(received: number | string, expected: number | string, tolPct: number): boolean {
  const S = 12
  const rec = toUnits(received, S), exp = toUnits(expected, S)
  const tol = toUnits(tolPct, 6) // ppm procenta
  // rec * 100*10^6 >= exp * (100*10^6 - tol)
  return rec * 100_000_000n >= exp * (100_000_000n - tol)
}

/** Vratka: Kč / kurz původní platby zaokrouhleno DOLŮ, nejvýš zbytek přijatých mincí. */
export function refundAmount(czk: number, rateCzk: number, dec: number, capCrypto: number | string): string {
  const S = 10
  const c = toUnits(Math.abs(czk), S), r = toUnits(rateCzk, S)
  if (r <= 0n) throw new Error('bad_input')
  const q = (c * pow10(dec)) / r
  const cap = toUnits(capCrypto, dec, 'floor')
  return fromUnits(q < cap ? q : cap, dec)
}

/** Formát pro zákazníka: „0,001234 BTC“ (cs/… desetinná čárka), bez zbytečných nul za `minDec`. */
export function fmtCrypto(amount: number | string, dec: number, symbol: string, lang = 'cs'): string {
  let s = fromUnits(toUnits(amount, dec), dec)
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '')
  const comma = !['en'].includes(lang)
  return (comma ? s.replace('.', ',') : s) + ' ' + symbol
}

/** Kč pro zákazníka: „4 490 Kč“ / „4 490,50 Kč“. */
export function fmtCzk(n: number): string {
  const v = Math.round((Number(n) || 0) * 100) / 100
  const [i, f] = v.toFixed(2).split('.')
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return (f === '00' ? int : int + ',' + f) + ' Kč'
}
