// ===== _shared/crypto/provider-esplora.ts =====
// BTC / LTC / DGB přes veřejná API typu Esplora (mempool.space, blockstream.info, litecoinspace.org,
// digiexplorer.info — K3 §1). Příchozí převod = výstup transakce na naši adresu; potvrzení = tip − výška + 1.
// Vlastní útrata z adresy (vstup z téže adresy — např. vrácení drobných u pevné adresy) se NEPOČÍTÁ jako platba.
//   • výška řetězce se v jednom běhu ptá jednou na zdroj (tips),
//   • adresa s mnoha transakcemi (sdílená pevná adresa) se stránkuje přes /txs/chain/<poslední txid>, dokud stránka
//     nesahá před `floorMs` (nejstarší sledovaný požadavek − 10 min) — jinak by platba za 25. potvrzenou transakcí zmizela,
//   • adresy se porovnávají bez ohledu na velikost písmen bech32 (sameAddress),
//   • ověření druhým zdrojem = shoda DVOU RŮZNÝCH zdrojů (nikdy ten samý dvakrát; jeden zdroj → 'none' / 'unavailable').
import { sameAddress } from './address-validate.ts'
import { ASSETS, type AssetCode } from './assets.ts'
import { getJson, hostOf, http, HttpError, type Transfer, unitsToDecimal, type Verify } from './net.ts'
import { blockbookAddressTxs, blockbookTx, type UtxoTx } from './provider-blockbook.ts'

type EsploraTx = UtxoTx
export type Tips = Map<string, number>
/** značka „zdroj v tomto běhu neodpovídá“ v mapě výšek (klíč nikdy nekoliduje s adresou zdroje) */
const DOWN = '!down:'
export const PAGE = 25
export const MAX_PAGES = 12

export async function esploraTip(base: string, tips?: Tips): Promise<number> {
  const hit = tips?.get(base)
  if (hit) return hit
  const r = await http(base + '/blocks/tip/height')
  const n = Number((await r.text()).trim())
  if (!Number.isFinite(n) || n <= 0) throw new Error('bad_tip')
  tips?.set(base, n)
  return n
}

/** Rozbor odpovědi `/address/{addr}/txs` → převody na `addr` (bez vlastních útrat). */
export function parseEsploraTxs(txs: unknown, addr: string, tip: number, dec = 8): Transfer[] {
  if (!Array.isArray(txs)) return []
  const out: Transfer[] = []
  for (const tx of txs as EsploraTx[]) {
    if (!tx || typeof tx.txid !== 'string') continue
    const vin = Array.isArray(tx.vin) ? tx.vin : []
    if (vin.some((i) => sameAddress(i?.prevout?.scriptpubkey_address, addr))) continue
    const from = vin[0]?.prevout?.scriptpubkey_address ?? null
    const st = tx.status || {}
    const height = st.confirmed && Number.isFinite(st.block_height) ? Number(st.block_height) : null
    const conf = height != null ? Math.max(tip - height + 1, 1) : 0
    const time = st.confirmed && st.block_time ? new Date(Number(st.block_time) * 1000).toISOString() : null
    ;(Array.isArray(tx.vout) ? tx.vout : []).forEach((o, idx) => {
      if (!sameAddress(o?.scriptpubkey_address, addr) || !(Number(o.value) > 0)) return
      out.push({ txid: tx.txid, idx, address: addr, from, amount: unitsToDecimal(Math.round(Number(o.value)), dec), height, time, conf })
    })
  }
  return out
}

/** Poslední potvrzená transakce stránky a zda má smysl číst další stránku. */
function nextPage(txs: unknown, floorMs: number | null): string | null {
  if (!Array.isArray(txs)) return null
  const conf = (txs as EsploraTx[]).filter((t) => t?.status?.confirmed)
  if (conf.length < PAGE) return null
  const last = conf[conf.length - 1]
  if (floorMs != null && last.status?.block_time && Number(last.status.block_time) * 1000 < floorMs) return null
  return typeof last.txid === 'string' ? last.txid : null
}

/** Převody na adresu (hlavní zdroj, při chybě záložní). `floorMs` = jak daleko do minulosti stránkovat. */
export async function esploraTransfers(asset: AssetCode, addr: string, o: { tips?: Tips; floorMs?: number | null } = {}): Promise<Transfer[]> {
  const bases = ASSETS[asset].esplora || []
  let last: unknown = null
  for (const base of bases) {
    // zdroj, který v tomto běhu neodpověděl (limit / 5xx), se u dalších adres přeskočí — jinak by každá adresa
    // čekala celý časový limit a běh by nestihl ostatní mince
    if (o.tips?.has(DOWN + base)) { last = last ?? new Error(`unavailable ${hostOf(base)}`); continue }
    try {
      const tip = await esploraTip(base, o.tips)
      const enc = encodeURIComponent(addr)
      let txs = await getJson(`${base}/address/${enc}/txs`)
      const out = parseEsploraTxs(txs, addr, tip, ASSETS[asset].chainDecimals)
      for (let page = 1; page < MAX_PAGES; page++) {
        const after = nextPage(txs, o.floorMs ?? null)
        if (!after) break
        txs = await getJson(`${base}/address/${enc}/txs/chain/${encodeURIComponent(after)}`)
        out.push(...parseEsploraTxs(txs, addr, tip, ASSETS[asset].chainDecimals))
      }
      return out
    } catch (e) {
      last = e
      if (e instanceof HttpError && (e.status === 0 || e.status >= 500)) o.tips?.set(DOWN + base, 1)
    }
  }
  // záloha: servery Blockbook (jen mince, které je mají — Litecoin); chyba hlavního zdroje se hlásí, až selže i záloha
  for (const base of ASSETS[asset].blockbook || []) {
    try {
      const r = await blockbookAddressTxs(base, addr, o)
      return parseEsploraTxs(r.txs, addr, r.tip, ASSETS[asset].chainDecimals)
    } catch { /* další záloha */ }
  }
  throw last instanceof Error ? last : new Error('esplora_unavailable')
}

/** Jedna transakce podle ID → převody na NAŠE adresy (`mine`). Pro akci Velínu „dohledat převod podle ID“. */
export async function esploraTxTransfers(asset: AssetCode, txid: string, mine: string[], tips?: Tips): Promise<Transfer[]> {
  const bases = ASSETS[asset].esplora || []
  let last: unknown = null
  for (const base of bases) {
    try {
      const tx = await getJson<EsploraTx>(`${base}/tx/${encodeURIComponent(txid)}`)
      const tip = await esploraTip(base, tips)
      const out: Transfer[] = []
      for (const a of mine) out.push(...parseEsploraTxs([tx], a, tip, ASSETS[asset].chainDecimals))
      return out
    } catch (e) { last = e }
  }
  for (const base of ASSETS[asset].blockbook || []) {
    try {
      const r = await blockbookTx(base, txid, tips)
      const out: Transfer[] = []
      for (const a of mine) out.push(...parseEsploraTxs([r.tx], a, r.tip, ASSETS[asset].chainDecimals))
      return out
    } catch { /* další záloha */ }
  }
  throw last instanceof Error ? last : new Error('esplora_unavailable')
}

async function verifyOn(base: string, asset: AssetCode, t: Transfer, minConf: number, tips?: Tips): Promise<Verify> {
  try {
    const tx = await getJson<EsploraTx>(`${base}/tx/${encodeURIComponent(t.txid)}`)
    const o = tx?.vout?.[t.idx]
    if (!o || !sameAddress(o.scriptpubkey_address, t.address)) return 'mismatch'
    if (unitsToDecimal(Math.round(Number(o.value)), ASSETS[asset].chainDecimals) !== t.amount) return 'mismatch'
    if (!tx.status?.confirmed || !Number.isFinite(tx.status.block_height)) return 'unavailable'
    const tip = await esploraTip(base, tips)
    return tip - Number(tx.status.block_height) + 1 >= minConf ? 'ok' : 'unavailable'
  } catch {
    return 'unavailable' // i 404 (zdroj transakci ještě nemá) → zkusit při dalším běhu
  }
}

/**
 * Ověření dvěma nezávislými zdroji (jen kde existují — BTC): tatáž transakce, výstup, částka a potvrzení musí
 * potvrdit DVA RŮZNÉ zdroje. Jeden nesouhlasí → 'mismatch'; jeden mlčí → 'unavailable'; mince s jediným zdrojem → 'none'.
 */
export async function esploraVerify(asset: AssetCode, t: Transfer, minConf: number, tips?: Tips): Promise<Verify> {
  const bases = [...new Set(ASSETS[asset].esplora || [])]
  if (bases.length < 2) return 'none'
  const res = await Promise.all(bases.map((b) => verifyOn(b, asset, t, minConf, tips)))
  if (res.includes('mismatch')) return 'mismatch'
  return res.filter((v) => v === 'ok').length >= 2 ? 'ok' : 'unavailable'
}
