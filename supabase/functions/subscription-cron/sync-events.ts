// ===== subscription-cron/sync-events.ts — novinky P13: obnovení pozdní platbou, opětovné odeslání, přechod na
// měsíční platbu, srovnání Stripe po platbě mimo Stripe (B5), krypto vratky (R2 nález 1) =====
import { addDays, annualOf, fmtCzk, fmtDate, type Row } from '../_shared/subscription/core.ts'
import { adminNotice } from '../_shared/subscription/mail.ts'
import { nextPeriodPrice, stopStripeSub, unscheduleEnd } from '../_shared/subscription/stripe.ts'
import { deferCharges, plusYear, repriceNoProration, settleOutOfBand } from '../_shared/subscription/stripe-sync.ts'
import { openCryptoRefund } from '../process-refund/crypto-refund.ts'
import { type H, lineOf, type Res, stripeSubs } from './ctx.ts'

export async function plans(h: H): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  try {
    const { data } = await h.sb.from('subscription_plans').select('code, monthly_price, name')
    for (const p of (data || []) as Row[]) out[String(p.code)] = Number(p.monthly_price || 0)
  } catch { /* ignore */ }
  return out
}

/** Krypto vratka předplatného: existující cesta krypto vratek (crypto_refund_open + e-mail s odkazem `/vratka-krypto?t=`)
 *  nad objednávkou zaplacenou kryptem; id se zapíše do subscription_refunds.crypto_refund_id. null = nešlo založit. */
export async function cryptoRefundFor(h: H, ref: Row): Promise<{ id: string } | null> {
  if (ref.crypto_refund_id) return { id: String(ref.crypto_refund_id) }
  const orders: string[] = []
  for (const o of [ref.order_id, h.sub.order_id]) if (o && !orders.includes(String(o))) orders.push(String(o))
  try {
    const { data } = await h.sb.from('shop_orders').select('id, payment_method, confirmed_at').eq('subscription_id', h.sub.id).eq('payment_status', 'paid')
      .order('confirmed_at', { ascending: false }).limit(10)
    for (const o of (data || []) as Row[]) if (/crypto/i.test(String(o.payment_method || '')) && !orders.includes(String(o.id))) orders.push(String(o.id))
  } catch { /* jen známé objednávky */ }
  for (const orderId of orders) {
    const r = await openCryptoRefund(h.sb, { orderId, amountCzk: Number(ref.amount || 0), email: String(h.profile?.email || '') || null,
      customerId: String(h.sub.user_id || '') || null, targetLabel: `Předplatné ${String(h.sub.number || '')}` })
    if (!r) continue
    try { await h.sb.from('subscription_refunds').update({ crypto_refund_id: r.id }).eq('id', ref.id) } catch { /* vazbu doplní obsluha */ }
    if (!r.mailed && !r.reused) {
      await adminNotice('Krypto vratka předplatného: e-mail s odkazem na zadání adresy se nepodařilo odeslat', [['Předplatné', String(h.sub.number)],
        ['Co dál', 'Finance → Krypto → Vratky: pošlete zákazníkovi odkaz znovu']])
    }
    return { id: r.id }
  }
  return null
}

/** Platba přišla JINAK než dokladem Stripe (převod, krypto, jednorázová karta, ručně) a běží kartové Stripe předplatné
 *  → srovnat Stripe, aby kartu nestrhl za totéž (P13 B5). `p` = řádek zapsané platby. */
export async function syncAfterPayment(h: H, kind: 'debt' | 'installment' | 'renewal' | 'upgrade', p: Row | null): Promise<Res> {
  if (!h.stripe || !p || p.stripe_invoice_id) return 'ok'
  const { main, pending } = await stripeSubs(h)
  const ref = `${String(p.kind || kind)}:${String(p.id || '')}`
  if (kind === 'renewal') {
    // další období zaplacené jednorázově → karta zadaná pro měsíční platbu nového období už nesmí strhnout nic
    for (const s of pending) await stopStripeSub(h.stripe, String(s.id), 'renewal_paid_otherwise')
  }
  if (!main) return 'ok'
  const sid = String(main.id)
  const disc = Number(h.cfg.annual_discount_pct || 0)
  if (kind === 'debt' || kind === 'installment') {
    const r = await settleOutOfBand(h.stripe, sid, kind === 'debt' ? null : Number(p.amount || 0), ref)
    return r.error ? { error: 'stripe_oob: ' + r.error } : 'ok'
  }
  if (kind === 'renewal') {
    const r = await settleOutOfBand(h.stripe, sid, null, ref)
    if (r.error) return { error: 'stripe_oob: ' + r.error }
    // další stržení kartou až za období, které je právě zaplacené (před přetočením: konec + 1 rok; po něm: konec období)
    const next = h.sub.renewal_paid_at ? plusYear(addDays(String(h.sub.ends_at), 1)) : addDays(String(h.sub.ends_at), 1)
    const d = await deferCharges(h.stripe, sid, next, nextPeriodPrice(h.sub, await plans(h), disc), `sub-defer-${sid}-${String(p.id || next)}`)
    return d === 'error' ? { error: 'stripe_defer' } : 'ok'
  }
  const monthly = Number(h.sub.monthly_price || 0)
  const r = await repriceNoProration(h.stripe, sid, h.sub.billing === 'annual' ? { amount: annualOf(monthly, Number(h.sub.annual_discount_pct ?? disc)), interval: 'year' }
    : { amount: monthly, interval: 'month' }, `sub-reprice-${sid}-${String(p.id || '')}`)
  return r === 'error' ? { error: 'stripe_reprice' } : 'ok'
}

export async function revived(h: H, e: Row): Promise<Res> {
  const d = (e.data || {}) as Row
  const note = d.new_period === true ? '_revived_new' : d.new_period === false ? '_revived_same' : ''
  const res = await h.mail('subscription_revived', { amount: fmtCzk(d.amount ?? 0, h.lang), revived_note: note ? lineOf(h, note) : '' })
  if (res !== 'ok') return res
  await adminNotice('Předplatné obnoveno pozdní platbou', [['Předplatné', String(h.sub.number)], ['Částka', fmtCzk(d.amount ?? 0)],
    ['Období', `${fmtDate(h.sub.starts_at)} – ${fmtDate(h.sub.ends_at)}`],
    ...(d.difference ? [['Rozdíl proti ceně', `${fmtCzk(d.difference)} — viz pohledávky / vratky předplatného`] as [string, string]] : [])])
  return 'ok'
}

/** Výzva k zadání karty pro měsíční platbu dalšího období (obsluha nastavila měsíční platbu — P13 C3). */
export async function switchRequest(h: H): Promise<Res> {
  if (h.sub.next_pay_channel === 'card') return 'ok'                         // karta už je zadaná
  const price = nextPeriodPrice({ ...h.sub, next_billing: 'monthly' }, await plans(h), Number(h.cfg.annual_discount_pct || 0))
  return await h.mail('subscription_switch_monthly', { next_start: fmtDate(addDays(String(h.sub.ends_at), 1), h.lang), next_price: fmtCzk(price.amount, h.lang) })
}

/** Zákazník / obsluha změnili tarif nebo platbu dalšího období: karta zadaná pro měsíční platbu se srovná. */
export async function nextPlanSet(h: H): Promise<Res> {
  if (!h.stripe) return 'ok'
  const { main, pending } = await stripeSubs(h)
  if (!pending.length) return 'ok'
  const monthlyNext = String(h.sub.next_billing || h.sub.billing) === 'monthly' && h.sub.next_pay_channel === 'card'
  if (!monthlyNext) {
    for (const s of pending) { if (await stopStripeSub(h.stripe, String(s.id), 'next_plan_changed') === 'error') return { error: 'stripe_stop' } }
    // roční platba dalšího období zase platí → dosavadní Stripe předplatné nesmí skončit (bylo naplánováno při zadání karty)
    if (main && h.sub.auto_renew !== false && h.sub.pay_channel === 'card') {
      try { await unscheduleEnd(h.stripe, String(main.id)) } catch { /* zkusí stržení obnovení */ }
    }
    return 'ok'
  }
  const price = nextPeriodPrice({ ...h.sub, next_billing: 'monthly' }, await plans(h), Number(h.cfg.annual_discount_pct || 0))
  for (const s of pending) {
    if (await repriceNoProration(h.stripe, String(s.id), { amount: price.amount, interval: 'month' }, `sub-nextplan-${s.id}-${price.amount}`) === 'error') return { error: 'stripe_reprice' }
  }
  return 'ok'
}
