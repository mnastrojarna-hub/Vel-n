// ===== webhook-receiver/subscription-reversals.ts =====
// Vratka / reklamace (chargeback) platby PŘEDPLATNÉHO ve Stripe mimo náš systém (R1 nález 18): `charge.refunded`,
// `charge.dispute.created`. Peníze odešly zpět, předplatné by jinak běželo dál zadarmo → SQL (`subscription_payment_reversed`,
// P12c §3) platbu označí a podle druhu platby vrátí splátku / další období mezi nezaplacené nebo založí pohledávku
// a předplatné pozastaví; obsluha dostane upozornění (jednou), zákazník krátký e-mail (subscription-reversal-mail.ts).
// Klíč idempotence SQL = id vratky (`re_…`) / reklamace (`dp_…`) — KAŽDÁ cizí vratka téže platby se hlásí zvlášť svou
// částkou (druhá částečná vratka téže platby se tak nezahodí jako opakování). Naše vlastní vratky (odstoupení, pozdní
// platba, dvojí předplatné — metadata `type=subscription_refund`) se ignorují. Vrací null, když platba předplatnému
// nepatří → dosavadní zpracování webhooku beze změny.
import { loadSub, loadSubByStripe, rpc, subLog } from '../_shared/subscription/core.ts';
import { invoiceInfo } from '../_shared/subscription/stripe.ts';
import { adminNoticeOnce } from '../_shared/subscription/mail.ts';
import { mailPaymentReversed } from './subscription-reversal-mail.ts';
export const REVERSAL_TYPES = new Set([
  'charge.refunded',
  'charge.dispute.created'
]);
const H = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json'
};
const ok = (body)=>new Response(JSON.stringify({
    received: true,
    ...body
  }), {
    status: 200,
    headers: H
  });
const idOf = (v)=>typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.id === 'string' ? String(v.id) : null;
const OURS = (r)=>{
  const m = r.metadata || {};
  return m.type === 'subscription_refund' || !!m.mg_source;
};
async function paymentRow(sb, pi, invoice) {
  for (const [col, val] of [
    [
      'stripe_payment_intent_id',
      pi
    ],
    [
      'stripe_invoice_id',
      invoice
    ]
  ]){
    if (!val) continue;
    try {
      const { data } = await sb.from('subscription_payments').select('id, subscription_id, stripe_invoice_id, amount, kind').eq(col, val).limit(1);
      if (data?.length) return data[0];
    } catch  {}
  }
  return null;
}
const ACTION = {
  own_refund_settled: 'Šlo o naši čekající vratku kartou provedenou ručně ve Stripe — uzavřena',
  installment_unpaid: 'Splátka je znovu vedená jako nezaplacená',
  renewal_unpaid: 'Další období je znovu nezaplacené',
  debt: 'Vznikla pohledávka ve výši vrácené částky',
  recorded: 'Předplatné už neběží — jen záznam'
};
const czk = (v)=>Math.round(Number(v ?? 0)) / 100;
const LIVE_REFUND = (r)=>![
    'failed',
    'canceled'
  ].includes(String(r.status || ''));
export async function handleReversal(sb, stripe, type, o, isInvoicePayment) {
  const dispute = type === 'charge.dispute.created';
  let charge = o;
  if (dispute) {
    const cid = idOf(o.charge);
    charge = {
      id: cid,
      payment_intent: o.payment_intent
    };
    if (cid) {
      try {
        charge = await stripe.charges.retrieve(cid);
      } catch  {}
    }
  }
  const pi = idOf(charge.payment_intent) ?? idOf(o.payment_intent);
  let invoiceId = idOf(charge.invoice);
  const pay = await paymentRow(sb, pi, invoiceId);
  if (!pay && !isInvoicePayment(charge)) return null // není to platba předplatného
  ;
  // co se vrátilo: reklamace = jedna položka; vratky = každá cizí vratka platby zvlášť (id `re_…`, její částka)
  let items = [
    {
      ref: String(o.id || charge.id || ''),
      amount: czk(dispute ? o.amount : charge.amount_refunded)
    }
  ];
  if (!dispute) {
    let refunds = (charge.refunds || {}).data || [];
    if (!refunds.length && charge.id) {
      try {
        refunds = (await stripe.refunds.list({
          charge: String(charge.id),
          limit: 20
        }))?.data || [];
      } catch  {}
    }
    // vlastní vratka (odstoupení, pozdní platba, dvojí předplatné) → stav už vede subscription_refunds
    if (refunds.length && refunds.every(OURS)) return ok({
      ignored: 'own_refund'
    });
    const ext = refunds.filter((r)=>!OURS(r) && LIVE_REFUND(r) && r.id).sort((x, y)=>Number(x.created || 0) - Number(y.created || 0));
    // seznam vratek není k dispozici → jako dosud id platby a úhrn (jedna položka)
    if (ext.length) items = ext.map((r)=>({
        ref: String(r.id),
        amount: czk(r.amount)
      }));
  }
  let row = pay ? await loadSub(sb, String(pay.subscription_id)) : null;
  if (!row && invoiceId) {
    try {
      const info = invoiceInfo(await stripe.invoices.retrieve(invoiceId));
      row = (info.subId ? await loadSubByStripe(sb, info.subId) : null) || (info.md.mg_sub_id ? await loadSub(sb, info.md.mg_sub_id) : null);
    } catch  {}
  }
  invoiceId = invoiceId || (pay?.stripe_invoice_id ? String(pay.stripe_invoice_id) : null);
  if (!row) {
    const { ref, amount } = items[items.length - 1];
    await subLog(sb, 'reversal_unknown_sub', 'warning', {
      type,
      ref,
      pi,
      invoice: invoiceId
    });
    await adminNoticeOnce(sb, null, 'reversal:' + ref, dispute ? 'Reklamace platby předplatného ve Stripe — předplatné nenalezeno' : 'Vratka platby předplatného ve Stripe — předplatné nenalezeno', [
      [
        'Stripe',
        ref
      ],
      [
        'Částka',
        `${amount} Kč`
      ]
    ]);
    return ok({
      subscription: 'reversal_unknown'
    });
  }
  const actions = [];
  for (const { ref, amount } of items){
    const r = await rpc(sb, 'subscription_payment_reversed', {
      p_id: row.id,
      p_stripe_invoice_id: invoiceId,
      p_kind: dispute ? 'dispute' : 'refund',
      p_amount: amount,
      p_ref: ref
    });
    if (r.error && !r.missing) {
      await subLog(sb, 'reversal_sql_error', 'error', {
        type,
        ref,
        sub: row.id
      }, r.error);
      return new Response(JSON.stringify({
        error: r.error,
        retry: true
      }), {
        status: 500,
        headers: H
      });
    }
    const d = r.data || {};
    if (!r.missing && d.already === true) {
      actions.push('already');
      continue;
    } // tuto vratku už SQL zpracovalo
    const action = r.missing ? 'missing' : String(d.action || (d.success === false ? 'rejected:' + String(d.error || '') : 'recorded'));
    actions.push(action);
    await subLog(sb, dispute ? 'payment_disputed' : 'payment_refunded_external', 'warning', {
      sub: row.id,
      ref,
      amount,
      invoice: invoiceId,
      sql: r.missing ? 'missing' : d
    });
    if (action === 'own_refund_settled') continue; // naše vratka — zákazník dostane „vratka odeslána“
    const mail = r.missing ? 'skip' : await mailPaymentReversed(sb, row, {
      ref,
      amount,
      action,
      suspended: d.suspended === true
    });
    const state = r.missing ? 'Předplatné běží dál — pozastavte / ukončete ho ručně ve Velínu' : (ACTION[action] || `Systém: ${JSON.stringify(d).slice(0, 160)}`) + (d.suspended === true ? ' — předplatné je do úhrady pozastavené' : '');
    await adminNoticeOnce(sb, String(row.id), 'reversal:' + ref, dispute ? 'Zákazník reklamoval platbu předplatného u banky (chargeback)' : 'Platba předplatného byla vrácena ve Stripe mimo MotoGo24', [
      [
        'Předplatné',
        String(row.number)
      ],
      [
        'Částka',
        `${amount} Kč`
      ],
      [
        'Stripe',
        ref
      ],
      [
        'Stav',
        state
      ],
      [
        'Zákazník',
        mail === 'sent' ? 'Dostal e-mail, že se platba vrátila a co má uhradit' : mail === 'failed' ? 'E-mail se NEPODAŘILO odeslat — kontaktujte ho' : 'Bez e-mailu'
      ],
      [
        'Co dál',
        dispute ? 'Odpovězte na reklamaci ve Stripe (lhůta) a rozhodněte o předplatném' : 'Zkontrolujte, proč byla platba vrácena, a rozhodněte o předplatném (pohledávku lze odepsat ve Velínu)'
      ]
    ]);
  }
  return ok({
    subscription: dispute ? 'disputed' : 'refunded_external',
    actions
  });
}
