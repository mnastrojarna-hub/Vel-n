// ===== _shared/crypto/net.ts =====
// Společné typy a síťové pomůcky poskytovatelů dat (veřejné prohlížeče blockchainu, kurzy).
// Každé volání má časový limit; chyba jednoho zdroje nesmí shodit běh ostatních mincí (crypto-sync).

/** Jeden příchozí převod na naši adresu (→ RPC crypto_record_transfer). */
export type Transfer = {
  txid: string
  /** výstup transakce (UTXO) / pořadí logu (EVM) / 0 (Tron) */
  idx: number
  address: string
  from: string | null
  /** částka v minci jako přesný desetinný řetězec */
  amount: string
  height: number | null
  /** čas bloku (ISO) — null = ještě v mempoolu */
  time: string | null
  conf: number
}

/** Výsledek ověření převodu druhým nezávislým zdrojem (platby nad 20 000 Kč, K1 §8). */
export type Verify = 'ok' | 'mismatch' | 'unavailable' | 'none'

export const TIMEOUT_MS = 8000

export class HttpError extends Error {
  constructor(public status: number, msg: string) { super(msg) }
}

/** GET/POST s časovým limitem; ne-2xx → HttpError. */
export async function http(url: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal })
    if (!r.ok) {
      try { await r.body?.cancel() } catch { /* ignore */ }
      throw new HttpError(r.status, `HTTP ${r.status} ${hostOf(url)}`)
    }
    return r
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(0, `${(e as Error).name === 'AbortError' ? 'timeout' : 'network'} ${hostOf(url)}`)
  } finally { clearTimeout(t) }
}

export async function getJson<T = unknown>(url: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<T> {
  const r = await http(url, { ...init, headers: { Accept: 'application/json', ...(init.headers || {}) } }, timeoutMs)
  return await r.json() as T
}

/** Jen hostitel (do chyb a logů nikdy celá adresa s parametry — mohla by nést adresu peněženky). */
export const hostOf = (url: string) => { try { return new URL(url).host } catch { return '?' } }

/** Číslo v nejmenších jednotkách (celé číslo / hex / řetězec) → desetinný řetězec. */
export function unitsToDecimal(units: string | number | bigint, dec: number): string {
  let u: bigint
  if (typeof units === 'bigint') u = units
  else if (typeof units === 'number') u = BigInt(Math.round(units))
  else u = BigInt(units.startsWith('0x') ? units : units.replace(/^\+/, ''))
  const neg = u < 0n
  const a = (neg ? -u : u).toString().padStart(dec + 1, '0')
  const s = a.slice(0, a.length - dec) + '.' + a.slice(a.length - dec)
  return (neg ? '-' : '') + s.replace(/0+$/, '').replace(/\.$/, '')
}
