// ===== subscription-checkout/order.ts — platba přes objednávku e-shopu: převod / krypto / jednorázově kartou =====
// subscription_create_order (SQL) založí / znovu použije objednávku s účelem; QR / krypto požadavek stejnou cestou
// jako e-shop (bank-shop.ts / crypto-shop.ts), karta = Stripe Checkout objednávky (sub-order-card.ts, P13 B5).
// Zaplacení potvrdí webhook / fio-sync / krypto → trigger _sub_order_paid_*. Volbou jedné metody se čekající
// požadavek druhé metody téže objednávky ruší (žádná dvojí platba).
import { json, rpc } from '../_shared/subscription/core.ts';
import { bankProductCheckout, cancelPendingBankOrder } from '../process-payment/bank-shop.ts';
import { cancelPendingCryptoOrder, cryptoAppShop, cryptoProductCheckout } from '../process-payment/crypto-shop.ts';
import { subOrderCardCheckout } from '../process-payment/sub-order-card.ts';
import { settleStoredSession } from '../process-payment/checkout-guard.ts';
import { getOrCreateStripeCustomer, stripe } from '../process-payment/stripe-customer.ts';
import { subOrderOutcome } from '../_shared/subscription/orders.ts';
import { bankAllowed, loadPayCaps, paySource } from '../_shared/pay-hold.ts';
const METHODS = new Set([
  'bank',
  'crypto',
  'card'
]);
export async function orderCheckout(ctx, subId, purpose, plan, method, extra) {
  const { sb, body, lang, user } = ctx;
  if (!METHODS.has(method)) return json({
    success: false,
    error: 'invalid_input'
  }, 400);
  const source = paySource(body.source);
  // Sjednocení plateb (SQL 20261219a): převod z appky jen když ho server pro kanál ohlásí (bez SQL = appka bez převodu)
  if (method === 'bank' && source !== 'web' && !bankAllowed(await loadPayCaps(sb, source), source, purpose === 'annual' ? 'subscription_annual' : 'subscription_payment')) {
    return json({
      ...extra,
      success: false,
      error: 'bank_not_allowed'
    }, 409);
  }
  let r = await rpc(sb, 'subscription_create_order', {
    p_id: subId,
    p_purpose: purpose,
    p_plan: plan,
    p_payment_method: method
  });
  // SQL před P13 znalo jen bank / crypto → objednávku založit jako převod a způsob přepsat na kartu při platbě
  if (method === 'card' && !r.error && r.data?.success === false && r.data.error === 'invalid_input') {
    r = await rpc(sb, 'subscription_create_order', {
      p_id: subId,
      p_purpose: purpose,
      p_plan: plan,
      p_payment_method: 'bank'
    });
  }
  if (r.error) return json({
    success: false,
    error: 'internal_error'
  }, 500);
  const d = r.data || {};
  // odmítnutí SQL jde ke klientovi beze změny (kód v `error`; důvod neobnovení `sub_not_revived` v `reason`)
  if (d.success !== true) return json({
    ...extra,
    success: false,
    error: String(d.error || 'failed'),
    ...d.code != null ? {
      reason: String(d.code)
    } : {}
  }, 409);
  const { data: o } = await sb.from('shop_orders').select('*').eq('id', d.order_id).maybeSingle();
  if (!o) return json({
    success: false,
    error: 'order_not_found'
  }, 500);
  const origin = String(body.origin || '');
  const tail = {
    purpose,
    pay_method: method,
    order_id: o.id,
    order_number: d.order_number,
    amount: d.amount,
    reused_order: d.reused === true
  };
  let res;
  if (method === 'card') {
    res = await subOrderCardCheckout(sb, {
      order: o,
      locale: lang,
      origin,
      successUrl: body.success_url,
      cancelUrl: body.cancel_url,
      source,
      customer: await getOrCreateStripeCustomer(sb, ctx.req)
    });
  } else {
    // otevřená kartová session téže objednávky pryč (čerstvě dokončená = platba už běží)
    const prev = await settleStoredSession(stripe, o.stripe_session_id);
    if (prev.action === 'refuse') return json({
      ...extra,
      ...tail,
      success: false,
      error: 'payment_in_progress'
    }, 409);
    if (method === 'bank') {
      await cancelPendingCryptoOrder(sb, String(o.id));
      res = await bankProductCheckout(sb, {
        orderId: String(o.id),
        total: Number(o.total),
        locale: lang,
        origin,
        customerEmail: String(o.customer_email || user.email || ''),
        customerName: String(o.customer_name || ''),
        source
      });
    } else {
      await cancelPendingBankOrder(sb, String(o.id));
      res = source === 'web' ? await cryptoProductCheckout(sb, {
        orderId: String(o.id),
        total: Number(o.total),
        locale: lang,
        origin,
        customerEmail: String(o.customer_email || user.email || ''),
        customerName: String(o.customer_name || ''),
        asset: body.asset,
        privileged: false
      }) : await cryptoAppShop(sb, {
        order: o,
        asset: body.asset,
        source: source === 'app_ios' ? 'app_ios' : 'app',
        privileged: false,
        userId: user.id,
        locale: lang
      });
    }
  }
  const j = await res.json().catch(()=>({}));
  return json({
    ...extra,
    ...j,
    ...tail,
    via: 'order'
  }, res.status);
}
/** `order_status {order_id}` — stav objednávky předplatného po návratu z platby (klient ho nikdy neodvozuje z adresy).
 *  `state`: pending | applied | revived | not_revived | unknown | cancelled. `not_revived` = platbu nešlo použít a vrací
 *  se: 409 s kódem SQL v `error` / `code` (`sub_not_revived`, `duplicate`, `no_debt`, `nothing_to_pay`, `amount_too_low`,
 *  `renewal_already_paid`, `upgrade_amount_mismatch`…) a u `sub_not_revived` s důvodem v `reason` (`blocked`, `withdrawn`,
 *  `cancelled_by_staff`, `other_subscription`, `plan_gone`, `auto_renew_off`, `sales_closed`). */ export async function orderStatus(ctx) {
  const id = String(ctx.body.order_id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({
    success: false,
    error: 'invalid_input'
  }, 400);
  const { data: o } = await ctx.sb.from('shop_orders').select('id, order_number, customer_id, subscription_id, subscription_purpose, payment_status, status, total').eq('id', id).maybeSingle();
  if (!o || o.customer_id !== ctx.user.id || !o.subscription_id) return json({
    success: false,
    error: 'not_found'
  }, 404);
  const base = {
    order_id: o.id,
    order_number: o.order_number,
    purpose: o.subscription_purpose,
    amount: Number(o.total),
    payment_status: o.payment_status
  };
  if (o.payment_status !== 'paid') return json({
    success: true,
    ...base,
    state: o.status === 'cancelled' ? 'cancelled' : 'pending'
  });
  const out = await subOrderOutcome(ctx.sb, id);
  const state = out?.state || 'unknown';
  if (state === 'not_revived') {
    const error = out?.error || 'sub_not_revived';
    return json({
      success: false,
      error,
      code: error,
      reason: out?.code ?? null,
      ...base,
      state,
      refund: true
    }, 409);
  }
  return json({
    success: true,
    ...base,
    state,
    revived: state === 'revived'
  });
}
