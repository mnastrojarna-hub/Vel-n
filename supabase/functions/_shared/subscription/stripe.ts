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

/** Co znamená zaplacená faktura pro náš řádek předplatného. */
export function classifyInvoice(row: Row, info: InvoiceInfo): InvoiceKind {
  if (info.paidCzk <= 0 && info.dueCzk <= 0) return 'ignore'
  const linked = row.stripe_subscription_id ? String(row.stripe_subscription_id) : null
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

/** Vypnuté obnovení / ukončený prodej: žádné stržení dalšího období (P11b 5.4, 8.3). */
export async function scheduleEnd(stripe: StripeLike, subId: string, endsAt: string): Promise<void> {
  const sub = await stripe.subscriptions.retrieve(subId)
  const endTs = pragueMidnightTs(addDays(endsAt, 1))
  const periodEnd = Number(sub?.current_period_end || sub?.items?.data?.[0]?.current_period_end || 0)
  if (periodEnd && periodEnd <= endTs) await stripe.subscriptions.update(subId, { cancel_at_period_end: true })
  else await stripe.subscriptions.update(subId, { cancel_at: endTs, proration_behavior: 'none' })
}

export async function unscheduleEnd(stripe: StripeLike, subId: string): Promise<void> {
  const sub = await stripe.subscriptions.retrieve(subId)
  if (sub?.cancel_at_period_end) await stripe.subscriptions.update(subId, { cancel_at_period_end: false })
  else if (sub?.cancel_at) await stripe.subscriptions.update(subId, { cancel_at: '' })
}

/** Stržení prvního platby dalšího období 3 dny předem (P11b 5.2): otevřená faktura → zaplatit; jinak cena dalšího
 *  období bez dorovnání + nový začátek fakturačního cyklu „teď“ (Stripe hned vystaví a strhne fakturu). */
export async function chargeRenewal(stripe: StripeLike, subId: string, nextPeriod: number,
  price: { amount: number; interval: 'month' | 'year' }): Promise<'paying' | 'charged' | 'error'> {
  try {
    const open = await stripe.invoices.list({ subscription: subId, status: 'open', limit: 5 })
    const inv = (open?.data || [])[0] as Row | undefined
    if (inv) { try { await stripe.invoices.pay(String(inv.id)) } catch { /* výsledek přijde webhookem */ } return 'paying' }
    const sub = await stripe.subscriptions.retrieve(subId)
    const item = sub?.items?.data?.[0]
    const product = idOf(item?.price?.product)
    const cur = Number(item?.price?.unit_amount || 0), curInt = String(item?.price?.recurring?.interval || '')
    const params: Row = { metadata: { mg_next: `renewal:${nextPeriod}` }, billing_cycle_anchor: 'now', proration_behavior: 'none' }
    if (item && product && (cur !== Math.round(price.amount * 100) || curInt !== price.interval)) {
      params.items = [{ id: item.id, price_data: { currency: 'czk', product, unit_amount: Math.round(price.amount * 100), recurring: { interval: price.interval } } }]
    }
    if (sub?.cancel_at_period_end) params.cancel_at_period_end = false
    await stripe.subscriptions.update(subId, params, { idempotencyKey: `sub-renew-${subId}-${nextPeriod}-${new Date().toISOString().slice(0, 10)}` })
    return 'charged'
  } catch { return 'error' }
}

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
