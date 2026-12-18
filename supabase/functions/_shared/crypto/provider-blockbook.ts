// ===== _shared/crypto/provider-blockbook.ts =====
// ZÁLOŽNÍ zdroj dat pro UTXO mince (dnes Litecoin) přes veřejné servery typu Blockbook — použije se JEN když
// selžou všechny zdroje Esplora dané mince (výpadek litecoinspace.org 2026-12-18 zastavil Litecoin na hodiny).
// Odpověď se převede do tvaru Esplora a dál jde STEJNÝM rozborem (parseEsploraTxs) — pravidla (vlastní útrata se
// nepočítá, potvrzení = tip − výška + 1) jsou tedy totožná. Do ověření druhým zdrojem (esploraVerify) se nepočítá.
import { getJson } from './net.ts'

/** Transakce ve tvaru Esplora (společný tvar pro rozbor). */
export type UtxoTx = {
  txid: string
  vin?: Array<{ prevout?: { scriptpubkey_address?: string } | null }>
  vout?: Array<{ scriptpubkey_address?: string; value?: number }>
  status?: { confirmed?: boolean; block_height?: number; block_time?: number }
}
type BbIo = { n?: number; addresses?: string[]; isAddress?: boolean; value?: string }
type BbTx = { txid?: string; vin?: BbIo[]; vout?: BbIo[]; blockHeight?: number; blockTime?: number; confirmations?: number }
type BbAddress = { page?: number; totalPages?: number; transactions?: BbTx[] }

export const BB_PAGE = 50
export const BB_MAX_PAGES = 12

const addrOf = (io: BbIo | undefined) => (io && io.isAddress !== false && Array.isArray(io.addresses) && io.addresses.length === 1 ? String(io.addresses[0]) : undefined)

/** Transakce Blockbooku → tvar Esplora. Výstupy se řadí podle `n` (index výstupu = pozice v poli). */
export function blockbookToUtxo(tx: BbTx): UtxoTx | null {
  if (!tx || typeof tx.txid !== 'string') return null
  const vout: NonNullable<UtxoTx['vout']> = []
  for (const o of Array.isArray(tx.vout) ? tx.vout : []) {
    const n = Number(o?.n)
    if (!Number.isInteger(n) || n < 0 || n > 100_000) continue
    const value = Number(o.value)
    vout[n] = { scriptpubkey_address: addrOf(o), value: Number.isFinite(value) ? value : 0 }
  }
  for (let i = 0; i < vout.length; i++) if (!vout[i]) vout[i] = {}
  const h = Number(tx.blockHeight)
  const confirmed = Number.isFinite(h) && h > 0 && Number(tx.confirmations) > 0
  return {
    txid: tx.txid,
    vin: (Array.isArray(tx.vin) ? tx.vin : []).map((i) => ({ prevout: { scriptpubkey_address: addrOf(i) } })),
    vout,
    status: confirmed ? { confirmed: true, block_height: h, block_time: Number(tx.blockTime) || undefined } : { confirmed: false },
  }
}

export async function blockbookTip(base: string, tips?: Map<string, number>): Promise<number> {
  const hit = tips?.get(base)
  if (hit) return hit
  const r = await getJson<{ blockbook?: { bestHeight?: number; inSync?: boolean } }>(base + '/api/v2')
  const n = Number(r?.blockbook?.bestHeight)
  if (!Number.isFinite(n) || n <= 0 || r?.blockbook?.inSync === false) throw new Error('bad_tip')
  tips?.set(base, n)
  return n
}

/** Transakce adresy (nejnovější první); stránkuje, dokud stránka nesahá před `floorMs`. */
export async function blockbookAddressTxs(base: string, addr: string, o: { tips?: Map<string, number>; floorMs?: number | null } = {}): Promise<{ tip: number; txs: UtxoTx[] }> {
  const tip = await blockbookTip(base, o.tips)
  const txs: UtxoTx[] = []
  for (let page = 1; page <= BB_MAX_PAGES; page++) {
    const r = await getJson<BbAddress>(`${base}/api/v2/address/${encodeURIComponent(addr)}?details=txs&pageSize=${BB_PAGE}&page=${page}`)
    const list = Array.isArray(r?.transactions) ? r.transactions : []
    for (const t of list) { const u = blockbookToUtxo(t); if (u) txs.push(u) }
    const total = Number(r?.totalPages) || 1
    const last = list[list.length - 1]
    const lastMs = last && Number(last.blockTime) > 0 && Number(last.confirmations) > 0 ? Number(last.blockTime) * 1000 : null
    if (page >= total || list.length === 0) break
    if (o.floorMs != null && lastMs != null && lastMs < o.floorMs) break
  }
  return { tip, txs }
}

export async function blockbookTx(base: string, txid: string, tips?: Map<string, number>): Promise<{ tip: number; tx: UtxoTx }> {
  const raw = await getJson<BbTx>(`${base}/api/v2/tx/${encodeURIComponent(txid)}`)
  const tx = blockbookToUtxo(raw)
  if (!tx) throw new Error('bad_tx')
  return { tip: await blockbookTip(base, tips), tx }
}
