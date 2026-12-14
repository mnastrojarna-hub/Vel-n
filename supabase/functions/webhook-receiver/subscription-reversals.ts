// ===== webhook-receiver/subscription-reversals.ts =====
// Vratka / reklamace (chargeback) platby PŘEDPLATNÉHO ve Stripe mimo náš systém (R1 nález 18): `charge.refunded`,
// `charge.dispute.created`. Peníze odešly zpět, předplatné by jinak běželo dál zadarmo → SQL (`subscription_payment_reversed`,
// P13 F) platbu označí a předplatné pozastaví; obsluha dostane upozornění (jednou). Naše vlastní vratky (odstoupení,
// pozdní platba, dvojí předplatné — metadata `type=subscription_refund`) se ignorují. Vrací null, když platba
// předplatnému nepatří → dosavadní zpracování webhooku beze změny.
import { loadSub, loadSubByStripe, rpc, type Row, type Sb, subLog } from '../_shared/subscription/core.ts'
import { invoiceInfo, type StripeLike } from '../_shared/subscription/stripe.ts'
import { adminNoticeOnce } from '../_shared/subscription/mail.ts'

export const REVERSAL_TYPES = new Set(['charge.refunded', 'charge.dispute.created'])
const H = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
const ok = (body: Row) => new Response(JSON.stringify({ received: true, ...body }), { status: 200, headers: H })
const idOf = (v: unknown): string | null => typeof v === 'string' ? v : (v && typeof v === 'object' && typeof (v as Row).id === 'string' ? String((v as Row).id) : null)
const OURS = (r: Row) => { const m = (r.metadata || {}) as Row; return m.type === 'subscription_refund' || !!m.mg_source }

async function paymentRow(sb: Sb, pi: string | null, invoice: string | null): Promise<Row | null> {
  for (const [col, val] of [['stripe_payment_intent_id', pi], ['stripe_invoice_id', invoice]] as Array<[string, string | null]>) {
    if (!val) continue
    try {
      const { data } = await sb.from('subscription_payments').select('id, subscription_id, stripe_invoice_id, amount, kind').eq(col, val).limit(1)
      if (data?.length) return data[0] as Row
    } catch { /* další klíč */ }
  }
  return null
}

export async function handleReversal(sb: Sb, stripe: StripeLike, type: string, o: Row, isInvoicePayment: (o: Row) => boolean): Promise<Response | null> {
  const dispute = type === 'charge.dispute.created'
  let charge: Row = o
  if (dispute) {
    const cid = idOf(o.charge)
    charge = { id: cid, payment_intent: o.payment_intent }
    if (cid) { try { charge = await stripe.charges.retrieve(cid) as Row } catch { /* jen podle PaymentIntentu */ } }
  }
  const pi = idOf(charge.payment_intent) ?? idOf(o.payment_intent)
  let invoiceId = idOf(charge.invoice)
  const pay = await paymentRow(sb, pi, invoiceId)
  if (!pay && !isInvoicePayment(charge)) return null                       // není to platba předplatného
  if (!dispute) {
    // vlastní vratka (odstoupení, pozdní platba, dvojí předplatné) → stav už vede subscription_refunds
    let refunds = (((charge.refunds || {}) as Row).data || []) as Row[]
    if (!refunds.length && charge.id) { try { refunds = ((await stripe.refunds.list({ charge: String(charge.id), limit: 20 }))?.data || []) as Row[] } catch { /* neznámé */ } }
    if (refunds.length && refunds.every(OURS)) return ok({ ignored: 'own_refund' })
  }
  let row: Row | null = pay ? await loadSub(sb, String(pay.subscription_id)) : null
  if (!row && invoiceId) {
    try {
      const info = invoiceInfo(await stripe.invoices.retrieve(invoiceId) as Row)
      row = (info.subId ? await loadSubByStripe(sb, info.subId) : null) || (info.md.mg_sub_id ? await loadSub(sb, info.md.mg_sub_id) : null)
    } catch { /* neznámé */ }
  }
  invoiceId = invoiceId || (pay?.stripe_invoice_id ? String(pay.stripe_invoice_id) : null)
  const ref = String(o.id || charge.id || '')
  const amount = Math.round(Number(dispute ? o.amount : (charge.amount_refunded ?? 0))) / 100
  if (!row) {
    await subLog(sb, 'reversal_unknown_sub', 'warning', { type, ref, pi, invoice: invoiceId })
    await adminNoticeOnce(sb, null, 'reversal:' + ref, dispute ? 'Reklamace platby předplatného ve Stripe — předplatné nenalezeno' : 'Vratka platby předplatného ve Stripe — předplatné nenalezeno',
      [['Stripe', ref], ['Částka', `${amount} Kč`]])
    return ok({ subscription: 'reversal_unknown' })
  }
  const r = await rpc(sb, 'subscription_payment_reversed', { p_id: row.id, p_stripe_invoice_id: invoiceId, p_kind: dispute ? 'dispute' : 'refund',
    p_amount: amount, p_ref: ref })
  if (r.error && !r.missing) {
    await subLog(sb, 'reversal_sql_error', 'error', { type, ref, sub: row.id }, r.error)
    return new Response(JSON.stringify({ error: r.error, retry: true }), { status: 500, headers: H })
  }
  await subLog(sb, dispute ? 'payment_disputed' : 'payment_refunded_external', 'warning', { sub: row.id, ref, amount, invoice: invoiceId, sql: r.missing ? 'missing' : r.data })
  await adminNoticeOnce(sb, String(row.id), 'reversal:' + ref,
    dispute ? 'Zákazník reklamoval platbu předplatného u banky (chargeback)' : 'Platba předplatného byla vrácena ve Stripe mimo MotoGo24',
    [['Předplatné', String(row.number)], ['Částka', `${amount} Kč`], ['Stripe', ref],
      ['Stav', r.missing ? 'Předplatné běží dál — pozastavte / ukončete ho ručně ve Velínu' : `Systém: ${JSON.stringify(r.data || {}).slice(0, 160)}`],
      ['Co dál', dispute ? 'Odpovězte na reklamaci ve Stripe (lhůta) a rozhodněte o předplatném' : 'Zkontrolujte, proč byla platba vrácena, a rozhodněte o předplatném']])
  return ok({ subscription: dispute ? 'disputed' : 'refunded_external' })
}
