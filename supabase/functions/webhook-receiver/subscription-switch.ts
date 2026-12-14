// ===== webhook-receiver/subscription-switch.ts =====
// Přechod roční → měsíční platba (P13 B3, E1) a nová karta měsíčního předplatného: po dokončení Stripe Checkout
// (`metadata.purpose` switch_monthly | rebind_card) zavolá `subscription_bind_card`. Volá se z OBOU událostí
// (checkout.session.completed i první doklad nového Stripe předplatného) — pořadí doručení nehraje roli, SQL i kroky
// ve Stripe jsou idempotentní. Odmítne-li SQL vazbu, nové Stripe předplatné se zastaví (nic se nestrhne) a obsluha
// dostane upozornění. Bez RPC (SQL před P13) → `retry` (Stripe doručí znovu, až SQL bude).
import { loadSub, type Row, rpc, type Sb, subLog } from '../_shared/subscription/core.ts'
import { scheduleEnd, stopStripeSub, type StripeLike } from '../_shared/subscription/stripe.ts'
import { liveStripeSubs } from '../_shared/subscription/stripe-sync.ts'
import { adminNoticeOnce } from '../_shared/subscription/mail.ts'

export const BIND_PURPOSES = new Set(['switch_monthly', 'rebind_card'])
export type BindResult = 'bound' | 'rejected' | 'retry'

export async function bindCard(sb: Sb, stripe: StripeLike, a: { subId: string; customer: string | null; stripeSub: string; prevSub?: string | null; purpose: string }): Promise<BindResult> {
  const r = await rpc(sb, 'subscription_bind_card', { p_id: a.subId, p_stripe_customer: a.customer, p_stripe_subscription: a.stripeSub })
  if (r.error) { await subLog(sb, 'bind_card', 'error', { subscription_id: a.subId, stripe: a.stripeSub }, r.error); return 'retry' }
  const d = r.data || {}
  if (d.success !== true && d.already !== true) {
    await stopStripeSub(stripe, a.stripeSub, 'bind_rejected')
    await subLog(sb, 'bind_card_rejected', 'warning', { subscription_id: a.subId, stripe: a.stripeSub, result: d })
    await adminNoticeOnce(sb, a.subId, 'bind_rejected:' + a.stripeSub, 'Zadání karty pro měsíční platbu se nepropsalo — Stripe předplatné zastaveno',
      [['Stripe předplatné', a.stripeSub], ['Důvod', String(d.error || 'neznámý')], ['Co dál', 'Zákazník může přechod zopakovat ve správě předplatného; případnou strženou částku zkontrolujte ve Stripe']])
    return 'rejected'
  }
  const row = await loadSub(sb, a.subId)
  if (row) {
    // jiné rozpracované zadání karty téhož předplatného (dvě záložky) → pryč, strhávat smí jen jedno
    for (const s of await liveStripeSubs(stripe, row, a.customer)) {
      const md = (s.metadata || {}) as Row
      if (String(s.id) !== a.stripeSub && BIND_PURPOSES.has(String(md.mg_purpose || ''))) await stopStripeSub(stripe, String(s.id), 'replaced')
    }
    // dosavadní (roční) Stripe předplatné už další období nestrhne
    const prev = a.prevSub || (row.stripe_subscription_id ? String(row.stripe_subscription_id) : null)
    if (prev && prev !== a.stripeSub) {
      if (a.purpose === 'switch_monthly') { try { await scheduleEnd(stripe, prev, String(row.ends_at)) } catch { /* už zrušené */ } }
      else await stopStripeSub(stripe, prev, 'replaced')
    }
  }
  await subLog(sb, 'bind_card', 'ok', { subscription_id: a.subId, stripe: a.stripeSub, purpose: a.purpose, result: d })
  return 'bound'
}
