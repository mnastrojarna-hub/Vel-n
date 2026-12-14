// ===== subscription-checkout/order.ts — platba převodem / kryptem přes objednávku e-shopu (P11b 4.6–4.7) =====
// subscription_create_order (SQL) založí / znovu použije objednávku s účelem; QR / krypto požadavek stejnou cestou
// jako e-shop (bank-shop.ts / crypto-shop.ts). Zaplacení potvrdí fio-sync / krypto → trigger _sub_order_paid_*.
import { json, type Row, rpc } from '../_shared/subscription/core.ts'
import { bankProductCheckout } from '../process-payment/bank-shop.ts'
import { cryptoAppShop, cryptoProductCheckout } from '../process-payment/crypto-shop.ts'
import type { Ctx } from './index.ts'

export async function orderCheckout(ctx: Ctx, subId: string, purpose: string, plan: string | null, method: string, extra: Row): Promise<Response> {
  const { sb, body, lang, user } = ctx
  if (method !== 'bank' && method !== 'crypto') return json({ success: false, error: 'invalid_input' }, 400)
  const r = await rpc(sb, 'subscription_create_order', { p_id: subId, p_purpose: purpose, p_plan: plan, p_payment_method: method })
  if (r.error) return json({ success: false, error: 'internal_error' }, 500)
  const d = r.data || {}
  if (d.success !== true) return json({ ...extra, success: false, error: String(d.error || 'failed') }, 409)
  const { data: o } = await sb.from('shop_orders').select('id, total, customer_email, customer_name, language, payment_status, status')
    .eq('id', d.order_id).maybeSingle()
  if (!o) return json({ success: false, error: 'order_not_found' }, 500)
  const origin = String(body.origin || '')
  const source = String(body.source || 'web')
  let res: Response
  if (method === 'bank') {
    res = await bankProductCheckout(sb, { orderId: String(o.id), total: Number(o.total), locale: lang, origin,
      customerEmail: String(o.customer_email || user.email || ''), customerName: String(o.customer_name || '') })
  } else if (source === 'web') {
    res = await cryptoProductCheckout(sb, { orderId: String(o.id), total: Number(o.total), locale: lang, origin,
      customerEmail: String(o.customer_email || user.email || ''), customerName: String(o.customer_name || ''), asset: body.asset, privileged: false })
  } else {
    res = await cryptoAppShop(sb, { order: o as Row, asset: body.asset, source: source === 'app_ios' ? 'app_ios' : 'app', privileged: false,
      userId: user.id, locale: lang })
  }
  const j = await res.json().catch(() => ({})) as Row
  return json({ ...extra, ...j, purpose, order_id: o.id, order_number: d.order_number, amount: d.amount, reused_order: d.reused === true }, res.status)
}
