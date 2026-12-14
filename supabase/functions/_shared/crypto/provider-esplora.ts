// ===== _shared/crypto/provider-esplora.ts =====
// BTC / LTC / DGB přes veřejná API typu Esplora (mempool.space, blockstream.info, litecoinspace.org,
// digiexplorer.info — K3 §1). Příchozí převod = výstup transakce na naši adresu; potvrzení = tip − výška + 1.
// Vlastní útrata z adresy (vstup z téže adresy — např. vrácení drobných u pevné adresy) se NEPOČÍTÁ jako platba.
import { ASSETS, type AssetCode } from './assets.ts'
import { getJson, http, type Transfer, unitsToDecimal, type Verify } from './net.ts'

type EsploraTx = {
  txid: string
  vin?: Array<{ prevout?: { scriptpubkey_address?: string } | null }>
  vout?: Array<{ scriptpubkey_address?: string; value?: number }>
  status?: { confirmed?: boolean; block_height?: number; block_time?: number }
}

export async function esploraTip(base: string): Promise<number> {
  const r = await http(base + '/blocks/tip/height')
  const n = Number((await r.text()).trim())
  if (!Number.isFinite(n) || n <= 0) throw new Error('bad_tip')
  return n
}

/** Rozbor odpovědi `/address/{addr}/txs` → převody na `addr` (bez vlastních útrat). */
export function parseEsploraTxs(txs: unknown, addr: string, tip: number, dec = 8): Transfer[] {
  if (!Array.isArray(txs)) return []
  const out: Transfer[] = []
  for (const tx of txs as EsploraTx[]) {
    if (!tx || typeof tx.txid !== 'string') continue
    const vin = Array.isArray(tx.vin) ? tx.vin : []
    if (vin.some((i) => i?.prevout?.scriptpubkey_address === addr)) continue
    const from = vin[0]?.prevout?.scriptpubkey_address ?? null
    const st = tx.status || {}
    const height = st.confirmed && Number.isFinite(st.block_height) ? Number(st.block_height) : null
    const conf = height != null ? Math.max(tip - height + 1, 1) : 0
    const time = st.confirmed && st.block_time ? new Date(Number(st.block_time) * 1000).toISOString() : null
    ;(Array.isArray(tx.vout) ? tx.vout : []).forEach((o, idx) => {
      if (o?.scriptpubkey_address !== addr || !(Number(o.value) > 0)) return
      out.push({ txid: tx.txid, idx, address: addr, from, amount: unitsToDecimal(Math.round(Number(o.value)), dec), height, time, conf })
    })
  }
  return out
}

/** Převody na adresu (hlavní zdroj, při chybě záložní). */
export async function esploraTransfers(asset: AssetCode, addr: string): Promise<Transfer[]> {
  const bases = ASSETS[asset].esplora || []
  let last: unknown = null
  for (const base of bases) {
    try {
      const tip = await esploraTip(base)
      const txs = await getJson(`${base}/address/${encodeURIComponent(addr)}/txs`)
      return parseEsploraTxs(txs, addr, tip, ASSETS[asset].chainDecimals)
    } catch (e) { last = e }
  }
  throw last instanceof Error ? last : new Error('esplora_unavailable')
}

/** Druhý nezávislý zdroj (jen kde existuje — BTC): tatáž transakce, výstup, částka a potvrzení. */
export async function esploraVerify(asset: AssetCode, t: Transfer, minConf: number): Promise<Verify> {
  const bases = ASSETS[asset].esplora || []
  if (bases.length < 2) return 'none'
  const base = bases[1]
  try {
    const tx = await getJson<EsploraTx>(`${base}/tx/${encodeURIComponent(t.txid)}`)
    const o = tx?.vout?.[t.idx]
    if (!o || o.scriptpubkey_address !== t.address) return 'mismatch'
    if (unitsToDecimal(Math.round(Number(o.value)), ASSETS[asset].chainDecimals) !== t.amount) return 'mismatch'
    if (!tx.status?.confirmed || !Number.isFinite(tx.status.block_height)) return 'unavailable'
    const tip = await esploraTip(base)
    return tip - Number(tx.status.block_height) + 1 >= minConf ? 'ok' : 'unavailable'
  } catch {
    return 'unavailable' // i 404 (druhý zdroj transakci ještě nemá) → zkusit při dalším běhu
  }
}
