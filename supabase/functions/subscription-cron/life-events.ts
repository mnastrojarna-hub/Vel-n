// ===== subscription-cron/life-events.ts — konec období, volby, odstoupení, vratky, kolize (P6 §2–4, P11b 5.2–5.4, 8.3) =====
import { addDays, fmtCzk, fmtDate } from '../_shared/subscription/core.ts';
import { adminNotice } from '../_shared/subscription/mail.ts';
import { scheduleEnd, unscheduleEnd } from '../_shared/subscription/stripe.ts';
import { stopAllStripeSubs } from '../_shared/subscription/stripe-sync.ts';
import { loadRefund, refundCardRow } from '../_shared/subscription/refund.ts';
import { cleanupPending } from '../_shared/subscription/pending.ts';
import { lineOf, stripeSubs } from './ctx.ts';
import { cryptoRefundFor, cryptoRefundHow } from './crypto-refund-sub.ts';
export async function replaced(h, e) {
  await cleanupPending(h.sb, h.stripe, String(h.sub.id), String(e.type));
  return 'ok';
}
async function planName(h, code) {
  try {
    const { data } = await h.sb.from('subscription_plans').select('name').eq('code', code).maybeSingle();
    return String(data?.name || h.sub.plan_name || '');
  } catch  {
    return String(h.sub.plan_name || '');
  }
}
export async function renewalNotice(h, d) {
  if (d.will_renew === false) {
    return await h.mail('subscription_renewal_off_notice', {
      off_reason: lineOf(h, d.auto_renew === false ? '_off_auto' : '_off_sales')
    });
  }
  const nb = String(d.next_billing || h.sub.next_billing || h.sub.billing);
  const monthly = Number(d.next_price_monthly || h.sub.next_price_monthly || h.sub.monthly_price || 0);
  const disc = Number(h.cfg.annual_discount_pct || 0);
  const next = nb === 'annual' ? Math.round(monthly * 12 * (1 - disc / 100)) : monthly;
  const nextPrice = fmtCzk(next, h.lang);
  const before = Number(h.cfg.renewal_charge_days_before || 3);
  // měsíční platba kartou zadanou pro další období (P13 B3) se strhává první den nového období
  const switched = h.sub.next_pay_channel === 'card' && nb === 'monthly' && h.sub.billing !== 'monthly';
  const renewal = h.sub.pay_channel === 'card' || switched ? lineOf(h, '_renew_card', {
    charge_date: fmtDate(switched ? addDays(String(h.sub.ends_at), 1) : addDays(String(h.sub.ends_at), -before), h.lang),
    next_price: nextPrice
  }) : lineOf(h, '_renew_order', {
    next_price: nextPrice
  });
  return await h.mail('subscription_renewal_notice', {
    next_plan_name: await planName(h, d.next_plan || h.sub.next_plan_code || h.sub.plan_code),
    next_price_line: nb === 'annual' ? nextPrice : `${nextPrice} × 12`,
    renewal_line: renewal
  });
}
/** Další období se nestrhne: konec naplánovat na VŠECH živých Stripe předplatných řádku (i na kartě zadané pro další období). */ export async function renewalStop(h) {
  if (!h.stripe) return 'ok';
  const { all } = await stripeSubs(h);
  for (const s of all){
    try {
      await scheduleEnd(h.stripe, String(s.id), String(h.sub.ends_at));
    } catch (e) {
      return {
        error: 'stripe_schedule_end: ' + e.message
      };
    }
  }
  return 'ok';
}
/** Obnovení je zase možné (R1 nález 6): zrušit naplánovaný konec. Je-li pro další období zadaná nová karta, platí ona —
 *  dosavadní (roční) Stripe předplatné zůstává naplánované ke konci, jinak by strhlo další rok. */ export async function renewalUnstop(h) {
  if (!h.stripe) return 'ok';
  const { main, pending } = await stripeSubs(h);
  const targets = pending.length ? pending : main ? [
    main
  ] : [];
  for (const s of targets){
    try {
      await unscheduleEnd(h.stripe, String(s.id));
    } catch (e) {
      return {
        error: 'stripe_unschedule: ' + e.message
      };
    }
  }
  return 'ok';
}
export async function autoRenewOn(h, d) {
  const r = await renewalUnstop(h);
  if (r !== 'ok') return r;
  return d.send_notice === true ? await renewalNotice(h, {
    will_renew: true
  }) : 'ok';
}
export async function autoRenewOff(h) {
  const r = await renewalStop(h);
  return r === 'ok' ? await h.mail('subscription_auto_renew_off') : r;
}
export async function ended(h) {
  if (h.stripe) {
    const r = await stopAllStripeSubs(h.stripe, h.sub, h.customer, 'ended');
    if (r.failed) return {
      error: 'stripe_stop'
    };
    if (r.stopped && h.sub.next_pay_channel === 'card') {
      await adminNotice('Předplatné skončilo dřív, než se strhla první měsíční splátka nového období — zkontrolujte', [
        [
          'Předplatné',
          String(h.sub.number)
        ],
        [
          'Co dál',
          'Zadaná karta byla zastavena, nic se nestrhne. Zákazník může předplatné koupit znovu; dorazí-li platba, systém ho obnoví.'
        ]
      ]);
    }
  }
  return await h.mail('subscription_ended');
}
export async function conflict(h, e) {
  const id = String(e.booking_id || (e.data || {}).booking_id || '');
  return await h.mail('subscription_conflict', {
    booking_number: id.slice(-8).toUpperCase()
  });
}
const HOW = {
  card: '_how_card',
  bank: '_how_bank',
  crypto: '_how_crypto'
};
/** Odstoupení: 1) zastavit strhávání, 2) VRÁTIT peníze (karta hned přes Stripe, krypto = založit vratku s odkazem na adresu),
 *  3) teprve pak e-mail (R1 nález 14 — vratka nesmí záviset na e-mailu), 4) obsluha. Vše idempotentní (klíč = id vratky). */ export async function withdrawn(h, d) {
  const ref = await loadRefund(h.sb, d.refund_id);
  if (h.stripe) {
    const r = await stopAllStripeSubs(h.stripe, h.sub, h.customer, 'withdrawal');
    if (r.failed) return {
      error: 'stripe_stop'
    };
  }
  let how = ref && ref.method !== 'card' ? 'Vraťte ručně a potvrďte ve Velínu' : 'Vráceno kartou automaticky';
  if (ref && ref.method === 'card' && h.stripe) {
    const res = await refundCardRow(h.sb, h.stripe, ref);
    if (res === 'failed') how = 'Vratku kartou se NEPODAŘILO provést — vraťte ručně ve Stripe a potvrďte ve Velínu';
  } else if (ref && ref.method === 'crypto') {
    how = cryptoRefundHow(await cryptoRefundFor(h, ref));
  }
  const method = String(ref?.method || h.sub.pay_channel);
  const res = await h.mail('subscription_withdrawn', {
    used_amount: fmtCzk(d.used_part ?? 0, h.lang),
    refund_amount: fmtCzk(d.refund ?? 0, h.lang),
    refund_how: lineOf(h, HOW[method] || '_how_bank')
  });
  if (res !== 'ok') return res;
  await adminNotice('Odstoupení od předplatného', [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Vratka',
      fmtCzk(d.refund ?? 0)
    ],
    [
      'Způsob',
      method
    ],
    [
      'Co dál',
      how
    ]
  ]);
  return 'ok';
}
/** Událost `late_payment_refund` nese KAŽDOU vratku založenou SQL (odmítnutá platba, dvojí platba, přeplatek…). */ const REFUND_SUBJECT = {
  overpayment: 'Přeplatek předplatného — vratka',
  duplicate: 'Dvojí platba předplatného — vratka',
  renewal_unused: 'Zaplacené další období předplatného se nepoužilo — vratka'
};
export async function lateRefund(h, e) {
  const ref = await loadRefund(h.sb, (e.data || {}).refund_id);
  if (!ref || ![
    'pending',
    'failed'
  ].includes(String(ref.status))) return 'ok';
  if (ref.method === 'card') {
    // webhook vrací hned z konkrétního dokladu; když to nestihl, chvíli počkat a pak vrátit tady / obsluha
    // (platbu objednávky kartou — závod souběžných objednávek, FK3 — nevrací nikdo jiný → hned)
    if (!ref.order_id && Date.now() - Date.parse(String(e.created_at)) < 15 * 60e3) return 'defer';
    if (h.stripe) await refundCardRow(h.sb, h.stripe, ref);
    const again = await loadRefund(h.sb, String(ref.id));
    if (again?.status === 'sent') return 'ok';
  }
  let next = 'Vraťte ji a potvrďte ve Velínu → Předplatné → Vratky';
  if (ref.method === 'crypto') {
    next = cryptoRefundHow(await cryptoRefundFor(h, ref));
  }
  await adminNotice(REFUND_SUBJECT[String(ref.reason)] || 'Platbu předplatného nešlo použít — vratka', [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Částka',
      fmtCzk(ref.amount)
    ],
    [
      'Způsob',
      String(ref.method)
    ],
    [
      'Důvod',
      String(ref.note || ref.reason)
    ],
    [
      'Co dál',
      next
    ]
  ]);
  return 'ok';
}
export async function refundSent(h, d) {
  const ref = await loadRefund(h.sb, d.refund_id);
  return await h.mail('subscription_refund_sent', {
    amount: fmtCzk(ref?.amount ?? d.amount ?? 0, h.lang)
  });
}
export async function staffOnly(h, e, subject) {
  await adminNotice(subject, [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Detail',
      JSON.stringify(e.data || {}).slice(0, 400)
    ]
  ]);
  return 'ok';
}
