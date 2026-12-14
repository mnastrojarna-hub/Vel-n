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

/** Poznámka vratky = `[inv:<doklad> ]<chyba>[:<kód>]` — píše ji SQL a podle ní pozná opakované doručení téže platby
 *  i důvod neobnovení (`get_my_subscription.last.not_revived.code`). Edge ji proto NIKDY nepřepisuje: do prázdné
 *  poznámky zapíše svou, k poznámce SQL připisuje (za ` · `) jen to, co obsluha musí vědět kvůli penězům (`must`). */
export function appendNote(old: unknown, add: string, must = true): string {
  const cur = String(old || '').trim()
  if (!cur) return add.slice(0, 900)
  return (!must || !add || cur.split(' · ').includes(add) ? cur : `${cur} · ${add}`).slice(0, 900)
}

/** Rozbor poznámky vratky: doklad Stripe, chyba SQL a kód za dvojtečkou (`sub_not_revived:blocked` → kód `blocked`). */
export function parseRefundNote(note: unknown): { invoice: string | null; error: string; code: string | null } {
  const first = String(note || '').split(' · ')[0].trim()
  const m = first.match(/^inv:(\S+)\s+(.*)$/)
  const rest = m ? m[2] : first
  const i = rest.indexOf(':')
  return { invoice: m ? m[1] : null, error: (i < 0 ? rest : rest.slice(0, i)).trim(), code: i < 0 ? null : rest.slice(i + 1).trim() || null }
}

export async function markRefund(sb: Sb, refundId: string, status: 'sent' | 'failed', subId: string, note: string): Promise<void> {
  try {
    let old: unknown = null
    try { old = (await sb.from('subscription_refunds').select('note').eq('id', refundId).maybeSingle()).data?.note } catch { /* jen připsat */ }
    await sb.from('subscription_refunds').update({ status, sent_at: status === 'sent' ? new Date().toISOString() : null, note: appendNote(old, note, status === 'failed') })
      .eq('id', refundId).in('status', ['pending', 'failed'])
  } catch { /* ignore */ }
  if (status === 'sent') await rpc(sb, '_sub_event', { p_sub: subId, p_type: 'refund_sent', p_data: { refund_id: refundId, auto: true },
    p_dedupe: 'refund_sent:' + refundId, p_notify: true, p_booking: null })
}

/** PaymentIntent jednorázové platby kartou (Checkout objednávky předplatného) k řádku vratky. */
async function orderPi(sb: Sb, refund: Row): Promise<string | null> {
  if (!refund.order_id) return null
  try {
    const { data } = await sb.from('shop_orders').select('stripe_payment_intent_id').eq('id', refund.order_id).maybeSingle()
    const pi = String(data?.stripe_payment_intent_id || '')
    return pi.startsWith('pi_') ? pi : null
  } catch { return null }
}

/** Provede vratku řádku subscription_refunds (metoda card). `invoiceIds` = odkud vracet (jinak platba objednávky,
 *  ke které vratka patří, a pak všechny zaplacené faktury). Klíč idempotence = id vratky → opakování nevrátí dvakrát. */
export async function refundCardRow(sb: Sb, stripe: StripeLike, refund: Row, invoiceIds?: string[]): Promise<'sent' | 'failed' | 'skip'> {
  if (String(refund.method) !== 'card' || !['pending', 'failed'].includes(String(refund.status))) return 'skip'
  const subId = String(refund.subscription_id)
  const amount = round2(Number(refund.amount || 0))
  let done = 0
  const pi = invoiceIds?.length ? null : await orderPi(sb, refund)
  if (pi && amount > 0) {
    try {
      await stripe.refunds.create({ payment_intent: pi, amount: Math.round(amount * 100), metadata: { type: 'subscription_refund', ref: `subref-${refund.id}` } },
        { idempotencyKey: `subref-${refund.id}-${pi}` })
      done = amount
    } catch { /* zkusit faktury */ }
  }
  const ids = done + 0.01 >= amount ? [] : (invoiceIds?.length ? invoiceIds : await paidInvoiceIds(sb, subId))
  if (done + 0.01 < amount && (!ids.length || amount <= 0)) {
    await markRefund(sb, String(refund.id), 'failed', subId, 'Karta: nenalezena platba k vrácení — vraťte ručně')
    return 'failed'
  }
  if (done + 0.01 < amount) done = round2(done + await refundInvoices(stripe, ids, round2(amount - done), `subref-${refund.id}`))
  const ok = done + 0.01 >= amount
  await markRefund(sb, String(refund.id), ok ? 'sent' : 'failed', subId,
    ok ? `Stripe vratka ${done} Kč` : `Stripe vrátil jen ${done} z ${amount} Kč — zbytek vraťte ručně`)
  await subLog(sb, 'card_refund', ok ? 'ok' : 'error', { refund_id: refund.id, amount, done, invoices: ids, pi })
  return ok ? 'sent' : 'failed'
}

export async function loadRefund(sb: Sb, id: string | null | undefined): Promise<Row | null> {
  if (!id) return null
  try {
    const cols = 'id, subscription_id, amount, method, status, reason, order_id, note'
    // crypto_refund_id (R2 nález 1) = krypto vratka už založená → podruhé se nezakládá; starší SQL sloupec nemá
    const full = await sb.from('subscription_refunds').select(cols + ', crypto_refund_id').eq('id', id).maybeSingle()
    if (!full.error) return (full.data as Row | null) ?? null
    const { data } = await sb.from('subscription_refunds').select(cols).eq('id', id).maybeSingle()
    return (data as Row | null) ?? null
  } catch { return null }
}
