// ===== _shared/crypto/provider-tron.ts =====
// USDT na Tronu přes TronGrid: příchozí TRC-20 převody na naši adresu jen z OFICIÁLNÍHO kontraktu,
// jen potvrzené (only_confirmed = blok je nevratný → počet potvrzení = požadované minimum). Volitelný
// secret TRONGRID_API_KEY (bez něj funguje s nižším limitem). Druhý nezávislý zdroj pro Tron není.
import { USDT_TRON } from './assets.ts'
import { getJson, type Transfer, unitsToDecimal } from './net.ts'

export const TRONGRID = 'https://api.trongrid.io'

type TronTx = {
  transaction_id?: string; block_timestamp?: number; from?: string; to?: string; type?: string; value?: string
  token_info?: { address?: string; decimals?: number }
}

/** Rozbor odpovědi `/v1/accounts/{addr}/transactions/trc20`. */
export function parseTron(json: unknown, address: string, minConf: number, contract = USDT_TRON): Transfer[] {
  const data = (json as { data?: TronTx[] } | null)?.data
  if (!Array.isArray(data)) return []
  const out: Transfer[] = []
  const seen = new Map<string, number>()
  for (const t of data) {
    if (!t?.transaction_id || t.to !== address || (t.type && t.type !== 'Transfer')) continue
    if (t.token_info?.address !== contract) continue // falešné tokeny se ignorují
    const dec = Number.isInteger(t.token_info?.decimals) ? Number(t.token_info!.decimals) : 6
    if (!/^\d+$/.test(String(t.value || ''))) continue
    const amount = unitsToDecimal(String(t.value), dec)
    if (Number(amount) <= 0) continue
    // více převodů v jedné transakci na tutéž adresu (výjimečné) → pořadí jako idx
    const idx = seen.get(t.transaction_id) ?? 0
    seen.set(t.transaction_id, idx + 1)
    out.push({
      txid: t.transaction_id, idx, address, from: t.from ?? null, amount, height: null,
      time: t.block_timestamp ? new Date(t.block_timestamp).toISOString() : null, conf: Math.max(minConf, 19),
    })
  }
  return out
}

export async function tronTransfers(address: string, minTimestampMs: number, minConf: number): Promise<Transfer[]> {
  const key = (Deno.env.get('TRONGRID_API_KEY') || '').trim()
  const q = new URLSearchParams({
    only_to: 'true', only_confirmed: 'true', contract_address: USDT_TRON, limit: '200',
    min_timestamp: String(Math.max(0, Math.floor(minTimestampMs))),
  })
  const json = await getJson(`${TRONGRID}/v1/accounts/${encodeURIComponent(address)}/transactions/trc20?${q}`,
    key ? { headers: { 'TRON-PRO-API-KEY': key } } : {})
  return parseTron(json, address, minConf)
}
