// ===== _shared/gear-price.ts =====
// Stupňovaný ceník výpůjčky JEN výbavy (2027-01-02, SQL 20270110b–e). Čisté funkce bez DB — zrcadlo SQL
// _gear_tier_total / _gear_line_total / _gear_lines_total. Řádek bookings.gear_lines s `price_first` = nový ceník:
// platí `total` za CELOU výpůjčku (× `qty` u doplňků, kind 'extra'); jeho `price_per_day` je jen průměr — nikdy ho
// neukazovat ani nenásobit dny. Řádek bez `price_first` = objednávka z doby před změnou: cena/den × dny jako dřív.

// deno-lint-ignore no-explicit-any
type Any = any

const fin = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const r2 = (n: number) => Math.round(n * 100) / 100

/** Řádek (nebo ceník) se stupňovanou cenou? */
export const isTieredLine = (l: Any): boolean => !!l && typeof l === 'object' && fin(l.price_first) != null
export const hasTieredLines = (lines: unknown): boolean => Array.isArray(lines) && lines.some(isTieredLine)
export const lineQty = (l: Any): number => Math.max(1, Math.trunc(fin(l?.qty) ?? 1))

/** první_den + další_den × min(D−1, 6) + od_8_dne × max(D−7, 0) */
export function tierTotal(first: unknown, next: unknown, long: unknown, days: number): number {
  if (!(days >= 1)) return 0
  const f = fin(first) ?? 0, n = fin(next) ?? f, l = fin(long) ?? n
  return f + n * Math.min(days - 1, 6) + l * Math.max(days - 7, 0)
}

/** Cena řádku za `days` dní podle vzorce (jako server při změně termínu). */
export function lineTotalForDays(l: Any, days: number): number {
  if (isTieredLine(l)) return r2(lineQty(l) * tierTotal(l.price_first, l.price_next, l.price_long, days))
  return r2(lineQty(l) * (fin(l?.price_per_day) ?? 0) * Math.max(days, 0))
}

/** Cena řádku na doklad: nový ceník = uložený `total` (chybí-li, vzorec); dřívější řádek = cena/den × dny. */
export function lineTotal(l: Any, days: number): number {
  const t = isTieredLine(l) ? fin(l.total) : null
  return t != null ? r2(t) : lineTotalForDays(l, days)
}

/** Mezisoučet rezervace za `days` dní (před slevami); null = nejde určit. Bez stupňovaného řádku rozhoduje
 *  uložená cena za den (po odebrání kusu se mohla lišit od řádků), jinak součet řádků. */
export function gearSubtotal(b: Any, days: number): number | null {
  const lines: Any[] = (Array.isArray(b?.gear_lines) ? b.gear_lines : []).filter((l: Any) => l && typeof l === 'object')
  if (hasTieredLines(lines)) return r2(lines.reduce((s, l) => s + lineTotalForDays(l, days), 0))
  const ppd = fin(b?.gear_per_day)
  if (ppd != null && ppd >= 0) return r2(ppd * days)
  return lines.length ? r2(lines.reduce((s, l) => s + lineTotalForDays(l, days), 0)) : null
}

const RATE: Record<string, [string, string, string]> = {
  cs: ['{p} první den', 'každý další den +{p}', 'od 8. dne +{p}'],
  en: ['{p} for the first day', '+{p} each further day', '+{p} from day 8'],
  de: ['{p} am ersten Tag', 'jeder weitere Tag +{p}', 'ab dem 8. Tag +{p}'],
  es: ['{p} el primer día', 'cada día adicional +{p}', 'desde el 8.º día +{p}'],
  fr: ['{p} le premier jour', 'chaque jour suivant +{p}', 'à partir du 8e jour +{p}'],
  nl: ['{p} voor de eerste dag', 'elke volgende dag +{p}', 'vanaf dag 8 +{p}'],
  pl: ['{p} za pierwszy dzień', 'każdy kolejny dzień +{p}', 'od 8. dnia +{p}'],
  uk: ['{p} за перший день', 'кожен наступний день +{p}', 'з 8-го дня +{p}'],
}
const kcText = (n: number) => `${n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 }).replace(/\u00a0/g, ' ')} Kč`

/** „690 Kč první den, každý další den +300 Kč (od 8. dne +150 Kč)“ — cena za kus v jazyce textu. */
export function tierText(first: unknown, next: unknown, long: unknown, lang = 'cs'): string {
  const t = Object.hasOwn(RATE, lang) ? RATE[lang] : RATE.cs
  const f = fin(first) ?? 0, n = fin(next) ?? f, l = fin(long) ?? n
  const out = `${t[0].replace('{p}', kcText(f))}, ${t[1].replace('{p}', kcText(n))}`
  return l !== n ? `${out} (${t[2].replace('{p}', kcText(l))})` : out
}

/** Řádek pro AI / výpis: u nového ceníku bez zavádějícího průměru `price_per_day`, s čitelnou sazbou. */
export function publicLine(l: Any): Any {
  if (!isTieredLine(l)) return l
  const { price_per_day: _avg, ...rest } = l
  return { ...rest, price_text: tierText(l.price_first, l.price_next, l.price_long) }
}

/** Cena výbavy rezervace jednou větou (agenti, Velín). `days` = dny včetně obou krajních. */
export function gearPriceCs(b: Any, days: number): string {
  if (hasTieredLines(b?.gear_lines)) {
    const sub = gearSubtotal(b, days)
    return `výbava ${sub} Kč za celou výpůjčku (první den plná cena, další dny levněji)`
  }
  return `${b?.gear_per_day ?? '?'} Kč/den`
}

/** Počet dní včetně prvního i posledního (kalendářní data); neplatné = 1. */
export function gearDaysOf(b: Any): number {
  const s = Date.parse(String(b?.start_date || '').slice(0, 10) + 'T00:00:00Z')
  const e = Date.parse(String(b?.end_date || '').slice(0, 10) + 'T00:00:00Z')
  return Number.isFinite(s) && Number.isFinite(e) && e >= s ? Math.round((e - s) / 86400000) + 1 : 1
}
