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
export type ChainPart = { id: string; status: string; total_price: number; stripe_payment_intent_id: string | null; continues_booking_id: string | null; cancelled_at: string | null }
export type ChainHeld = { id: string; priceHaleru: number; heldHaleru: number; why: 'active' | 'cancelled' | 'cancelled_no_record' | 'unreadable'; issuedCzk: number | null; backCzk: number | null }
export type ChainAdj = { chain: boolean; adjHaleru: number; parts: string[]; held?: ChainHeld[] } | { error: string }

const COLS = 'id, status, total_price, stripe_payment_intent_id, continues_booking_id, cancelled_at'
const MAX_PARTS = 12
const missingCol = (e: { code?: string; message?: string } | null | undefined) => !!e && (/42703|PGRST204/.test(String(e.code || ''))
  || /continues_booking_id.*(does not exist|could not find)|could not find.*continues_booking_id/i.test(String(e.message || '')))
const part = (r: Record<string, unknown>): ChainPart => ({ id: String(r.id), status: String(r.status || ''), total_price: Math.max(0, Number(r.total_price) || 0),
  stripe_payment_intent_id: r.stripe_payment_intent_id ? String(r.stripe_payment_intent_id) : null,
  continues_booking_id: r.continues_booking_id ? String(r.continues_booking_id) : null, cancelled_at: r.cancelled_at ? String(r.cancelled_at) : null })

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

/** Dobropisy zrušené části vystavené OD jejího storna (Kč) = skutečně vystavená vratka storna. Dřívější dobropisy
 *  (zkrácení, úprava) už cenu části snížily a nepočítají se. Bez času storna → všechny živé dobropisy (`allCnCzk`). */
async function cancelCnCzk(sb: Sb, p: ChainPart, allCnCzk: number): Promise<number> {
  if (!p.cancelled_at) return allCnCzk
  const { data, error } = await sb.from('invoices').select('total, created_at').eq('booking_id', p.id).eq('type', 'credit_note').neq('status', 'cancelled')
  if (error) throw new Error(`documents unreadable: ${error.message}`)
  const from = Date.parse(p.cancelled_at) - 60_000                 // dobropis storna vzniká až po zápisu storna (rezerva na hodiny)
  return ((data || []) as Array<{ total: unknown; created_at: unknown }>).filter((r) => !(Date.parse(String(r.created_at || '')) < from))
    .reduce((t, r) => t + Math.abs(Number(r.total) || 0), 0)
}

/** Co si část z peněz řetězu drží (haléře): nezrušená cenu; zrušená cenu − vratku storna, na kterou už existuje
 *  dobropis. Se záznamem storna (`booking_cancellations`) nejvýš zapsaná vratka — storno poplatek zůstává a slíbená,
 *  ještě nevystavená vratka se drží dál. Bez záznamu storna (hromadné zrušení, storno ve Stripe, ruční zásah) jsou
 *  jediným dokladem o vratce dobropisy vystavené od storna → drží se cena − tyto dobropisy (dřív celá cena: vratka
 *  části A pak vyšla o už vrácenou částku nižší). */
export type PartReserve = { haleru: number; why: 'active' | 'cancelled' | 'cancelled_no_record' | 'unreadable'; issuedCzk: number | null; backCzk: number | null }
export async function partReserve(sb: Sb, p: ChainPart, issuedCnCzk: number): Promise<PartReserve> {
  const price = Math.round(p.total_price * 100)
  if (p.status !== 'cancelled') return { haleru: price, why: 'active', issuedCzk: null, backCzk: null }
  const all: PartReserve = { haleru: price, why: 'unreadable', issuedCzk: null, backCzk: null }   // nevím → držet celou cenu
  let issued: number
  try { issued = Math.max(0, await cancelCnCzk(sb, p, issuedCnCzk)) } catch { return all }
  let back: number | null = null
  try {
    const { data, error } = await sb.from('booking_cancellations').select('refund_amount').eq('booking_id', p.id)
    if (error) return all
    const rows = (data || []) as Array<{ refund_amount: unknown }>
    if (rows.length) back = Math.max(0, ...rows.map((r) => Number(r.refund_amount) || 0))
  } catch { return all }
  return { haleru: Math.max(0, price - Math.round((back == null ? issued : Math.min(back, issued)) * 100)),
    why: back == null ? 'cancelled_no_record' : 'cancelled', issuedCzk: issued, backCzk: back }
}
export const partReserveHaleru = async (sb: Sb, p: ChainPart, issuedCnCzk: number): Promise<number> => (await partReserve(sb, p, issuedCnCzk)).haleru

/** Věta pro obsluhu: KTERÁ část řetězu drží kolik a proč (mail o oříznuté vratce, odpověď `chain_reserved`). */
export function chainHeldText(held: ChainHeld[]): string {
  const kc = (h: number) => `${Math.round(h) / 100} Kč`
  return held.filter((h) => h.heldHaleru > 0).map((h) => {
    const num = `#${h.id.slice(-8).toUpperCase()}`
    if (h.why === 'active') return `část ${num} platí (není zrušená) a drží svou cenu ${kc(h.heldHaleru)}`
    if (h.why === 'cancelled') return `část ${num} je zrušená — storno jí vrací ${h.backCzk ?? 0} Kč z ceny ${kc(h.priceHaleru)}, dobropisem je zatím vystaveno ${h.issuedCzk ?? 0} Kč; `
      + `drží ${kc(h.heldHaleru)} (storno poplatek a dosud nevystavená vratka storna)`
    if (h.why === 'cancelled_no_record') return `část ${num} je zrušená BEZ záznamu o stornu — drží cenu ${kc(h.priceHaleru)} minus dobropisy vystavené od storna (${h.issuedCzk ?? 0} Kč) = ${kc(h.heldHaleru)}; `
      + 'má-li se zákazníkovi vrátit i tato část, vystavte vratku v detailu té části'
    return `část ${num} je zrušená a její doklady nešly přečíst — pro jistotu drží celou cenu ${kc(h.heldHaleru)}`
  }).join('; ')
}

/** Oprava stropu za ostatní části řetězu (haléře; typicky záporná). `stripeBalance` = zůstatek plateb části kartou
 *  v ceně (haléře) — dodá volající (Stripe); chyba kdekoli → `error`. */
export async function chainAdjHaleru(sb: Sb, bookingId: string, stripeBalance: (p: ChainPart) => Promise<number | null>): Promise<ChainAdj> {
  const others = await chainOthers(sb, bookingId)
  if (!Array.isArray(others)) return others
  if (!others.length) return { chain: false, adjHaleru: 0, parts: [] }
  try {
    let adj = 0
    const held: ChainHeld[] = []
    for (const p of others) {
      const card = await stripeBalance(p)
      if (card == null) return { error: `stripe balance unreadable (${p.id})` }
      const bank = (await bankPaidCzk(sb, p.id)).czk
      const docs = await docSums(sb, p.id)
      const res = await partReserve(sb, p, docs.cnCzk)
      held.push({ id: p.id, priceHaleru: Math.round(p.total_price * 100), heldHaleru: res.haleru, why: res.why, issuedCzk: res.issuedCzk, backCzk: res.backCzk })
      adj += Math.max(0, Math.round(card)) + Math.round((bank - docs.manualCnCzk) * 100) - res.haleru
    }
    return { chain: true, adjHaleru: adj, parts: others.map((p) => p.id), held }
  } catch (e) { return { error: (e as Error).message } }
}

/** Strop obsluhy u části řetězu: z plateb rezervace nejvýš to, co nedrží ostatní části. Mimo řetěz beze změny. */
export function staffChainCapHaleru(balanceHaleru: number, adj: { chain: boolean; adjHaleru: number }): number {
  return adj.chain && adj.adjHaleru < 0 ? Math.max(0, balanceHaleru + adj.adjHaleru) : balanceHaleru
}
