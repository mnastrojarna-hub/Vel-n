// ===== _shared/crypto/refund.ts =====
// Vratky v kryptoměně (SQL 20261214b4): vždy ve STEJNÉ minci, kurzem PŮVODNÍ platby, ručně z peněženky majitele.
//   openCryptoRefund     crypto_refund_open (po dobropisu — volá process-refund / Velín přes crypto-sync) + e-mail
//                        zákazníkovi s odkazem na zadání adresy (/vratka-krypto?t=<token>)
//   creditNoteCryptoText text způsobu vrácení na dobropis (K-4: renderCreditNoteHtml)
//   contactFor           e-mail / jméno / jazyk zákazníka rezervace nebo objednávky
//   refundPublic         co smí vidět nositel odkazu (bez adresy v plném znění, bez celého čísla rezervace)
// Bez nasazeného SQL vrací { ok:false, code:'crypto_unavailable' } — nic nevznikne.
import { ASSETS, assetOf, isAsset } from './assets.ts';
import { maskAddress } from './address-validate.ts';
import { sendRefundAddressMail, sendRefundSentMail } from './mail.ts';
import { cryptoLang } from './texts.ts';
import { amountStr, cryptoSettings, cryptoSqlMissing } from './request.ts';
export async function contactFor(sb, t) {
  try {
    if (t.bookingId) {
      const { data } = await sb.from('bookings').select('language, profiles(full_name, email, language)').eq('id', t.bookingId).maybeSingle();
      const p = data?.profiles ?? null;
      if (!p?.email) return null;
      return {
        email: String(p.email),
        name: String(p.full_name || ''),
        lang: cryptoLang(data?.language, p.language)
      };
    }
    if (t.orderId) {
      const { data } = await sb.from('shop_orders').select('customer_name, customer_email, language').eq('id', t.orderId).maybeSingle();
      if (!data?.customer_email) return null;
      return {
        email: String(data.customer_email),
        name: String(data.customer_name || ''),
        lang: cryptoLang(data.language)
      };
    }
  } catch  {}
  return null;
}
/** Text na dobropis: jak a kdy se peníze vrátí (místo „převodem na účet do 14 dnů“). */ export function creditNoteCryptoText(asset, days = 30) {
  const a = assetOf(asset);
  const coin = a ? `${a.symbol} (${a.network})` : 'kryptoměně';
  return `VRÁCENÍ V KRYPTOMĚNĚ ${coin} na adresu zadanou zákazníkem, do ${days} dnů od zadání adresy (kurzem původní platby).`;
}
/** Založí vratku. H6: kryptem jde vrátit nejvýš to, co kryptem přišlo (po dřívějších vratkách) — zbytek
 *  (`uncoveredCzk`, `capped`) musí volající vyřídit jinou cestou (převod / ruční vratka). Při platbách více mincemi
 *  vznikne řádek na každou z nich (`refunds`), každá svým kurzem; e-mail o adrese jde ke každému. */ export async function openCryptoRefund(sb, a) {
  let data = null;
  try {
    const res = await sb.rpc('crypto_refund_open', {
      p_booking_id: a.bookingId ?? null,
      p_order_id: a.orderId ?? null,
      p_credit_note_id: a.creditNoteId ?? null,
      p_amount_czk: Math.round(Math.abs(Number(a.amountCzk) || 0) * 100) / 100
    });
    if (res.error) return {
      ok: false,
      code: 'crypto_unavailable',
      detail: cryptoSqlMissing(res.error) ? 'sql_missing' : res.error.message
    };
    data = res.data || null;
  } catch (e) {
    return {
      ok: false,
      code: 'crypto_unavailable',
      detail: e.message
    };
  }
  if (!data || data.success !== true || !data.id) {
    return {
      ok: false,
      code: String(data?.error || 'crypto_unavailable'),
      ...data?.uncovered_czk != null ? {
        uncoveredCzk: Number(data.uncovered_czk) || 0
      } : {}
    };
  }
  const refunds = Array.isArray(data.refunds) && data.refunds.length ? data.refunds : [
    data
  ];
  let mailed = false;
  if (a.mail !== false && !data.reused) {
    for (const f of refunds)if (String(f.status) === 'awaiting_address') mailed = await mailRefundAddress(sb, f, a.lang, a.env) || mailed;
  }
  const uncovered = Math.max(0, Number(data.uncovered_czk) || 0);
  const covered = data.covered_czk != null ? Number(data.covered_czk) || 0 : refunds.reduce((s, f)=>s + (Number(f.amount_czk) || 0), 0);
  return {
    ok: true,
    reused: data.reused === true,
    refund: data,
    mailed,
    refunds,
    capped: data.capped === true && uncovered > 0,
    uncoveredCzk: uncovered,
    coveredCzk: covered
  };
}
/** E-mail „zadejte adresu pro vrácení“ (i znovu z Velína). */ export async function mailRefundAddress(sb, f, lang, env) {
  if (!isAsset(f.asset) || !f.address_token) return false;
  const c = await contactFor(sb, {
    bookingId: f.booking_id,
    orderId: f.order_id
  });
  if (!c) return false;
  const s = await cryptoSettings(sb);
  return await sendRefundAddressMail({
    lang: lang ? cryptoLang(lang, c.lang) : c.lang,
    email: c.email,
    name: c.name,
    asset: f.asset,
    amountCrypto: amountStr(f.asset, f.amount_crypto),
    token: String(f.address_token),
    days: s.refund_days,
    bookingId: f.booking_id ?? null,
    orderId: f.order_id ?? null,
    env
  });
}
/** E-mail „vratka odeslána“ (txid + odkaz do průzkumníka). */ export async function mailRefundSent(sb, f, env) {
  if (!isAsset(f.asset) || !f.sent_txid || !f.address) return false;
  const c = await contactFor(sb, {
    bookingId: f.booking_id,
    orderId: f.order_id
  });
  if (!c) return false;
  return await sendRefundSentMail({
    lang: c.lang,
    email: c.email,
    name: c.name,
    asset: f.asset,
    amountCrypto: amountStr(f.asset, f.amount_crypto),
    address: String(f.address),
    txid: String(f.sent_txid),
    bookingId: f.booking_id ?? null,
    orderId: f.order_id ?? null,
    env
  });
}
/** Odkaz z e-mailu má platnost (60 dní, obnovuje obsluha) — M15. */ export const tokenExpired = (f)=>!!f.token_expires_at && Date.parse(String(f.token_expires_at)) < Date.now();
/** Veřejný pohled na vratku pro stránku /vratka-krypto (nositel odkazu z e-mailu). */ export function refundPublic(f) {
  const a = isAsset(f.asset) ? ASSETS[f.asset] : null;
  const target = String(f.booking_id || f.order_id || '');
  return {
    status: f.status ?? null,
    asset: a?.code ?? null,
    asset_name: a?.name ?? null,
    symbol: a?.symbol ?? null,
    network: a?.network ?? null,
    token: a ? a.chain !== 'utxo' : null,
    amount_crypto: a ? amountStr(a.code, f.amount_crypto) : String(f.amount_crypto ?? ''),
    amount_czk: Number(f.amount_czk) || 0,
    target: f.booking_id ? 'booking' : 'shop_order',
    number_masked: target ? '…' + target.slice(-4).toUpperCase() : null,
    address_set: !!f.address,
    address_masked: f.address ? maskAddress(String(f.address)) : null,
    can_change: (f.status === 'awaiting_address' || f.status === 'ready') && !tokenExpired(f),
    token_expired: tokenExpired(f),
    due_at: f.due_at ?? null,
    sent_at: f.sent_at ?? null
  };
}
