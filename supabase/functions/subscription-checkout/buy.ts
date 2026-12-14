// ===== subscription-checkout/buy.ts — koupě předplatného =====
import { json, type Row, rpc, subLog } from '../_shared/subscription/core.ts'
import { cleanupPending, rememberCheckout } from '../_shared/subscription/pending.ts'
import { getOrCreateStripeCustomer, resolveReturnOrigin, resolveStripeLocale, stripe, withLangParam } from '../process-payment/stripe-customer.ts'
import { orderCheckout } from './order.ts'
import type { Ctx } from './index.ts'

const SOURCES = new Set(['web', 'app', 'app_ios'])

/** Návratová adresa od klienta jen na naše domény (https) nebo do appky (schéma motogo24 / com.motogo24.*). */
export function safeReturn(u: unknown, fallback: string): string {
  if (typeof u !== 'string' || !u) return fallback
  try {
    const x = new URL(u)
    const h = x.hostname.toLowerCase()
    const ours = ['motogo24.cz', 'motogo24.com'].some((d) => h === d || h.endsWith('.' + d))
    if ((x.protocol === 'https:' && ours) || /^(motogo24|com\.motogo24\.[a-z]+):$/.test(x.protocol)) return u
  } catch { /* neplatná */ }
  return fallback
}

/** Checkout session v režimu subscription; Adaptive Pricing vypnuté (cena jen v CZK, P11b 4.5). */
export async function createSubSession(params: Row, key: string): Promise<{ id: string; url: string }> {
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

export async function buy(ctx: Ctx): Promise<Response> {
  const { sb, user, body, req, lang } = ctx
  const plan = String(body.plan || ''), billing = String(body.billing || '')
  const method = String(body.pay_method || 'card'), source = String(body.source || 'web')
  const consents = (body.consents || {}) as Row
  if (!consents.contract || !consents.terms) return json({ success: false, error: 'consents_required' }, 400)
  if (!SOURCES.has(source)) return json({ success: false, error: 'invalid_input' }, 400)
  const r = await rpc(sb, 'subscription_create_pending', { p_user: user.id, p_plan: plan, p_billing: billing, p_pay_channel: method,
    p_source: source, p_language: lang, p_consents: { contract: true, terms: true, early_start: consents.early_start === true,
      at: new Date().toISOString(), ip: req.headers.get('x-forwarded-for') || null } })
  if (r.error) return json({ success: false, error: r.missing ? 'subscription_unavailable' : 'internal_error' }, r.missing ? 503 : 500)
  const d = r.data || {}
  if (d.success !== true) return json({ success: false, error: String(d.error || 'failed') }, 409)
  const subId = String(d.subscription_id)
  if (d.replaced_subscription_id) await cleanupPending(sb, stripe, String(d.replaced_subscription_id), 'replaced')
  const base = { success: true, subscription_id: subId, number: d.number, plan_code: d.plan_code, billing, pay_method: method,
    first_amount: d.first_amount, price_period: d.price_period }
  if (method !== 'card') return await orderCheckout(ctx, subId, 'annual', null, method, base)

  const customer = await getOrCreateStripeCustomer(sb, req)
  if (!customer) return json({ success: false, error: 'stripe_customer_failed' }, 502)
  const origin = resolveReturnOrigin(String(body.origin || ''), lang)
  const ok = safeReturn(body.success_url, withLangParam(`${origin}/moje-predplatne?purchase=ok&sub=${subId}`, lang))
  const back = safeReturn(body.cancel_url, withLangParam(`${origin}/predplatne?purchase=cancel`, lang))
  const amount = Math.round(Number(d.first_amount || 0) * 100)
  const s = await createSubSession({
    mode: 'subscription', customer, client_reference_id: subId, locale: resolveStripeLocale(lang),
    payment_method_types: ['card'],
    line_items: [{ quantity: 1, price_data: { currency: 'czk', unit_amount: amount,
      recurring: { interval: billing === 'annual' ? 'year' : 'month' },
      product_data: { name: `MotoGo24 Předplatné ${String(d.plan_name || plan)}` } } }],
    subscription_data: { description: `MotoGo24 Předplatné ${String(d.number)}`, metadata: { mg_sub_id: subId, mg_number: String(d.number) } },
    metadata: { type: 'subscription', subscription_id: subId, source },
    success_url: ok, cancel_url: back,
  }, `sub-checkout-${subId}`)
  await rememberCheckout(sb, subId, s.id)
  await subLog(sb, 'checkout_created', 'ok', { subscription_id: subId, session: s.id, source })
  return json({ ...base, checkout_url: s.url, session_id: s.id })
}
