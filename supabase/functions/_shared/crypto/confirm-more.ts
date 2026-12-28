// ===== _shared/crypto/confirm-more.ts =====
// Potvrzení objednávky e-shopu / poukazu a doplatku úpravy rezervace zaplacených kryptoměnou (K3 §4).
//   shop_order     confirmShopPayment(…, 'crypto') = stejná rutina jako karta / převod (poukaz vznikne až teď)
//   booking_change applyPaidExtension = stejný zápis změny jako po kartě; nejde-li změnu provést, rezervace
//                  zůstane beze změny a peníze vrací OBSLUHA (handlePaidChangeFailure, autoRefund:false) —
//                  vzor fio-sync/confirm-change.ts.
import { confirmShopPayment } from '../../webhook-receiver/payment-confirmers.ts';
import { applyPaidExtension } from '../extension-apply.ts';
import { changeKindOf, handlePaidChangeFailure } from '../paid-change-failure.ts';
import { markPaidAfterChange } from '../paid-change-guard.ts';
import { changed, closed, dup, otherPaid, overpaid, refOf, short } from './confirm.ts';
export async function confirmOrder(c, r) {
  const { sb } = c;
  const oId = String(r.order_id);
  const { data: o, error } = await sb.from('shop_orders').select('id, order_number, status, payment_status, payment_method, total').eq('id', oId).maybeSingle();
  if (error) return {
    status: 'retry',
    note: 'shop_orders: ' + error.message
  };
  const what = 'Objednávka ' + String(o?.order_number || '#' + short(oId));
  if (!o) return closed(what, 'smazaná');
  if (o.payment_status === 'paid') {
    if (o.payment_method === 'crypto' && !await otherPaid(c, r)) return {
      status: 'paid',
      note: 'už potvrzeno (opakované zpracování)'
    };
    return dup(what);
  }
  const st = String(o.status || '');
  if ([
    'cancelled',
    'refunded',
    'returned'
  ].includes(st)) return closed(what, st);
  const total = Math.round((Number(o.total) || 0) * 100) / 100;
  const paid = Number(r.amount_czk) || 0;
  if (paid + 1 < total && r.result?.accept_underpaid !== true) return changed(what, paid, total);
  await confirmShopPayment(sb, oId, refOf(r), null, 'crypto');
  const { data: post, error: postErr } = await sb.from('shop_orders').select('payment_status').eq('id', oId).maybeSingle();
  if (postErr || post?.payment_status !== 'paid') {
    // confirmShopPayment chyby jen loguje → ověřit výsledek; nepotvrzeno = zkusit znovu při dalším běhu
    return {
      status: 'retry',
      note: 'confirm_shop_payment: objednávka se nepotvrdila' + (postErr ? ' (' + postErr.message + ')' : '')
    };
  }
  try {
    await sb.from('admin_audit_log').insert({
      admin_id: null,
      action: 'shop_order_payment_confirmed_crypto',
      entity_type: 'shop_order',
      entity_id: oId,
      new_data: {
        request_id: r.id,
        asset: r.asset,
        amount_czk: r.amount_czk,
        received_crypto: r.received_crypto,
        ref: refOf(r),
        method: 'crypto'
      }
    });
  } catch  {}
  return {
    status: 'paid',
    ...overpaid(paid, total)
  };
}
export async function confirmChange(c, r) {
  const { sb } = c;
  const bId = String(r.booking_id);
  const bn = '#' + short(bId);
  const payRef = refOf(r);
  const paidCzk = Number(r.amount_czk) || 0;
  let res;
  try {
    res = await applyPaidExtension(sb, {
      bookingId: bId,
      chg: String(r.chg || ''),
      srv: r.srv ?? null,
      paidCzk,
      payRef,
      rounding: 0,
      since: r.created_at ?? null,
      via: 'webhook'
    });
  } catch (e) {
    res = {
      state: 'retry',
      code: 'apply_exception',
      detail: e.message
    };
  }
  if (res.state === 'retry') return {
    status: 'retry',
    note: `úprava rezervace: ${res.code}${res.detail ? ' — ' + res.detail : ''}`
  };
  if (res.state === 'applied' || res.state === 'already_applied') {
    await markPaidAfterChange(sb, bId, 'crypto');
    return {
      status: 'paid',
      result: {
        state: res.state,
        new_booking_id: res.newBookingId ?? null,
        total_price: res.totalPrice ?? null
      }
    };
  }
  if (res.state === 'duplicate') {
    return {
      status: 'review',
      reason: 'duplicate',
      result: {
        state: 'duplicate',
        other: res.otherRef
      },
      note: 'úpravu už zapsala jiná platba — vraťte',
      ops: {
        title: 'úprava už je zaplacená jinou platbou',
        text: `Tutéž úpravu rezervace <strong>${bn}</strong> už zapsala jiná platba (${res.otherRef}). Tato platba kryptoměnou je navíc — vraťte ji zákazníkovi.`
      }
    };
  }
  // failed / no_payload → rezervace beze změny, peníze vrací obsluha (záznam + e-mail: paid-change-failure)
  const code = res.state === 'failed' ? res.code : 'change_failed';
  const reason = res.state === 'failed' ? res.reason : 'no_payload';
  await handlePaidChangeFailure(sb, {
    bookingId: bId,
    payRef,
    paidCzk,
    code,
    reason,
    via: 'crypto-sync',
    autoRefund: false,
    review: res.state === 'failed' && res.manual === true,
    kind: changeKindOf(String(r.chg || ''))
  });
  return {
    status: 'failed',
    reason: 'change_failed',
    result: {
      state: 'failed',
      code,
      reason
    },
    note: `úpravu nešlo provést (${reason}) — rezervace beze změny, vraťte platbu`,
    ops: {
      title: 'úpravu rezervace nešlo provést',
      text: `Zákazník zaplatil kryptoměnou úpravu rezervace <strong>${bn}</strong>, ale úpravu už nešlo zapsat (${reason}). Rezervace zůstává beze změny — vraťte platbu zákazníkovi.`
    }
  };
}
