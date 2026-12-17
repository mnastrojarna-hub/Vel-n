// ===== crypto-payment/create.ts =====
// {action:'create', booking_id, asset, locale?, source?, mode?:'surcharge', resend?}
//   celá platba rezervace (motorka i výpůjčka jen výbavy; web i appka) — částka = bookings.total_price (jako qr-payment;
//   bez kartového dorovnání); mode:'surcharge' = doplatek zadaný ve Velínu (bookings.mod_surcharge_due).
// Oprávnění: vlastník (JWT) / admin / server; bez přihlášení jen WEBOVÁ rezervace (znalost UUID — jako qr-payment).
// Strop zakládání: paměť funkce (limit.ts) + trvalý v DB (crypto_request_guard: IP / e-mail; SQL: mince / cíl) →
// `too_many_requests` (429). Kanál (web / appka) se bere z rezervace, ne z těla.
// Postup: SQL + přepínač kanálu (admin/server i při vypnutém) → stav rezervace → create_crypto_payment_request
// (adresa, částka v minci, lhůta = quote_minutes_booking) → set_booking_crypto_payment (kanál, potlačení mailu
// „nedokončená rezervace“) → e-mail s údaji (jen u NOVÉHO požadavku; admin/server může poslat znovu resend:true).
import { isAsset } from '../_shared/crypto/assets.ts'
import { cryptoAvailable, createCryptoRequest, cryptoSettings, errorStatus, normSource, requestGuard, type Source } from '../_shared/crypto/request.ts'
import { sendCryptoRequestMail, type MailEnv } from '../_shared/crypto/mail.ts'
import { cryptoLang } from '../_shared/crypto/texts.ts'
import { type Caller, fail, isUuid, json, privileged, type Row, type Sb } from './util.ts'
import { allow } from './limit.ts'
import { holdOf } from './hold.ts'

export async function handleCreate(sb: Sb, caller: Caller, body: Row, env: MailEnv, ip: string | null = null): Promise<Response> {
  if (!isUuid(body.booking_id)) return fail('missing_booking_id')
  const bookingId = body.booking_id
  const surcharge = body.mode === 'surcharge' || body.surcharge === true
  const priv = privileged(caller)
  if (!priv && !allow('crb:' + bookingId, 20, 3600_000)) return fail('rate_limited', 429)

  const { data: b, error } = await sb.from('bookings')
    .select('id, user_id, booking_source, status, payment_status, total_price, mod_surcharge_due, language, profiles(full_name, email, language)')
    .eq('id', bookingId).maybeSingle()
  if (error) return fail('booking_read_failed', 500)
  if (!b) return fail('not_found', 404)
  const owner = caller.kind === 'user' && !!caller.userId && caller.userId === b.user_id
  if (!priv && !owner && b.booking_source !== 'web') return fail('forbidden', 403)

  // kanál určuje SERVER podle rezervace (L22): webová rezervace = web, rezervace z appky = appka (iOS / Android podle
  // těla — jiný přepínač, stejná rezervace); jen admin / server smí kanál zvolit sám
  const fromWeb = b.booking_source === 'web'
  const source: Source = priv ? normSource(body.source) : fromWeb ? 'web' : body.source === 'app_ios' ? 'app_ios' : 'app'
  const avail = await cryptoAvailable(sb, source, priv)
  if (!avail.ok) return fail(avail.code, avail.status)
  if (!isAsset(body.asset)) return fail('asset_disabled', 400)

  let amount: number
  if (surcharge) {
    amount = Math.round((Number(b.mod_surcharge_due) || 0) * 100) / 100
    if (!(amount > 0)) return fail('no_surcharge_pending', 409)
    if (!['pending', 'reserved', 'active'].includes(String(b.status))) return fail('wrong_status', 409)
  } else {
    if (b.payment_status === 'paid') return fail('already_paid', 409)
    if (!['pending', 'reserved'].includes(String(b.status))) return fail('wrong_status', 409)
    amount = Math.round((Number(b.total_price) || 0) * 100) / 100
  }

  const prof = (b.profiles ?? null) as Row | null
  if (!priv) {
    // H2: strop zakládání podle IP / e-mailu (trvalý, v DB) — dřív než se sáhne na adresu peněženky
    const g = await requestGuard(sb, { asset: body.asset, ip, email: (prof?.email as string | null) ?? null, target: 'b:' + bookingId })
    if (!g.ok) return fail(g.code, 429)
  }
  const lang = cryptoLang(body.locale, b.language, prof?.language)
  const s = await cryptoSettings(sb)
  const res = await createCryptoRequest(sb, {
    kind: surcharge ? 'surcharge' : 'booking', asset: body.asset, amountCzk: amount, bookingId,
    holdMinutes: s.quote_minutes_booking, lang,
    source: priv && body.source === 'velin' ? 'velin' : source === 'web' ? 'web' : 'app',
    createdBy: caller.userId ?? null,
  })
  if (!res.ok) return fail(res.code, errorStatus(res.code))

  if (!surcharge) {
    try {
      const { data: m, error: mErr } = await sb.rpc('set_booking_crypto_payment', { p_booking_id: bookingId })
      if (mErr || (m as Row | null)?.success === false) console.warn('[crypto-payment] set_booking_crypto_payment:', mErr?.message || (m as Row).error)
    } catch (e) { console.warn('[crypto-payment] set_booking_crypto_payment:', (e as Error).message) }
  }

  let mailed = false
  const wantMail = !res.reused || (priv && body.resend === true)
  if (wantMail && prof?.email && res.details.address && res.details.expires_at) {
    mailed = await sendCryptoRequestMail({
      lang, email: String(prof.email), name: String(prof.full_name || ''), kind: surcharge ? 'surcharge' : 'booking',
      number: String(bookingId).slice(-8).toUpperCase(), asset: body.asset, address: String(res.details.address),
      amountCrypto: res.details.amount_crypto, amountCzk: res.details.amount_czk, expiresAt: String(res.details.expires_at),
      bookingId, env,
    })
  }
  // R3-4: skutečné držení (lhůta požadavku může být kratší než nabídka — dřívější požadavek téže rezervace, appka 30 min)
  const end = Date.parse(String(res.details.expires_at || ''))
  const hold = !surcharge && Number.isFinite(end) ? holdOf(end, Date.now(), s.quote_minutes_booking) : {}
  return json({ success: true, reused: res.reused, mailed, ...res.details, ...hold })
}
