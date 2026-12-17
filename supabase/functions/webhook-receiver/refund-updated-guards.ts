// ===== webhook-receiver/refund-updated-guards.ts =====
// R3-3 (2026-12-17) — pojistky zpracování `charge.refund.updated` / `refund.updated` (refund-updated.ts), nálezy starších
// adversariálních testů (storno_i5_verify / i5v / i6v), které po opravách i5–i6 zůstaly otevřené:
//  • liveRefundStatus — stav vratky se čte ze Stripe znovu: zdržená událost „succeeded“ doručená až PO „failed“ téže
//    vratky dřív rezervaci zapsala jako (částečně) vrácenou, ačkoli nic neodešlo (W4),
//  • otherPendingRefund — dokončená vratka, zatímco JINÁ naše vratka téže rezervace ještě čeká (zbytek storna z jiné
//    platby, druhé zkrácení) → rezervace zůstává „Čeká na vrácení“, dorovná ji až poslední vratka (V4 / R5),
//  • claimFailureMail — selhání doručené souběžně dvěma typy události → právě jeden mail obsluze (W5; claim_email_send
//    jako u cancelled-payment.ts, bez RPC dosavadní „první záznam“).
// Nečitelný Stripe / chybějící RPC → dosavadní chování (nic se neblokuje).
import { cancellationRefundPool } from '../process-refund/cancel-once-pool.ts'
import type { BookingIntentsStripe } from '../_shared/booking-intents.ts'
import type { StripeRefundLike } from '../process-refund/cancel-once.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type GuardStripe = BookingIntentsStripe & { refunds: { retrieve?: (id: string) => Promise<unknown> } }

/** Stav vratky ve Stripe TEĎ; null = nelze zjistit. */
export async function liveRefundStatus(stripe: GuardStripe, id: string): Promise<string | null> {
  if (!stripe.refunds.retrieve) return null
  try { return String(((await stripe.refunds.retrieve(id)) as { status?: string | null } | null)?.status || '') || null } catch { return null }
}

/** Jiná NAŠE vratka v ceně této rezervace, která ještě čeká (pending); null = žádná / nelze zjistit. */
export async function otherPendingRefund(stripe: GuardStripe, sb: Sb, bk: { id: string; stripe_payment_intent_id?: string | null }, refundId: string):
  Promise<{ id: string; amount: number } | null> {
  try {
    // vratky uložené platby se čtou zvlášť (pool sám čte jen OSTATNÍ platby rezervace)
    const stored = bk.stripe_payment_intent_id
      ? (await stripe.refunds.list({ payment_intent: bk.stripe_payment_intent_id, limit: 100 })).data as unknown as StripeRefundLike[] : null
    const pool = await cancellationRefundPool(stripe, sb, { bookingId: bk.id, storedPiId: bk.stripe_payment_intent_id || null, storedRefunds: stored })
    const x = pool.refunds.find((r) => r.id !== refundId && r.status === 'pending'
      && r.metadata?.mg_source === 'process-refund' && r.metadata?.mg_booking_id === bk.id)
    return x ? { id: x.id, amount: Number(x.amount || 0) } : null
  } catch { return null }
}

/** Mail obsluze o selhání vratky poslat? true = ano (získán zámek), false = už ho poslal jiný běh, null = RPC není. */
export async function claimFailureMail(sb: Sb, bookingId: string | null, refundId: string): Promise<boolean | null> {
  if (!bookingId) return null
  try {
    const { data, error } = await sb.rpc('claim_email_send', { p_booking_id: bookingId, p_slug: `refund_failed:${refundId}`, p_window_minutes: 525600 })
    return error ? null : data !== false
  } catch { return null }
}
