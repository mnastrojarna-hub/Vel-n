// ===== subscription-cron/staff-events.ts — události finálního SQL bez e-mailu zákazníkovi (P12c §7, F-SQL FS3) =====
// Upozornění obsluze (jednou na událost) a kroky ve Stripe, které SQL jen ohlašuje:
//  • refund_crypto_partial — krypto část vratky odeslána, zbytek vrátit převodem (P13 FK4)
//  • tick_error            — hodinová úloha u předplatného selhala
//  • renewal_shortfall     — zaplacené obnovení nepokrylo cenu nového období → pohledávka
//  • switch_unbound        — zadaná karta pro měsíční platbu už neplatí → nové Stripe předplatné zastavit
//  • stripe_void_invoice   — placeno mimo Stripe → otevřené doklady Stripe srovnat / zneplatnit
import { fmtCzk } from '../_shared/subscription/core.ts';
import { adminNoticeOnce } from '../_shared/subscription/mail.ts';
import { loadRefund } from '../_shared/subscription/refund.ts';
import { stopStripeSub } from '../_shared/subscription/stripe.ts';
import { settleOutOfBand } from '../_shared/subscription/stripe-sync.ts';
const dataOf = (e)=>e.data || {};
export async function cryptoPartial(h, e) {
  const d = dataOf(e);
  const ref = await loadRefund(h.sb, d.refund_id);
  if (ref && ![
    'pending',
    'failed'
  ].includes(String(ref.status))) return 'ok' // obsluha zbytek mezitím vyřídila
  ;
  const covered = Number(d.covered_czk || 0), uncovered = Number(d.uncovered_czk || 0);
  await adminNoticeOnce(h.sb, String(h.sub.id), 'crypto_partial:' + String(d.refund_id || e.id), 'Krypto vratka předplatného nepokryla celou částku — zbytek vraťte převodem', [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Vratka celkem',
      fmtCzk(ref?.amount ?? covered + uncovered)
    ],
    [
      'Kryptem odesláno',
      fmtCzk(covered)
    ],
    [
      'Převodem zbývá',
      fmtCzk(uncovered)
    ],
    [
      'Co dál',
      'Vyžádejte si od zákazníka číslo účtu, pošlete zbytek převodem a vratku potvrďte ve Velínu → Předplatné → Vratky (zůstává otevřená)'
    ]
  ]);
  return 'ok';
}
export async function tickError(h, e) {
  await adminNoticeOnce(h.sb, String(h.sub.id), 'tick_error:' + String(e.id), 'Hodinová úloha předplatného selhala — zkontrolujte', [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Chyba',
      String(dataOf(e).error || '').slice(0, 300)
    ],
    [
      'Co dál',
      'Úloha to zkusí znovu za hodinu; opakuje-li se chyba, předplatné se samo neposouvá (upomínky, obnovení, konec)'
    ]
  ]);
  return 'ok';
}
export async function renewalShortfall(h, e) {
  const d = dataOf(e);
  await adminNoticeOnce(h.sb, String(h.sub.id), 'renewal_shortfall:' + String(d.period_no ?? e.id), 'Zaplacené obnovení předplatného nepokrylo cenu nového období — vznikla pohledávka', [
    [
      'Předplatné',
      String(h.sub.number)
    ],
    [
      'Cena první platby',
      fmtCzk(d.due ?? 0)
    ],
    [
      'Zaplaceno',
      fmtCzk(d.paid ?? 0)
    ],
    [
      'Pohledávka',
      fmtCzk(d.debt ?? 0)
    ],
    [
      'Co dál',
      'Zákazník pohledávku vidí ve správě předplatného (úhrada kartou / převodem / kryptem); případně ho kontaktujte nebo ji odepište ve Velínu'
    ]
  ]);
  return 'ok';
}
/** Zadaná karta pro měsíční platbu dalšího období už neplatí (návrat k roční platbě / zásah obsluhy / ztráta karty):
 *  nové Stripe předplatné nesmí nic strhnout. Dosavadní předplatné řeší `renewal_unstop` / `next_plan_set` / `billing_set`. */ export async function switchUnbound(h, e) {
  const sid = String(dataOf(e).stripe_subscription_id || '');
  if (!h.stripe || !sid) return 'ok';
  // zákazník mezitím zadal kartu znovu a SQL vede totéž Stripe předplatné → nesahat
  if (sid === String(h.sub.stripe_subscription_id || '')) return 'ok';
  return await stopStripeSub(h.stripe, sid, 'switch_unbound') === 'error' ? {
    error: 'stripe_stop'
  } : 'ok';
}
/** Kartové předplatné zaplacené mimo Stripe: otevřené doklady se označí jako uhrazené mimo Stripe (značka `mg_oob` —
 *  webhook je nezapočítá podruhé a Stripe přestane strhávat); vyjmenované neúspěšné doklady, které zůstaly, se zneplatní. */ export async function stripeVoid(h, e) {
  if (!h.stripe) return 'ok';
  const d = dataOf(e);
  const sid = String(d.stripe_subscription_id || h.sub.stripe_subscription_id || '');
  if (d.void_open !== false && sid) {
    const r = await settleOutOfBand(h.stripe, sid, null, `void:${String(e.id)}`);
    if (r.error) return {
      error: 'stripe_oob: ' + r.error
    };
  }
  for (const id of Array.isArray(d.invoice_ids) ? d.invoice_ids : []){
    if (typeof id !== 'string' || !id.startsWith('in_')) continue;
    try {
      await h.stripe.invoices.voidInvoice(id);
    } catch  {}
  }
  return 'ok';
}
