// ===== _shared/subscription/discount.ts =====
// Slevové kódy a dárkové poukazy při koupi předplatného (zadání majitele 2026-12-17) — čisté výpočty bez Stripe a bez DB.
// Zdroj pravdy je databáze: rozpis splátek po slevě (`subscriptions.discount_schedule`) počítá SQL (`_sub_discount_plan`),
// tady se jen čte. Sleva platí pro první období; obnovení a vyšší tarif jdou za běžné ceny.
// NEČINNÉ bez SQL slev: řádek bez sloupců `discount_*` = žádná sleva = dnešní chování.
import { pragueDay, pragueMidnightTs } from './core.ts';
/** Kód odmítnutí, když klient pošle kód a databáze slevy na předplatné ještě neumí (kód se NIKDY tiše nezahodí). */ export const DISCOUNT_UNSUPPORTED = 'discount_unsupported';
/** Kódy z požadavku klienta: pole nebo text oddělený čárkou / mezerou. Bez prázdných a bez opakování (velikost písmen
 *  nerozhoduje); počet neomezuje — strop hlídá SQL a odmítne ho důvodem, nic se tiše nezahazuje. */ export function parseCodes(...src) {
  const out = [];
  for (const v of src){
    const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,;]+/) : [];
    for (const x of arr){
      const c = String(x ?? '').trim();
      if (c && !out.some((o)=>o.toUpperCase() === c.toUpperCase())) out.push(c);
    }
  }
  return out;
}
const sched = (row)=>Array.isArray(row.discount_schedule) ? row.discount_schedule : [];
/** Řádek předplatného nese kód / poukaz z koupě (i po skončení slevy — pro doklady a přehled). */ export const hasDiscount = (row)=>!!row && Array.isArray(row.discount_codes) && row.discount_codes.length > 0;
/** Sleva platí pro běžící období (stejně jako SQL `_sub_discount_on`). */ export function discountOn(row) {
  return sched(row).length > 0 && Number(row.discount_total || 0) > 0 && Number(row.discount_period_no || 1) === (row.status === 'pending' ? 1 : Number(row.period_no || 1));
}
/** Splátka `seq` běžícího období: běžná cena, částka k úhradě a o kolik je nižší (stejně jako SQL `_sub_inst_amount`). */ export function instalment(row, seq) {
  const list = Number(row.monthly_price || 0);
  const e = row.billing === 'monthly' && discountOn(row) ? sched(row).find((x)=>Number(x.seq) === seq) : null;
  if (!e) return {
    list,
    amount: list,
    off: 0
  };
  const amount = Math.max(list - Number(e.discount || 0), 0) + Number(e.rounding || 0);
  return {
    list,
    amount,
    off: Math.max(list - amount, 0)
  };
}
/** První platba po slevě (stejně jako SQL `_sub_first_due`). */ export function firstDue(row) {
  if (row.billing === 'monthly') return instalment(row, 1).amount;
  if (!discountOn(row)) return Number(row.price_period || 0);
  const a = sched(row)[0]?.amount;
  return a == null ? Number(row.price_period || 0) : Number(a);
}
/** Kolik úvodních splátek celé pokryje sleva (0 Kč). */ export function leadingFree(schedule) {
  const list = (Array.isArray(schedule) ? [
    ...schedule
  ] : []).sort((a, b)=>Number(a.seq) - Number(b.seq));
  let n = 0;
  for (const e of list){
    if (Number(e.amount || 0) > 0) break;
    n++;
  }
  return n;
}
/** Datum + n měsíců jako v Postgresu (`date + interval 'n months'`: den se zkrátí na konec měsíce). */ export function addMonths(ymd, n) {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}
/** „SUBPCT10, DPSUB5000“ — kódy pro doklady, Stripe a e-maily. */ export function discountLabel(codes) {
  return (Array.isArray(codes) ? codes : []).map((c)=>String(c?.code || '')).filter(Boolean).join(', ');
}
/** Jak založit Stripe Checkout koupě se slevou. `null` = koupě bez slevy → dnešní postup beze změny.
 *  `d` = odpověď `subscription_create_pending` (first_amount, list_first, schedule, discount_codes). */ export function checkoutDiscount(d, billing, today = pragueDay()) {
  if (!Array.isArray(d.discount_codes) || !d.discount_codes.length) return null;
  const first = Number(d.first_amount || 0);
  const list = Number(d.list_first ?? d.first_amount ?? 0);
  const label = discountLabel(d.discount_codes);
  if (first > 0) return {
    unitAmount: list,
    couponOff: Math.max(Math.round((list - first) * 100) / 100, 0),
    trialEnd: null,
    leading: 0,
    label
  };
  if (billing !== 'monthly') return {
    unitAmount: list,
    couponOff: 0,
    trialEnd: null,
    leading: 0,
    label
  } // roční za 0 Kč jde bez platby
  ;
  const leading = Math.max(leadingFree(d.schedule), 1);
  return {
    unitAmount: list,
    couponOff: 0,
    trialEnd: pragueMidnightTs(addMonths(today, leading)),
    leading,
    label
  };
}
/** Kupón pro DALŠÍ splátku měsíčního předplatného (podle počtu zaplacených splátek), nebo null = žádná sleva.
 *  Splátky za 0 Kč sem nedojdou — databáze je označí za zaplacené hned (`_sub_discount_autopay`). */ export function nextCoupon(row) {
  if (row.billing !== 'monthly' || !hasDiscount(row) || !discountOn(row)) return null;
  const seq = Number(row.installments_paid || 0) + 1;
  if (seq > 12) return null;
  const i = instalment(row, seq);
  return i.off > 0 && i.amount > 0 ? {
    seq,
    off: i.off,
    period: Number(row.period_no || 1)
  } : null;
}
/** Věta pod tlačítkem Stripe Checkout, když první splátky pokrývá sleva (karta se jen uloží). */ export const TRIAL_NOTE = {
  cs: 'První splátky pokrývá tvoje sleva. Kartu teď jen uložíme, strhneme z ní až první splátku po slevě.',
  en: 'Your discount covers the first instalments. We only save your card now and charge it with the first instalment after the discount.',
  de: 'Dein Rabatt deckt die ersten Raten. Wir speichern die Karte jetzt nur und belasten sie erst mit der ersten Rate nach dem Rabatt.',
  es: 'Tu descuento cubre las primeras cuotas. Ahora solo guardamos la tarjeta y cobramos la primera cuota después del descuento.',
  fr: 'Ta remise couvre les premières mensualités. Nous enregistrons seulement ta carte et la débitons à la première mensualité après la remise.',
  nl: 'Je korting dekt de eerste termijnen. We slaan je kaart nu alleen op en schrijven pas de eerste termijn na de korting af.',
  pl: 'Twój rabat pokrywa pierwsze raty. Teraz tylko zapisujemy kartę i obciążymy ją dopiero pierwszą ratą po rabacie.',
  uk: 'Твоя знижка покриває перші платежі. Зараз ми лише збережемо картку і спишемо з неї перший платіж після знижки.'
};
