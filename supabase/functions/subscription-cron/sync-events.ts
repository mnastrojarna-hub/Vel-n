// ===== subscription-cron/sync-events.ts — novinky P13: obnovení pozdní platbou, opětovné odeslání, přechod na
// měsíční platbu, srovnání Stripe po platbě mimo Stripe (B5) (krypto vratky: crypto-refund-sub.ts) =====
import { addDays, annualOf, fmtCzk, fmtDate } from '../_shared/subscription/core.ts';
import { adminNotice, adminNoticeOnce } from '../_shared/subscription/mail.ts';
import { CARD_LOST_SLUG, cardLostAlreadyMailed, cardLostKey, cardLostWanted, lostHow, paidUntilOf } from '../_shared/subscription/card-lost.ts';
import { nextPeriodPrice, stopStripeSub, unscheduleEnd } from '../_shared/subscription/stripe.ts';
import { deferCharges, plusYear, repriceNoProration, settleOutOfBand } from '../_shared/subscription/stripe-sync.ts';
import { lineOf, stripeSubs } from './ctx.ts';
export async function plans(h) {
  const out = {};
  try {
    const { data } = await h.sb.from('subscription_plans').select('code, monthly_price, name');
    for (const p of data || [])out[String(p.code)] = Number(p.monthly_price || 0);
  } catch  {}
  return out;
}
/** Platba přišla JINAK než dokladem Stripe (převod, krypto, jednorázová karta, ručně) a běží kartové Stripe předplatné
 *  → srovnat Stripe, aby kartu nestrhl za totéž (P13 B5). `p` = řádek zapsané platby. */ export async function syncAfterPayment(h, kind, p) {
  if (!h.stripe || !p || p.stripe_invoice_id) return 'ok';
  const { main, pending } = await stripeSubs(h);
  const ref = `${String(p.kind || kind)}:${String(p.id || '')}`;
  if (kind === 'renewal') {
    // další období zaplacené jednorázově → karta zadaná pro měsíční platbu nového období už nesmí strhnout nic
    for (const s of pending)await stopStripeSub(h.stripe, String(s.id), 'renewal_paid_otherwise');
  }
  if (!main) return 'ok';
  const sid = String(main.id);
  const disc = Number(h.cfg.annual_discount_pct || 0);
  if (kind === 'debt' || kind === 'installment') {
    const r = await settleOutOfBand(h.stripe, sid, kind === 'debt' ? null : Number(p.amount || 0), ref);
    return r.error ? {
      error: 'stripe_oob: ' + r.error
    } : 'ok';
  }
  if (kind === 'renewal') {
    const r = await settleOutOfBand(h.stripe, sid, null, ref);
    if (r.error) return {
      error: 'stripe_oob: ' + r.error
    };
    // další stržení kartou až za období, které je právě zaplacené (před přetočením: konec + 1 rok; po něm: konec období)
    const next = h.sub.renewal_paid_at ? plusYear(addDays(String(h.sub.ends_at), 1)) : addDays(String(h.sub.ends_at), 1);
    const d = await deferCharges(h.stripe, sid, next, nextPeriodPrice(h.sub, await plans(h), disc), `sub-defer-${sid}-${String(p.id || next)}`);
    return d === 'error' ? {
      error: 'stripe_defer'
    } : 'ok';
  }
  const monthly = Number(h.sub.monthly_price || 0);
  const r = await repriceNoProration(h.stripe, sid, h.sub.billing === 'annual' ? {
    amount: annualOf(monthly, Number(h.sub.annual_discount_pct ?? disc)),
    interval: 'year'
  } : {
    amount: monthly,
    interval: 'month'
  }, `sub-reprice-${sid}-${String(p.id || '')}`);
  return r === 'error' ? {
    error: 'stripe_reprice'
  } : 'ok';
}
export async function revived(h, e) {
  const d = e.data || {};
  const note = d.new_period === true ? '_revived_new' : d.new_period === false ? '_revived_same' : '';
  const res = await h.mail('subscription_revived', {
    amount: fmtCzk(d.amount ?? 0, h.lang),
    revived_note: note ? lineOf(h, note) : ''
  });
  if (res !== 'ok') return res;
  await adminNotice('Předplatné obnoveno pozdní platbou', [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Částka',
      fmtCzk(d.amount ?? 0)
    ],
    [
      'Období',
      `${fmtDate(h.sub.starts_at)} – ${fmtDate(h.sub.ends_at)}`
    ],
    ...d.difference ? [
      [
        'Rozdíl proti ceně',
        `${fmtCzk(d.difference)} — viz pohledávky / vratky předplatného`
      ]
    ] : []
  ]);
  return 'ok';
}
/** Výzva k zadání karty pro měsíční platbu dalšího období (obsluha nastavila měsíční platbu — P13 C3). */ export async function switchRequest(h) {
  if (h.sub.next_pay_channel === 'card') return 'ok' // karta už je zadaná
  ;
  const price = nextPeriodPrice({
    ...h.sub,
    next_billing: 'monthly'
  }, await plans(h), Number(h.cfg.annual_discount_pct || 0));
  return await h.mail('subscription_switch_monthly', {
    next_start: fmtDate(addDays(String(h.sub.ends_at), 1), h.lang),
    next_price: fmtCzk(price.amount, h.lang)
  });
}
/** Zákazník / obsluha změnili tarif nebo platbu dalšího období: karta zadaná pro měsíční platbu se srovná. */ export async function nextPlanSet(h) {
  if (!h.stripe) return 'ok';
  const { main, pending } = await stripeSubs(h);
  if (!pending.length) return 'ok';
  const monthlyNext = String(h.sub.next_billing || h.sub.billing) === 'monthly' && h.sub.next_pay_channel === 'card';
  if (!monthlyNext) {
    for (const s of pending){
      if (await stopStripeSub(h.stripe, String(s.id), 'next_plan_changed') === 'error') return {
        error: 'stripe_stop'
      };
    }
    // roční platba dalšího období zase platí → dosavadní Stripe předplatné nesmí skončit (bylo naplánováno při zadání karty)
    if (main && h.sub.auto_renew !== false && h.sub.pay_channel === 'card') {
      try {
        await unscheduleEnd(h.stripe, String(main.id));
      } catch  {}
    }
    return 'ok';
  }
  const price = nextPeriodPrice({
    ...h.sub,
    next_billing: 'monthly'
  }, await plans(h), Number(h.cfg.annual_discount_pct || 0));
  for (const s of pending){
    if (await repriceNoProration(h.stripe, String(s.id), {
      amount: price.amount,
      interval: 'month'
    }, `sub-nextplan-${s.id}-${price.amount}`) === 'error') return {
      error: 'stripe_reprice'
    };
  }
  return 'ok';
}
/** Vazba platební karty zanikla (Stripe předplatné zrušeno mimo MotoGo24) — e-mail zákazníkovi jednou (P13 F-K FK2).
 *  Událost zapisuje SQL `subscription_card_lost` (`data.which`): `current` = karta běžícího období, `next_period` = karta
 *  zadaná pro měsíční platbu dalšího období (stav se vrátil k roční platbě), `previous` = dosavadní Stripe předplatné
 *  při už zadané nové kartě (zákazník nemá co dělat → bez e-mailu). */ export async function cardLost(h, e) {
  const d = e.data || {};
  const lost = String(d.stripe_subscription_id || d.stripe_subscription || '');
  const which = String(d.which || 'current');
  // obsluha: jednou na ztrátu (stejný klíč jako upozornění z webhooku)
  await adminNoticeOnce(h.sb, String(h.sub.id), cardLostKey(lost || 'ev' + String(e.id)), 'Stripe předplatné bylo zrušeno mimo MotoGo24 — další platby kartou nepoběží', [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Stripe',
      lost || '—'
    ],
    [
      'Důvod',
      String(d.reason || 'external')
    ],
    [
      'Co dál',
      lostHow(which)
    ]
  ]);
  if (which === 'previous') return 'ok';
  const running = [
    'active',
    'suspended'
  ].includes(String(h.sub.status));
  if (which === 'next_period' ? !running || h.sub.next_pay_channel === 'card' : !cardLostWanted(h.sub)) return 'ok';
  // karta už je zadaná znovu (rebind_card doběhl dřív než tato událost) → e-mail by mátl
  const cur = String(h.sub.stripe_subscription_id || '');
  if (which !== 'next_period' && h.sub.billing === 'monthly' && cur && lost && cur !== lost) return 'ok';
  if (await cardLostAlreadyMailed(h.sb, String(h.sub.id), e.id, Date.now())) return 'ok';
  return await h.mail(CARD_LOST_SLUG, {
    paid_until: fmtDate(paidUntilOf(h.sub), h.lang)
  });
}
