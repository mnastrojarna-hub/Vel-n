// ===== _shared/subscription/refund.ts =====
// Vratky předplatného KARTOU přes Stripe (P2b §6, P11b 4.6): odstoupení, pozdní / nečekaná platba, dvojí předplatné.
// Převod a krypto vrací obsluha ručně ve Velínu (admin_subscription_refund_done / krypto vratka K-4) — tady nic.
// Stav řádku subscription_refunds zapisuje služba přímo (RPC pro obsluhu je jen pro admina); událost refund_sent → e-mail.
import { round2, type Row, rpc, type Sb, subLog } from './core.ts'
import { refundInvoices, type StripeLike } from './stripe.ts'

/** Faktury Stripe zaplacené k předplatnému (nejnovější první). */
export async function paidInvoiceIds(sb: Sb, subId: string): Promise<string[]> {
  try {
    const { data } = await sb.from('subscription_payments').select('stripe_invoice_id, paid_at')
      .eq('subscription_id', subId).eq('status', 'paid').order('paid_at', { ascending: false }).limit(30)
    return ((data || []) as Row[]).map((r) => String(r.stripe_invoice_id || '')).filter((s) => s.startsWith('in_'))
  } catch { return [] }
}

export async function markRefund(sb: Sb, refundId: string, status: 'sent' | 'failed', subId: string, note: string): Promise<void> {
  try {
    await sb.from('subscription_refunds').update({ status, sent_at: status === 'sent' ? new Date().toISOString() : null, note })
      .eq('id', refundId).in('status', ['pending', 'failed'])
  } catch { /* ignore */ }
  if (status === 'sent') await rpc(sb, '_sub_event', { p_sub: subId, p_type: 'refund_sent', p_data: { refund_id: refundId, auto: true },
    p_dedupe: 'refund_sent:' + refundId, p_notify: true, p_booking: null })
}

/** Provede vratku řádku subscription_refunds (metoda card). `invoiceIds` = odkud vracet (jinak všechny zaplacené faktury). */
export async function refundCardRow(sb: Sb, stripe: StripeLike, refund: Row, invoiceIds?: string[]): Promise<'sent' | 'failed' | 'skip'> {
  if (String(refund.method) !== 'card' || !['pending', 'failed'].includes(String(refund.status))) return 'skip'
  const subId = String(refund.subscription_id)
  const amount = round2(Number(refund.amount || 0))
  const ids = invoiceIds?.length ? invoiceIds : await paidInvoiceIds(sb, subId)
  if (!ids.length || amount <= 0) {
    await markRefund(sb, String(refund.id), 'failed', subId, 'Karta: nenalezena platba k vrácení — vraťte ručně')
    return 'failed'
  }
  const done = await refundInvoices(stripe, ids, amount, `subref-${refund.id}`)
  const ok = done + 0.01 >= amount
  await markRefund(sb, String(refund.id), ok ? 'sent' : 'failed', subId,
    ok ? `Stripe vratka ${done} Kč` : `Stripe vrátil jen ${done} z ${amount} Kč — zbytek vraťte ručně`)
  await subLog(sb, 'card_refund', ok ? 'ok' : 'error', { refund_id: refund.id, amount, done, invoices: ids })
  return ok ? 'sent' : 'failed'
}

export async function loadRefund(sb: Sb, id: string | null | undefined): Promise<Row | null> {
  if (!id) return null
  try {
    const { data } = await sb.from('subscription_refunds').select('id, subscription_id, amount, method, status, reason').eq('id', id).maybeSingle()
    return (data as Row | null) ?? null
  } catch { return null }
}
