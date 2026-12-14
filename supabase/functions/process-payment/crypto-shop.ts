// ===== process-payment/crypto-shop.ts =====
// Objednávka e-shopu / DÁRKOVÝ POUKAZ placený KRYPTOMĚNOU (`pay_method:'crypto'` + `asset`) — zrcadlo bank-shop.ts:
//   cryptoVoucherCheckout  web, poukaz: objednávka jako u karty (voucher-order.ts, payment_method 'crypto') + požadavek
//   cryptoProductCheckout  web, zboží z košíku: existující nezaplacená objednávka (ověřuje handleWebProductCheckout)
//   cryptoAppShop          appka (type 'shop', JWT vlastníka): existující nezaplacená objednávka
// Místo Stripe session vznikne požadavek na platbu (crypto_payment_requests, lhůta quote_minutes_other) + e-mail.
// POUKAZ NEVZNIKÁ — vystaví ho až potvrzení platby (crypto-sync → confirmShopPayment, jako po kartě).
// Kanál: web = crypto_payments_web, appka = crypto_payments_app (+ _ios); admin / server i při vypnutém (tichý režim).
// Bez SQL → 503 crypto_unavailable PŘED založením objednávky (nic nevznikne). Žádné dorovnání na minimum karty.
import { isAsset } from '../_shared/crypto/assets.ts'
import { sendCryptoRequestMail } from '../_shared/crypto/mail.ts'
import { assetReady, createCryptoRequest, cryptoAvailable, errorStatus, requestGuard, type Source } from '../_shared/crypto/request.ts'
import { cryptoLang } from '../_shared/crypto/texts.ts'
import { resolveReturnOrigin, resolveSiteLang, withLangParam } from './stripe-customer.ts'
import { respond } from './refusals.ts'
import { insertVoucherOrder, type VoucherOrderInput } from './voucher-order.ts'

// deno-lint-ignore no-explicit-any
type Sb = any

const TXT: Record<string, string> = {
  crypto_unavailable: 'Platba kryptoměnou teď není dostupná – zvolte prosím platbu kartou.',
  crypto_not_allowed: 'Platba kryptoměnou teď není dostupná – zvolte prosím platbu kartou.',
  asset_disabled: 'Tuto kryptoměnu teď nepřijímáme – zvolte prosím jinou nebo platbu kartou.',
  rate_stale: 'Kurz kryptoměny se právě aktualizuje – zkuste to prosím za chvíli, nebo zaplaťte kartou.',
  below_minimum: 'Částka je pod minimem pro platbu kryptoměnou – zvolte prosím platbu kartou.',
  already_paid: 'Tato objednávka je již zaplacena.',
  wrong_status: 'Objednávku v tomto stavu už nelze zaplatit.',
  too_many_requests: 'Příliš mnoho pokusů o platbu kryptoměnou – zkuste to prosím později, nebo zaplaťte kartou.',
  request_conflict: 'Platba se právě zakládá – zkuste to prosím za chvíli znovu.',
}
const KEPT = ' Objednávka se nezměnila.'
const NONE = ' Objednávka nevznikla.'

/** Zákazníkova volba krypta i flag admina pro webové toky bez `req` (nastavuje index.ts). */
export const CRYPTO_PRIVILEGED = new WeakSet<object>()

export const cryptoFail = (code: string, status = errorStatus(code), suffix = '') =>
  respond(status, { success: false, code, error: (TXT[code] ?? TXT.crypto_unavailable) + suffix })

type OrderReq = { orderId: string; amountCzk: number; locale?: string | null; origin?: string | null; web: boolean
  asset: string; source: Source; customerEmail: string; customerName: string; component: string; createdBy?: string | null }

async function requestForOrder(sb: Sb, a: OrderReq): Promise<Response> {
  let orderNumber = a.orderId.slice(-8).toUpperCase()
  let orderLang: unknown = null
  try {
    const { data } = await sb.from('shop_orders').select('order_number, language').eq('id', a.orderId).maybeSingle()
    if (data?.order_number) orderNumber = String(data.order_number)
    orderLang = data?.language ?? null
  } catch { /* krátké id */ }
  const lang = cryptoLang(a.locale ? resolveSiteLang(a.locale) : null, orderLang)
  const res = await createCryptoRequest(sb, { kind: 'shop_order', asset: a.asset as never, amountCzk: a.amountCzk, orderId: a.orderId,
    lang, source: a.source === 'web' ? 'web' : 'app', createdBy: a.createdBy ?? null })
  if (!res.ok) return cryptoFail(res.code, undefined, KEPT)
  let mailed = false
  if (!res.reused && a.customerEmail && res.details.address && res.details.expires_at) {
    mailed = await sendCryptoRequestMail({ lang, email: a.customerEmail, name: a.customerName, kind: 'shop_order', number: orderNumber,
      asset: a.asset as never, address: String(res.details.address), amountCrypto: res.details.amount_crypto,
      amountCzk: res.details.amount_czk, expiresAt: String(res.details.expires_at), orderId: a.orderId })
  }
  try {
    await sb.from('debug_log').insert({ source: 'process-payment', action: 'crypto_order_request_created', component: a.component, status: 'ok',
      request_data: { order_id: a.orderId, request_id: res.details.request_id, asset: a.asset, amount_czk: res.details.amount_czk, reused: res.reused } })
  } catch { /* ignore */ }
  try { await sb.from('shop_orders').update({ payment_method: 'crypto' }).eq('id', a.orderId).eq('payment_status', 'pending') } catch { /* ignore */ }
  const body: Record<string, unknown> = { success: true, pay_method: 'crypto', reused: res.reused, mailed,
    order_id: a.orderId, order_number: orderNumber, ...res.details }
  if (a.web) body.confirm_url = withLangParam(`${resolveReturnOrigin(a.origin, a.locale)}/potvrzeni?order_id=${a.orderId}&flow=crypto`, a.locale ?? null)
  return respond(200, body)
}

/** Předběžná kontrola (SQL, přepínač, mince, kurz, strop zakládání podle e-mailu — H2) — PŘED založením objednávky. */
async function precheck(sb: Sb, source: Source, privileged: boolean, asset: unknown, suffix: string, email?: string | null): Promise<Response | null> {
  const av = await cryptoAvailable(sb, source, privileged)
  if (!av.ok) return cryptoFail(av.code, av.status, suffix)
  if (!isAsset(asset)) return cryptoFail('asset_disabled', 400, suffix)
  const ar = await assetReady(sb, asset)
  if (!ar.ok) return cryptoFail(ar.code, errorStatus(ar.code), suffix)
  if (!privileged) {
    const g = await requestGuard(sb, { asset, email: email || null, target: 'shop' })
    if (!g.ok) return cryptoFail(g.code, 429, suffix)
  }
  return null
}

export async function cryptoVoucherCheckout(sb: Sb, v: Omit<VoucherOrderInput, 'paymentMethod'> & { origin: string | null | undefined
  asset: unknown; privileged: boolean }): Promise<Response> {
  const pre = await precheck(sb, 'web', v.privileged, v.asset, NONE, v.customerEmail)
  if (pre) return pre
  const ins = await insertVoucherOrder(sb, { ...v, paymentMethod: 'crypto' })
  if (ins.error) return respond(500, { error: 'Order creation failed', details: ins.error })
  const out = await requestForOrder(sb, { orderId: v.orderId, amountCzk: v.amountCzk, locale: v.locale, origin: v.origin, web: true,
    asset: String(v.asset), source: 'web', customerEmail: v.customerEmail, customerName: v.customerName, component: 'voucher_checkout' })
  if (out.status !== 200) {
    // požadavek nevznikl → objednávku nenechat viset jako „čeká na platbu“ (jako bank-shop.ts)
    try { await sb.from('shop_orders').update({ status: 'cancelled', cancelled_at: new Date().toISOString(), notes: 'Platba kryptoměnou nedostupná — objednávka zrušena' }).eq('id', v.orderId).eq('payment_status', 'pending') } catch { /* ignore */ }
    const j = await out.json().catch(() => ({})) as Record<string, unknown>
    return cryptoFail(String(j.code || 'crypto_unavailable'), out.status, NONE)
  }
  return out
}

export async function cryptoProductCheckout(sb: Sb, a: { orderId: string; total: number; locale?: string | null; origin: string | null | undefined
  customerEmail: string; customerName: string; asset: unknown; privileged: boolean }): Promise<Response> {
  const pre = await precheck(sb, 'web', a.privileged, a.asset, KEPT, a.customerEmail)
  if (pre) return pre
  return await requestForOrder(sb, { orderId: a.orderId, amountCzk: a.total, locale: a.locale, origin: a.origin, web: true, asset: String(a.asset),
    source: 'web', customerEmail: a.customerEmail, customerName: a.customerName, component: 'product_checkout' })
}

/** Appka: objednávka ověřená v index.ts (vlastník, čekající, částka = total). */
export async function cryptoAppShop(sb: Sb, a: { order: Record<string, unknown>; asset: unknown; source: Source; privileged: boolean
  userId?: string | null; locale?: string | null }): Promise<Response> {
  const pre = await precheck(sb, a.source, a.privileged, a.asset, KEPT, String(a.order.customer_email || '') || (a.userId ? 'user:' + a.userId : null))
  if (pre) return pre
  const o = a.order
  return await requestForOrder(sb, { orderId: String(o.id), amountCzk: Math.round((Number(o.total) || 0) * 100) / 100,
    locale: a.locale ?? (o.language as string | null) ?? null, web: false, asset: String(a.asset), source: a.source,
    customerEmail: String(o.customer_email || ''), customerName: String(o.customer_name || ''), component: 'app_shop', createdBy: a.userId ?? null })
}

/** Zákazník u objednávky s čekající krypto platbou zvolil kartu / převod → požadavek zrušit (adresa se sleduje dál). */
export async function cancelPendingCryptoOrder(sb: Sb, orderId: string): Promise<void> {
  try {
    const { data, error } = await sb.from('crypto_payment_requests').select('id').eq('order_id', orderId).eq('status', 'pending').limit(1)
    if (error || !Array.isArray(data) || !data.length) return
    await sb.rpc('cancel_crypto_payment_request', { p_request_id: (data[0] as { id: string }).id, p_note: 'zákazník zvolil jiný způsob platby' })
  } catch { /* tabulka ještě není / dočasná chyba → nic */ }
}
