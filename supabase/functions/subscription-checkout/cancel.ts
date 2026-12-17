// ===== subscription-checkout/cancel.ts — zákazník sám zruší nezaplacenou koupi předplatného (2026-12-17) =====
// „Když nedokončím platbu, není tam tlačítko Zrušit a visí mi to tam.“ Akce `cancel_pending`:
//   1) SQL `subscription_cancel_pending` (jen vlastní koupě ve stavu pending) — zruší koupi, objednávku s VS a čekající
//      požadavek na převod / krypto; rozjetou platbu odmítne `payment_in_progress`,
//   2) kartu SQL nevidí → Stripe Checkout otevřený před chvílí ověříme tady: dokončená session = platba běží
//      (odmítnout), otevřená = zrušit (`expire`) a SQL zavolat znovu s `p_card_checked`,
//   3) úklid hned (jinak by ho do 5 minut udělala fronta událostí `pending_cancelled`).
// Pozdě připsaná platba po zrušení jde stejnou cestou jako po vypršení (aktivace, nebo vratka — rozhodne SQL).
// NEČINNÉ bez SQL (návrh 20261218d): RPC chybí → `cancel_unsupported`, ve Stripe se nic nemění.
import { json, type Row, rpc, type Sb, subLog } from '../_shared/subscription/core.ts'
import { cleanupPending } from '../_shared/subscription/pending.ts'
import { stopStripeSub, type StripeLike } from '../_shared/subscription/stripe.ts'
import { stripe } from '../process-payment/stripe-customer.ts'
import type { Ctx } from './index.ts'

export const CANCEL_UNSUPPORTED = 'cancel_unsupported'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Id Stripe Checkout session, které ke koupi vznikly (předplatné kartou + objednávka placená kartou). */
export async function pendingSessionIds(sb: Sb, subId: string): Promise<string[]> {
  const ids = new Set<string>()
  try {
    const { data } = await sb.from('subscription_events').select('data').eq('subscription_id', subId).eq('type', 'checkout_created').limit(20)
    for (const e of (data || []) as Row[]) { const s = String(((e.data || {}) as Row).session_id || ''); if (s.startsWith('cs_')) ids.add(s) }
  } catch { /* žádné */ }
  try {
    const { data } = await sb.from('shop_orders').select('stripe_session_id').eq('subscription_id', subId).eq('payment_status', 'pending')
    for (const o of (data || []) as Row[]) { const s = String(o.stripe_session_id || ''); if (s.startsWith('cs_')) ids.add(s) }
  } catch { /* žádné */ }
  return [...ids]
}

export type CardCheck = { refuse: boolean; checked: boolean; expired: number }

/** Ověří kartu ve Stripe. `refuse` = některá session je čerstvě dokončená (webhook koupi právě aktivuje);
 *  `checked` = všechny session jsou prokazatelně zavřené (prošlé / zrušené teď) → SQL smí zrušit bez čekání. */
export async function settleCardSessions(api: StripeLike | null, ids: string[], nowMs = Date.now()): Promise<CardCheck> {
  if (!ids.length) return { refuse: false, checked: true, expired: 0 }
  if (!api) return { refuse: false, checked: false, expired: 0 }
  let checked = true, expired = 0
  const live = (s: Row) => s?.status === 'complete' && (!s.created || nowMs - Number(s.created) * 1000 < 60 * 60_000)
  for (const id of ids) {
    let s: Row
    try { s = await api.checkout.sessions.retrieve(id) } catch { checked = false; continue }
    if (live(s)) return { refuse: true, checked: false, expired }
    if (s?.status !== 'open') continue
    try { await api.checkout.sessions.expire(id); expired++ } catch {
      // zrušit nejde, protože ji zákazník právě dokončil (jiná záložka)
      try { if (live(await api.checkout.sessions.retrieve(id))) return { refuse: true, checked: false, expired } } catch { /* níže */ }
      checked = false
    }
  }
  return { refuse: false, checked, expired }
}

const refusal = (d: Row) => json({ success: false, error: String(d.error || 'failed'), ...(d.subscription_id ? { subscription_id: d.subscription_id } : {}),
  ...(d.params ? { params: d.params, ...(d.params as Row) } : {}) }, 409)

export async function cancelPending(ctx: Ctx): Promise<Response> {
  const { sb, user, body } = ctx
  const want = UUID.test(String(body.subscription_id || '')) ? String(body.subscription_id) : null
  const args = { p_subscription_id: want, p_user_id: user.id }
  let r = await rpc(sb, 'subscription_cancel_pending', { ...args, p_card_checked: false })
  if (r.error) return json({ success: false, error: r.missing ? CANCEL_UNSUPPORTED : 'internal_error' }, r.missing ? 409 : 500)
  let d = r.data || {}
  let card: CardCheck | null = null
  if (d.success !== true && d.error === 'payment_in_progress' && ((d.params || {}) as Row).channel === 'card' && d.subscription_id) {
    card = await settleCardSessions(stripe, await pendingSessionIds(sb, String(d.subscription_id)))
    if (card.refuse || !card.checked) return refusal(d)         // platba se právě dokončuje / Stripe neodpověděl → počkat
    r = await rpc(sb, 'subscription_cancel_pending', { ...args, p_card_checked: true })
    if (r.error) return json({ success: false, error: 'internal_error' }, 500)
    d = r.data || {}
  }
  if (d.success !== true) return refusal(d)
  const subId = String(d.subscription_id)
  if (d.already !== true) {
    const c = await cleanupPending(sb, stripe, subId, 'pending_cancelled')
    // nezaplacená koupě Stripe předplatné běžně nemá; kdyby ho měla (nedokončená první platba), nesmí zůstat viset
    try {
      const { data } = await sb.from('subscriptions').select('stripe_subscription_id').eq('id', subId).maybeSingle()
      if (data?.stripe_subscription_id) await stopStripeSub(stripe, String(data.stripe_subscription_id), 'pending_cancelled')
    } catch { /* řádek bez vazby */ }
    await subLog(sb, 'pending_cancelled', 'ok', { subscription_id: subId, by: 'customer', sessions: c.sessions + (card?.expired || 0), orders: c.orders })
  }
  return json({ success: true, cancelled: true, already: d.already === true, subscription_id: subId, number: d.number ?? null })
}
