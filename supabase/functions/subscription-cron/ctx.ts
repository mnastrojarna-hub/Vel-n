// ===== subscription-cron/ctx.ts — kontext jedné události (předplatné, zákazník, jazyk, e-mail, Stripe) =====
import { addDays, fmtCzk, fmtDate, rpc, subLang } from '../_shared/subscription/core.ts';
import { baseVars, line, paymentBlock, sendSubMail } from '../_shared/subscription/mail.ts';
import { liveStripeSubs } from '../_shared/subscription/stripe-sync.ts';
import { createBankRequest } from '../_shared/bank-request.ts';
const DEF_CFG = {
  annual_discount_pct: 8,
  renewal_charge_days_before: 3,
  dunning: {
    suspend_day: 30,
    final_notice_day: 53,
    accelerate_day: 60,
    accelerated_due_days: 15
  }
};
export async function loadCfg(sb) {
  const r = await rpc(sb, '_sub_cfg', {});
  const v = r.data && !r.error ? r.data.value ?? r.data : {};
  return {
    ...DEF_CFG,
    ...v,
    dunning: {
      ...DEF_CFG.dunning,
      ...v.dunning || {}
    }
  };
}
export const asRes = (m)=>m.ok ? 'ok' : {
    error: 'mail: ' + (m.error || 'failed')
  };
export const attemptOf = (h)=>Number(((h.ev || {}).data || {}).attempts || 0);
export async function makeCtx(sb, stripe, sub, cfg, ev = null, runId = null) {
  let profile = null;
  for (const cols of [
    'id, email, full_name, phone, language, date_of_birth, street, city, zip, country, stripe_customer_id',
    'id, email, full_name, phone, language, date_of_birth, street, city, zip, country'
  ]){
    try {
      const { data, error } = await sb.from('profiles').select(cols).eq('id', sub.user_id).maybeSingle();
      if (!error) {
        profile = data ?? null;
        break;
      }
    } catch  {}
  }
  const lang = subLang(sub.language || profile?.language);
  const vars = baseVars(sub, profile, lang);
  const h = {
    sb,
    stripe,
    sub,
    profile,
    lang,
    vars,
    cfg,
    ev,
    customer: profile?.stripe_customer_id ? String(profile.stripe_customer_id) : null,
    mail: ()=>Promise.resolve('ok')
  };
  const mailed = new Set((ev?.data || {}).mailed || []);
  h.mail = async (slug, extra = {}, att = [])=>{
    if (mailed.has(slug)) return 'ok' // tento e-mail této události už odešel (dřívější pokus)
    ;
    const res = asRes(await sendSubMail({
      slug,
      lang,
      to: String(profile?.email || ''),
      vars: {
        ...vars,
        ...extra
      },
      attachments: att,
      customerId: String(sub.user_id || '') || null,
      idemKey: ev?.id != null ? `subev-${ev.id}-${slug}` : null
    }));
    if (res === 'ok' && ev?.id != null) {
      mailed.add(slug);
      try {
        const { data } = await sb.from('subscription_events').select('data').eq('id', ev.id).maybeSingle();
        let q = sb.from('subscription_events').update({
          data: {
            ...data?.data || {},
            mailed: [
              ...mailed
            ]
          }
        }).eq('id', ev.id);
        if (runId) q = q.eq('data->>claimed_by', runId);
        await q;
      } catch  {}
    }
    return res;
  };
  return h;
}
/** Dny dunningu od overdue_since (P11b 5.6). */ export function dunningDates(h, overdue) {
  const d = h.cfg.dunning || {};
  const since = String(overdue || h.sub.overdue_since || '').slice(0, 10);
  if (!since) return {};
  const monthly = Number(h.sub.monthly_price || 0);
  const paid = Number(h.sub.installments_paid || 0);
  const months = Math.max(1, Math.ceil((Date.now() - Date.parse(since + 'T00:00:00Z')) / (30.44 * 864e5)));
  return {
    suspend_date: fmtDate(addDays(since, Number(d.suspend_day || 30)), h.lang),
    accelerate_date: fmtDate(addDays(since, Number(d.accelerate_day || 60)), h.lang),
    due_total: fmtCzk(Math.min(months, 12 - paid) * monthly, h.lang),
    remaining_total: fmtCzk(Math.max(12 - paid, 0) * monthly, h.lang)
  };
}
/** Objednávka (převod) pro úhradu + QR požadavek BEZ e-mailu e-shopu (údaje jdou do e-mailu předplatného). */ export async function bankOrder(h, purpose) {
  const r = await rpc(h.sb, 'subscription_create_order', {
    p_id: h.sub.id,
    p_purpose: purpose,
    p_plan: null,
    p_payment_method: 'bank'
  });
  if (r.error || r.data?.success !== true) return {
    error: 'order: ' + (r.error || String(r.data?.error || 'failed'))
  };
  const amount = Number(r.data.amount || 0);
  const q = await createBankRequest(h.sb, {
    kind: 'shop_order',
    orderId: String(r.data.order_id),
    amount,
    lang: h.lang,
    holdMinutes: 15 * 1440,
    number: String(r.data.order_number || String(r.data.order_id).slice(-8).toUpperCase())
  });
  if (!q.ok) return {
    error: 'bank_request: ' + q.code
  };
  try {
    await h.sb.from('shop_orders').update({
      payment_method: 'bank_transfer'
    }).eq('id', r.data.order_id).eq('payment_status', 'pending');
  } catch  {}
  return {
    block: paymentBlock(h.lang, q.details),
    amount,
    reused: q.reused
  };
}
export const lineOf = (h, key, extra = {})=>line(h.lang, key, {
    ...h.vars,
    ...extra
  });
const BIND = new Set([
  'switch_monthly',
  'rebind_card'
]);
/** Živá Stripe předplatná řádku: `main` strhává běžící období; `pending` = zadaná karta pro DALŠÍ období
 *  (přechod na měsíční platbu, ještě před přetočením období). */ export async function stripeSubs(h) {
  if (!h.stripe) return {
    main: null,
    pending: [],
    all: []
  };
  const all = await liveStripeSubs(h.stripe, h.sub, h.customer);
  const isPending = (s)=>{
    const m = s.metadata || {};
    return BIND.has(String(m.mg_purpose || '')) && String(m.mg_purpose) === 'switch_monthly' && Number(m.mg_switch_period || 0) > Number(h.sub.period_no || 1);
  };
  const pending = all.filter(isPending);
  const rest = all.filter((s)=>!isPending(s));
  const main = rest.find((s)=>String(s.id) === String(h.sub.stripe_subscription_id || '')) ?? rest[0] ?? null;
  return {
    main,
    pending,
    all
  };
}
