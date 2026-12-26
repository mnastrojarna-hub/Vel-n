// ===== subscription-checkout/pay.ts — vyšší tarif, úhrady, zákaznický portál (P13 B5, A5) =====
// Každá jednorázová platba jde kartou, převodem i kryptem. Karta: běží-li Stripe předplatné a má otevřený doklad
// (dlužná splátka / obnovení), platí se ten doklad; jinak objednávka zaplacená kartou přes Checkout (zesplatnění,
// nekaretní předplatné, další rok předem). Vyšší tarif kartou = samostatný doklad Stripe PŘESNĚ na částku z nabídky
// SQL (žádné dorovnání počítané Stripem — R1 nález 3), tarif se mění až po zaplacení (webhook → SQL).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { json, liveSubOf, safeReturn, SUB_SELECT, subLog } from '../_shared/subscription/core.ts';
import { resolveReturnOrigin, stripe, withLangParam } from '../process-payment/stripe-customer.ts';
import { orderCheckout } from './order.ts';
const METHODS = new Set([
  'card',
  'bank',
  'crypto'
]);
const PURPOSES = new Set([
  'renewal',
  'accelerated',
  'installments'
]);
const idOf = (v)=>typeof v === 'string' ? v : v && typeof v === 'object' ? String(v.id || '') || null : null;
const isUpgradeInv = (i)=>!!(i.metadata || {}).mg_upgrade;
function userClient(req) {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', (Deno.env.get('SB_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')) ?? '', {
    global: {
      headers: {
        Authorization: req.headers.get('Authorization') || ''
      }
    }
  });
}
/** Předplatné, za které jde platit: živé, jinak nejnovější s otevřeným dluhem (i ukončené — P13 C2, A7). */ export async function payableSub(sb, userId) {
  const live = await liveSubOf(sb, userId);
  const ids = live ? [
    String(live.id)
  ] : [];
  let rows = live ? [
    live
  ] : [];
  if (!live) {
    try {
      const { data } = await sb.from('subscriptions').select(SUB_SELECT).eq('user_id', userId).neq('status', 'pending').order('created_at', {
        ascending: false
      }).limit(5);
      rows = data || [];
      for (const r of rows)ids.push(String(r.id));
    } catch  {}
  }
  let debts = [];
  if (ids.length) {
    try {
      const { data } = await sb.from('subscription_debts').select('subscription_id, kind, amount').in('subscription_id', ids).eq('status', 'open');
      debts = data || [];
    } catch  {}
  }
  if (live) return {
    sub: live,
    debtKind: debts[0] ? String(debts[0].kind) : null
  };
  for (const r of rows){
    const d = debts.find((x)=>String(x.subscription_id) === String(r.id));
    if (d) return {
      sub: r,
      debtKind: String(d.kind)
    };
  }
  // ukončené bez zapsaného dluhu (nezaplacené obnovení): pozdní platba ho může obnovit (C2) — rozhodne SQL (`sub_not_revived`)
  const ended = rows.find((r)=>![
      'withdrawn'
    ].includes(String(r.status)));
  return {
    sub: ended || null,
    debtKind: null
  };
}
async function usableStripeSub(s) {
  if (s.pay_channel !== 'card' || !s.stripe_subscription_id) return null;
  try {
    const st = await stripe.subscriptions.retrieve(String(s.stripe_subscription_id));
    return st && [
      'active',
      'trialing',
      'past_due'
    ].includes(String(st.status)) ? st : null;
  } catch  {
    return null;
  }
}
/** Doklad Stripe přesně na doplatek vyššího tarifu. Koncept / otevřený doklad jiného pokusu se ruší (R1 nález 19). */ async function cardUpgrade(ctx, s, st, plan, q) {
  const subId = String(st.id), customer = idOf(st.customer);
  const amount = Math.round(Number(q.amount || 0));
  const cents = amount * 100;
  if (!customer) return json({
    success: false,
    error: 'stripe_subscription_missing'
  }, 409);
  // deno-lint-ignore no-explicit-any
  const api = stripe;
  let inv = null;
  for (const status of [
    'open',
    'draft'
  ]){
    const list = await api.invoices.list({
      subscription: subId,
      status,
      limit: 20
    });
    for (const i of list?.data || []){
      if (!isUpgradeInv(i)) continue;
      const same = status === 'open' && (i.metadata || {}).mg_upgrade === plan && Number(i.amount_due) === cents;
      if (same && !inv) {
        inv = i;
        continue;
      }
      try {
        if (status === 'open') await api.invoices.voidInvoice(String(i.id));
        else await api.invoices.del(String(i.id));
      } catch  {}
    }
  }
  if (!inv) {
    // klíč na pokus (minuta): dvojklik nevytvoří dva doklady, pozdější pokus není starou odpovědí
    const key = `sub-upg-${s.id}-${plan}-${cents}-${Math.floor(Date.now() / 60000)}`;
    const draft = await api.invoices.create({
      customer,
      subscription: subId,
      auto_advance: false,
      collection_method: 'charge_automatically',
      pending_invoice_items_behavior: 'exclude',
      ...Number(q.discount_lost || 0) > 0 ? {
        discounts: ''
      } : {},
      description: `MotoGo24 Předplatné ${String(s.number || '')} — přechod na tarif ${String(q.plan_name || plan)}`,
      metadata: {
        mg_upgrade: plan,
        mg_sub_id: String(s.id),
        mg_amount: String(amount)
      }
    }, {
      idempotencyKey: key + '-inv'
    });
    try {
      await api.invoiceItems.create({
        customer,
        invoice: draft.id,
        amount: cents,
        currency: 'czk',
        description: `Přechod na tarif ${String(q.plan_name || plan)} (doplatek do konce období)`
      }, {
        idempotencyKey: key + '-item'
      });
      inv = await api.invoices.finalizeInvoice(String(draft.id), {
        auto_advance: false
      });
    } catch (e) {
      try {
        await api.invoices.del(String(draft.id));
      } catch  {}
      throw e;
    }
  }
  let cur = inv;
  try {
    cur = await api.invoices.pay(String(cur.id));
  } catch  {
    try {
      cur = await api.invoices.retrieve(String(cur.id));
    } catch  {}
  }
  const open = cur.status === 'open';
  await subLog(ctx.sb, 'upgrade_requested', 'ok', {
    subscription_id: s.id,
    plan,
    invoice: cur.id,
    status: cur.status,
    amount
  });
  return json({
    success: true,
    via: 'stripe',
    pay_method: 'card',
    quote: q,
    amount,
    invoice_status: cur.status ?? null,
    pay_url: open ? cur.hosted_invoice_url ?? null : null,
    checkout_url: open ? cur.hosted_invoice_url ?? null : null
  });
}
export async function upgrade(ctx) {
  const plan = String(ctx.body.plan || '');
  const s = await liveSubOf(ctx.sb, ctx.user.id);
  if (!s) return json({
    success: false,
    error: 'sub_none'
  }, 404);
  // nabídka a podmínky (aktivní, bez dluhu, prodej, vyšší tarif, zaplacené obnovení) — pod JWT zákazníka; SQL rozhoduje
  const { data: q, error } = await userClient(ctx.req).rpc('subscription_upgrade_quote', {
    p_plan: plan
  });
  if (error) return json({
    success: false,
    error: 'internal_error'
  }, 500);
  if (q?.success !== true) return json({
    success: false,
    error: String(q?.error || 'failed'),
    quote: q ?? null
  }, 409);
  const method = String(ctx.body.pay_method || (s.pay_channel === 'card' ? 'card' : s.pay_channel));
  if (!METHODS.has(method)) return json({
    success: false,
    error: 'invalid_input'
  }, 400);
  if (method === 'card' && q.via !== 'order' && Number(q.amount || 0) >= 15) {
    const st = await usableStripeSub(s);
    if (st) return await cardUpgrade(ctx, s, st, plan, q);
  }
  return await orderCheckout(ctx, String(s.id), 'upgrade', plan, method, {
    success: true,
    quote: q
  });
}
export async function pay(ctx) {
  const { sub: s, debtKind } = await payableSub(ctx.sb, ctx.user.id);
  if (!s) return json({
    success: false,
    error: 'sub_none'
  }, 404);
  const method = String(ctx.body.pay_method || (s.pay_channel === 'card' ? 'card' : s.pay_channel));
  if (!METHODS.has(method)) return json({
    success: false,
    error: 'invalid_input'
  }, 400);
  const asked = String(ctx.body.purpose || '');
  if (asked && !PURPOSES.has(asked)) return json({
    success: false,
    error: 'invalid_input'
  }, 400);
  const dead = ![
    'active',
    'suspended',
    'defaulted'
  ].includes(String(s.status));
  // ukončené předplatné: dluh se jen doplácí (installments / accelerated), bez dluhu ho obnoví JEN `renewal` (FS4);
  // co nejde, odmítne SQL svým kódem (`no_debt`, `sub_payment_overdue`, `sub_not_revived` + důvod) — jde ke klientovi beze změny
  const purpose = asked || debtKind || (dead ? 'renewal' : s.status === 'defaulted' ? 'accelerated' : s.overdue_since || s.status === 'suspended' ? 'installments' : 'renewal');
  if (!dead && method === 'card' && purpose !== 'accelerated' && s.pay_channel === 'card' && s.stripe_subscription_id) {
    // dlužná splátka / obnovení kartou: otevřený doklad Stripe na hostované stránce (zákazník může zadat jinou kartu)
    try {
      const list = await stripe.invoices.list({
        subscription: String(s.stripe_subscription_id),
        status: 'open',
        limit: 10
      });
      const open = (list?.data || []).filter((i)=>!isUpgradeInv(i) && Number(i.amount_due || 0) > 0).sort((a, b)=>Number(a.created || 0) - Number(b.created || 0));
      if (open[0]?.hosted_invoice_url) {
        return json({
          success: true,
          via: 'stripe',
          pay_method: 'card',
          purpose,
          pay_url: open[0].hosted_invoice_url,
          checkout_url: open[0].hosted_invoice_url,
          amount: Number(open[0].amount_due || 0) / 100,
          open_invoices: open.length
        });
      }
    } catch  {}
  }
  return await orderCheckout(ctx, String(s.id), purpose, null, method, {
    success: true
  });
}
export async function portal(ctx) {
  const { data: p } = await ctx.sb.from('profiles').select('stripe_customer_id').eq('id', ctx.user.id).maybeSingle();
  if (!p?.stripe_customer_id) return json({
    success: false,
    error: 'no_stripe_customer'
  }, 409);
  const origin = resolveReturnOrigin(String(ctx.body.origin || ''), ctx.lang);
  const cfg = Deno.env.get('STRIPE_SUBSCRIPTION_PORTAL_CONFIG') || undefined;
  const ses = await stripe.billingPortal.sessions.create({
    customer: String(p.stripe_customer_id),
    return_url: safeReturn(ctx.body.return_url, withLangParam(`${origin}/moje-predplatne`, ctx.lang)),
    ...cfg ? {
      configuration: cfg
    } : {}
  });
  return json({
    success: true,
    url: ses.url
  });
}
