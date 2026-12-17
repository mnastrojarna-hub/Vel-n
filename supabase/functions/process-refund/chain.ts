// ===== process-refund/chain.ts — strop vratky přes ŘETĚZ výměny motorky (2026-12-17) =====
// Výměna motorky rozdělením (split_booking_moto_swap, subscription_swap_moto) udělá z rezervace dvě části:
// A (stará motorka, zkrácená) a B (nová motorka, `continues_booking_id` → A; řetěz A → B → C je možný).
// Všechny platby a doklady zůstávají na A, B má cenu a žádnou platbu. Strop vratky počítaný jen z jedné
// rezervace („zaplaceno − vráceno − cena“) proto u A zahrnul i peníze, které platí část B (a od 20261215b2
// i odvoz přenesený na B) — zákazník i obsluha („plná vratka“ = celý zůstatek plateb) mohli vrátit víc.
// Oprava: ke stropu rezervace se přičte OPRAVA ZA OSTATNÍ ČÁSTI řetězu:
//     oprava = Σ přes ostatní části ( její peníze − co si z peněz řetězu drží )
//   její peníze  = zůstatek jejích plateb kartou v ceně + příchozí převody − ruční dobropisy (vratky převodem)
//   co si drží   = nezrušená část: aktuální cena; zrušená: cena − vratka storna, na kterou už je dobropis
//                  (storno poplatek zůstává; slíbená a ještě nevystavená vratka se drží dál)
// Rezervace mimo řetěz → oprava 0 = čísla přesně jako dosud. SOS náhrada (`replacement_for_booking_id`) do
// řetězu NEPATŘÍ: původní rezervace si drží celou cenu i platby, náhrada má vlastní cenu a vlastní platbu.
// Sloupec `continues_booking_id` chybí → žádný řetěz (dnešní chování). Jiná chyba čtení → `error` (volající
// nic nevrací: zákazník → obsluha, obsluha → zkusit znovu).
import { bankPaidCzk, docSums } from './doc-owed.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
export type ChainPart = { id: string; status: string; total_price: number; stripe_payment_intent_id: string | null; continues_booking_id: string | null }
export type ChainAdj = { chain: boolean; adjHaleru: number; parts: string[] } | { error: string }

const COLS = 'id, status, total_price, stripe_payment_intent_id, continues_booking_id'
const MAX_PARTS = 12
const missingCol = (e: { code?: string; message?: string } | null | undefined) => !!e && (/42703|PGRST204/.test(String(e.code || ''))
  || /continues_booking_id.*(does not exist|could not find)|could not find.*continues_booking_id/i.test(String(e.message || '')))
const part = (r: Record<string, unknown>): ChainPart => ({ id: String(r.id), status: String(r.status || ''), total_price: Math.max(0, Number(r.total_price) || 0),
  stripe_payment_intent_id: r.stripe_payment_intent_id ? String(r.stripe_payment_intent_id) : null,
  continues_booking_id: r.continues_booking_id ? String(r.continues_booking_id) : null })

/** OSTATNÍ části řetězu výměny motorky (bez rezervace samé). `[]` = rezervace není v řetězu. */
export async function chainOthers(sb: Sb, bookingId: string): Promise<ChainPart[] | { error: string }> {
  try {
    const self = await sb.from('bookings').select(COLS).eq('id', bookingId).maybeSingle()
    if (self.error) return missingCol(self.error) ? [] : { error: String(self.error.message || 'bookings unreadable') }
    if (!self.data) return []
    const seen = new Map<string, ChainPart>([[bookingId, part(self.data)]])
    // nahoru (k první části)
    let up = seen.get(bookingId)!.continues_booking_id
    while (up && !seen.has(up) && seen.size < MAX_PARTS) {
      const r = await sb.from('bookings').select(COLS).eq('id', up).maybeSingle()
      if (r.error) return { error: String(r.error.message || 'bookings unreadable') }
      if (!r.data) break
      seen.set(up, part(r.data)); up = seen.get(up)!.continues_booking_id
    }
    // dolů (části, které navazují na kteroukoli známou)
    let frontier = [...seen.keys()]
    while (frontier.length && seen.size < MAX_PARTS) {
      const r = await sb.from('bookings').select(COLS).in('continues_booking_id', frontier)
      if (r.error) return { error: String(r.error.message || 'bookings unreadable') }
      frontier = []
      for (const row of (r.data || []) as Array<Record<string, unknown>>) {
        const p = part(row)
        if (!seen.has(p.id)) { seen.set(p.id, p); frontier.push(p.id) }
      }
    }
    seen.delete(bookingId)
    return [...seen.values()]
  } catch (e) { return { error: (e as Error).message } }
}

/** Co si část z peněz řetězu drží (haléře): nezrušená cenu; zrušená cenu − vratku storna, ale jen tu, na kterou už
 *  existuje dobropis (`issuedCnCzk`) — storno poplatek zůstává a slíbená, ještě nevystavená vratka se drží dál. */
export async function partReserveHaleru(sb: Sb, p: ChainPart, issuedCnCzk: number): Promise<number> {
  const price = Math.round(p.total_price * 100)
  if (p.status !== 'cancelled') return price
  try {
    const { data, error } = await sb.from('booking_cancellations').select('refund_amount').eq('booking_id', p.id)
    if (error) return price                                  // nevím → držet celou cenu (méně k vrácení)
    const back = Math.max(0, ...((data || []) as Array<{ refund_amount: unknown }>).map((r) => Number(r.refund_amount) || 0))
    return Math.max(0, price - Math.round(Math.min(back, Math.max(0, issuedCnCzk)) * 100))
  } catch { return price }
}

/** Oprava stropu za ostatní části řetězu (haléře; typicky záporná). `stripeBalance` = zůstatek plateb části kartou
 *  v ceně (haléře) — dodá volající (Stripe); chyba kdekoli → `error`. */
export async function chainAdjHaleru(sb: Sb, bookingId: string, stripeBalance: (p: ChainPart) => Promise<number | null>): Promise<ChainAdj> {
  const others = await chainOthers(sb, bookingId)
  if (!Array.isArray(others)) return others
  if (!others.length) return { chain: false, adjHaleru: 0, parts: [] }
  try {
    let adj = 0
    for (const p of others) {
      const card = await stripeBalance(p)
      if (card == null) return { error: `stripe balance unreadable (${p.id})` }
      const bank = (await bankPaidCzk(sb, p.id)).czk
      const docs = await docSums(sb, p.id)
      adj += Math.max(0, Math.round(card)) + Math.round((bank - docs.manualCnCzk) * 100) - await partReserveHaleru(sb, p, docs.cnCzk)
    }
    return { chain: true, adjHaleru: adj, parts: others.map((p) => p.id) }
  } catch (e) { return { error: (e as Error).message } }
}

/** Strop obsluhy u části řetězu: z plateb rezervace nejvýš to, co nedrží ostatní části. Mimo řetěz beze změny. */
export function staffChainCapHaleru(balanceHaleru: number, adj: { chain: boolean; adjHaleru: number }): number {
  return adj.chain && adj.adjHaleru < 0 ? Math.max(0, balanceHaleru + adj.adjHaleru) : balanceHaleru
}
