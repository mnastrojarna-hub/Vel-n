// ===== subscription-cron/dispatch.ts — událost → krok (e-mail / Stripe / obsluha), P12 §5.1 + P13 =====
import { accelerated, activated, debtPaid, dunning, installment, paymentFailed, renewalCharge, renewalPaid, renewed, resend, suspended, upgraded } from './pay-events.ts';
import { autoRenewOff, autoRenewOn, conflict, ended, lateRefund, refundSent, renewalNotice, renewalStop, renewalUnstop, replaced, staffOnly, withdrawn } from './life-events.ts';
import { cardLost, nextPlanSet, revived, switchRequest } from './sync-events.ts';
import { cryptoPartial, renewalShortfall, stripeVoid, switchUnbound, tickError } from './staff-events.ts';
export async function dispatch(h, e) {
  const d = e.data || {};
  switch(String(e.type)){
    case 'activated':
      return await activated(h);
    case 'replaced':
    case 'pending_expired':
    case 'pending_cancelled':
      return await replaced(h, e);
    case 'payment_installment':
      return await installment(h);
    case 'payment_debt':
    case 'payment_accelerated':
      return await debtPaid(h, e);
    case 'payment_failed':
      return await paymentFailed(h, e);
    case 'dunning_reminder':
      return await dunning(h, e);
    case 'suspended':
      return await suspended(h, e, 'subscription_suspended');
    case 'final_notice':
      return await suspended(h, e, 'subscription_final_notice');
    case 'accelerated':
      return await accelerated(h, e);
    case 'renewal_notice':
      return await renewalNotice(h, d);
    case 'renewal_stop':
      return await renewalStop(h);
    case 'renewal_unstop':
    case 'renewal_resume':
    case 'unschedule':
      return await renewalUnstop(h);
    case 'renewal_charge':
      return await renewalCharge(h, e);
    case 'renewal_paid':
      return await renewalPaid(h);
    case 'renewal_failed':
      return await h.mail('subscription_renewal_failed', {
        grace_until: h.vars.ends_at
      });
    case 'renewed':
      return await renewed(h);
    case 'revived':
      return await revived(h, e);
    case 'ended':
    case 'admin_end':
    case 'admin_cancel':
      return await ended(h);
    case 'conflict':
      return await conflict(h, e);
    case 'withdrawn':
      return await withdrawn(h, d);
    case 'upgraded':
      return await upgraded(h, e);
    case 'auto_renew_on':
      return await autoRenewOn(h, d);
    case 'auto_renew_off':
      return await autoRenewOff(h);
    case 'next_plan_set':
      return await nextPlanSet(h);
    case 'switch_monthly_request':
      return await switchRequest(h);
    case 'billing_set':
      return d.needs_card === true ? await switchRequest(h) : await nextPlanSet(h);
    case 'card_lost':
      return await cardLost(h, e);
    case 'resend_contract':
      return await resend(h, 'contract');
    case 'resend_confirmation':
      return await resend(h, 'confirmation');
    case 'resend_payment_request':
      return await resend(h, 'payment_request');
    case 'late_payment_refund':
      return await lateRefund(h, e);
    case 'refund_sent':
      return await refundSent(h, d);
    case 'order_paid_failed':
      return await staffOnly(h, e, 'Platba objednávky předplatného se nepromítla — zkontrolujte');
    case 'refund_crypto_partial':
      return await cryptoPartial(h, e);
    case 'tick_error':
      return await tickError(h, e);
    case 'renewal_shortfall':
      return await renewalShortfall(h, e);
    case 'switch_unbound':
      return await switchUnbound(h, e);
    case 'stripe_void_invoice':
      return await stripeVoid(h, e);
    case 'discount_conflict':
      return await staffOnly(h, e, 'Slevový kód / poukaz předplatného nešel zapsat jako použitý (mezitím uplatněn jinde) — zkontrolujte');
    // vědomě bez kroku: kroky ve Stripe dělá webhook hned při vazbě karty (switch_bound, card_bound), stav vidí zákazník
    // ve správě (early_start), ostatní jsou jen záznam (SQL je posílá bez `notify`, sem běžně nedojdou)
    case 'switch_bound':
    case 'card_bound':
    case 'early_start':
    case 'payment_reversed':
    case 'not_revived':
    case 'refund_crypto_linked':
    case 'staff_alert':
      return 'ok';
    default:
      return 'ok' // neznámý typ nikdy nezůstane ve frontě (žádné opakování, žádné upozornění)
      ;
  }
}
