// ===== _shared/crypto/rates.ts =====
// Kurzy mincí v Kč ze DVOU nezávislých zdrojů bez klíče (K1 §3): CoinGecko (jedno volání) a CoinPaprika
// (volání na minci). Oba → průměr; liší-li se o > 3 % → průměr + varování; jen jeden → ten + varování.
// Výsledek jde do RPC crypto_upsert_rates; kurz starší než rate_max_age_minutes = mince dočasně nedostupná.
import { ASSET_CODES, ASSETS, type AssetCode } from './assets.ts'
import { getJson } from './net.ts'

export type RateRow = { asset: AssetCode; czk: string; sources: Record<string, unknown> }

export const DIVERGENCE_PCT = 3

const ids = () => [...new Set(ASSET_CODES.map((a) => ASSETS[a].coingeckoId))]
const paprikaIds = () => [...new Set(ASSET_CODES.map((a) => ASSETS[a].coinpaprikaId))]

export async function fetchCoinGecko(): Promise<Record<string, number>> {
  const j = await getJson<Record<string, { czk?: number }>>(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids().join(',')}&vs_currencies=czk`)
  const out: Record<string, number> = {}
  for (const id of ids()) { const v = Number(j?.[id]?.czk); if (v > 0 && Number.isFinite(v)) out[id] = v }
  return out
}

export async function fetchCoinPaprika(): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  await Promise.all(paprikaIds().map(async (id) => {
    try {
      const j = await getJson<{ quotes?: { CZK?: { price?: number } } }>(`https://api.coinpaprika.com/v1/tickers/${id}?quotes=CZK`)
      const v = Number(j?.quotes?.CZK?.price)
      if (v > 0 && Number.isFinite(v)) out[id] = v
    } catch { /* jedna mince bez kurzu z tohoto zdroje */ }
  }))
  return out
}

/** Desetinný řetězec kurzu (≤ 10 míst, bez exponentu). */
const rateStr = (n: number) => n.toFixed(10).replace(/0+$/, '').replace(/\.$/, '')

/** Sloučení dvou zdrojů → řádky pro crypto_upsert_rates + seznam varování. */
export function combineRates(gecko: Record<string, number>, paprika: Record<string, number>): { rows: RateRow[]; warnings: string[] } {
  const rows: RateRow[] = []
  const warnings: string[] = []
  for (const asset of ASSET_CODES) {
    const a = ASSETS[asset]
    const g = gecko[a.coingeckoId], p = paprika[a.coinpaprikaId]
    if (!(g > 0) && !(p > 0)) { warnings.push(`${asset}: žádný kurz`); continue }
    let czk: number
    const sources: Record<string, unknown> = { coingecko: g > 0 ? g : null, coinpaprika: p > 0 ? p : null }
    if (g > 0 && p > 0) {
      czk = (g + p) / 2
      const diff = Math.abs(g - p) / Math.min(g, p) * 100
      if (diff > DIVERGENCE_PCT) { sources.warn = 'divergence'; sources.diff_pct = Math.round(diff * 100) / 100; warnings.push(`${asset}: zdroje se liší o ${diff.toFixed(1)} %`) }
    } else {
      czk = g > 0 ? g : p
      sources.warn = 'single'
      warnings.push(`${asset}: jen jeden zdroj kurzu`)
    }
    rows.push({ asset, czk: rateStr(czk), sources })
  }
  return { rows, warnings }
}

/** Stáhne oba zdroje (výpadek jednoho nevadí). */
export async function fetchRates(): Promise<{ rows: RateRow[]; warnings: string[]; errors: string[] }> {
  const errors: string[] = []
  const [g, p] = await Promise.all([
    fetchCoinGecko().catch((e) => { errors.push('coingecko: ' + (e as Error).message); return {} as Record<string, number> }),
    fetchCoinPaprika().catch((e) => { errors.push('coinpaprika: ' + (e as Error).message); return {} as Record<string, number> }),
  ])
  if (!Object.keys(p).length && !errors.some((e) => e.startsWith('coinpaprika'))) errors.push('coinpaprika: žádná data')
  const { rows, warnings } = combineRates(g, p)
  return { rows, warnings, errors }
}
