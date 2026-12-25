// Očekávaná úroveň dne („kolik rezervací je na takový den obvyklé“) — čistý kód bez sítě (testovaný).
// Záměrně jednoduché a vysvětlitelné: medián stejných dnů v týdnu za posledních 8 týdnů, vynásobený
// sezónním poměrem z loňska (jak si loni vedly okolní 4 týdny proti 8 týdnům před nimi). Pásmo = 20.–80. percentil.

const DAY = 86400000
const shift = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
export function quantile(values, q) {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const pos = (s.length - 1) * q
  const lo = Math.floor(pos), hi = Math.ceil(pos)
  return s[lo] + (s[hi] - s[lo]) * (pos - lo)
}

/**
 * @param {Map<string, number>} history  den → hodnota (jen dny, které známe)
 * @param {string} day  den, pro který se očekávání počítá (jeho vlastní hodnota se nepoužije)
 * @returns {{expected: number, low: number, high: number} | null}  null = málo dat
 */
export function expectedFor(history, day) {
  const same = []
  for (let w = 1; w <= 8; w++) {
    const v = history.get(shift(day, -7 * w))
    if (v !== undefined) same.push(v)
  }
  if (same.length < 3) return null
  // sezónní poměr z loňska: okno ±14 dní kolem stejného týdne loni vůči 56 dnům před ním
  const anchor = shift(day, -364)
  const around = [], before = []
  for (let i = -14; i <= 14; i++) { const v = history.get(shift(anchor, i)); if (v !== undefined) around.push(v) }
  for (let i = -70; i < -14; i++) { const v = history.get(shift(anchor, i)); if (v !== undefined) before.push(v) }
  let factor = 1
  if (around.length >= 20 && before.length >= 40 && avg(before) > 0) factor = Math.max(0.5, Math.min(2, avg(around) / avg(before)))
  const r = (v) => Math.round(v * factor * 10) / 10
  return { expected: r(quantile(same, 0.5)), low: r(quantile(same, 0.2)), high: r(quantile(same, 0.8)) }
}
