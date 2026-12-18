// ===== _shared/subscription/discount-sync.ts =====
// Sleva z kódu / poukazu ve Stripe (zadání majitele 2026-12-17). Stripe předplatné nese BĚŽNOU cenu; sleva se dává
// jednorázovým kupónem (`duration: once`, částka v Kč) vždy jen na NEJBLIŽŠÍ doklad:
//   • první platba: kupón v Checkout session (buy.ts),
//   • další splátky prvního období: po každé zapsané platbě se na Stripe předplatné nastaví kupón další splátky,
//     nebo se sleva smaže (`discounts: ''`) — obnovení a vyšší tarif tak jdou vždy za běžnou cenu,
//   • splátky za 0 Kč: databáze je označí za zaplacené hned, Stripe je přeskočí zkušební dobou (buy.ts).
// Pojistka: strhne-li Stripe víc, než říká rozpis v databázi, SQL rozdíl samo vrátí (vratka `overpayment`).
// NEČINNÉ bez SQL slev (chybí sloupce `discount_*`) a pro předplatné bez kódu — žádné volání Stripe navíc.
import { isMissing, type Row, rpc, type Sb, subLog } from './core.ts'
import { stopStripeSub, type InvoiceInfo, type StripeLike } from './stripe.ts'
import { discountLabel, firstDue, hasDiscount, nextCoupon } from './discount.ts'

const COLS = 'id, number, status, billing, period_no, installments_paid, monthly_price, price_period, stripe_subscription_id, ' +
  'discount_codes, discount_total, discount_schedule, discount_period_no'

/** Řádek předplatného se sloupci slevy. `null` = SQL slev není nasazené, řádek neexistuje nebo koupě byla bez kódu. */
export async function loadDiscountRow(sb: Sb, subId: string): Promise<Row | null> {
  try {
    const { data, error } = await sb.from('subscriptions').select(COLS).eq('id', subId).maybeSingle()
    if (error || !data) { if (error && !isMissing(error)) await subLog(sb, 'discount_row', 'warning', { subscription_id: subId }, String(error.message || '')); return null }
    return hasDiscount(data as Row) ? data as Row : null
  } catch { return null }
}

/** Jednorázový kupón na částku v Kč. Klíč = stejná sleva téže platby vznikne jednou. */
export async function onceCoupon(stripe: StripeLike, key: string, offCzk: number, label: string, md: Record<string, string>): Promise<string> {
  const c = await stripe.coupons.create({ duration: 'once', amount_off: Math.round(offCzk * 100), currency: 'czk', max_redemptions: 1,
    name: ('Sleva ' + label).slice(0, 40), metadata: md }, { idempotencyKey: key })
  return String(c.id)
}

export type SyncResult = 'set' | 'cleared' | 'none' | 'error'

/** Srovná slevu DALŠÍHO dokladu Stripe předplatného s rozpisem v databázi. Volá se po každé zapsané platbě kartou
 *  (webhook) a znovu z fronty událostí (subscription-cron) — opakování nic nezdvojí. */
export async function syncDiscount(sb: Sb, stripe: StripeLike | null, subId: string): Promise<SyncResult> {
  const r = await loadDiscountRow(sb, subId)
  if (!r || !stripe) return 'none'
  const stripeSub = r.stripe_subscription_id ? String(r.stripe_subscription_id) : ''
  if (!stripeSub || r.billing !== 'monthly' || !['active', 'suspended', 'defaulted'].includes(String(r.status))) return 'none'
  // sleva patřila minulému období → kupón dávno spotřebovaný, nic se nenastavuje ani nemaže
  if (Number(r.discount_period_no || 1) !== Number(r.period_no || 1)) return 'none'
  const next = nextCoupon(r)
  try {
    if (next) {
      const key = `sub-disc-${r.id}-${next.period}-${next.seq}-${Math.round(next.off * 100)}`
      const coupon = await onceCoupon(stripe, key, next.off, discountLabel(r.discount_codes), { mg_sub_id: String(r.id), mg_seq: String(next.seq) })
      await stripe.subscriptions.update(stripeSub, { discounts: [{ coupon }] }, { idempotencyKey: key + '-set' })
      await subLog(sb, 'discount_sync', 'ok', { subscription_id: r.id, seq: next.seq, off: next.off, coupon })
      return 'set'
    }
    await stripe.subscriptions.update(stripeSub, { discounts: '' })
    return 'cleared'
  } catch (e) {
    // další splátka by se strhla bez slevy → SQL rozdíl vrátí; obsluha to vidí v logu
    await subLog(sb, 'discount_sync', 'error', { subscription_id: r.id, seq: next?.seq ?? null }, (e as Error).message)
    return 'error'
  }
}

/** Doklad Stripe na 0 Kč (webhook `invoice.paid`). Běžně se ignoruje; u koupě se slevou, která pokryla celou první
 *  splátku, je to PRVNÍ doklad nového Stripe předplatného → koupě se aktivuje (0 Kč) a nastaví se sleva další splátky.
 *  Vrací výsledek SQL, nebo null = ignorovat jako dosud. Chyba SQL se vyhodí (webhook → 500, Stripe doručí znovu). */
export async function zeroInvoice(sb: Sb, stripe: StripeLike, row: Row, info: InvoiceInfo, paidIso: string): Promise<Row | null> {
  if (info.reason !== 'subscription_create' || info.md.mg_purpose) return null      // jen první doklad koupě (ne přechod / nová karta)
  const dr = await loadDiscountRow(sb, String(row.id))
  if (!dr || firstDue(dr) > 0) return null
  const linked = row.stripe_subscription_id ? String(row.stripe_subscription_id) : null
  if (row.status !== 'pending' && row.status !== 'cancelled') {
    // běžící předplatné: opakované doručení téhož dokladu, nebo druhý Checkout téže koupě → ten zastavit
    if (info.subId && linked && linked !== info.subId) { await stopStripeSub(stripe, info.subId, 'duplicate'); return { success: false, error: 'duplicate' } }
    return null
  }
  const r = await rpc(sb, 'subscription_activate', { p_id: row.id, p_method: 'card', p_amount: 0, p_stripe_invoice_id: info.id,
    p_order_id: null, p_stripe_subscription_id: info.subId, p_paid_at: paidIso })
  if (r.error) throw new Error(r.error)
  const d = r.data || {}
  if (d.success === true) { if (d.already !== true) await syncDiscount(sb, stripe, String(row.id)) }
  else if (info.subId && info.subId !== linked) await stopStripeSub(stripe, info.subId, String(d.error || 'late_activation'))   // koupě už neplatí → Stripe nesmí strhávat
  await subLog(sb, 'invoice_zero_activate', d.success === true ? 'ok' : 'warning', { invoice: info.id, sub: row.id, result: d })
  return d
}
