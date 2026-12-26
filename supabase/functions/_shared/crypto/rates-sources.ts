// ===== _shared/crypto/rates-sources.ts =====
// Zdroje kurzů mincí v Kč — čtyři nezávislé, všechny bez klíče:
//   coingecko   agregátor (jedno volání pro všechny mince)
//   coinpaprika agregátor (volání na minci)
//   coinbase    burza (kurz mince ke všem měnám, volání na minci; nemá DigiByte)
//   coinmate    česká burza, přímý trh v Kč (střed nabídky a poptávky; má BTC, LTC, USDC)
// Každý zdroj vrací jen mince, které umí; výpadek jednoho nesmí shodit ostatní (odstup řeší rates.ts).
import { ASSETS } from './assets.ts';
import { getJson } from './net.ts';
export const SOURCE_NAMES = [
  'coingecko',
  'coinpaprika',
  'coinbase',
  'coinmate'
];
const uniq = (a)=>[
    ...new Set(a)
  ];
const pos = (v)=>{
  const n = Number(v);
  return n > 0 && Number.isFinite(n) ? n : undefined;
};
const COINBASE = {
  btc: 'BTC',
  ltc: 'LTC',
  usdt_trc20: 'USDT',
  usdt_erc20: 'USDT',
  usdc_erc20: 'USDC'
};
const COINMATE = {
  btc: 'BTC_CZK',
  ltc: 'LTC_CZK',
  usdc_erc20: 'USDC_CZK'
};
/** Coinmate: širší rozpětí nabídka × poptávka = mělký trh, kurz se nepoužije. */ export const COINMATE_MAX_SPREAD = 0.02;
export async function fetchCoinGecko(assets) {
  const ids = uniq(assets.map((a)=>ASSETS[a].coingeckoId));
  if (!ids.length) return {};
  const j = await getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=czk,usd`);
  const out = {};
  for (const id of ids){
    const czk = pos(j?.[id]?.czk);
    if (czk) out[id] = {
      czk,
      usd: pos(j?.[id]?.usd)
    };
  }
  return out;
}
export async function fetchCoinPaprika(assets) {
  const out = {};
  let failed = 0;
  const ids = uniq(assets.map((a)=>ASSETS[a].coinpaprikaId));
  await Promise.all(ids.map(async (id)=>{
    try {
      const j = await getJson(`https://api.coinpaprika.com/v1/tickers/${id}?quotes=CZK,USD`);
      const czk = pos(j?.quotes?.CZK?.price);
      if (czk) out[id] = {
        czk,
        usd: pos(j?.quotes?.USD?.price)
      };
    } catch  {
      failed++;
    }
  }));
  if (ids.length && failed === ids.length) throw new Error('žádná data');
  return out;
}
/** Společný tvar pro zdroje „volání na symbol“: žádný použitelný kurz = chyba zdroje (→ odstup). */ async function perSymbol(assets, map, one) {
  const syms = uniq(assets.map((a)=>map[a]).filter((s)=>!!s));
  if (!syms.length) return {};
  const got = {};
  await Promise.all(syms.map(async (s)=>{
    try {
      const q = await one(s);
      if (q) got[s] = q;
    } catch  {}
  }));
  if (!Object.keys(got).length) throw new Error('žádná data');
  const out = {};
  for (const a of assets){
    const q = map[a] ? got[map[a]] : undefined;
    if (q) out[a] = q;
  }
  return out;
}
export const fetchCoinbase = (assets)=>perSymbol(assets, COINBASE, async (sym)=>{
    const j = await getJson(`https://api.coinbase.com/v2/exchange-rates?currency=${sym}`);
    const czk = pos(j?.data?.rates?.CZK);
    return czk ? {
      czk,
      usd: pos(j?.data?.rates?.USD)
    } : undefined;
  });
export const fetchCoinmate = (assets)=>perSymbol(assets, COINMATE, async (pair)=>{
    const j = await getJson(`https://coinmate.io/api/ticker?currencyPair=${pair}`);
    const bid = pos(j?.data?.bid), ask = pos(j?.data?.ask);
    if (j?.error || !bid || !ask || ask < bid || (ask - bid) / bid > COINMATE_MAX_SPREAD) return undefined;
    return {
      czk: Number(((bid + ask) / 2).toFixed(8))
    };
  });
/** Kurzy agregátoru (klíč = jeho ID) → klíč = naše mince. */ export function byAsset(q, assets, idOf) {
  const out = {};
  for (const a of assets){
    const v = q[idOf(a)];
    if (v) out[a] = v;
  }
  return out;
}
export const SOURCES = {
  coingecko: async (a)=>byAsset(await fetchCoinGecko(a), a, (x)=>ASSETS[x].coingeckoId),
  coinpaprika: async (a)=>byAsset(await fetchCoinPaprika(a), a, (x)=>ASSETS[x].coinpaprikaId),
  coinbase: fetchCoinbase,
  coinmate: fetchCoinmate
};
