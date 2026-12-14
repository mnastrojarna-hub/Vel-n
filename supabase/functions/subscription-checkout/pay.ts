// ===== subscription-checkout/pay.ts — vyšší tarif, úhrady, zákaznický portál =====
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { json, type Row, SUB_SELECT, subLog } from '../_shared/subscription/core.ts'
import { annualPrice } from '../_shared/subscription/stripe.ts'
import { resolveReturnOrigin, stripe, withLangParam } from '../process-payment/stripe-customer.ts'
import { orderCheckout } from './order.ts'
import type { Ctx } from './index.ts'

async function liveSub(ctx: Ctx): Promise<Row | null> {
  const { data } = await ctx.sb.from('subscriptions').select(SUB_SELECT).eq('user_id', ctx.user.id)
    .in('status', ['active', 'suspended', 'defaulted']).order('created_at', { ascending: false }).limit(1)
  return (data?.[0] as Row | undefined) ?? null
}

function userClient(req: Request) {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } })
}

export async function upgrade(ctx: Ctx): Promise<Response> {
  const plan = String(ctx.body.plan || '')
  const s = await liveSub(ctx)
  if (!s) return json({ success: false, error: 'sub_none' }, 404)
  // nabídka a podmínky (aktivní, bez dluhu, prodej, vyšší tarif) — pod JWT zákazníka (SQL rozhoduje)
  const { data: q, error } = await userClient(ctx.req).rpc('subscription_upgrade_quote', { p_plan: plan })
  if (error) return json({ success: false, error: 'internal_error' }, 500)
  if (q?.success !== true) return json({ success: false, error: String(q?.error || 'failed') }, 409)
  if (s.pay_channel !== 'card' || !s.stripe_subscription_id) {
    return await orderCheckout(ctx, String(s.id), 'upgrade', plan, String(ctx.body.pay_method || s.pay_channel), { success: true, quote: q })
  }
  const subId = String(s.stripe_subscription_id)
  const st = await stripe.subscriptions.retrieve(subId)
  const item = st?.items?.data?.[0]
  const product = typeof item?.price?.product === 'string' ? item.price.product : item?.price?.product?.id
  if (!item || !product || st.status === 'canceled') return json({ success: false, error: 'stripe_subscription_missing' }, 409)
  const monthly = Number(q.monthly_price)
  const amount = s.billing === 'annual' ? annualPrice(monthly, Number(s.annual_discount_pct || 0)) : monthly
  // 1) značka, podle které webhook pozná fakturu doplatku (invoice.subscription_details.metadata), 2) změna ceny s dorovnáním
  await stripe.subscriptions.update(subId, { metadata: { mg_next: `upgrade:${plan}` } })
  const upd = await stripe.subscriptions.update(subId, {
    items: [{ id: item.id, price_data: { currency: 'czk', product, unit_amount: Math.round(amount * 100),
      recurring: { interval: s.billing === 'annual' ? 'year' : 'month' } } }],
    proration_behavior: 'always_invoice', payment_behavior: 'pending_if_incomplete', expand: ['latest_invoice'],
  // deno-lint-ignore no-explicit-any
  } as any, { idempotencyKey: `sub-upgrade-${s.id}-${plan}-${new Date().toISOString().slice(0, 13)}` })
  const inv = (upd?.latest_invoice || {}) as Row
  await subLog(ctx.sb, 'upgrade_requested', 'ok', { subscription_id: s.id, plan, invoice: inv.id, status: inv.status })
  return json({ success: true, via: 'stripe', quote: q, invoice_status: inv.status ?? null,
    pay_url: inv.status === 'open' ? inv.hosted_invoice_url ?? null : null })
}

const PURPOSES = new Set(['renewal', 'accelerated', 'installments'])

export async function pay(ctx: Ctx): Promise<Response> {
  const s = await liveSub(ctx)
  if (!s) return json({ success: false, error: 'sub_none' }, 404)
  const method = String(ctx.body.pay_method || (s.pay_channel === 'card' ? 'card' : s.pay_channel))
  if (method === 'card') {
    // dlužná splátka / obnovení kartou: otevřená faktura Stripe na hostované stránce (zákazník může zadat jinou kartu)
    if (!s.stripe_subscription_id) return json({ success: false, error: 'no_card_subscription' }, 409)
    const list = await stripe.invoices.list({ subscription: String(s.stripe_subscription_id), status: 'open', limit: 5 })
    const inv = (list?.data || [])[0] as Row | undefined
    if (!inv) return json({ success: false, error: 'nothing_to_pay' }, 409)
    return json({ success: true, via: 'stripe', pay_url: inv.hosted_invoice_url ?? null, amount: Number(inv.amount_due || 0) / 100 })
  }
  const purpose = String(ctx.body.purpose || '')
  if (!PURPOSES.has(purpose)) return json({ success: false, error: 'invalid_input' }, 400)
  return await orderCheckout(ctx, String(s.id), purpose, null, method, { success: true })
}

export async function portal(ctx: Ctx): Promise<Response> {
  const { data: p } = await ctx.sb.from('profiles').select('stripe_customer_id').eq('id', ctx.user.id).maybeSingle()
  if (!p?.stripe_customer_id) return json({ success: false, error: 'no_stripe_customer' }, 409)
  const origin = resolveReturnOrigin(String(ctx.body.origin || ''), ctx.lang)
  const cfg = Deno.env.get('STRIPE_SUBSCRIPTION_PORTAL_CONFIG') || undefined
  const ses = await stripe.billingPortal.sessions.create({ customer: String(p.stripe_customer_id),
    return_url: withLangParam(`${origin}/moje-predplatne`, ctx.lang), ...(cfg ? { configuration: cfg } : {}) })
  return json({ success: true, url: ses.url })
}
