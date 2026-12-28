// ===== webhook-receiver/subscription-events.ts =====
// MotoGo24 Předplatné — události Stripe Subscription (P2b §2–6, P11b 4.4–4.8, 5.2; P13 B3, B5, C2, A7). Vrací Response
// pro události, které patří předplatnému, jinak null (→ dosavadní zpracování beze změny). NEČINNÉ bez SQL předplatného:
// `subAvailable` = false → null pro vše. Každá větev končí definovaným stavem: zapsáno / vráceno / upozornění obsluze /
// 500 (Stripe doručí znovu). Opakované doručení a libovolné pořadí událostí nic nezdvojí (idempotence drží SQL podle
// čísla dokladu, kroky ve Stripe mají klíče).
import { isMissing, kickCron, rpc, subAvailable, subLog } from '../_shared/subscription/core.ts';
import { belongsToInvoice, classifyInvoice, invoiceInfo, isOutOfBand, isRebindInvoice, isSwitchInvoice, stopStripeSub } from '../_shared/subscription/stripe.ts';
import { loadRefund, refundCardRow } from '../_shared/subscription/refund.ts';
import { syncDiscount, zeroInvoice } from '../_shared/subscription/discount-sync.ts';
import { adminNoticeOnce } from '../_shared/subscription/mail.ts';
import { BIND_PURPOSES, bindCard } from './subscription-switch.ts';
import { handleReversal, REVERSAL_TYPES } from './subscription-reversals.ts';
import { checkoutDone, invoiceFailed, subDeleted } from './subscription-life.ts';
import { afterPaid, clearNext, duplicate, findRow, invMd, ok, refundFromInvoice, retry } from './subscription-wh-util.ts';
const SUB_TYPES = new Set([
  'invoice.paid',
  'invoice.payment_succeeded',
  'invoice.payment_failed',
  'customer.subscription.updated',
  'customer.subscription.deleted'
]);
/** Je PaymentIntent / Charge platbou faktury předplatného (i v novém API bez pole `invoice`)? */ export function isInvoicePayment(o) {
  if (belongsToInvoice(o)) return true;
  const md = o.metadata || {};
  return !Object.keys(md).length && /^Subscription (creation|update|cycle)/i.test(String(o.description || ''));
}
async function invoicePaid(sb, stripe, inv) {
  const info = invoiceInfo(inv);
  const row = await findRow(sb, info, inv);
  if (!row) {
    await subLog(sb, 'invoice_unknown_sub', 'warning', {
      invoice: info.id,
      sub: info.subId
    });
    // doklad nese naši značku, ale řádek neexistuje → peníze bez předplatného: rozhodne obsluha
    const claimed = info.md.mg_sub_id || invMd(inv).mg_sub_id;
    if (claimed && info.paidCzk > 0) {
      await adminNoticeOnce(sb, null, 'unknown:' + info.id, 'Platba předplatného, které v systému není — zkontrolujte a vraťte ve Stripe', [
        [
          'Doklad Stripe',
          info.id
        ],
        [
          'Částka',
          `${info.paidCzk} Kč`
        ],
        [
          'Předplatné (značka)',
          String(claimed)
        ]
      ]);
    }
    return ok({
      ignored: 'unknown_subscription'
    });
  }
  if (info.currency && info.currency !== 'czk') {
    await subLog(sb, 'invoice_non_czk', 'error', {
      invoice: info.id,
      currency: info.currency,
      sub: row.id
    });
    await adminNoticeOnce(sb, String(row.id), 'non_czk:' + info.id, 'Platba předplatného v jiné měně než CZK — nezapsána, zkontrolujte', [
      [
        'Předplatné',
        String(row.number)
      ],
      [
        'Faktura',
        info.id
      ],
      [
        'Měna',
        info.currency.toUpperCase()
      ]
    ]);
    return ok({
      ignored: 'non_czk'
    });
  }
  // zaplaceno převodem / kryptem / hotově a doklad jen srovnán (P13 B5) → kartu jsme nestrhli, platba už je zapsaná
  if (isOutOfBand(inv)) return ok({
    ignored: 'out_of_band'
  });
  const paidAt = Number(inv.status_transitions?.paid_at || 0);
  const paidIso = paidAt ? new Date(paidAt * 1000).toISOString() : new Date().toISOString();
  if (info.paidCzk <= 0) {
    // doklad na 0 Kč se ignoruje — kromě prvního dokladu koupě, jejíž první splátku celou pokryl slevový kód / poukaz
    const z = await zeroInvoice(sb, stripe, row, info, paidIso);
    return ok(z ? {
      subscription: 'activate',
      zero: true,
      result: z
    } : {
      ignored: 'zero'
    });
  }
  const upPlan = invMd(inv).mg_upgrade;
  const sw = !upPlan && isSwitchInvoice(row, info);
  const rb = !upPlan && isRebindInvoice(row, info);
  const unbound = rb ? row.stripe_subscription_id !== info.subId : !(row.next_pay_channel === 'card' || row.stripe_subscription_id === info.subId);
  if ((sw || rb) && info.subId && BIND_PURPOSES.has(String(info.md.mg_purpose)) && unbound) {
    // první doklad dorazil dřív než checkout.session.completed → vazbu karty zapsat teď
    const b = await bindCard(sb, stripe, {
      subId: String(row.id),
      customer: info.customer,
      stripeSub: info.subId,
      prevSub: info.md.mg_prev_sub,
      purpose: String(info.md.mg_purpose)
    });
    if (b === 'retry') return retry('bind_card');
    if (b === 'rejected') {
      await refundFromInvoice(sb, stripe, row, info, 'late_payment', 'bind_rejected ' + info.id);
      return ok({
        subscription: 'bind_rejected'
      });
    }
  }
  const kind = upPlan ? 'upgrade' : classifyInvoice(row, info);
  let r;
  if (kind === 'duplicate') {
    await duplicate(sb, stripe, row, info);
    return ok({
      subscription: 'duplicate'
    });
  }
  if (kind === 'ignore') return ok({
    ignored: 'subscription_invoice'
  });
  if (kind === 'activate') {
    r = await rpc(sb, 'subscription_activate', {
      p_id: row.id,
      p_method: 'card',
      p_amount: info.paidCzk,
      p_stripe_invoice_id: info.id,
      p_order_id: null,
      p_stripe_subscription_id: info.subId,
      p_paid_at: paidIso
    });
  } else if (kind === 'upgrade') {
    r = await rpc(sb, 'subscription_apply_upgrade', {
      p_id: row.id,
      p_plan: upPlan || String(info.md.mg_next).slice(8),
      p_amount: info.paidCzk,
      p_method: 'card',
      p_stripe_invoice_id: info.id,
      p_order_id: null
    });
  } else {
    r = await rpc(sb, 'subscription_record_payment', {
      p_id: row.id,
      p_kind: kind,
      p_amount: info.paidCzk,
      p_method: 'card',
      p_stripe_invoice_id: info.id,
      p_order_id: null,
      p_paid_at: paidIso,
      p_stripe_payment_intent_id: info.piId
    });
  }
  if (r.missing) return ok({
    ignored: 'sql_missing'
  });
  if (r.error) {
    // neznámá chyba SQL: nic se nezapsalo → Stripe doručí znovu (až 3 dny); obsluha se dozví hned (jednou)
    await subLog(sb, 'invoice_paid_' + kind, 'error', {
      invoice: info.id,
      sub: row.id
    }, r.error);
    await adminNoticeOnce(sb, String(row.id), 'sql_error:' + info.id, 'Platbu předplatného se nepodařilo zapsat — systém to zkouší znovu', [
      [
        'Předplatné',
        String(row.number)
      ],
      [
        'Doklad Stripe',
        info.id
      ],
      [
        'Částka',
        `${info.paidCzk} Kč`
      ],
      [
        'Chyba',
        r.error.slice(0, 200)
      ]
    ]);
    return retry(r.error);
  }
  const d = r.data || {};
  if (kind === 'upgrade' && !upPlan) await clearNext(stripe, info.subId);
  if (d.success === false) {
    const err = String(d.error || '');
    if (d.refund_id) {
      // SQL platbu odmítlo a zapsalo vratku (zaniklý pending, předplatné nejde obnovit — `sub_not_revived`…) → vrátit hned
      const ref = await loadRefund(sb, String(d.refund_id));
      if (ref) await refundCardRow(sb, stripe, ref, [
        info.id
      ]);
      // předplatné neběží a běžet nebude → Stripe už nesmí strhávat další doklady
      if (info.subId && (err === 'sub_not_revived' || err === 'not_active' || kind === 'activate' && info.subId !== row.stripe_subscription_id)) {
        await stopStripeSub(stripe, info.subId, err || 'rejected');
      }
    } else if (kind === 'activate' && err === 'not_pending' && info.subId && info.subId !== row.stripe_subscription_id) {
      await stopStripeSub(stripe, info.subId, 'late_activation');
    } else if (err && d.already !== true) {
      // peníze strženy, SQL je nepřijalo a vratku nezaložilo → nesmí zapadnout: rozhodne obsluha
      await adminNoticeOnce(sb, String(row.id), 'unapplied:' + info.id, 'Platba předplatného kartou se nezapsala — zapište ji ručně nebo vraťte', [
        [
          'Předplatné',
          String(row.number)
        ],
        [
          'Doklad Stripe',
          info.id
        ],
        [
          'Částka',
          `${info.paidCzk} Kč`
        ],
        [
          'Důvod',
          err
        ],
        [
          'Druh',
          kind
        ]
      ]);
    }
  } else if (d.already !== true) {
    // přijatá platba s přeplatkem (SQL založilo vratku `overpayment`) → vrátit hned z téhož dokladu
    if (d.refund_id) {
      const ref = await loadRefund(sb, String(d.refund_id));
      if (ref) await refundCardRow(sb, stripe, ref, [
        info.id
      ]);
    }
    await afterPaid(sb, stripe, row, info, kind);
    await syncDiscount(sb, stripe, String(row.id)) // sleva z kódu: kupón další splátky / konec slevy (nečinné bez kódu)
    ;
  }
  await subLog(sb, 'invoice_paid_' + kind, d.success === false ? 'warning' : 'ok', {
    invoice: info.id,
    sub: row.id,
    revived: d.revived === true,
    result: d
  });
  return ok({
    subscription: kind,
    revived: d.revived === true,
    result: d
  });
}
/** Hlavní vstup — volá index.ts hned po ověření podpisu a zápisu „webhook_received“. */ export async function handleSubscriptionEvent(sb, stripe, event) {
  const t = event.type;
  const o = event.data?.object || {};
  const isCheckout = t === 'checkout.session.completed' && (o.mode === 'subscription' || (o.metadata || {}).type === 'subscription');
  const isRev = REVERSAL_TYPES.has(t);
  const isPay = (t === 'payment_intent.succeeded' || t === 'payment_intent.payment_failed' || t === 'charge.succeeded') && isInvoicePayment(o);
  if (!isCheckout && !isPay && !isRev && !SUB_TYPES.has(t)) return null;
  if (!await subAvailable(sb)) return null;
  try {
    let res;
    if (isRev) res = await handleReversal(sb, stripe, t, o, isInvoicePayment);
    else if (isCheckout) res = await checkoutDone(sb, stripe, o);
    else if (isPay) return ok({
      ignored: 'subscription_invoice_payment'
    }) // výnos faktur řeší invoice.* (P11b 4.4)
    ;
    else if (t === 'invoice.paid' || t === 'invoice.payment_succeeded') {
      if (!invoiceInfo(o).subId && !invMd(o).mg_sub_id) return null;
      res = await invoicePaid(sb, stripe, o);
    } else if (t === 'invoice.payment_failed') {
      if (!invoiceInfo(o).subId && !invMd(o).mg_sub_id) return null;
      res = await invoiceFailed(sb, stripe, o);
    } else if (t === 'customer.subscription.deleted') res = await subDeleted(sb, o);
    else {
      await subLog(sb, 'stripe_sub_updated', 'ok', {
        stripe: o.id,
        status: o.status,
        cancel_at: o.cancel_at
      });
      return ok({
        subscription: 'updated'
      });
    }
    if (res && res.status === 200) await kickCron() // e-maily a srovnání Stripe hned, ne až za hodinu (R1 nález 23)
    ;
    return res;
  } catch (e) {
    const msg = e.message;
    if (isMissing({
      message: msg
    })) return null;
    await subLog(sb, 'webhook_error', 'error', {
      type: t,
      id: event.id
    }, msg);
    return retry(msg);
  }
}
