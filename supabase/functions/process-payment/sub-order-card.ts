// ===== process-payment/sub-order-card.ts =====
// Objednávka PŘEDPLATNÉHO (shop_orders.subscription_id) zaplacená jednorázově kartou — Stripe Checkout (P13 B5,
// R2 nálezy 2, 3, 5): zesplatnění, dlužné splátky, další rok, vyšší tarif u nekaretního předplatného. Stejná metadata
// jako e-shop (`type:'shop'`, `order_id`) → webhook potvrdí objednávku dosavadní cestou (confirm_shop_payment →
// trigger předplatného). Návrat na stránku předplatného (ne do košíku), bez proformy e-shopu; čekající QR / krypto
// požadavek téže objednávky se ruší (žádná dvojí platba), předchozí otevřená session se zneplatní.
import { safeReturn } from '../_shared/subscription/core.ts'
import { resolveReturnOrigin, resolveStripeLocale, stripe, withLangParam } from './stripe-customer.ts'
import { settleStoredSession, type StripeCheckoutLike } from './checkout-guard.ts'
import { cancelPendingBankOrder } from './bank-shop.ts'
import { cancelPendingCryptoOrder } from './crypto-shop.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json' }
const out = (body: Row, status = 200) => new Response(JSON.stringify(body), { status, headers: H })

/** Checkout session; Adaptive Pricing vypnuté (cena jen v CZK, P11b 4.5) — starší účet parametr nezná → bez něj. */
export async function createCheckoutSession(params: Row, key: string): Promise<{ id: string; url: string }> {
  try {
    // deno-lint-ignore no-explicit-any
    const s = await stripe.checkout.sessions.create({ ...params, adaptive_pricing: { enabled: false } } as any, { idempotencyKey: key })
    return { id: s.id, url: String(s.url) }
  } catch (e) {
    if (!/adaptive_pricing/i.test((e as Error).message)) throw e
    // deno-lint-ignore no-explicit-any
    const s = await stripe.checkout.sessions.create(params as any, { idempotencyKey: key + '-np' })
    return { id: s.id, url: String(s.url) }
  }
}

export const isSubOrder = (order: Row | null | undefined): boolean => !!order && !!order.subscription_id

export async function subOrderCardCheckout(sb: Sb, a: {
  order: Row; locale: unknown; origin: unknown; successUrl?: unknown; cancelUrl?: unknown; source?: string
  customer?: string | null
}): Promise<Response> {
  const o = a.order
  const orderId = String(o.id)
  if (o.payment_status === 'paid') return out({ success: false, error: 'already_paid', code: 'already_paid', order_id: orderId }, 409)
  if (o.payment_status !== 'pending' || o.status === 'cancelled') return out({ success: false, error: 'wrong_status', code: 'wrong_status' }, 409)
  const total = Math.round(Number(o.total || 0) * 100)
  if (total < 1500) return out({ success: false, error: 'below_minimum', code: 'below_minimum' }, 400)
  // předchozí otevřená session pryč; čerstvě dokončená = platba už běží (neplatit znovu)
  const prev = await settleStoredSession(stripe as unknown as StripeCheckoutLike, o.stripe_session_id as string | null)
  if (prev.action === 'refuse') return out({ success: false, error: 'payment_in_progress', code: 'payment_in_progress', order_id: orderId, session_id: prev.sessionId }, 409)
  await cancelPendingBankOrder(sb, orderId)
  await cancelPendingCryptoOrder(sb, orderId)
  let name = 'MotoGo24 Předplatné'
  try {
    const { data } = await sb.from('shop_order_items').select('product_name').eq('order_id', orderId).limit(1)
    if (data?.[0]?.product_name) name = String(data[0].product_name)
  } catch { /* výchozí název */ }
  let customer = a.customer ?? null
  if (!customer && o.customer_id) {
    try {
      const { data } = await sb.from('profiles').select('stripe_customer_id').eq('id', o.customer_id).maybeSingle()
      customer = data?.stripe_customer_id ? String(data.stripe_customer_id) : null
    } catch { /* bez zákazníka Stripe */ }
  }
  const lang = String(a.locale || o.language || 'cs')
  const origin = resolveReturnOrigin(String(a.origin || ''), lang)
  const md: Record<string, string> = { order_id: orderId, type: 'shop', source: String(a.source || 'web'), kind: 'subscription',
    subscription_id: String(o.subscription_id), purpose: String(o.subscription_purpose || '') }
  const params: Row = {
    mode: 'payment', payment_method_types: ['card'], client_reference_id: orderId, locale: resolveStripeLocale(lang),
    line_items: [{ quantity: 1, price_data: { currency: 'czk', unit_amount: total, product_data: { name } } }],
    metadata: md, payment_intent_data: { metadata: md },
    success_url: safeReturn(a.successUrl, withLangParam(`${origin}/moje-predplatne?paid=ok&order_id=${orderId}`, lang)),
    cancel_url: safeReturn(a.cancelUrl, withLangParam(`${origin}/moje-predplatne?paid=cancel&order_id=${orderId}`, lang)),
  }
  if (customer) params.customer = customer
  else if (o.customer_email) params.customer_email = String(o.customer_email)
  const s = await createCheckoutSession(params, `sub-order-${orderId}-${crypto.randomUUID()}`)
  try { await sb.from('shop_orders').update({ stripe_session_id: s.id, payment_method: 'card' }).eq('id', orderId).eq('payment_status', 'pending') } catch { /* ignore */ }
  return out({ success: true, via: 'order', url: s.url, checkout_url: s.url, session_id: s.id, order_id: orderId, amount: total / 100 })
}

const LIVE = new Set(['pending', 'active', 'suspended', 'defaulted'])

/** F3: objednávka k předplatnému, které už neběží — zaplatit ji smí jen tehdy, když SQL platbou předplatné obnoví
 *  (`subscription_create_order` rozhoduje stejně jako při založení). null = lze platit; jinak odmítnutí pro klienta. */
export async function subOrderRefusal(sb: Sb, o: Row, method: string): Promise<Response | null> {
  try {
    const purpose = String(o.subscription_purpose || '')
    if (!purpose || purpose === 'purchase') return null
    const { data: s, error } = await sb.from('subscriptions').select('status').eq('id', o.subscription_id).maybeSingle()
    if (error || !s || LIVE.has(String(s.status))) return null
    const plan = (o.subscription_meta as Row | null)?.plan ?? (o.subscription_meta as Row | null)?.plan_code ?? null
    const { data: r, error: e2 } = await sb.rpc('subscription_create_order', { p_id: o.subscription_id, p_purpose: purpose, p_plan: plan, p_payment_method: method === 'crypto' ? 'crypto' : 'bank' })
    if (e2 || !r) return null                         // nelze ověřit → rozhodne SQL při připsání platby (vratka + sub_not_revived)
    if (r.success === false) {
      const code = String(r.error || 'sub_not_revived')
      return out({ success: false, error: code, code, reason: r.code ?? null, order_id: String(o.id) }, 409)
    }
    if (r.order_id && String(r.order_id) !== String(o.id)) {
      return out({ success: false, error: 'order_changed', code: 'order_changed', order_id: String(r.order_id), order_number: r.order_number ?? null, amount: r.amount ?? null }, 409)
    }
  } catch { /* nelze ověřit */ }
  return null
}

/** Web / appka přes process-payment `type:'shop'` s objednávkou předplatného (R2-5, F3, F6): odmítnutí `sub_not_revived`,
 *  karta = Checkout s návratem na stránku předplatného a bez proformy e-shopu. null = převod / krypto → dosavadní cesta. */
export async function subOrderGate(sb: Sb, order: Row, body: Row, web: Row): Promise<Response | null> {
  const method = web.pay_method === 'bank' || web.pay_method === 'crypto' ? String(web.pay_method) : 'card'
  const no = await subOrderRefusal(sb, order, method)
  if (no) return no
  if (method !== 'card') return null
  return await subOrderCardCheckout(sb, { order, locale: body.locale ?? web.locale, origin: body.origin ?? web.origin,
    successUrl: web.success_url, cancelUrl: web.cancel_url, source: String(web.source || body.source || 'web') })
}

/** R2-8b: zákazník platí objednávku kartou → čekající QR i krypto požadavek téže objednávky pryč. */
export async function cancelPendingOrderRequests(sb: Sb, orderId: string): Promise<void> {
  await cancelPendingBankOrder(sb, orderId)
  await cancelPendingCryptoOrder(sb, orderId)
}

/** P13 C2: `confirm_payment` vrátil `sub_not_revived` (zrušenou výpůjčku z předplatného nešlo oživit) → klient to musí vědět. */
export function subNotRevived(cp: unknown, bookingId: string): Response {
  const d = (cp || {}) as Row
  return out({ success: false, error: 'sub_not_revived', code: 'sub_not_revived', reason: d.code ?? null, booking_id: bookingId,
    refund_dispatched: d.refund_dispatched === true, new_status: d.new_status ?? 'cancelled' }, 409)
}
