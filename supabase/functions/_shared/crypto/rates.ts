// ===== _shared/crypto/rates.ts =====
// Kurzy mincí v Kč ze DVOU nezávislých zdrojů bez klíče (K1 §3): CoinGecko (jedno volání) a CoinPaprika
// (volání na minci). Stahují se JEN zapnuté mince. Pravidla (H4; SQL crypto_upsert_rates je hlídá také):
//   oba zdroje, rozdíl ≤ 5 %      → průměr (nad 3 % s poznámkou)
//   oba zdroje, rozdíl > 5 %      → kurz se NEPOŠLE (varování obsluze) — jeden ze zdrojů lže
//   jen jeden zdroj               → pošle se s příznakem; SQL ho vezme jen ±10 % od kurzu mladšího 1 h
//   stablecoin (USDT / USDC)      → cena v USD musí být 0,97–1,03 a kurz USD/CZK (odvozený z téhož zdroje) 10–60 Kč
// Zdroj, který selže, se chvíli nevolá (odstup roste do 30 min; stav si volající ukládá do crypto_sync_state.cursors).
import { ASSETS, type AssetCode } from './assets.ts'
import { getJson } from './net.ts'

export type RateRow = { asset: AssetCode; czk: string; sources: Record<string, unknown> }
/** cena mince v Kč a v USD z jednoho zdroje */
export type Quote = { czk: number; usd?: number }
export type Quotes = Record<string, Quote>

export const DIVERGENCE_PCT = 3
export const REJECT_PCT = 5
export const STABLE_USD_BAND = 0.03
export const FX_MIN = 10, FX_MAX = 60
const STABLE = new Set<AssetCode>(['usdt_trc20', 'usdt_erc20', 'usdc_erc20'])

const uniq = (a: string[]) => [...new Set(a)]
const pos = (v: unknown) => { const n = Number(v); return n > 0 && Number.isFinite(n) ? n : undefined }

export async function fetchCoinGecko(assets: AssetCode[]): Promise<Quotes> {
  const ids = uniq(assets.map((a) => ASSETS[a].coingeckoId))
  if (!ids.length) return {}
  const j = await getJson<Record<string, { czk?: number; usd?: number }>>(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=czk,usd`)
  const out: Quotes = {}
  for (const id of ids) { const czk = pos(j?.[id]?.czk); if (czk) out[id] = { czk, usd: pos(j?.[id]?.usd) } }
  return out
}

export async function fetchCoinPaprika(assets: AssetCode[]): Promise<Quotes> {
  const out: Quotes = {}
  let failed = 0
  const ids = uniq(assets.map((a) => ASSETS[a].coinpaprikaId))
  await Promise.all(ids.map(async (id) => {
    try {
      const j = await getJson<{ quotes?: { CZK?: { price?: number }; USD?: { price?: number } } }>(`https://api.coinpaprika.com/v1/tickers/${id}?quotes=CZK,USD`)
      const czk = pos(j?.quotes?.CZK?.price)
      if (czk) out[id] = { czk, usd: pos(j?.quotes?.USD?.price) }
    } catch { failed++ }
  }))
  if (ids.length && failed === ids.length) throw new Error('žádná data')
  return out
}

/** Desetinný řetězec kurzu (≤ 10 míst, bez exponentu). */
const rateStr = (n: number) => n.toFixed(10).replace(/0+$/, '').replace(/\.$/, '')

/** Stablecoin: 1 mince ≈ 1 USD a rozumný kurz dolaru. null = v pořádku, jinak důvod. */
export function stableProblem(q: Quote): string | null {
  if (!(q.czk >= FX_MIN && q.czk <= FX_MAX)) return `kurz ${q.czk} Kč mimo pásmo ${FX_MIN}–${FX_MAX} Kč`
  if (q.usd == null) return null // zdroj cenu v USD nedal → rozhodne jen pásmo v Kč
  if (Math.abs(q.usd - 1) > STABLE_USD_BAND) return `cena ${q.usd} USD se odchyluje od 1 USD o víc než ${STABLE_USD_BAND * 100} %`
  return null
}

/** Sloučení dvou zdrojů → řádky pro crypto_upsert_rates + varování (rejected = kurz se kvůli nim NEposlal). */
export function combineRates(gecko: Quotes, paprika: Quotes, assets: AssetCode[]): { rows: RateRow[]; warnings: string[]; rejected: string[] } {
  const rows: RateRow[] = []
  const warnings: string[] = [], rejected: string[] = []
  for (const asset of assets) {
    const a = ASSETS[asset]
    let g: Quote | undefined = gecko[a.coingeckoId], p: Quote | undefined = paprika[a.coinpaprikaId]
    if (STABLE.has(asset)) {
      for (const [name, q] of [['coingecko', g], ['coinpaprika', p]] as Array<[string, Quote | undefined]>) {
        const why = q ? stableProblem(q) : null
        if (why) { rejected.push(`${asset}: ${name} — ${why}`); if (name === 'coingecko') g = undefined; else p = undefined }
      }
    }
    if (!g && !p) { warnings.push(`${asset}: žádný kurz`); continue }
    const sources: Record<string, unknown> = { coingecko: g?.czk ?? null, coinpaprika: p?.czk ?? null }
    let czk: number
    if (g && p) {
      const diff = Math.abs(g.czk - p.czk) / Math.min(g.czk, p.czk) * 100
      if (diff > REJECT_PCT) { rejected.push(`${asset}: zdroje se liší o ${diff.toFixed(1)} % (${g.czk} × ${p.czk} Kč)`); continue }
      czk = (g.czk + p.czk) / 2
      if (diff > DIVERGENCE_PCT) { sources.warn = 'divergence'; sources.diff_pct = Math.round(diff * 100) / 100; warnings.push(`${asset}: zdroje se liší o ${diff.toFixed(1)} %`) }
    } else {
      czk = (g || p)!.czk
      sources.warn = 'single'
      warnings.push(`${asset}: jen jeden zdroj kurzu`)
    }
    rows.push({ asset, czk: rateStr(czk), sources })
  }
  return { rows, warnings, rejected }
}

/** Odstup po selhání zdroje: { coingecko: { fails, until } }. */
export type Backoff = Record<string, { fails: number; until: number }>
export const backoffMs = (fails: number) => Math.min(30, 2 ** Math.max(fails - 1, 0)) * 60_000

/** Stáhne oba zdroje pro zapnuté mince (výpadek jednoho nevadí; zdroj v odstupu se nevolá). */
export async function fetchRates(assets: AssetCode[], backoff: Backoff = {}, now = Date.now()):
  Promise<{ rows: RateRow[]; warnings: string[]; rejected: string[]; errors: string[]; backoff: Backoff }> {
  const errors: string[] = []
  const next: Backoff = {}
  const one = async (name: string, fn: (a: AssetCode[]) => Promise<Quotes>): Promise<Quotes> => {
    const b = backoff[name]
    if (b && b.until > now) { next[name] = b; errors.push(`${name}: odstup po chybě`); return {} }
    try { return await fn(assets) } catch (e) {
      const fails = (b?.fails || 0) + 1
      next[name] = { fails, until: now + backoffMs(fails) }
      errors.push(`${name}: ${(e as Error).message}`)
      return {}
    }
  }
  const [g, p] = await Promise.all([one('coingecko', fetchCoinGecko), one('coinpaprika', fetchCoinPaprika)])
  return { ...combineRates(g, p, assets), errors, backoff: next }
}
