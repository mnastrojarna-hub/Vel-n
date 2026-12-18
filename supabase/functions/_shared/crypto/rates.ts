// ===== _shared/crypto/rates.ts =====
// Kurzy mincí v Kč ze ČTYŘ nezávislých zdrojů bez klíče (rates-sources.ts: CoinGecko, CoinPaprika, Coinbase,
// Coinmate). Stahují se JEN zapnuté mince. Pravidla (SQL crypto_upsert_rates je hlídá také):
//   2+ zdroje ve shodě (≤ 5 %)   → medián (u dvou průměr); nad 3 % s poznámkou
//   zdroj mimo ostatní o > 5 %   → nepoužije se, pokud zbylé tvoří NADPOLOVIČNÍ většinu ve shodě (varování obsluze)
//   bez většiny ve shodě         → kurz se NEPOŠLE (varování obsluze) — některý ze zdrojů lže
//   jen jeden zdroj              → pošle se s příznakem; SQL ho vezme jen ±10 % od kurzu mladšího 1 h
//   stablecoin (USDT / USDC)     → cena v USD musí být 0,97–1,03 a kurz v Kč 10–60
// Zdroj, který selže, se chvíli nevolá (odstup roste do 30 min; stav si volající ukládá do crypto_sync_state.cursors).
import { ASSETS, type AssetCode } from './assets.ts'
import { type AssetQuotes, byAsset, type Quote, type Quotes, SOURCE_NAMES, type SourceName, SOURCES } from './rates-sources.ts'

export { fetchCoinbase, fetchCoinGecko, fetchCoinmate, fetchCoinPaprika } from './rates-sources.ts'
export type { Quote, Quotes } from './rates-sources.ts'
export type RateRow = { asset: AssetCode; czk: string; sources: Record<string, unknown> }
export type BySource = Partial<Record<SourceName, AssetQuotes>>

export const DIVERGENCE_PCT = 3
export const REJECT_PCT = 5
export const STABLE_USD_BAND = 0.03
export const FX_MIN = 10, FX_MAX = 60
const STABLE = new Set<AssetCode>(['usdt_trc20', 'usdt_erc20', 'usdc_erc20'])

/** Desetinný řetězec kurzu (≤ 10 míst, bez exponentu). */
const rateStr = (n: number) => n.toFixed(10).replace(/0+$/, '').replace(/\.$/, '')
const spreadPct = (v: number[]) => (Math.max(...v) - Math.min(...v)) / Math.min(...v) * 100
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

/** Stablecoin: 1 mince ≈ 1 USD a rozumný kurz dolaru. null = v pořádku, jinak důvod. */
export function stableProblem(q: Quote): string | null {
  if (!(q.czk >= FX_MIN && q.czk <= FX_MAX)) return `kurz ${q.czk} Kč mimo pásmo ${FX_MIN}–${FX_MAX} Kč`
  if (q.usd == null) return null // zdroj cenu v USD nedal → rozhodne jen pásmo v Kč
  if (Math.abs(q.usd - 1) > STABLE_USD_BAND) return `cena ${q.usd} USD se odchyluje od 1 USD o víc než ${STABLE_USD_BAND * 100} %`
  return null
}

/** Sloučení zdrojů → řádky pro crypto_upsert_rates + varování (rejected = kurz se kvůli nim NEposlal). */
export function combineQuotes(by: BySource, assets: AssetCode[]): { rows: RateRow[]; warnings: string[]; rejected: string[] } {
  const rows: RateRow[] = []
  const warnings: string[] = [], rejected: string[] = []
  for (const asset of assets) {
    let used: Array<[SourceName, number]> = []
    for (const name of SOURCE_NAMES) {
      const q = by[name]?.[asset]
      if (!q) continue
      const why = STABLE.has(asset) ? stableProblem(q) : null
      if (why) rejected.push(`${asset}: ${name} — ${why}`); else used.push([name, q.czk])
    }
    if (!used.length) { warnings.push(`${asset}: žádný kurz`); continue }
    const total = used.length
    const dropped: Record<string, number> = {}
    // zdroj nejdál od mediánu pryč, dokud se zbylé neshodnou
    while (used.length >= 3 && spreadPct(used.map((u) => u[1])) > REJECT_PCT) {
      const med = median(used.map((u) => u[1]))
      const far = used.reduce((a, b) => Math.abs(b[1] - med) > Math.abs(a[1] - med) ? b : a)
      dropped[far[0]] = far[1]
      used = used.filter((u) => u !== far)
    }
    const vals = used.map((u) => u[1])
    const sources: Record<string, unknown> = {}
    for (const name of SOURCE_NAMES) sources[name] = used.find((u) => u[0] === name)?.[1] ?? null
    let czk: number
    if (total === 1) {
      czk = vals[0]
      sources.warn = 'single'
      warnings.push(`${asset}: jen jeden zdroj kurzu`)
    } else {
      const diff = spreadPct(vals)
      if (diff > REJECT_PCT || used.length * 2 <= total) {
        const all = [...used, ...Object.entries(dropped)] as Array<[string, number]>
        rejected.push(`${asset}: zdroje se liší o ${spreadPct(all.map((u) => u[1])).toFixed(1)} % (${all.map(([n, v]) => `${n} ${v}`).join(' × ')} Kč)`)
        continue
      }
      czk = median(vals)
      // Starší verze crypto_upsert_rates zná jen coingecko + coinpaprika a chce kurz mezi nimi (do nasazení 20261217d).
      const g = sources.coingecko as number | null, p = sources.coinpaprika as number | null
      if (g && p) czk = Math.min(Math.max(czk, Math.min(g, p)), Math.max(g, p))
      if (Object.keys(dropped).length) {
        sources.dropped = dropped
        warnings.push(`${asset}: nepoužit zdroj mimo ostatní (${Object.entries(dropped).map(([n, v]) => `${n} ${v} Kč`).join(', ')})`)
      }
      if (diff > DIVERGENCE_PCT) { sources.warn = 'divergence'; sources.diff_pct = Math.round(diff * 100) / 100; warnings.push(`${asset}: zdroje se liší o ${diff.toFixed(1)} %`) }
    }
    rows.push({ asset, czk: rateStr(czk), sources })
  }
  return { rows, warnings, rejected }
}

/** Totéž pro dva agregátory s kurzy klíčovanými jejich ID mince (+ volitelně další zdroje). */
export function combineRates(gecko: Quotes, paprika: Quotes, assets: AssetCode[], extra: BySource = {}) {
  return combineQuotes({ ...extra,
    coingecko: byAsset(gecko, assets, (a) => ASSETS[a].coingeckoId),
    coinpaprika: byAsset(paprika, assets, (a) => ASSETS[a].coinpaprikaId) }, assets)
}

/** Odstup po selhání zdroje: { coingecko: { fails, until } }. */
export type Backoff = Record<string, { fails: number; until: number }>
export const backoffMs = (fails: number) => Math.min(30, 2 ** Math.max(fails - 1, 0)) * 60_000

/** Stáhne všechny zdroje pro zapnuté mince (výpadek některého nevadí; zdroj v odstupu se nevolá). */
export async function fetchRates(assets: AssetCode[], backoff: Backoff = {}, now = Date.now()):
  Promise<{ rows: RateRow[]; warnings: string[]; rejected: string[]; errors: string[]; backoff: Backoff }> {
  const errors: string[] = []
  const next: Backoff = {}
  if (!assets.length) return { rows: [], warnings: [], rejected: [], errors, backoff: next }
  const by: BySource = {}
  await Promise.all(SOURCE_NAMES.map(async (name) => {
    const b = backoff[name]
    if (b && b.until > now) { next[name] = b; errors.push(`${name}: odstup po chybě`); return }
    try { by[name] = await SOURCES[name](assets) } catch (e) {
      const fails = (b?.fails || 0) + 1
      next[name] = { fails, until: now + backoffMs(fails) }
      errors.push(`${name}: ${(e as Error).message}`)
    }
  }))
  return { ...combineQuotes(by, assets), errors, backoff: next }
}
