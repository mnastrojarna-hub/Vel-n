// ===== process-payment/bank-shop.ts =====
// WEB: objednávka e-shopu placená QR kódem / převodem (`pay_method:'bank'` u type 'shop', source 'web') —
// DÁRKOVÝ POUKAZ (bankVoucherCheckout) i ZBOŽÍ z košíku (bankProductCheckout, 2026-12-03).
// Volá se z handleWebShopCheckout po ocenění (RPC quote_web_voucher_order — slevové kódy se počítají
// stejně jako u karty a platí cena z okamžiku objednávky). Objednávka se založí STEJNĚ jako u karty
// (voucher-order.ts, payment_method 'bank_transfer'), místo Stripe session vznikne požadavek na platbu
// (bank_payment_requests, lhůta 7 dní) + zálohová faktura s jeho VS + e-mail s QR a pokyny.
// POUKAZ NEVZNIKÁ — vystaví ho až potvrzení platby (fio-sync → confirmShopPayment, jako po kartě).
// Po 7 dnech požadavek vyprší (objednávka zůstává nezaplacená); pozdější platba se přesto uzná.
// Bez nasazeného SQL → 503 bank_unavailable PŘED založením objednávky (nic nevznikne).
// ZBOŽÍ: objednávka už existuje (RPC create_web_shop_order — cena a sklad ze serveru); tady jen vznikne
// požadavek na platbu + ZF + e-mail a objednávka se označí payment_method 'bank_transfer'. Při neúspěchu
// zůstává objednávka beze změny (dál zaplatitelná kartou). Zahájení platby kartou čekající požadavek zruší.
import { normalizeQrLang } from '../qr-payment/texts.ts'
import { bankRequestsAvailable, createBankRequest, sendBankRequestMail } from '../_shared/bank-request.ts'
import { resolveReturnOrigin, resolveSiteLang, withLangParam } from './stripe-customer.ts'
import { respond } from './refusals.ts'
import { insertVoucherOrder, type VoucherOrderInput } from './voucher-order.ts'
import { dueNote, holdMinutesFrom, LEGACY_HOLD, loadPayCaps, type PaySource } from '../_shared/pay-hold.ts'

// deno-lint-ignore no-explicit-any
type Sb = any

/** Dnešní lhůta objednávky (7 dní) — platí, dokud server neohlásí jednotnou lhůtu (SQL 20261219a, _shared/pay-hold.ts). */
export const BANK_ORDER_HOLD_DAYS = LEGACY_HOLD.order / 1440
const UNAVAILABLE = 'Platba převodem teď není dostupná – zvolte prosím platbu kartou. Objednávka nevznikla.'
const UNAVAILABLE_KEPT = 'Platba převodem teď není dostupná – zvolte prosím platbu kartou.'

type OrderReq = { orderId: string; amountCzk: number; locale?: string | null; origin: string | null | undefined
  customerEmail: string; customerName: string; component: string
  /** kanál (appka 2026-12-19); výchozí web */
  source?: PaySource }

/** Požadavek na platbu + zálohová faktura s jeho VS + e-mail + odpověď webu. null = požadavek nevznikl. */
async function requestForOrder(sb: Sb, a: OrderReq): Promise<Response | null> {
  const lang = normalizeQrLang(resolveSiteLang(a.locale)) ?? 'cs'
  let orderNumber = a.orderId.slice(-8).toUpperCase()
  try {
    const { data } = await sb.from('shop_orders').select('order_number').eq('id', a.orderId).maybeSingle()
    if (data?.order_number) orderNumber = String(data.order_number)
  } catch { /* číslo objednávky doplní trigger; bez něj krátké id */ }

  // lhůta ze serveru (jednotná z nastavení); bez SQL 20261219 dnešních 7 dní
  const askMin = holdMinutesFrom(await loadPayCaps(sb, a.source ?? 'web'), 'order')
  const req = await createBankRequest(sb, { kind: 'shop_order', orderId: a.orderId, amount: a.amountCzk, holdMinutes: askMin, lang, number: orderNumber })
  if (!req.ok) return null
  const holdMin = req.holdMinutes ?? askMin

  // Zálohová faktura s VS požadavku (účetní doklad + příloha e-mailu); selhání platbu neblokuje.
  let invoice: { number: string | null; path: string | null } | null = null
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? '', key = (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? ''
    const gi = await fetch(`${url}/functions/v1/generate-invoice`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify({ type: 'shop_proforma', order_id: a.orderId, send_email: false, language: lang,
        variable_symbol: req.details.vs, due_note: dueNote(holdMin) }),
    })
    const gj = await gi.json().catch(() => ({}))
    if (gj?.success) invoice = { number: gj.number ?? null, path: gj.pdf_path ?? null }
    else console.warn('[bank-shop] generate-invoice:', JSON.stringify(gj))
  } catch (e) { console.warn('[bank-shop] ZF generation failed:', (e as Error).message) }

  if (!req.reused) {
    await sendBankRequestMail({ kind: 'shop_order', lang, details: req.details, deadline: req.deadlineText, email: a.customerEmail, name: a.customerName,
      number: orderNumber, orderId: a.orderId, invoice })
  }
  try {
    await sb.from('debug_log').insert({ source: 'process-payment', action: 'bank_order_request_created', component: a.component, status: 'ok',
      request_data: { order_id: a.orderId, request_id: req.requestId, amount: req.details.amount, vs: req.details.vs } })
  } catch { /* ignore */ }

  const origin = resolveReturnOrigin(a.origin, a.locale)
  return respond(200, {
    success: true, pay_method: 'bank', status: 'pending', reused: req.reused, order_id: a.orderId, order_number: orderNumber,
    request_id: req.requestId, hold_days: holdMin >= 1440 ? Math.round(holdMin / 1440) : 0, hold_minutes: holdMin, ...req.details,
    invoice_number: invoice?.number ?? null, deadline_text: req.deadlineText,
    confirm_url: withLangParam(`${origin}/potvrzeni?order_id=${a.orderId}&flow=qr`, a.locale),
  })
}

export async function bankVoucherCheckout(sb: Sb, v: Omit<VoucherOrderInput, 'paymentMethod'> & { origin: string | null | undefined }): Promise<Response> {
  if (!(await bankRequestsAvailable(sb))) return respond(503, { success: false, code: 'bank_unavailable', error: UNAVAILABLE })

  const ins = await insertVoucherOrder(sb, { ...v, paymentMethod: 'bank_transfer' })
  if (ins.error) return respond(500, { error: 'Order creation failed', details: ins.error })

  const out = await requestForOrder(sb, { orderId: v.orderId, amountCzk: v.amountCzk, locale: v.locale, origin: v.origin,
    customerEmail: v.customerEmail, customerName: v.customerName, component: 'voucher_checkout' })
  if (!out) {
    // požadavek nevznikl → objednávku nenechat viset jako „čeká na platbu“
    try { await sb.from('shop_orders').update({ status: 'cancelled', cancelled_at: new Date().toISOString(), notes: 'Platba převodem nedostupná — objednávka zrušena' }).eq('id', v.orderId).eq('payment_status', 'pending') } catch { /* ignore */ }
    return respond(503, { success: false, code: 'bank_unavailable', error: UNAVAILABLE })
  }
  return out
}

/** ZBOŽÍ z košíku: existující nezaplacená objednávka (ověřenou ji předává handleWebProductCheckout). */
export async function bankProductCheckout(sb: Sb, a: { orderId: string; total: number; locale?: string | null; origin: string | null | undefined
  customerEmail: string; customerName: string; source?: PaySource }): Promise<Response> {
  if (!(await bankRequestsAvailable(sb))) return respond(503, { success: false, code: 'bank_unavailable', error: UNAVAILABLE_KEPT })
  const out = await requestForOrder(sb, { orderId: a.orderId, amountCzk: a.total, locale: a.locale, origin: a.origin,
    customerEmail: a.customerEmail, customerName: a.customerName, component: a.source && a.source !== 'web' ? 'app_shop' : 'product_checkout', source: a.source })
  if (!out) return respond(503, { success: false, code: 'bank_unavailable', error: UNAVAILABLE_KEPT })
  // způsob platby na objednávce (Velín; fio-sync podle něj pozná opakované potvrzení téže platby)
  try { await sb.from('shop_orders').update({ payment_method: 'bank_transfer' }).eq('id', a.orderId).eq('payment_status', 'pending') } catch { /* ignore */ }
  return out
}

/** Zákazník u objednávky s čekajícím převodem zvolil kartu → požadavek zrušit (pozdější převod se přesto pozná podle VS). */
export async function cancelPendingBankOrder(sb: Sb, orderId: string): Promise<void> {
  try {
    const { data, error } = await sb.from('bank_payment_requests').select('id').eq('order_id', orderId).eq('status', 'pending').limit(1)
    if (error || !Array.isArray(data) || !data.length) return
    await sb.rpc('cancel_bank_payment_request', { p_request_id: (data[0] as { id: string }).id, p_note: 'zákazník zvolil platbu kartou' })
  } catch { /* tabulka ještě není / dočasná chyba → nic */ }
}
