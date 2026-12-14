// ===== crypto-sync/scan.ts =====
// Stažení převodů ze zdrojů dat a zápis do DB (crypto_record_transfer — párování a přepočet dělá SQL).
//   režim adres (xpub, jen BTC/LTC/DGB)   1 dotaz na adresu požadavku: pending/detected každý běh, ostatní sledované
//                                         (expired / cancelled / review-nedoplatek, do watch_until) jednou za 30 min;
//                                         nejvýš MAX_ADDRESSES adres za běh
//   pevná adresa (režim částek)            1 dotaz na adresu za běh; Ethereum od kurzoru bloků (cursors), Tron od
//                                         nejstaršího sledovaného požadavku − 10 min
// Chyba jednoho zdroje nesmí shodit ostatní mince: zapíše se do errors a běh pokračuje.
import { ASSETS, type AssetCode, isAsset } from '../_shared/crypto/assets.ts'
import type { Transfer } from '../_shared/crypto/net.ts'
import { esploraTransfers } from '../_shared/crypto/provider-esplora.ts'
import { evmScan } from '../_shared/crypto/provider-evm.ts'
import { tronTransfers } from '../_shared/crypto/provider-tron.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

export const MAX_ADDRESSES = 25
export const RECHECK_MS = 30 * 60_000

export type ScanCtx = {
  sb: Sb
  deadline: number
  errors: string[]
  /** id požadavků připravených k potvrzení */
  ready: Set<string>
  cursors: Row
  newCursors: Row
  stats: { addresses: number; static: number; transfers: number }
  now?: () => number
}
const nowOf = (c: ScanCtx) => (c.now ? c.now() : Date.now())
const msg = (e: unknown) => String((e as Error)?.message || e).slice(0, 200)

async function record(c: ScanCtx, asset: AssetCode, t: Transfer): Promise<void> {
  const { data, error } = await c.sb.rpc('crypto_record_transfer', {
    p_asset: asset, p_txid: t.txid, p_idx: t.idx, p_address: t.address, p_from: t.from, p_amount: t.amount,
    p_height: t.height, p_time: t.time, p_conf: t.conf,
  })
  if (error) throw new Error('crypto_record_transfer: ' + error.message)
  c.stats.transfers++
  const d = (data || {}) as Row
  if (d.ready === true && d.request_id) c.ready.add(String(d.request_id))
}

async function recordAll(c: ScanCtx, asset: AssetCode, list: Transfer[]) {
  for (const t of list) await record(c, asset, t)
}

const isOpen = (r: Row) => r.status === 'pending' || r.status === 'detected'

/** Výběr adres režimu adres pro tento běh (otevřené vždy, ostatní jednou za 30 min; nejdřív zachycené). */
export function pickAddressRequests(reqs: Row[], now: number): Row[][] {
  const due = reqs.filter((r) => r.match_mode === 'address' && isAsset(r.asset) && ASSETS[r.asset as AssetCode].chain === 'utxo' &&
    (isOpen(r) || !r.last_checked_at || now - Date.parse(String(r.last_checked_at)) >= RECHECK_MS))
  const rank = (r: Row) => (r.status === 'detected' ? 0 : r.status === 'pending' ? 1 : 2)
  due.sort((a, b) => rank(a) - rank(b) || Date.parse(String(a.last_checked_at || 0)) - Date.parse(String(b.last_checked_at || 0)))
  const groups = new Map<string, Row[]>()
  for (const r of due) {
    const k = `${r.asset}|${r.address}`
    if (!groups.has(k)) { if (groups.size >= MAX_ADDRESSES) continue; groups.set(k, []) }
    groups.get(k)!.push(r)
  }
  return [...groups.values()]
}

export async function scanAddressMode(c: ScanCtx, reqs: Row[]): Promise<void> {
  for (const group of pickAddressRequests(reqs, nowOf(c))) {
    if (nowOf(c) > c.deadline) break
    const asset = group[0].asset as AssetCode
    try {
      await recordAll(c, asset, await esploraTransfers(asset, String(group[0].address)))
      c.stats.addresses++
      await c.sb.from('crypto_payment_requests').update({ last_checked_at: new Date(nowOf(c)).toISOString() })
        .in('id', group.map((r) => r.id))
    } catch (e) { c.errors.push(`${asset}: ${msg(e)}`) }
  }
}

/** Kurzor Etherea pro pevnou adresu (klíč mince + adresy, ať změna adresy nezačne od starého bloku). */
export const cursorKey = (asset: string, address: string) => `${asset}:${address.toLowerCase()}`

/** Pevné adresy (režim částek) — jeden dotaz na adresu. */
export async function scanStatic(c: ScanCtx, reqs: Row[], wallets: Row[]): Promise<void> {
  const groups = new Map<string, Row[]>()
  for (const r of reqs) {
    if (r.match_mode !== 'amount' || !isAsset(r.asset)) continue
    const k = `${r.asset}|${r.address}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(r)
  }
  // Ethereum: pevná adresa bez sledovaných požadavků → kurzor zahodit (příště od aktuálního bloku − START_BACK)
  for (const w of wallets) {
    if (!isAsset(w.asset) || ASSETS[w.asset].chain !== 'evm' || !w.address) continue
    const key = cursorKey(w.asset, String(w.address))
    if (!groups.has(`${w.asset}|${w.address}`) && c.cursors[key] != null) c.newCursors[key] = null
  }
  for (const group of groups.values()) {
    if (nowOf(c) > c.deadline) break
    const asset = group[0].asset as AssetCode
    const address = String(group[0].address)
    const minConf = Math.max(...group.map((r) => Number(r.min_confirmations) || 1))
    try {
      const a = ASSETS[asset]
      if (a.chain === 'utxo') {
        await recordAll(c, asset, await esploraTransfers(asset, address))
      } else if (a.chain === 'tron') {
        const floor = Math.min(...group.map((r) => Date.parse(String(r.created_at)) || nowOf(c))) - 10 * 60_000
        await recordAll(c, asset, await tronTransfers(address, floor, minConf))
      } else {
        const key = cursorKey(asset, address)
        const cur = c.newCursors[key] ?? c.cursors[key]
        const res = await evmScan(a.contract!, address, typeof cur === 'number' ? cur : null, minConf)
        await recordAll(c, asset, res.transfers)
        c.newCursors[key] = res.next
      }
      c.stats.static++
    } catch (e) { c.errors.push(`${asset}: ${msg(e)}`) }
  }
}
