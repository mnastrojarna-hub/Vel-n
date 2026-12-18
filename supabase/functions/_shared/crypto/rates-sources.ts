// ===== _shared/crypto/rates-sources.ts =====
// Zdroje kurzů mincí v Kč — čtyři nezávislé, všechny bez klíče:
//   coingecko   agregátor (jedno volání pro všechny mince)
//   coinpaprika agregátor (volání na minci)
//   coinbase    burza (kurz mince ke všem měnám, volání na minci; nemá DigiByte)
//   coinmate    česká burza, přímý trh v Kč (střed nabídky a poptávky; má BTC, LTC, USDC)
// Každý zdroj vrací jen mince, které umí; výpadek jednoho nesmí shodit ostatní (odstup řeší rates.ts).
import { ASSETS, type AssetCode } from './assets.ts'
import { getJson } from './net.ts'

/** cena mince v Kč a (pokud ji zdroj dává) v USD */
export type Quote = { czk: number; usd?: number }
/** kurzy z agregátoru klíčované jeho vlastním ID mince */
export type Quotes = Record<string, Quote>
/** kurzy jednoho zdroje klíčované naší mincí */
export type AssetQuotes = Partial<Record<AssetCode, Quote>>
export type SourceName = 'coingecko' | 'coinpaprika' | 'coinbase' | 'coinmate'
export const SOURCE_NAMES: SourceName[] = ['coingecko', 'coinpaprika', 'coinbase', 'coinmate']

const uniq = (a: string[]) => [...new Set(a)]
const pos = (v: unknown) => { const n = Number(v); return n > 0 && Number.isFinite(n) ? n : undefined }

const COINBASE: Partial<Record<AssetCode, string>> = { btc: 'BTC', ltc: 'LTC', usdt_trc20: 'USDT', usdt_erc20: 'USDT', usdc_erc20: 'USDC' }
const COINMATE: Partial<Record<AssetCode, string>> = { btc: 'BTC_CZK', ltc: 'LTC_CZK', usdc_erc20: 'USDC_CZK' }
/** Coinmate: širší rozpětí nabídka × poptávka = mělký trh, kurz se nepoužije. */
export const COINMATE_MAX_SPREAD = 0.02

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

/** Společný tvar pro zdroje „volání na symbol“: žádný použitelný kurz = chyba zdroje (→ odstup). */
async function perSymbol(assets: AssetCode[], map: Partial<Record<AssetCode, string>>, one: (sym: string) => Promise<Quote | undefined>): Promise<AssetQuotes> {
  const syms = uniq(assets.map((a) => map[a]).filter((s): s is string => !!s))
  if (!syms.length) return {}
  const got: Record<string, Quote> = {}
  await Promise.all(syms.map(async (s) => { try { const q = await one(s); if (q) got[s] = q } catch { /* jedna mince nevadí */ } }))
  if (!Object.keys(got).length) throw new Error('žádná data')
  const out: AssetQuotes = {}
  for (const a of assets) { const q = map[a] ? got[map[a]!] : undefined; if (q) out[a] = q }
  return out
}

export const fetchCoinbase = (assets: AssetCode[]): Promise<AssetQuotes> => perSymbol(assets, COINBASE, async (sym) => {
  const j = await getJson<{ data?: { rates?: Record<string, string> } }>(`https://api.coinbase.com/v2/exchange-rates?currency=${sym}`)
  const czk = pos(j?.data?.rates?.CZK)
  return czk ? { czk, usd: pos(j?.data?.rates?.USD) } : undefined
})

export const fetchCoinmate = (assets: AssetCode[]): Promise<AssetQuotes> => perSymbol(assets, COINMATE, async (pair) => {
  const j = await getJson<{ error?: boolean; data?: { bid?: number; ask?: number } }>(`https://coinmate.io/api/ticker?currencyPair=${pair}`)
  const bid = pos(j?.data?.bid), ask = pos(j?.data?.ask)
  if (j?.error || !bid || !ask || ask < bid || (ask - bid) / bid > COINMATE_MAX_SPREAD) return undefined
  return { czk: Number(((bid + ask) / 2).toFixed(8)) }
})

/** Kurzy agregátoru (klíč = jeho ID) → klíč = naše mince. */
export function byAsset(q: Quotes, assets: AssetCode[], idOf: (a: AssetCode) => string): AssetQuotes {
  const out: AssetQuotes = {}
  for (const a of assets) { const v = q[idOf(a)]; if (v) out[a] = v }
  return out
}

export const SOURCES: Record<SourceName, (assets: AssetCode[]) => Promise<AssetQuotes>> = {
  coingecko: async (a) => byAsset(await fetchCoinGecko(a), a, (x) => ASSETS[x].coingeckoId),
  coinpaprika: async (a) => byAsset(await fetchCoinPaprika(a), a, (x) => ASSETS[x].coinpaprikaId),
  coinbase: fetchCoinbase,
  coinmate: fetchCoinmate,
}
