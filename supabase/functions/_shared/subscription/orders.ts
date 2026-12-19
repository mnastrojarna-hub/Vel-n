// ===== _shared/subscription/orders.ts =====
// Objednávky předplatného (převod / krypto / jednorázová karta) — úklid a vyhodnocení po zaplacení (P13 B5, C2, A7):
//  • `cancelOpenSubOrders` — peníze přišly jinou cestou (karta přes Stripe, jiná objednávka) → otevřené objednávky
//    téhož účelu se zruší (QR požadavek, krypto požadavek, Checkout session), aby zákazník neplatil dvakrát;
//  • `afterSubOrderPaid` — háček v confirmShopPayment (karta, fio-sync, krypto): pozná objednávku předplatného,
//    zjistí, zda SQL platbu přijalo / předplatné obnovilo / odmítlo (`sub_not_revived` → vratka), a hned spustí
//    subscription-cron (e-maily a srovnání Stripe nečekají na hodinový tick).
// Bez SQL předplatného (chybí sloupce) nic nedělá. Nikdy nevyhodí.
import { isMissing, kickCron, subLog } from './core.ts';
import { expireCheckout, markSessionClosed } from './order-sessions.ts';
import { parseRefundNote } from './refund.ts';
/** Krypto platba už je na cestě (viděná v síti) — takovou objednávku nerušíme. */ const CRYPTO_IN_FLIGHT = [
  'detected',
  'review'
];
export async function cancelOpenSubOrders(sb, stripe, subId, purposes, why, exceptOrderId) {
  let n = 0;
  try {
    const { data, error } = await sb.from('shop_orders').select('id, stripe_session_id, subscription_purpose, subscription_meta').eq('subscription_id', subId).eq('payment_status', 'pending').in('subscription_purpose', purposes).not('status', 'in', '(cancelled,refunded)');
    if (error) return 0;
    for (const o of data || []){
      const oid = String(o.id);
      if (exceptOrderId && oid === exceptOrderId) continue;
      let inFlight = false;
      try {
        const { data: c } = await sb.from('crypto_payment_requests').select('id, status').eq('order_id', oid).in('status', CRYPTO_IN_FLIGHT).limit(1);
        inFlight = !!c?.length;
      } catch  {}
      if (inFlight) {
        await subLog(sb, 'order_cancel_skipped_in_flight', 'warning', {
          subscription_id: subId,
          order_id: oid,
          why
        });
        continue;
      }
      for (const [table, fn] of [
        [
          'bank_payment_requests',
          'cancel_bank_payment_request'
        ],
        [
          'crypto_payment_requests',
          'cancel_crypto_payment_request'
        ]
      ]){
        try {
          const { data: r } = await sb.from(table).select('id').eq('order_id', oid).eq('status', 'pending').limit(1);
          if (r?.length) await sb.rpc(fn, {
            p_request_id: r[0].id,
            p_note: 'předplatné: ' + why
          });
        } catch  {}
      }
      const ses = String(o.stripe_session_id || '');
      const now = new Date().toISOString();
      try {
        await sb.from('shop_orders').update({
          status: 'cancelled',
          cancelled_at: now
        }).eq('id', oid).eq('payment_status', 'pending');
        n++;
      } catch  {}
      // otevřená platební stránka Stripe pryč (FK3); nepodaří-li se teď, dokončí to úklid v subscription-cron
      if (ses.startsWith('cs_')) await markSessionClosed(sb, oid, o.subscription_meta, await expireCheckout(stripe, ses), now);
    }
  } catch  {}
  if (n) await subLog(sb, 'orders_cancelled', 'ok', {
    subscription_id: subId,
    purposes,
    why,
    count: n
  });
  return n;
}
/** Důvody vratky, které znamenají „platbu nešlo použít“ (přeplatek `overpayment` ani `renewal_unused` to nejsou — FS6b). */ const REJECT_REASONS = [
  'late_payment',
  'duplicate'
];
/** Co SQL udělalo se zaplacenou objednávkou předplatného. Zdroj: `shop_orders.subscription_meta.applied / result`
 *  (zapisuje `_sub_order_apply`); bez něj (SQL platbu ještě nezapsalo / starší SQL) řádek vratky s důvodem odmítnutí
 *  a události. null = není to objednávka předplatného. */ export async function subOrderOutcome(sb, orderId) {
  let o = null;
  try {
    let q = await sb.from('shop_orders').select('id, subscription_id, subscription_purpose, subscription_meta').eq('id', orderId).maybeSingle();
    if (q.error) q = await sb.from('shop_orders').select('id, subscription_id, subscription_purpose').eq('id', orderId).maybeSingle();
    if (q.error) return null // sloupce chybí (SQL nenasazené) / chyba → dnešní chování
    ;
    o = q.data;
  } catch  {
    return null;
  }
  if (!o?.subscription_id || !o.subscription_purpose) return null;
  const out = {
    subscription_id: String(o.subscription_id),
    purpose: String(o.subscription_purpose),
    state: 'applied'
  };
  const meta = o.subscription_meta || {};
  const res = meta.result && typeof meta.result === 'object' ? meta.result : null;
  if ('applied' in meta && res) {
    if (res.success === true) return {
      ...out,
      state: res.revived === true && out.purpose !== 'annual' ? 'revived' : 'applied'
    };
    const error = String(res.error || '');
    // odmítnutá platba s vratkou (`sub_not_revived`, `duplicate`, `no_debt`, `nothing_to_pay`…) → klient ví, že se peníze vrátí
    if (res.refund_id || error === 'sub_not_revived') return {
      ...out,
      state: 'not_revived',
      error: error || 'sub_not_revived',
      code: res.code != null ? String(res.code) : null
    };
    return {
      ...out,
      state: 'unknown',
      ...error ? {
        error
      } : {}
    };
  }
  try {
    const { data: ref } = await sb.from('subscription_refunds').select('id, reason, note, status').eq('order_id', orderId).in('reason', REJECT_REASONS).not('status', 'eq', 'cancelled').limit(1);
    if (ref?.length) {
      const n = parseRefundNote(ref[0].note);
      return {
        ...out,
        state: 'not_revived',
        error: n.error || 'sub_not_revived',
        code: n.code
      };
    }
  } catch (e) {
    if (!isMissing({
      message: e.message
    })) out.state = 'unknown';
  }
  try {
    const { data: ev } = await sb.from('subscription_events').select('id, type').eq('subscription_id', out.subscription_id).in('type', [
      'revived',
      'order_paid_failed'
    ]).eq('data->>order_id', orderId).limit(2);
    const types = (ev || []).map((e)=>String(e.type));
    if (types.includes('order_paid_failed')) out.state = 'unknown';
    else if (types.includes('revived') && out.purpose !== 'annual') out.state = 'revived';
  } catch  {}
  return out;
}
/** Háček po potvrzení platby objednávky (jen PRVNÍ potvrzení — duplicitní doručení sem nedojde). */ export async function afterSubOrderPaid(sb, stripe, orderId) {
  const out = await subOrderOutcome(sb, orderId);
  if (!out) return null;
  // stejný účel zaplacený jednou → ostatní otevřené objednávky téhož účelu pryč (dvě záložky, QR + krypto)
  const same = out.purpose === 'installments' || out.purpose === 'accelerated' ? [
    'installments',
    'accelerated'
  ] : [
    out.purpose
  ];
  await cancelOpenSubOrders(sb, stripe, out.subscription_id, same, 'zaplaceno objednávkou ' + orderId.slice(-8), orderId);
  await subLog(sb, 'order_paid_' + out.state, out.state === 'applied' || out.state === 'revived' ? 'ok' : 'warning', {
    order_id: orderId,
    subscription_id: out.subscription_id,
    purpose: out.purpose,
    error: out.error ?? null,
    code: out.code ?? null
  });
  await kickCron();
  return out;
}
