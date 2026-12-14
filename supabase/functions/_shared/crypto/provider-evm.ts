// ===== _shared/crypto/provider-evm.ts =====
// USDT / USDC na Ethereu: JSON-RPC eth_blockNumber + eth_getLogs (událost Transfer oficiálního kontraktu,
// třetí téma = naše adresa) po dávkách ≤ 500 bloků od kurzoru v crypto_sync_state.cursors (K3 §1).
// Kurzor se drží tak, aby se bloky bez dostatku potvrzení prohledaly znovu (počet potvrzení se aktualizuje).
// Uzly: volitelný secret ETH_RPC_URL → veřejný publicnode → záloha (zároveň druhý zdroj ověření).
import { getJson, hostOf, type Transfer, unitsToDecimal, type Verify } from './net.ts'

export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
export const BATCH_BLOCKS = 500
export const MAX_BATCHES = 5
/** První běh bez kurzoru: kolik bloků zpět (≈ 1 h). */
export const START_BACK = 300

export function evmRpcUrls(): string[] {
  const own = (Deno.env.get('ETH_RPC_URL') || '').trim()
  const pub = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org']
  return own ? [own, ...pub] : pub
}

let rpcId = 0
export async function evmRpc<T = unknown>(url: string, method: string, params: unknown[]): Promise<T> {
  const j = await getJson<{ result?: T; error?: { message?: string } }>(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
  })
  if (!j || j.error || j.result === undefined) throw new Error(`rpc ${method}: ${j?.error?.message || 'no result'} (${hostOf(url)})`)
  return j.result
}

const hex = (n: number) => '0x' + Math.max(0, Math.floor(n)).toString(16)
export const topicFor = (addr: string) => '0x' + '0'.repeat(24) + addr.toLowerCase().replace(/^0x/, '')
const addrFromTopic = (t: string | undefined) => (t && t.length >= 42 ? '0x' + t.slice(-40) : null)

type Log = { address?: string; topics?: string[]; data?: string; blockNumber?: string; transactionHash?: string; logIndex?: string; removed?: boolean }

/** Rozbor logů Transfer → převody na `address` z kontraktu `contract`. */
export function parseLogs(logs: unknown, contract: string, address: string, tip: number, dec = 6): Transfer[] {
  if (!Array.isArray(logs)) return []
  const want = topicFor(address)
  const out: Transfer[] = []
  for (const l of logs as Log[]) {
    if (!l || l.removed) continue
    if (String(l.address || '').toLowerCase() !== contract.toLowerCase()) continue
    const tp = l.topics || []
    if (String(tp[0] || '').toLowerCase() !== TRANSFER_TOPIC || String(tp[2] || '').toLowerCase() !== want) continue
    const value = BigInt(l.data && l.data !== '0x' ? l.data : '0x0')
    if (value <= 0n || !l.transactionHash) continue
    const height = l.blockNumber ? parseInt(l.blockNumber, 16) : null
    out.push({
      txid: l.transactionHash.toLowerCase(), idx: l.logIndex ? parseInt(l.logIndex, 16) : 0, address,
      from: addrFromTopic(tp[1]), amount: unitsToDecimal(value, dec), height,
      time: null, conf: height != null ? Math.max(tip - height + 1, 1) : 0,
    })
  }
  return out
}

/** Prohledá bloky od kurzoru; vrátí převody a další kurzor (první blok příštího běhu). */
export async function evmScan(contract: string, address: string, cursor: number | null, minConf: number,
  urls = evmRpcUrls()): Promise<{ transfers: Transfer[]; tip: number; next: number }> {
  let last: unknown = null
  for (const url of urls) {
    try {
      const tip = parseInt(await evmRpc<string>(url, 'eth_blockNumber', []), 16)
      if (!Number.isFinite(tip) || tip <= 0) throw new Error('bad_tip')
      let from = cursor != null && cursor > 0 ? Math.min(cursor, tip) : tip - START_BACK
      const transfers: Transfer[] = []
      let scannedTo = from - 1
      for (let b = 0; b < MAX_BATCHES && scannedTo < tip; b++) {
        const to = Math.min(from + BATCH_BLOCKS - 1, tip)
        const logs = await evmRpc<unknown[]>(url, 'eth_getLogs', [{
          address: contract, fromBlock: hex(from), toBlock: hex(to), topics: [TRANSFER_TOPIC, null, topicFor(address)],
        }])
        transfers.push(...parseLogs(logs, contract, address, tip))
        scannedTo = to
        from = to + 1
      }
      // bloky s méně než minConf potvrzeními projít znovu (aktualizace potvrzení)
      const next = Math.min(scannedTo + 1, tip - Math.max(minConf, 1) + 1)
      return { transfers, tip, next: Math.max(next, 1) }
    } catch (e) { last = e }
  }
  throw last instanceof Error ? last : new Error('evm_unavailable')
}

/** Druhý zdroj: potvrzení transakce jiným uzlem (stav 1 a tentýž log Transfer). */
export async function evmVerify(t: Transfer, contract: string, minConf: number, urls = evmRpcUrls()): Promise<Verify> {
  const url = urls[urls.length - 1]
  if (urls.length < 2) return 'none'
  try {
    const rc = await evmRpc<{ status?: string; blockNumber?: string; logs?: Log[] } | null>(url, 'eth_getTransactionReceipt', [t.txid])
    if (!rc) return 'unavailable'
    if (rc.status !== '0x1') return 'mismatch'
    const tip = parseInt(await evmRpc<string>(url, 'eth_blockNumber', []), 16)
    const found = parseLogs(rc.logs || [], contract, t.address, tip).find((x) => x.idx === t.idx)
    if (!found || found.amount !== t.amount) return 'mismatch'
    return found.conf >= minConf ? 'ok' : 'unavailable'
  } catch { return 'unavailable' }
}
