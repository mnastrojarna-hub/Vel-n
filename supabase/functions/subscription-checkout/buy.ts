// ===== subscription-checkout/buy.ts — koupě předplatného =====
import { json, rpc, safeReturn, subLog } from '../_shared/subscription/core.ts';
import { createCheckoutSession } from '../process-payment/sub-order-card.ts';
import { cleanupPending, rememberCheckout } from '../_shared/subscription/pending.ts';
import { getOrCreateStripeCustomer, resolveReturnOrigin, resolveStripeLocale, stripe, withLangParam } from '../process-payment/stripe-customer.ts';
import { checkoutDiscount, DISCOUNT_UNSUPPORTED, parseCodes, TRIAL_NOTE } from '../_shared/subscription/discount.ts';
import { onceCoupon } from '../_shared/subscription/discount-sync.ts';
import { orderCheckout } from './order.ts';
const SOURCES = new Set([
  'web',
  'app',
  'app_ios'
]);
export { safeReturn };
export const createSubSession = createCheckoutSession;
export async function buy(ctx) {
  const { sb, user, body, req, lang } = ctx;
  const plan = String(body.plan || ''), billing = String(body.billing || '');
  const method = String(body.pay_method || 'card'), source = String(body.source || 'web');
  const consents = body.consents || {};
  // klíče souhlasů (R2 12b): contract, terms, early_start, monthly_card; starší klienti posílali vop / recurring
  const terms = consents.terms === true || consents.vop === true;
  const monthlyCard = consents.monthly_card === true || consents.recurring === true;
  if (consents.contract !== true || !terms) return json({
    success: false,
    error: 'consents_required'
  }, 400);
  if (!SOURCES.has(source)) return json({
    success: false,
    error: 'invalid_input'
  }, 400);
  // slevové kódy / dárkové poukazy (2026-12-17): parametr p_codes jde do SQL JEN když klient kód poslal — bez kódu je
  // volání stejné jako dřív. SQL slev ještě nenasazené (funkce parametr nezná) → jasné odmítnutí, kód se nikdy nezahodí.
  const codes = parseCodes(body.codes, body.discount_codes, body.promo_code, body.voucher_code);
  const r = await rpc(sb, 'subscription_create_pending', {
    p_user: user.id,
    p_plan: plan,
    p_billing: billing,
    p_pay_channel: method,
    p_source: source,
    p_language: lang,
    p_consents: {
      contract: true,
      terms: true,
      early_start: consents.early_start === true,
      monthly_card: monthlyCard,
      at: new Date().toISOString(),
      ip: req.headers.get('x-forwarded-for') || null
    },
    ...codes.length ? {
      p_codes: codes
    } : {}
  });
  if (r.error && codes.length && r.missing) return json({
    success: false,
    error: DISCOUNT_UNSUPPORTED,
    codes
  }, 409);
  if (r.error) return json({
    success: false,
    error: r.missing ? 'subscription_unavailable' : 'internal_error'
  }, r.missing ? 503 : 500);
  const d = r.data || {};
  if (d.success !== true) {
    // neplatný kód: důvod v `error`, který kód v `bad_code`, všechny neplatné v `invalid` (koupě nevznikla)
    return json({
      success: false,
      error: String(d.error || 'failed'),
      ...d.bad_code ? {
        bad_code: d.bad_code,
        invalid: d.invalid ?? []
      } : {},
      ...d.params ? {
        params: d.params,
        ...d.params
      } : {}
    }, 409);
  }
  const subId = String(d.subscription_id);
  if (d.replaced_subscription_id) await cleanupPending(sb, stripe, String(d.replaced_subscription_id), 'replaced');
  const disc = checkoutDiscount(d, billing);
  const base = {
    success: true,
    subscription_id: subId,
    number: d.number,
    plan_code: d.plan_code,
    billing,
    pay_method: method,
    first_amount: d.first_amount,
    price_period: d.price_period,
    ...disc ? {
      discount: d.discount,
      discount_codes: d.discount_codes,
      schedule: d.schedule,
      total: d.total,
      list_first: d.list_first
    } : {}
  };
  // roční platba celá pokrytá slevou: není co platit → aktivace bez platby (další období se platí objednávkou)
  if (disc && billing === 'annual' && Number(d.first_amount || 0) <= 0) {
    const a = await rpc(sb, 'subscription_activate_free', {
      p_id: subId
    });
    if (a.error || a.data?.success !== true) return json({
      ...base,
      success: false,
      error: String(a.data?.error || 'internal_error')
    }, a.error ? 500 : 409);
    await subLog(sb, 'activated_free', 'ok', {
      subscription_id: subId,
      codes: disc.label,
      source
    });
    return json({
      ...base,
      free: true,
      activated: true,
      pay_method: 'none'
    });
  }
  if (method !== 'card') return await orderCheckout(ctx, subId, 'annual', null, method, base);
  const customer = await getOrCreateStripeCustomer(sb, req);
  if (!customer) return json({
    success: false,
    error: 'stripe_customer_failed'
  }, 502);
  const origin = resolveReturnOrigin(String(body.origin || ''), lang);
  const ok = safeReturn(body.success_url, withLangParam(`${origin}/moje-predplatne?purchase=ok&sub=${subId}`, lang));
  const back = safeReturn(body.cancel_url, withLangParam(`${origin}/predplatne?purchase=cancel`, lang));
  // se slevou nese Stripe předplatné BĚŽNOU cenu (obnovení jde za plnou); první platbu sníží jednorázový kupón,
  // splátky celé pokryté slevou přeskočí zkušební doba (databáze je označí za zaplacené sama)
  const amount = Math.round(Number(disc ? disc.unitAmount : d.first_amount || 0) * 100);
  const coupon = disc && disc.couponOff > 0 ? await onceCoupon(stripe, `sub-disc-first-${subId}`, disc.couponOff, disc.label, {
    mg_sub_id: subId,
    mg_seq: '1'
  }) : null;
  const s = await createSubSession({
    mode: 'subscription',
    customer,
    client_reference_id: subId,
    locale: resolveStripeLocale(lang),
    payment_method_types: [
      'card'
    ],
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'czk',
          unit_amount: amount,
          recurring: {
            interval: billing === 'annual' ? 'year' : 'month'
          },
          product_data: {
            name: `MotoGo24 Předplatné ${String(d.plan_name || plan)}`
          }
        }
      }
    ],
    subscription_data: {
      description: `MotoGo24 Předplatné ${String(d.number)}`,
      metadata: {
        mg_sub_id: subId,
        mg_number: String(d.number)
      },
      ...disc?.trialEnd ? {
        trial_end: disc.trialEnd
      } : {}
    },
    ...coupon ? {
      discounts: [
        {
          coupon
        }
      ]
    } : {},
    ...disc?.trialEnd ? {
      custom_text: {
        submit: {
          message: TRIAL_NOTE[lang] || TRIAL_NOTE.cs
        }
      }
    } : {},
    metadata: {
      type: 'subscription',
      subscription_id: subId,
      source
    },
    success_url: ok,
    cancel_url: back
  }, `sub-checkout-${subId}`);
  await rememberCheckout(sb, subId, s.id);
  await subLog(sb, 'checkout_created', 'ok', {
    subscription_id: subId,
    session: s.id,
    source,
    ...disc ? {
      discount: disc.label,
      coupon_off: disc.couponOff,
      trial_end: disc.trialEnd
    } : {}
  });
  return json({
    ...base,
    checkout_url: s.url,
    url: s.url,
    session_id: s.id,
    ...disc?.trialEnd ? {
      charge_now: false,
      free_installments: disc.leading
    } : {}
  });
}
