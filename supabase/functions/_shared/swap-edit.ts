// ===== _shared/swap-edit.ts — poslední záznam historie = výměna motorky s doplatkem? zaplaceno = záznam nese payment_ref =====
// Společné pro generate-invoice (doklad o platbě jen za zaplacený doplatek) a send-booking-email (text o nezaplaceném doplatku).
// deno-lint-ignore no-explicit-any
type Any = any
const SWAP_TYPES = new Set(['moto_swap_shorten', 'moto_swap_replace'])
const ms = (v: unknown) => { const t = v ? Date.parse(String(v)) : NaN; return Number.isFinite(t) ? t : 0 }

export type SwapEdit = { type: string; paid: boolean; ref: string | null; at: number; net: number; newMotoId: string | null; sub: boolean }

/** Poslední záznam historie = výměna motorky, ke které patří doplatek `priceDiff`? Jinak null (běžná úprava).
 *  Patří = `net` / `price_diff` záznamu odpovídá částce (samostatný doklad za dorovnání na minimální platbu
 *  kartou má jinou částku a jde dál běžnou cestou). */
export function swapEditOf(history: unknown, priceDiff: number): SwapEdit | null {
  const h = Array.isArray(history) ? history : []
  const last = h[h.length - 1] as Any
  if (!last || typeof last !== 'object' || !SWAP_TYPES.has(String(last.type || ''))) return null
  const at = ms(last.at)
  const net = Number(last.net || 0)
  const same = [net, Number(last.price_diff || 0)].some((v) => Number.isFinite(v) && v > 0 && Math.abs(Math.round(v) - Math.round(priceDiff)) <= 1)
  if (!same) return null
  const ref = String(last.payment_ref || '').trim() || null
  return { type: String(last.type), paid: !!ref, ref, at, net, newMotoId: last.new_moto_id ? String(last.new_moto_id) : null,
    sub: last.sub_swap === true || last.subscription === true }
}

