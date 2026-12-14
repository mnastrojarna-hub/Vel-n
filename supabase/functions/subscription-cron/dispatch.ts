// ===== subscription-cron/dispatch.ts — událost → krok (e-mail / Stripe / obsluha), P12 §5.1 =====
import type { Row } from '../_shared/subscription/core.ts'
import { type H, type Res } from './ctx.ts'
import { accelerated, activated, debtPaid, dunning, installment, paymentFailed, renewalCharge, renewalPaid, suspended, upgraded } from './pay-events.ts'
import { autoRenewOff, autoRenewOn, conflict, ended, lateRefund, refundSent, renewalNotice, renewalStop, replaced, staffOnly, withdrawn } from './life-events.ts'

export async function dispatch(h: H, e: Row): Promise<Res> {
  const d = (e.data || {}) as Row
  switch (String(e.type)) {
    case 'activated': return await activated(h, e)
    case 'replaced': case 'pending_expired': return await replaced(h, e)
    case 'payment_installment': return await installment(h)
    case 'payment_debt': case 'payment_accelerated': return await debtPaid(h, e)
    case 'payment_failed': return await paymentFailed(h, e)
    case 'dunning_reminder': return await dunning(h, e)
    case 'suspended': return await suspended(h, e, 'subscription_suspended')
    case 'final_notice': return await suspended(h, e, 'subscription_final_notice')
    case 'accelerated': return await accelerated(h, e)
    case 'renewal_notice': return await renewalNotice(h, d)
    case 'renewal_stop': return await renewalStop(h)
    case 'renewal_charge': return await renewalCharge(h, e)
    case 'renewal_paid': return await renewalPaid(h)
    case 'renewal_failed': return await h.mail('subscription_renewal_failed', { grace_until: h.vars.ends_at })
    case 'renewed': return await h.mail('subscription_renewed')
    case 'ended': case 'admin_end': case 'admin_cancel': return await ended(h)
    case 'conflict': return await conflict(h, e)
    case 'withdrawn': return await withdrawn(h, d)
    case 'upgraded': return await upgraded(h, e)
    case 'auto_renew_on': return await autoRenewOn(h, d)
    case 'auto_renew_off': return await autoRenewOff(h)
    case 'late_payment_refund': return await lateRefund(h, e)
    case 'refund_sent': return await refundSent(h, d)
    case 'order_paid_failed': return await staffOnly(h, e, 'Platba objednávky předplatného se nepromítla — zkontrolujte')
    default: return 'ok'          // early_start, next_plan_set… — bez e-mailu (stav vidí zákazník ve správě)
  }
}
