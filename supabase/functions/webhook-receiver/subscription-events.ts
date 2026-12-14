// ===== webhook-receiver/subscription-events.ts =====
// MotoGo24 Předplatné — události Stripe Subscription (P2b §2–6, P11b 4.4–4.8, 5.2). Vrací Response pro události,
// které patří předplatnému, jinak null (→ dosavadní zpracování beze změny). NEČINNÉ bez SQL předplatného:
// `subAvailable` = false → null pro vše (dnešní chování webhooku zůstává bytově stejné).
import { isMissing, loadSub, loadSubByStripe, rpc, type Row, type Sb, subAvailable, subLog } from '../_shared/subscription/core.ts'
import { belongsToInvoice, classifyInvoice, invoiceInfo, type InvoiceInfo, stopStripeSub, type StripeLike, voidOpenInvoices } from '../_shared/subscription/stripe.ts'
import { loadRefund, refundCardRow } from '../_shared/subscription/refund.ts'
import { adminNotice } from '../_shared/subscription/mail.ts'

const H = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
const ok = (body: Row) => new Response(JSON.stringify({ received: true, ...body }), { status: 200, headers: H })
const retry = (err: string) => new Response(JSON.stringify({ error: err, retry: true }), { status: 500, headers: H })

type Evt = { id: string; type: string; data: { object: Row } }

const SUB_TYPES = new Set(['invoice.paid', 'invoice.payment_succeeded', 'invoice.payment_failed',
  'customer.subscription.updated', 'customer.subscription.deleted'])

/** Je PaymentIntent / Charge platbou faktury předplatného (i v novém API bez pole `invoice`)? */
function isInvoicePayment(o: Row): boolean {
  if (belongsToInvoice(o)) return true
  const md = (o.metadata || {}) as Row
  return !Object.keys(md).length && /^Subscription (creation|update|cycle)/i.test(String(o.description || ''))
}

async function findRow(sb: Sb, info: InvoiceInfo): Promise<Row | null> {
  if (info.subId) { const r = await loadSubByStripe(sb, info.subId); if (r) return r }
  return info.md.mg_sub_id ? await loadSub(sb, info.md.mg_sub_id) : null
}

async function clearNext(stripe: StripeLike, subId: string | null) {
  if (!subId) return
  try { await stripe.subscriptions.update(subId, { metadata: { mg_next: '' } }) } catch { /* ignore */ }
}

/** Platba, kterou SQL odmítlo (zaniklý pending, obnovení po konci…) a zapsalo vratku → hned vrátit kartou z této faktury. */
async function refundRejected(sb: Sb, stripe: StripeLike, refundId: unknown, info: InvoiceInfo) {
  const ref = await loadRefund(sb, refundId ? String(refundId) : null)
  if (ref) await refundCardRow(sb, stripe, ref, [info.id])
}

async function duplicate(sb: Sb, stripe: StripeLike, row: Row, info: InvoiceInfo) {
  await stopStripeSub(stripe, String(info.subId), 'duplicate')
  const note = 'duplicate ' + info.id
  let ref: Row | null = null
  try {
    const { data } = await sb.from('subscription_refunds').select('id, subscription_id, amount, method, status, reason')
      .eq('subscription_id', row.id).eq('note', note).maybeSingle()
    ref = data as Row | null
    if (!ref) {
      const ins = await sb.from('subscription_refunds').insert({ subscription_id: row.id, reason: 'duplicate', amount: info.paidCzk,
        method: 'card', status: 'pending', note }).select('id, subscription_id, amount, method, status, reason').single()
      ref = ins.data as Row | null
    }
  } catch { /* ignore */ }
  if (ref) await refundCardRow(sb, stripe, ref, [info.id])
  await adminNotice('Dvojí předplatné ve Stripe — zrušeno a vráceno', [['Předplatné', String(row.number)],
    ['Stripe předplatné', String(info.subId)], ['Částka', `${info.paidCzk} Kč`]])
}

async function invoicePaid(sb: Sb, stripe: StripeLike, inv: Row): Promise<Response> {
  const info = invoiceInfo(inv)
  const row = await findRow(sb, info)
  if (!row) { await subLog(sb, 'invoice_unknown_sub', 'warning', { invoice: info.id, sub: info.subId }); return ok({ ignored: 'unknown_subscription' }) }
  if (info.currency && info.currency !== 'czk') {
    await subLog(sb, 'invoice_non_czk', 'error', { invoice: info.id, currency: info.currency, sub: row.id })
    await adminNotice('Platba předplatného v jiné měně než CZK — zkontrolujte', [['Předplatné', String(row.number)], ['Faktura', info.id]])
    return ok({ ignored: 'non_czk' })
  }
  if (info.paidCzk <= 0) return ok({ ignored: 'zero' })
  const kind = classifyInvoice(row, info)
  const paidAt = Number((inv.status_transitions as Row | undefined)?.paid_at || 0)
  const paidIso = paidAt ? new Date(paidAt * 1000).toISOString() : new Date().toISOString()
  let r: Awaited<ReturnType<typeof rpc>>
  if (kind === 'duplicate') { await duplicate(sb, stripe, row, info); return ok({ subscription: 'duplicate' }) }
  if (kind === 'ignore') return ok({ ignored: 'subscription_invoice' })
  if (kind === 'activate') {
    r = await rpc(sb, 'subscription_activate', { p_id: row.id, p_method: 'card', p_amount: info.paidCzk, p_stripe_invoice_id: info.id,
      p_order_id: null, p_stripe_subscription_id: info.subId, p_paid_at: paidIso })
  } else if (kind === 'upgrade') {
    r = await rpc(sb, 'subscription_apply_upgrade', { p_id: row.id, p_plan: String(info.md.mg_next).slice(8), p_amount: info.paidCzk,
      p_method: 'card', p_stripe_invoice_id: info.id, p_order_id: null })
  } else {
    r = await rpc(sb, 'subscription_record_payment', { p_id: row.id, p_kind: kind, p_amount: info.paidCzk, p_method: 'card',
      p_stripe_invoice_id: info.id, p_order_id: null, p_paid_at: paidIso, p_stripe_payment_intent_id: info.piId })
  }
  if (r.error && !r.missing) { await subLog(sb, 'invoice_paid_' + kind, 'error', { invoice: info.id, sub: row.id }, r.error); return retry(r.error) }
  if (r.missing) return ok({ ignored: 'sql_missing' })
  const d = r.data || {}
  if (kind === 'upgrade' || kind === 'renewal') await clearNext(stripe, info.subId)
  if (d.success === false) {
    if (d.refund_id) await refundRejected(sb, stripe, d.refund_id, info)
    if (kind === 'activate' && d.error === 'not_pending' && info.subId && info.subId !== row.stripe_subscription_id) {
      await stopStripeSub(stripe, info.subId, 'late_activation')
    }
  }
  await subLog(sb, 'invoice_paid_' + kind, d.success === false ? 'warning' : 'ok', { invoice: info.id, sub: row.id, result: d })
  return ok({ subscription: kind, result: d })
}

async function invoiceFailed(sb: Sb, stripe: StripeLike, inv: Row): Promise<Response> {
  const info = invoiceInfo(inv)
  const row = await findRow(sb, info)
  if (!row || row.status === 'pending') return ok({ ignored: row ? 'pending' : 'unknown_subscription' })
  const next = String(info.md.mg_next || '')
  if (next.startsWith('upgrade:') && info.reason === 'subscription_update') {
    // nezaplacený doplatek vyššího tarifu: nic se nemění (pending_if_incomplete), otevřenou fakturu zrušit
    if (info.subId) await voidOpenInvoices(stripe, info.subId)
    await clearNext(stripe, info.subId)
    await subLog(sb, 'upgrade_failed', 'warning', { invoice: info.id, sub: row.id })
    return ok({ subscription: 'upgrade_failed' })
  }
  const renewal = next === `renewal:${Number(row.period_no || 1) + 1}` || row.billing === 'annual' || Number(row.installments_paid || 0) >= 12
  const r = await rpc(sb, 'subscription_payment_failed', { p_id: row.id, p_kind: renewal ? 'renewal' : 'installment',
    p_amount: info.dueCzk, p_stripe_invoice_id: info.id, p_due_date: null })
  if (r.error && !r.missing) return retry(r.error)
  await subLog(sb, 'invoice_failed', 'warning', { invoice: info.id, sub: row.id, attempt: info.attempt, renewal, result: r.data })
  return ok({ subscription: 'payment_failed' })
}

async function subDeleted(sb: Sb, obj: Row): Promise<Response> {
  const md = (obj.metadata || {}) as Row
  const row = await loadSubByStripe(sb, String(obj.id || ''))
  if (!row || md.mg_stop) return ok({ subscription: 'deleted_known' })
  if (['active', 'suspended'].includes(String(row.status))) {
    await subLog(sb, 'stripe_sub_deleted_external', 'warning', { sub: row.id, stripe: obj.id })
    await adminNotice('Stripe předplatné bylo zrušeno mimo MotoGo24 — další platby kartou nepoběží', [['Předplatné', String(row.number)],
      ['Stripe', String(obj.id)], ['Co dál', 'Zákazník zaplatí převodem (objednávka) nebo obsluha upraví předplatné ve Velínu']])
  }
  return ok({ subscription: 'deleted' })
}

/** Hlavní vstup — volá index.ts hned po ověření podpisu a zápisu „webhook_received“. */
export async function handleSubscriptionEvent(sb: Sb, stripe: StripeLike, event: Evt): Promise<Response | null> {
  const t = event.type
  const o = (event.data?.object || {}) as Row
  const isCheckout = t === 'checkout.session.completed' && (o.mode === 'subscription' || ((o.metadata || {}) as Row).type === 'subscription')
  const isPay = (t === 'payment_intent.succeeded' || t === 'payment_intent.payment_failed' || t === 'charge.refunded' ||
    t === 'charge.succeeded') && isInvoicePayment(o)
  if (!isCheckout && !isPay && !SUB_TYPES.has(t)) return null
  if (!(await subAvailable(sb))) return null
  try {
    if (isCheckout) { await subLog(sb, 'checkout_completed', 'ok', { session: o.id, sub: o.subscription, md: o.metadata }); return ok({ subscription: 'checkout' }) }
    if (isPay) return ok({ ignored: 'subscription_invoice_payment' })      // výnos/vratky faktur řeší invoice.* (P11b 4.4)
    if (t === 'invoice.paid' || t === 'invoice.payment_succeeded') {
      if (!invoiceInfo(o).subId) return null
      return await invoicePaid(sb, stripe, o)
    }
    if (t === 'invoice.payment_failed') return invoiceInfo(o).subId ? await invoiceFailed(sb, stripe, o) : null
    if (t === 'customer.subscription.deleted') return await subDeleted(sb, o)
    await subLog(sb, 'stripe_sub_updated', 'ok', { stripe: o.id, status: o.status, cancel_at: o.cancel_at })
    return ok({ subscription: 'updated' })
  } catch (e) {
    const msg = (e as Error).message
    if (isMissing({ message: msg })) return null
    await subLog(sb, 'webhook_error', 'error', { type: t, id: event.id }, msg)
    return retry(msg)
  }
}
