// ===== crypto-sync/refund-admin.ts =====
// Akce Velínu a serveru nad vratkami v kryptoměně (SQL 20261214b4 + d6). Rozhodnutí obsluhy = admin RPC pod JEJÍM JWT.
//   refund_open       {booking_id | order_id, amount_czk, credit_note_id?, mail?}  vratka (server / admin). Kryptem jde
//                     vrátit jen to, co kryptem přišlo → odpověď nese capped / uncovered_czk / refunds[]
//   refund_address    {refund_id, address}        adresa zadaná obsluhou (síť, formát, kontrolní součet); odpověď může
//                     nést warning:'no_checksum' (adresa 0x… bez kontroly velikosti písmen — ověřit znak po znaku)
//   refund_sent       {refund_id, txid, address, note?}   vratka odeslána NA TUTO ADRESU (liší-li se od uložené →
//                     address_changed + aktuální adresa; obsluha ji musí znovu potvrdit) → e-mail zákazníkovi
//   refund_cancel     {refund_id, note?}          zrušit otevřenou vratku (omyl / dohoda jinak)
//   refund_renew      {refund_id}                 prodloužit odkaz pro zadání adresy o 60 dní + poslat znovu
//   refund_mail       {refund_id}                 znovu poslat žádost o adresu
// Jen server (volá SQL přes pg_net, aby e-mail odešel, ať akci spustil kdokoli):
//   refund_addr_notice {refund_id, first, by}     zákazníkovi: adresa pro vrácení nastavena / změněna (M15)
//   refund_sent_mail   {refund_id}                zákazníkovi: vratka odeslána
// Když SQL e-mail zařadilo samo (`mail_queued`), akce ho neposílá podruhé.
import { validateAddress } from '../_shared/crypto/address-validate.ts';
import { isAsset } from '../_shared/crypto/assets.ts';
import { sendRefundAddrNotice } from '../_shared/crypto/mail-notice.ts';
import { contactFor, mailRefundAddress, mailRefundSent, openCryptoRefund } from '../_shared/crypto/refund.ts';
import { amountStr } from '../_shared/crypto/request.ts';
import { loadCompany } from '../_shared/company.ts';
import { callerRpc, isUuid, note, ok, refundRow } from './admin-util.ts';
/** Akce, které smí jen server (service key) — obsluha je nevolá. */ export const SERVICE_ONLY = [
  'refund_addr_notice',
  'refund_sent_mail'
];
/** Akce, které jsou rozhodnutím obsluhy — server je za ni nedělá. */ export const ADMIN_ONLY = [
  'pair',
  'pair_cross',
  'resolve',
  'fetch_tx',
  'refund_address',
  'refund_sent',
  'refund_cancel',
  'refund_renew'
];
async function addrNotice(a, f, body) {
  if (!isAsset(f.asset) || !f.address) return false;
  const c = await contactFor(a.sb, {
    bookingId: f.booking_id,
    orderId: f.order_id
  });
  if (!c) return false;
  let contact = '';
  try {
    const co = await loadCompany(a.sb);
    contact = [
      co.phone,
      co.email
    ].filter(Boolean).join(', ');
  } catch  {}
  const live = f.status === 'awaiting_address' || f.status === 'ready';
  return await sendRefundAddrNotice({
    lang: c.lang,
    email: c.email,
    asset: f.asset,
    amountCrypto: amountStr(f.asset, f.amount_crypto),
    address: String(f.address),
    token: live && f.address_token ? String(f.address_token) : null,
    first: body.first === true,
    byStaff: body.by === 'staff',
    contact,
    bookingId: f.booking_id ?? null,
    orderId: f.order_id ?? null,
    env: a.env
  });
}
export async function refundAction(a, action, body) {
  if (action === 'refund_open') {
    const amount = Number(body.amount_czk);
    const bId = isUuid(body.booking_id) ? body.booking_id : null;
    const oId = isUuid(body.order_id) ? body.order_id : null;
    if (!(amount > 0) || !bId === !oId) return ok({
      success: false,
      error: 'bad_input'
    });
    const res = await openCryptoRefund(a.sb, {
      bookingId: bId,
      orderId: oId,
      creditNoteId: isUuid(body.credit_note_id) ? body.credit_note_id : null,
      amountCzk: amount,
      mail: body.mail !== false,
      env: a.env
    });
    if (!res.ok) return ok({
      success: false,
      error: res.code,
      ...res.uncoveredCzk != null ? {
        uncovered_czk: res.uncoveredCzk
      } : {}
    });
    const f = res.refund;
    return ok({
      success: true,
      reused: res.reused,
      mailed: res.mailed,
      refund_id: f.id,
      asset: f.asset,
      amount_crypto: f.amount_crypto,
      amount_czk: f.amount_czk,
      status: f.status,
      due_at: f.due_at,
      capped: res.capped,
      uncovered_czk: res.uncoveredCzk,
      covered_czk: res.coveredCzk,
      refunds: res.refunds.map((x)=>({
          refund_id: x.id,
          request_id: x.request_id ?? null,
          asset: x.asset,
          amount_crypto: x.amount_crypto,
          amount_czk: x.amount_czk,
          status: x.status
        }))
    });
  }
  if (!isUuid(body.refund_id)) return [
    'refund_address',
    'refund_sent',
    'refund_cancel',
    'refund_renew',
    'refund_mail',
    ...SERVICE_ONLY
  ].includes(action) ? ok({
    success: false,
    error: 'bad_input'
  }) : null;
  const id = body.refund_id;
  if (action === 'refund_address') {
    const f = await refundRow(a.sb, id);
    if (!f) return ok({
      success: false,
      error: 'not_found'
    });
    const chk = validateAddress(f.asset, body.address);
    if (!chk.ok) return ok({
      success: false,
      error: chk.error
    });
    const r = await callerRpc(a, 'admin_crypto_refund_set_address', {
      p_refund_id: f.id,
      p_address: chk.address
    });
    return ok(r.success === true && chk.warning ? {
      ...r,
      warning: chk.warning
    } : r);
  }
  if (action === 'refund_sent') {
    const r = await callerRpc(a, 'admin_crypto_refund_sent', {
      p_refund_id: id,
      p_txid: typeof body.txid === 'string' ? body.txid.trim() : '',
      p_note: note(body.note),
      p_address: typeof body.address === 'string' ? body.address.trim() : null
    });
    if (r.success !== true) return ok(r);
    if (r.mail_queued === true) return ok({
      ...r,
      mailed: true
    });
    const f = await refundRow(a.sb, id);
    return ok({
      ...r,
      mailed: f ? await mailRefundSent(a.sb, f, a.env) : false
    });
  }
  if (action === 'refund_cancel') return ok(await callerRpc(a, 'admin_crypto_refund_cancel', {
    p_refund_id: id,
    p_note: note(body.note)
  }));
  if (action === 'refund_renew') {
    const r = await callerRpc(a, 'admin_crypto_refund_renew_token', {
      p_refund_id: id
    });
    if (r.success !== true || r.mail_queued === true) return ok(r.success === true ? {
      ...r,
      mailed: true
    } : r);
    const f = await refundRow(a.sb, id);
    return ok({
      ...r,
      mailed: f ? await mailRefundAddress(a.sb, f, null, a.env) : false
    });
  }
  const f = await refundRow(a.sb, id);
  if (!f) return ok({
    success: false,
    error: 'not_found'
  });
  if (action === 'refund_mail') {
    if (f.status !== 'awaiting_address' && f.status !== 'ready') return ok({
      success: false,
      error: 'wrong_status'
    });
    return ok({
      success: true,
      mailed: await mailRefundAddress(a.sb, f, null, a.env)
    });
  }
  if (action === 'refund_addr_notice') return ok({
    success: true,
    mailed: await addrNotice(a, f, body)
  });
  if (action === 'refund_sent_mail') {
    if (f.status !== 'sent') return ok({
      success: false,
      error: 'wrong_status'
    });
    return ok({
      success: true,
      mailed: await mailRefundSent(a.sb, f, a.env)
    });
  }
  return null;
}
