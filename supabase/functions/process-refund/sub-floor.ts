// ===== process-refund/sub-floor.ts =====
// Výpůjčka z PŘEDPLATNÉHO (P11a 3.11, P13 D): nájem je 0 Kč, zákazník platí jen dny navíc, přistavení a placené
// doplňky. Vratka proto nikdy nepřesáhne, co skutečně zaplatil:
//  • spodní mez ceny (customerPriceFloorCzk) = zaplacené dny navíc, ne ceník celého termínu — jinak by každá vratka
//    za dopravu čekala na obsluhu;
//  • rezervace potvrzená předplatným za 0 Kč, ke které nic nepřišlo → žádná vratka ani dobropis (ani když volající
//    pošle částku spočítanou z ceníku);
//  • ruční vratka: strop = doklady, jinak cena rezervace I KDYŽ je 0 (běžná rezervace bez dokladů strop nemá).
// Bez SQL předplatného (sloupce chybí) vrací vše null / false = dnešní chování.

// deno-lint-ignore no-explicit-any
type Sb = any
export type SubBooking = { subscription_id: string; extraPaid: number; total: number; method: string }

export async function loadSubBooking(sb: Sb, bookingId: string): Promise<SubBooking | null> {
  try {
    const { data, error } = await sb.from('bookings').select('subscription_id, subscription_extra_paid, total_price, payment_method').eq('id', bookingId).maybeSingle()
    if (error || !data?.subscription_id) return null
    return { subscription_id: String(data.subscription_id), extraPaid: Math.max(0, Number(data.subscription_extra_paid) || 0),
      total: Math.max(0, Number(data.total_price) || 0), method: String(data.payment_method || '') }
  } catch { return null }
}

/** Spodní věrohodná mez ceny výpůjčky z předplatného (Kč); null = není z předplatného. */
export function subscriptionFloorCzk(b: SubBooking | null): number | null {
  return b ? Math.floor(b.extraPaid) : null
}

/** Rezervace potvrzená předplatným za 0 Kč, ke které zákazník nic nezaplatil (žádný doklad o platbě). */
export async function subscriptionNothingPaid(sb: Sb, bookingId: string, b: SubBooking | null): Promise<boolean> {
  if (!b || b.method !== 'subscription' || b.total > 0 || b.extraPaid > 0) return false
  try {
    const { data, error } = await sb.from('invoices').select('id').eq('booking_id', bookingId).eq('type', 'payment_receipt').neq('status', 'cancelled').gt('total', 0).limit(1)
    return !error && !(data || []).length
  } catch { return false }
}

/** Strop ruční vratky: doklady, jinak cena rezervace — u předplatného i nulová. */
export function manualCapCzk(owedDocs: number | null, totalPrice: number, isSub: boolean): number | null {
  return owedDocs ?? (totalPrice > 0 || isSub ? Math.max(0, totalPrice) : null)
}

/** Dovětek řádku dobropisu u výpůjčky z předplatného: proč se vrací jen část a co bylo zdarma. Jinak ''.
 *  (Staré dobropisy se nepřepisují — text nese jen nově vystavený doklad.) */
export async function subCreditNoteSuffix(sb: Sb, bookingId: string | null | undefined): Promise<string> {
  if (!bookingId) return ''
  try {
    const b = await loadSubBooking(sb, bookingId)
    if (!b) return ''
    let plan = ''
    try {
      const { data } = await sb.from('subscriptions').select('plan_name, plan_code').eq('id', b.subscription_id).maybeSingle()
      plan = String(data?.plan_name || data?.plan_code || '').trim()
    } catch { plan = '' }
    return ` — výpůjčka z předplatného${plan ? ` (tarif ${plan})` : ''}: vrací se jen zaplacené dny navíc nad limit tarifu a přistavení; `
      + `nájem byl zdarma v rámci vašeho předplatného, proto se za něj nic nevrací`
  } catch { return '' }
}

/** Text k výsledku „není co vracet“ (rezervace potvrzená předplatným za 0 Kč). */
export const SUB_NOTHING_PAID = {
  message: 'Tato výpůjčka byla zdarma v rámci vašeho předplatného — nic jste za ni neplatili, proto se nic nevrací.',
  staff_message: 'Rezervace byla potvrzena předplatným za 0 Kč a nepřišla k ní žádná platba — vratka ani dobropis se nevystavují. Není potřeba nic posílat. [kód: subscription_nothing_paid]',
}
