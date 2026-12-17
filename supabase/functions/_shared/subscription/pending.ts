// ===== _shared/subscription/pending.ts =====
// Úklid nezaplaceného (pending) předplatného, které nahradila nová koupě nebo které vypršelo (P11b 4.6):
// Stripe Checkout session → expire, objednávka s VS / krypto požadavek → zrušit. Pozdě připsanou platbu
// i tak pozná SQL (subscription_activate → not_pending → automatická vratka). Nikdy nevyhodí.
import { type Row, rpc, type Sb, subLog } from './core.ts'
import type { StripeLike } from './stripe.ts'

/** Uloží id Checkout session k předplatnému (pro pozdější expire). */
export async function rememberCheckout(sb: Sb, subId: string, sessionId: string): Promise<void> {
  await rpc(sb, '_sub_event', { p_sub: subId, p_type: 'checkout_created', p_data: { session_id: sessionId },
    p_dedupe: 'checkout:' + sessionId, p_notify: false, p_booking: null })
}

export async function cleanupPending(sb: Sb, stripe: StripeLike | null, subId: string, why: string): Promise<{ sessions: number; orders: number }> {
  let sessions = 0, orders = 0
  try {
    const { data } = await sb.from('subscription_events').select('data').eq('subscription_id', subId).eq('type', 'checkout_created').limit(10)
    for (const e of (data || []) as Row[]) {
      const sid = String(((e.data || {}) as Row).session_id || '')
      if (!sid || !stripe) continue
      try { await stripe.checkout.sessions.expire(sid); sessions++ } catch { /* už dokončená / prošlá */ }
    }
  } catch { /* ignore */ }
  try {
    const { data } = await sb.from('shop_orders').select('id').eq('subscription_id', subId).eq('payment_status', 'pending')
      .not('status', 'in', '(cancelled,refunded)')
    for (const o of (data || []) as Row[]) {
      const oid = String(o.id)
      for (const [table, fn] of [['bank_payment_requests', 'cancel_bank_payment_request'], ['crypto_payment_requests', 'cancel_crypto_payment_request']]) {
        try {
          const { data: r } = await sb.from(table).select('id').eq('order_id', oid).eq('status', 'pending').limit(1)
          if (r?.length) await sb.rpc(fn, { p_request_id: r[0].id, p_note: 'předplatné: ' + why })
        } catch { /* tabulka chybí */ }
      }
      try { await sb.from('shop_orders').update({ status: 'cancelled', cancelled_at: new Date().toISOString() }).eq('id', oid).eq('payment_status', 'pending'); orders++ } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  await subLog(sb, 'pending_cleanup', 'ok', { subscription_id: subId, why, sessions, orders })
  return { sessions, orders }
}
