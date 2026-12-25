// ===== _shared/crypto/mail.ts =====
// E-maily zákazníkovi o platbě kryptoměnou: platební údaje (crypto_payment), žádost o adresu vratky
// (crypto_refund_address) a odeslaná vratka (crypto_refund_sent). Nejdřív šablona z email_templates
// (send-email ji přeloží; proměnné jsou už v jazyce zákazníka), při neúspěchu záložní HTML z texts.ts.
// Nikdy nevyhodí. Adresa a částka jdou do mailu ZÁKAZNÍKOVI (jeho platba), do logů ne.
import { ASSETS, type AssetCode, explorerUrl } from './assets.ts'
import { fmtCrypto, fmtCzk } from './math.ts'
import { CRYPTO_TEXTS, type CryptoLang, type TargetKind, whenLabel } from './texts.ts'
import { payStatusUrl, refundUrl } from './links.ts'

export type MailEnv = { url: string; key: string }
const envOf = (e?: MailEnv): MailEnv => e ?? { url: Deno.env.get('SUPABASE_URL') || '', key: (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) || '' }

async function send(env: MailEnv, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const r = await fetch(env.url + '/functions/v1/send-email', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.key, apikey: env.key },
      body: JSON.stringify(payload),
    })
    const j = await r.json().catch(() => ({}))
    return r.ok && (j as { success?: boolean })?.success !== false
  } catch (e) { console.warn('[crypto-mail] send failed:', (e as Error).message); return false }
}

/** Šablona → záložní HTML. */
async function templateOrFallback(env: MailEnv, base: Record<string, unknown>, slug: string, vars: Record<string, string>, subject: string, html: string): Promise<boolean> {
  if (await send(env, { ...base, template_slug: slug, template_vars: vars })) return true
  return await send(env, { ...base, subject, raw_html: html })
}

const row = (l: string, v: string, big = false) => `<tr><td style="padding:8px 0;color:#16a34a;font-weight:600;font-size:13px">${l}</td><td style="padding:8px 0;text-align:right;color:#0f1a14;font-weight:700;font-size:${big ? 18 : 13}px;word-break:break-all">${v}</td></tr>`
const h2 = (t: string) => `<h2 style="margin:0 0 6px;font-size:20px;color:#0f1a14">${t}</h2>`
const p = (t: string, st = 'color:#374151;font-size:14px') => `<p style="margin:0 0 14px;${st}">${t}</p>`

export type RequestMail = {
  lang: CryptoLang; email: string; name: string; kind: TargetKind; number: string
  asset: AssetCode; address: string; amountCrypto: string | number; amountCzk: number; expiresAt: string
  bookingId?: string | null; orderId?: string | null; env?: MailEnv
}

export async function sendCryptoRequestMail(a: RequestMail): Promise<boolean> {
  if (!a.email) return false
  const t = CRYPTO_TEXTS[a.lang], d = ASSETS[a.asset]
  const label = t.target[a.kind](a.number)
  const amt = fmtCrypto(a.amountCrypto, d.decimals, d.symbol, a.lang)
  const vars = {
    lead: t.lead(a.name, label), asset_name: d.name, network: d.network, address: a.address, amount_crypto: amt,
    amount: fmtCzk(a.amountCzk), deadline: t.deadline(whenLabel(a.lang, a.expiresAt)),
    pay_url: payStatusUrl(a.lang, { kind: a.kind, bookingId: a.bookingId, orderId: a.orderId }), target_label: label,
  }
  const html = h2(t.title(d.name)) + p(vars.lead + ' ' + t.send(d.network)) +
    `<table style="width:100%;border-collapse:collapse;margin:0 0 14px">${row(t.amount, `${amt} (${vars.amount})`, true)}${row(t.address, a.address)}</table>` +
    p('⏱ ' + vars.deadline, 'padding:12px 14px;background:#fef2f2;border-radius:10px;color:#b91c1c;font-weight:700;font-size:14px') +
    p(t.status(vars.pay_url), 'color:#374151;font-size:13px') + p(t.warn(d.name, d.network), 'color:#6b7280;font-size:12px')
  const ref = a.kind === 'shop_order' ? { order_id: a.orderId ?? undefined } : { booking_id: a.bookingId ?? undefined }
  return await templateOrFallback(envOf(a.env), { to: a.email, language: a.lang, ...ref }, 'crypto_payment', vars, t.subject(label, d.name), html)
}

export type RefundAddressMail = {
  lang: CryptoLang; email: string; name: string; asset: AssetCode; amountCrypto: string | number; token: string; days: number
  bookingId?: string | null; orderId?: string | null; env?: MailEnv
}

export async function sendRefundAddressMail(a: RefundAddressMail): Promise<boolean> {
  if (!a.email) return false
  const t = CRYPTO_TEXTS[a.lang], d = ASSETS[a.asset]
  const amt = fmtCrypto(a.amountCrypto, d.decimals, d.symbol, a.lang)
  const url = refundUrl(a.lang, a.token)
  const vars = { lead: t.refundLead(a.name), asset_name: d.name, network: d.network, amount_crypto: amt, refund_url: url, deadline: t.days(a.days) }
  const html = h2(t.refundTitle) + p(vars.lead + ' ' + t.refundBody(amt, d.network)) +
    `<p style="margin:0 0 16px;text-align:center"><a href="${url}" style="display:inline-block;padding:12px 22px;background:#16a34a;color:#fff;border-radius:10px;font-weight:700;text-decoration:none">${t.refundButton}</a></p>` +
    p(t.refundNote(String(a.days)), 'color:#6b7280;font-size:12px')
  const ref = a.orderId ? { order_id: a.orderId } : { booking_id: a.bookingId ?? undefined }
  return await templateOrFallback(envOf(a.env), { to: a.email, language: a.lang, ...ref }, 'crypto_refund_address', vars, t.refundSubject(d.name), html)
}

export type RefundSentMail = {
  lang: CryptoLang; email: string; name: string; asset: AssetCode; amountCrypto: string | number; address: string; txid: string
  bookingId?: string | null; orderId?: string | null; env?: MailEnv
}

export async function sendRefundSentMail(a: RefundSentMail): Promise<boolean> {
  if (!a.email) return false
  const t = CRYPTO_TEXTS[a.lang], d = ASSETS[a.asset]
  const amt = fmtCrypto(a.amountCrypto, d.decimals, d.symbol, a.lang)
  const ex = explorerUrl(a.asset, a.txid)
  const vars = { lead: '', asset_name: d.name, network: d.network, address: a.address, amount_crypto: amt, txid: a.txid, explorer_url: ex }
  const html = h2(t.sentTitle) + p(t.sentBody(a.address, amt, d.network)) +
    p(`${t.txid}: <a href="${ex}" style="word-break:break-all">${a.txid}</a>`, 'color:#6b7280;font-size:12px')
  const ref = a.orderId ? { order_id: a.orderId } : { booking_id: a.bookingId ?? undefined }
  return await templateOrFallback(envOf(a.env), { to: a.email, language: a.lang, ...ref }, 'crypto_refund_sent', vars, t.sentSubject(d.name), html)
}
