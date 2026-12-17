// ===== _shared/subscription/stripe.ts =====
// Stripe Subscription pro MotoGo24 Předplatné (P2b, P11b 4.4–4.8, 5.2). Ceny posíláme jako `price_data`
// v CZK z naší databáze (žádná ručně zakládaná cena ve Stripe; produkt vznikne s první Checkout session).
// Události webhooku mohou mít tvar starší (invoice.subscription / payment_intent) i novější API
// (invoice.parent.subscription_details / invoice.payments) — čteme oba. Dny období NIKDY ze Stripe (P11b 5.11).
import { addDays, pragueMidnightTs, round2, type Row } from './core.ts'

// deno-lint-ignore no-explicit-any
export type StripeLike = any

const idOf = (v: unknown): string | null => typeof v === 'string' ? v : (v && typeof v === 'object' && typeof (v as Row).id === 'string' ? String((v as Row).id) : null)

export type InvoiceInfo = {
  id: string; subId: string | null; piId: string | null; chargeId: string | null; reason: string
  paidCzk: number; dueCzk: number; currency: string; md: Record<string, string>; attempt: number; customer: string | null
}

export function invoiceInfo(inv: Row): InvoiceInfo {
  const parent = (inv.parent || {}) as Row
  const sd = (inv.subscription_details || parent.subscription_details || {}) as Row
  const pays = ((inv.payments as Row | undefined)?.data || []) as Row[]
  const payPi = pays.length ? idOf(((pays[0].payment || {}) as Row).payment_intent) : null
  return {
    id: String(inv.id || ''),
    subId: idOf(inv.subscription) ?? idOf(sd.subscription),
    piId: idOf(inv.payment_intent) ?? payPi,
    chargeId: idOf(inv.charge),
    reason: String(inv.billing_reason || ''),
    paidCzk: round2(Number(inv.amount_paid || 0) / 100),
    dueCzk: round2(Number(inv.amount_due || 0) / 100),
    currency: String(inv.currency || '').toLowerCase(),
    md: ((sd.metadata || {}) as Record<string, string>),
    attempt: Number(inv.attempt_count || 0),
    customer: idOf(inv.customer),
  }
}

/** PaymentIntent / Charge patří faktuře předplatného → výnos a vratky řeší jen subscription-events (P11b 4.4). */
export function belongsToInvoice(obj: Row | null | undefined): boolean {
  if (!obj) return false
  if (idOf(obj.invoice)) return true
  const det = (obj.payment_details || {}) as Row
  return typeof det.order_reference === 'string' && det.order_reference.startsWith('in_')
}

export type InvoiceKind = 'activate' | 'upgrade' | 'renewal' | 'installment' | 'duplicate' | 'ignore'

/** Faktura Stripe předplatného založeného přechodem na měsíční platbu (P13 B3/E1) pro tento náš řádek. */
export function isSwitchInvoice(row: Row, info: InvoiceInfo): boolean {
  return info.md.mg_purpose === 'switch_monthly' && (!info.md.mg_sub_id || info.md.mg_sub_id === String(row.id))
}

/** Doklad Stripe předplatného založeného akcí `rebind_card` (nová karta měsíčního předplatného). */
export function isRebindInvoice(row: Row, info: InvoiceInfo): boolean {
  return info.md.mg_purpose === 'rebind_card' && (!info.md.mg_sub_id || info.md.mg_sub_id === String(row.id))
}

/** Faktura označená jako zaplacená mimo Stripe (převod / krypto / hotově — P13 B5): kartu jsme nestrhli. */
export function isOutOfBand(inv: Row): boolean {
  if (inv.paid_out_of_band === true || ((inv.metadata || {}) as Row).mg_oob) return true
  const pays = ((inv.payments as Row | undefined)?.data || []) as Row[]
  return pays.length > 0 && pays.every((p) => ((p.payment || {}) as Row).type === 'out_of_band_payment')
}

/** Co znamená zaplacená faktura pro náš řádek předplatného. */
export function classifyInvoice(row: Row, info: InvoiceInfo): InvoiceKind {
  if (info.paidCzk <= 0 && info.dueCzk <= 0) return 'ignore'
  const linked = row.stripe_subscription_id ? String(row.stripe_subscription_id) : null
  if (isSwitchInvoice(row, info)) {
    // přechod na měsíční platbu: první zaplacená faktura = 1. splátka NOVÉHO období (i když ji Stripe vystavil
    // jako subscription_create bez zkušební doby); po přetočení období běžné splátky
    if (row.status === 'pending') return 'ignore'
    const target = Number(info.md.mg_switch_period || 0)
    if (target && Number(row.period_no || 1) >= target) return Number(row.installments_paid || 0) >= 12 ? 'renewal' : 'installment'
    return row.renewal_paid_at ? 'installment' : 'renewal'
  }
  // nová karta měsíčního předplatného (`rebind_card`): doklady nového Stripe předplatného jsou běžné splátky — i první
  // („subscription_create“, když je splátka splatná hned) a i když vazbu ještě nestihl zapsat checkout.session.completed
  if (isRebindInvoice(row, info) && row.status !== 'pending' && (info.reason === 'subscription_create' || linked !== info.subId)) {
    return !row.renewal_paid_at && Number(row.installments_paid || 0) >= 12 ? 'renewal' : 'installment'
  }
  // druhé Stripe předplatné k témuž našemu řádku (dvě záložky / dvojí Checkout) → zrušit a vrátit (P11b 4.6)
  if (row.status !== 'pending' && linked && info.subId && linked !== info.subId) return 'duplicate'
  // první faktura (i opakované doručení po aktivaci — SQL vrátí `already`; po zániku pendingu SQL založí vratku)
  if (row.status === 'pending' || info.reason === 'subscription_create') return 'activate'
  const next = String(info.md.mg_next || '')
  if (info.reason === 'subscription_update' && next.startsWith('upgrade:')) return 'upgrade'
  if (row.renewal_paid_at) return 'installment'
  if (info.reason === 'subscription_update' && next === `renewal:${Number(row.period_no || 1) + 1}`) return 'renewal'
  if (row.billing === 'annual') return 'renewal'
  return Number(row.installments_paid || 0) >= 12 ? 'renewal' : 'installment'
}

export function annualPrice(monthly: number, discPct: number): number {
  return Math.round(monthly * 12 * (1 - (Number(discPct) || 0) / 100))
}

/** Cena a interval dalšího období (tarif / platba zvolené na další období, jinak stávající). */
export function nextPeriodPrice(row: Row, plans: Record<string, number>, discPct: number): { amount: number; interval: 'month' | 'year'; plan: string } {
  const plan = String(row.next_plan_code || row.plan_code)
  const monthly = Number(row.next_price_monthly || plans[plan] || row.monthly_price || 0)
  const billing = String(row.next_billing || row.billing)
  return billing === 'annual' ? { amount: annualPrice(monthly, discPct), interval: 'year', plan } : { amount: monthly, interval: 'month', plan }
}

export async function voidOpenInvoices(stripe: StripeLike, subId: string): Promise<number> {
  let n = 0
  try {
    const list = await stripe.invoices.list({ subscription: subId, status: 'open', limit: 20 })
    for (const inv of (list?.data || []) as Row[]) {
      try { await stripe.invoices.voidInvoice(String(inv.id)); n++ } catch { /* už zaplacená / jiný stav */ }
    }
  } catch { /* ignore */ }
  return n
}

/** Naše zastavení (zesplatnění, konec, odstoupení, náhrada) — značka mg_stop, aby webhook deleted nehlásil cizí zásah. */
export async function stopStripeSub(stripe: StripeLike, subId: string, reason: string): Promise<'stopped' | 'gone' | 'error'> {
  try { await stripe.subscriptions.update(subId, { metadata: { mg_stop: reason } }) } catch (e) {
    if (/No such subscription|resource_missing|canceled subscription/i.test((e as Error).message)) return 'gone'
  }
  await voidOpenInvoices(stripe, subId)
  try { await stripe.subscriptions.cancel(subId, { invoice_now: false, prorate: false }); return 'stopped' } catch (e) {
    return /No such subscription|resource_missing|already.*cancel/i.test((e as Error).message) ? 'gone' : 'error'
  }
}

/** Vypnuté obnovení / ukončený prodej: žádné stržení dalšího období (P11b 5.4, 8.3). Značka `mg_stop` = konec
 *  je náš (webhook `customer.subscription.deleted` pak nehlásí cizí zásah). */
export async function scheduleEnd(stripe: StripeLike, subId: string, endsAt: string): Promise<void> {
  const sub = await stripe.subscriptions.retrieve(subId)
  if (!sub || sub.status === 'canceled' || sub.status === 'incomplete_expired') return
  const endTs = pragueMidnightTs(addDays(endsAt, 1))
  const periodEnd = Number(sub?.current_period_end || sub?.items?.data?.[0]?.current_period_end || sub?.trial_end || 0)
  const md = { metadata: { mg_stop: 'scheduled_end' } }
  if (periodEnd && periodEnd <= endTs) await stripe.subscriptions.update(subId, { cancel_at_period_end: true, ...md })
  else await stripe.subscriptions.update(subId, { cancel_at: endTs, proration_behavior: 'none', ...md })
}

/** Obnovení je zase možné (zapnuté obnovení, uhrazený dluh, znovu otevřený prodej — R1 nález 6). */
export async function unscheduleEnd(stripe: StripeLike, subId: string): Promise<void> {
  const sub = await stripe.subscriptions.retrieve(subId)
  if (!sub || sub.status === 'canceled' || sub.status === 'incomplete_expired') return
  const md = { metadata: { mg_stop: '' } }
  if (sub.cancel_at_period_end) await stripe.subscriptions.update(subId, { cancel_at_period_end: false, ...md })
  else if (sub.cancel_at) await stripe.subscriptions.update(subId, { cancel_at: '', ...md })
  else if (((sub.metadata || {}) as Row).mg_stop === 'scheduled_end') await stripe.subscriptions.update(subId, md)
}

export { chargeRenewal } from './renewal.ts'

/** Vratka karty po fakturách předplatného (od nejnovější). Vrací vrácenou částku. */
export async function refundInvoices(stripe: StripeLike, invoiceIds: string[], amount: number, key: string): Promise<number> {
  let left = round2(amount)
  for (const invId of invoiceIds) {
    if (left <= 0) break
    try {
      const inv = await stripe.invoices.retrieve(invId)
      const info = invoiceInfo(inv as Row)
      const pi = info.piId
      if (!pi && !info.chargeId) continue
      const part = Math.min(left, info.paidCzk)
      if (part <= 0) continue
      const params: Row = pi ? { payment_intent: pi } : { charge: info.chargeId }
      params.amount = Math.round(part * 100)
      params.metadata = { type: 'subscription_refund', ref: key }
      await stripe.refunds.create(params, { idempotencyKey: `${key}-${invId}` })
      left = round2(left - part)
    } catch { /* další faktura */ }
  }
  return round2(amount - left)
}
