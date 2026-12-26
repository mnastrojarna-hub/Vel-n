// ===== subscription-checkout/switch.ts — přechod roční → měsíční platba kartou (P13 A4, B3, E1) =====
// Zákazník zadá kartu HNED (Stripe Checkout v režimu subscription), první splátka se strhne první den dalšího
// období (zkušební doba do konce období; zbývá-li méně než 49 h, strhne se hned jako první splátka nového období —
// stejně jako obnovení 3 dny předem). Po dokončení webhook zavolá subscription_bind_card → next_billing='monthly',
// next_pay_channel='card'. Nic se nemění, dokud Checkout neskončí; opuštěný Checkout nic nezanechá.
// `rebind_card` (dodatek F): stejný postup pro MĚSÍČNÍ předplatné, kterému zaniklo Stripe předplatné (nová karta).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { addDays, fnv, json, liveSubOf, pragueDay, safeReturn, subLog } from '../_shared/subscription/core.ts';
import { switchTrialEnd } from '../_shared/subscription/stripe-sync.ts';
import { rememberCheckout } from '../_shared/subscription/pending.ts';
import { createCheckoutSession } from '../process-payment/sub-order-card.ts';
import { getOrCreateStripeCustomer, resolveReturnOrigin, resolveStripeLocale, stripe, withLangParam } from '../process-payment/stripe-customer.ts';
const SOURCES = new Set([
  'web',
  'app',
  'app_ios'
]);
/** Proč přechod nejde (kódy P13 B3), nebo null. Čistá funkce — testuje se bez Stripe. */ export function switchRefusal(s, mine) {
  if (!s) return 'sub_none';
  if (s.status === 'suspended' || s.status === 'defaulted' || s.overdue_since) return 'sub_payment_overdue';
  if (s.status !== 'active') return 'wrong_status';
  if (s.billing !== 'annual') return 'not_annual';
  if (String(s.next_billing || '') === 'monthly' && s.next_pay_channel === 'card') return 'already_monthly';
  if (s.renewal_paid_at) return 'wrong_status' // další rok už je zaplacený ročně
  ;
  if (mine && mine.can_switch_monthly === false) return 'wrong_status';
  return null;
}
export function rebindRefusal(s, stripeLive) {
  if (!s) return 'sub_none';
  if (![
    'active',
    'suspended'
  ].includes(String(s.status))) return 'wrong_status';
  if (s.billing !== 'monthly') return 'not_monthly';
  if (stripeLive) return 'card_active';
  return null;
}
async function monthlyNext(ctx, s) {
  const plan = String(s.next_plan_code || s.plan_code);
  let price = Number(s.next_price_monthly || 0), name = String(s.plan_name || plan);
  try {
    const { data } = await ctx.sb.from('subscription_plans').select('code, name, monthly_price').eq('code', plan).maybeSingle();
    if (data) {
      name = String(data.name || name);
      if (!price) price = Number(data.monthly_price || 0);
    }
  } catch  {}
  return {
    amount: Math.round(price || Number(s.monthly_price || 0)),
    name
  };
}
async function open(ctx, s, purpose, trialEnd, amount, name) {
  const { sb, body, req, lang } = ctx;
  const source = String(body.source || 'web');
  if (!SOURCES.has(source)) return json({
    success: false,
    error: 'invalid_input'
  }, 400);
  if (amount < 15) return json({
    success: false,
    error: 'plan_unavailable'
  }, 409);
  const customer = await getOrCreateStripeCustomer(sb, req);
  if (!customer) return json({
    success: false,
    error: 'stripe_customer_failed'
  }, 502);
  const subId = String(s.id);
  const origin = resolveReturnOrigin(String(body.origin || ''), lang);
  const md = {
    mg_sub_id: subId,
    mg_number: String(s.number || ''),
    mg_purpose: purpose,
    mg_switch_period: String(Number(s.period_no || 1) + (purpose === 'switch_monthly' ? 1 : 0)),
    ...s.stripe_subscription_id ? {
      mg_prev_sub: String(s.stripe_subscription_id)
    } : {}
  };
  const params = {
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
          unit_amount: amount * 100,
          recurring: {
            interval: 'month'
          },
          product_data: {
            name: `MotoGo24 Předplatné ${name}`
          }
        }
      }
    ],
    subscription_data: {
      description: `MotoGo24 Předplatné ${String(s.number || '')}`,
      metadata: md,
      ...trialEnd ? {
        trial_end: trialEnd
      } : {}
    },
    metadata: {
      type: 'subscription',
      purpose,
      subscription_id: subId,
      source,
      ...md.mg_prev_sub ? {
        prev_sub: md.mg_prev_sub
      } : {}
    },
    success_url: safeReturn(body.success_url, withLangParam(`${origin}/moje-predplatne?switch=ok`, lang)),
    cancel_url: safeReturn(body.cancel_url, withLangParam(`${origin}/moje-predplatne?switch=cancel`, lang))
  };
  // klíč podle obsahu a hodiny: dvojklik = tatáž session, změněné údaje / pozdější pokus = nová
  const key = `sub-${purpose}-${subId}-${fnv(JSON.stringify([
    amount,
    trialEnd,
    params.success_url,
    params.cancel_url,
    source,
    new Date().toISOString().slice(0, 13)
  ]))}`;
  const ses = await createCheckoutSession(params, key);
  await rememberCheckout(sb, subId, ses.id);
  await subLog(sb, purpose + '_checkout', 'ok', {
    subscription_id: subId,
    session: ses.id,
    trial_end: trialEnd,
    amount
  });
  return json({
    success: true,
    checkout_url: ses.url,
    url: ses.url,
    session_id: ses.id,
    first_charge_date: trialEnd ? addDays(String(s.ends_at).slice(0, 10), 1) : pragueDay(),
    first_amount: amount,
    charge_now: !trialEnd
  });
}
export async function switchMonthly(ctx) {
  const s = await liveSubOf(ctx.sb, ctx.user.id);
  // SQL bez P13 (chybí can_switch_monthly / subscription_bind_card) → přechod není k dispozici
  let mine = null;
  try {
    const u = createClient(Deno.env.get('SUPABASE_URL') ?? '', (Deno.env.get('SB_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')) ?? '', {
      global: {
        headers: {
          Authorization: ctx.req.headers.get('Authorization') || ''
        }
      }
    });
    const { data } = await u.rpc('get_my_subscription', {});
    const d = data || {};
    mine = d.subscription && typeof d.subscription === 'object' ? d.subscription : d;
  } catch  {}
  if (!mine || !('can_switch_monthly' in mine)) return json({
    success: false,
    error: 'subscription_unavailable',
    code: 'subscription_unavailable'
  }, 503);
  const no = switchRefusal(s, mine);
  if (no) return json({
    success: false,
    error: no
  }, no === 'sub_none' ? 404 : 409);
  const m = await monthlyNext(ctx, s);
  return await open(ctx, s, 'switch_monthly', switchTrialEnd(String(s.ends_at)), m.amount, m.name);
}
export async function rebindCard(ctx) {
  const s = await liveSubOf(ctx.sb, ctx.user.id);
  let live = false;
  if (s?.stripe_subscription_id) {
    try {
      const st = await stripe.subscriptions.retrieve(String(s.stripe_subscription_id));
      live = !!st && ![
        'canceled',
        'incomplete_expired'
      ].includes(String(st.status));
    } catch  {
      live = false;
    }
  }
  const no = rebindRefusal(s, live);
  if (no) return json({
    success: false,
    error: no
  }, no === 'sub_none' ? 404 : 409);
  const row = s;
  // další splátka den po zaplaceném měsíci; je-li to dřív než za 49 h (nebo už po splatnosti), strhne se hned
  const next = addDays(String(row.paid_until || row.starts_at).slice(0, 10), 1);
  return await open(ctx, row, 'rebind_card', switchTrialEnd(addDays(next, -1)), Math.round(Number(row.monthly_price || 0)), String(row.plan_name || ''));
}
