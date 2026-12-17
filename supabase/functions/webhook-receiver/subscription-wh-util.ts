// ===== webhook-receiver/subscription-wh-util.ts =====
// Společné kroky zpracování událostí předplatného (subscription-events.ts, subscription-life.ts): odpovědi webhooku,
// dohledání řádku předplatného, vratka z dokladu, dvojí předplatné, úklid po zapsané platbě kartou.
import { loadSub, loadSubByStripe, type Row, type Sb } from '../_shared/subscription/core.ts'
import { annualPrice, type InvoiceInfo, nextPeriodPrice, stopStripeSub, type StripeLike } from '../_shared/subscription/stripe.ts'
import { repriceNoProration } from '../_shared/subscription/stripe-sync.ts'
import { cancelOpenSubOrders } from '../_shared/subscription/orders.ts'
import { refundCardRow } from '../_shared/subscription/refund.ts'
import { adminNoticeOnce } from '../_shared/subscription/mail.ts'

const H = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
export const ok = (body: Row) => new Response(JSON.stringify({ received: true, ...body }), { status: 200, headers: H })
export const retry = (err: string) => new Response(JSON.stringify({ error: err, retry: true }), { status: 500, headers: H })

export const invMd = (inv: Row) => (inv.metadata || {}) as Record<string, string>

export async function findRow(sb: Sb, info: InvoiceInfo, inv?: Row): Promise<Row | null> {
  if (info.subId) { const r = await loadSubByStripe(sb, info.subId); if (r) return r }
  const id = info.md.mg_sub_id || (inv ? invMd(inv).mg_sub_id : '')
  return id ? await loadSub(sb, id) : null
}

export async function clearNext(stripe: StripeLike, subId: string | null) {
  if (!subId) return
  try { await stripe.subscriptions.update(subId, { metadata: { mg_next: '' } }) } catch { /* ignore */ }
}

/** Řádek vratky kartou pro platbu, kterou nešlo použít (idempotentně podle poznámky) + vratka z daného dokladu. */
export async function refundFromInvoice(sb: Sb, stripe: StripeLike, row: Row, info: InvoiceInfo, reason: 'duplicate' | 'late_payment', note: string) {
  let ref: Row | null = null
  const cols = 'id, subscription_id, amount, method, status, reason'
  try {
    const { data } = await sb.from('subscription_refunds').select(cols).eq('subscription_id', row.id).eq('note', note).maybeSingle()
    ref = data as Row | null
    if (!ref) {
      const ins = await sb.from('subscription_refunds').insert({ subscription_id: row.id, reason, amount: info.paidCzk, method: 'card', status: 'pending', note })
        .select(cols).single()
      ref = ins.data as Row | null
    }
  } catch { /* ignore */ }
  return ref ? await refundCardRow(sb, stripe, ref, [info.id]) : 'failed'
}

export async function duplicate(sb: Sb, stripe: StripeLike, row: Row, info: InvoiceInfo) {
  await stopStripeSub(stripe, String(info.subId), 'duplicate')
  const res = await refundFromInvoice(sb, stripe, row, info, 'duplicate', 'duplicate ' + info.id)
  await adminNoticeOnce(sb, String(row.id), 'duplicate:' + info.id, 'Dvojí předplatné ve Stripe — zrušeno' + (res === 'sent' || res === 'skip' ? ' a vráceno' : ', VRATKU PROVEĎTE RUČNĚ'),
    [['Předplatné', String(row.number)], ['Stripe předplatné', String(info.subId)], ['Částka', `${info.paidCzk} Kč`]])
}

export async function plansMap(sb: Sb): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  try {
    const { data } = await sb.from('subscription_plans').select('code, monthly_price')
    for (const p of (data || []) as Row[]) out[String(p.code)] = Number(p.monthly_price || 0)
  } catch { /* ceny z řádku */ }
  return out
}

/** Po úspěšně zapsané platbě kartou: úklid objednávek téhož účelu (QR / krypto se už nezaplatí) a cena ve Stripe. */
export async function afterPaid(sb: Sb, stripe: StripeLike, row: Row, info: InvoiceInfo, kind: string) {
  const subId = String(row.id)
  const fresh = (await loadSub(sb, subId)) || row
  const disc = Number(fresh.annual_discount_pct || 0)
  if (kind === 'installment') {
    await cancelOpenSubOrders(sb, stripe, subId, ['installments'], 'splátka stržena kartou')
    // po 12. splátce: cena dalšího období (bez dorovnání) dřív, než Stripe vystaví další doklad
    if (info.subId && fresh.billing === 'monthly' && Number(fresh.installments_paid || 0) >= 12 && !fresh.renewal_paid_at) {
      await repriceNoProration(stripe, info.subId, nextPeriodPrice(fresh, await plansMap(sb), disc), `sub-nextprice-${info.subId}-${fresh.period_no}`)
    }
  } else if (kind === 'renewal') {
    await cancelOpenSubOrders(sb, stripe, subId, ['renewal'], 'další období strženo kartou')
    await clearNext(stripe, info.subId)
  } else if (kind === 'upgrade') {
    await cancelOpenSubOrders(sb, stripe, subId, ['upgrade'], 'vyšší tarif zaplacen kartou')
    if (info.subId) {
      const monthly = Number(fresh.monthly_price || 0)
      await repriceNoProration(stripe, info.subId, fresh.billing === 'annual' ? { amount: annualPrice(monthly, disc), interval: 'year' }
        : { amount: monthly, interval: 'month' }, `sub-upg-price-${info.id}`)
    }
  }
}
