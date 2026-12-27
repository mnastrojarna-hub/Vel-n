// ===== webhook-receiver/subscription-life.ts =====
// Události předplatného mimo zaplacený doklad: nezaplacený doklad, zánik Stripe předplatného (R1 nález 7),
// dokončený Checkout (vazba karty — přechod na měsíční platbu / nová karta, P13 B3).
import { loadSub, loadSubByStripe, rpc, subLog } from '../_shared/subscription/core.ts';
import { invoiceInfo, isSwitchInvoice, voidOpenInvoices } from '../_shared/subscription/stripe.ts';
import { adminNoticeOnce } from '../_shared/subscription/mail.ts';
import { lostHow, raiseCardLost } from '../_shared/subscription/card-lost.ts';
import { BIND_PURPOSES, bindCard } from './subscription-switch.ts';
import { clearNext, findRow, invMd, ok, retry } from './subscription-wh-util.ts';
export async function invoiceFailed(sb, stripe, inv) {
  const info = invoiceInfo(inv);
  const row = await findRow(sb, info, inv);
  if (!row || row.status === 'pending') return ok({
    ignored: row ? 'pending' : 'unknown_subscription'
  });
  if (invMd(inv).mg_upgrade) {
    // nezaplacený doplatek vyššího tarifu: nic se nemění; doklad zůstává k zaplacení na stránce Stripe (další pokus ho nahradí)
    await subLog(sb, 'upgrade_failed', 'warning', {
      invoice: info.id,
      sub: row.id
    });
    return ok({
      subscription: 'upgrade_failed'
    });
  }
  const next = String(info.md.mg_next || '');
  if (next.startsWith('upgrade:') && info.reason === 'subscription_update') {
    if (info.subId) await voidOpenInvoices(stripe, info.subId);
    await clearNext(stripe, info.subId);
    await subLog(sb, 'upgrade_failed', 'warning', {
      invoice: info.id,
      sub: row.id
    });
    return ok({
      subscription: 'upgrade_failed'
    });
  }
  // událost o neúspěchu doručená AŽ PO zaplacení téhož dokladu nesmí zaplacené předplatné označit za dlužné
  try {
    const { data } = await sb.from('subscription_payments').select('id').eq('stripe_invoice_id', info.id).eq('status', 'paid').limit(1);
    if (data?.length) return ok({
      ignored: 'already_paid'
    });
  } catch  {}
  const sw = isSwitchInvoice(row, info);
  const renewal = sw ? Number(row.period_no || 1) < Number(info.md.mg_switch_period || 0) && !row.renewal_paid_at : next === `renewal:${Number(row.period_no || 1) + 1}` || row.billing === 'annual' || Number(row.installments_paid || 0) >= 12;
  const r = await rpc(sb, 'subscription_payment_failed', {
    p_id: row.id,
    p_kind: renewal ? 'renewal' : 'installment',
    p_amount: info.dueCzk,
    p_stripe_invoice_id: info.id,
    p_due_date: null
  });
  if (r.error && !r.missing) return retry(r.error);
  await subLog(sb, 'invoice_failed', 'warning', {
    invoice: info.id,
    sub: row.id,
    attempt: info.attempt,
    renewal,
    result: r.data
  });
  return ok({
    subscription: 'payment_failed'
  });
}
/** Stripe předplatné zaniklo. Naše zastavení nese `mg_stop`; cizí zásah (zrušení ve Stripe, vyčerpané pokusy) →
 *  definovaný stav přes SQL (`subscription_card_lost`, P12c §3) + upozornění obsluze (R1 nález 7). SQL samo pozná, zda
 *  se zaniklé předplatné řádku týká (`ignored`), a zapíše událost `card_lost` → e-mail zákazníkovi pošle subscription-cron. */ export async function subDeleted(sb, obj) {
  const md = obj.metadata || {};
  const sid = String(obj.id || '');
  if (md.mg_stop) return ok({
    subscription: 'deleted_known'
  });
  const row = await loadSubByStripe(sb, sid) || (md.mg_sub_id ? await loadSub(sb, String(md.mg_sub_id)) : null);
  if (!row) return ok({
    subscription: 'deleted_unknown'
  });
  const reason = String((obj.cancellation_details || {}).reason || 'external');
  const r = await rpc(sb, 'subscription_card_lost', {
    p_id: row.id,
    p_stripe_subscription: sid,
    p_reason: reason
  });
  if (r.error && !r.missing) return retry(r.error);
  const d = r.data || {};
  if (r.missing) {
    // SQL funkci nemá → dosavadní odhad, zda se zánik předplatného týká
    const linked = String(row.stripe_subscription_id || '') === sid;
    const boundSwitch = BIND_PURPOSES.has(String(md.mg_purpose || '')) && row.next_pay_channel === 'card';
    if (![
      'active',
      'suspended'
    ].includes(String(row.status)) || !(linked || boundSwitch)) return ok({
      subscription: 'deleted'
    });
  } else if (d.success !== true || d.ignored === true) {
    // netýká se řádku (jiné / nedokončené zadání karty, opakované doručení, předplatné už neběží) → nic neposílat
    await subLog(sb, 'stripe_sub_deleted_ignored', d.success === true ? 'ok' : 'warning', {
      sub: row.id,
      stripe: sid,
      reason,
      sql: d
    });
    return ok({
      subscription: 'deleted',
      ignored: String(d.reason || d.error || '')
    });
  }
  await subLog(sb, 'stripe_sub_deleted_external', 'warning', {
    sub: row.id,
    stripe: sid,
    reason,
    sql: r.missing ? 'missing' : d
  });
  // e-mail zákazníkovi „zadejte kartu znovu“ (FK2) jde z události card_lost, kterou zapsalo SQL; jen když ji SQL
  // nezapisuje (starší SQL), zapíše ji webhook sám týmž klíčem → právě jednou
  if (r.missing || !d.which) {
    const mail = await raiseCardLost(sb, row, sid, reason);
    if (mail === 'failed') await subLog(sb, 'card_lost_mail', 'error', {
      sub: row.id,
      stripe: sid
    });
  }
  await adminNoticeOnce(sb, String(row.id), 'card_lost:' + sid, 'Stripe předplatné bylo zrušeno mimo MotoGo24 — další platby kartou nepoběží', [
    [
      'Předplatné',
      String(row.number)
    ],
    [
      'Stripe',
      sid
    ],
    [
      'Důvod',
      reason
    ],
    [
      'Co dál',
      lostHow(d.which)
    ]
  ]);
  return ok({
    subscription: 'card_lost',
    which: d.which ?? null
  });
}
export async function checkoutDone(sb, stripe, o) {
  const md = o.metadata || {};
  const purpose = String(md.purpose || '');
  await subLog(sb, 'checkout_completed', 'ok', {
    session: o.id,
    sub: o.subscription,
    md
  });
  if (!BIND_PURPOSES.has(purpose) || !md.subscription_id || !o.subscription) return ok({
    subscription: 'checkout'
  });
  const b = await bindCard(sb, stripe, {
    subId: String(md.subscription_id),
    customer: typeof o.customer === 'string' ? o.customer : null,
    stripeSub: String(typeof o.subscription === 'string' ? o.subscription : o.subscription.id),
    prevSub: md.prev_sub ? String(md.prev_sub) : null,
    purpose
  });
  return b === 'retry' ? retry('bind_card') : ok({
    subscription: purpose,
    bind: b
  });
}
