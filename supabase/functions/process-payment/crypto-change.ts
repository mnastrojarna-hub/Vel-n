// ===== process-payment/crypto-change.ts =====
// Doplatek ÚPRAVY rezervace placený KRYPTOMĚNOU (`pay_method:'crypto'` + `asset`, type 'extension') — zrcadlo
// bank-change.ts. Volá se z index.ts AŽ PO všech stávajících kontrolách (vlastník, zastaralý základ, serverový
// dry-run, vozík, částka); místo Stripe se naceněná změna uloží jako čekající požadavek (crypto_payment_requests,
// kind 'booking_change', lhůta quote_minutes_other) a zákazník dostane adresu + částku (odpověď i e-mail).
// Rezervace se NEMĚNÍ a termín se neblokuje; změnu zapíše crypto-sync po potvrzení platby v síti stejnou rutinou
// jako po kartě (applyPaidExtension). Když už nejde zapsat, rezervace zůstane a peníze vrací obsluha.
// Web (checkout) i appka (intent + JWT). Appka u formátu s DB sloupci posílá cenu sama → tady se doplatek
// PŘECENÍ serverem (priceAppChange) a musí sedět ±1 Kč, jinak odmítnuto (přísnější než karta: platba v minci
// se nedá vrátit automaticky).
import { isAsset } from '../_shared/crypto/assets.ts'
import { sendCryptoRequestMail } from '../_shared/crypto/mail.ts'
import { createCryptoRequest, cryptoAvailable, errorStatus, requestGuard, type Source } from '../_shared/crypto/request.ts'
import { cryptoLang } from '../_shared/crypto/texts.ts'
import { bankChangeKind } from './bank-change.ts'
import { refuse, respond } from './refusals.ts'

// deno-lint-ignore no-explicit-any
type Sb = any

const TXT: Record<string, string> = {
  crypto_unavailable: 'Platba kryptoměnou teď není dostupná – zaplať prosím kartou. Nic jsme nezměnili.',
  crypto_not_allowed: 'Platba kryptoměnou teď není dostupná – zaplať prosím kartou. Nic jsme nezměnili.',
  asset_disabled: 'Tuto kryptoměnu teď nepřijímáme – zvol prosím jinou nebo kartu. Nic jsme nezměnili.',
  rate_stale: 'Kurz kryptoměny se právě aktualizuje – zkus to prosím za chvíli. Nic jsme nezměnili.',
  below_minimum: 'Doplatek je pod minimem pro platbu kryptoměnou – zaplať prosím kartou. Nic jsme nezměnili.',
  wrong_status: 'Rezervaci v tomto stavu už nelze upravit (stornovaná nebo ukončená). Nic jsme nezměnili.',
  crypto_flow_unsupported: 'Kryptoměnou tady zaplatit nejde. Nic jsme nezměnili.',
  validation_unavailable: 'Doplatek teď nejde ověřit – zkus to prosím za chvíli. Nic jsme nezměnili.',
  too_many_requests: 'Příliš mnoho pokusů o platbu kryptoměnou – zkus to prosím později, nebo zaplať kartou. Nic jsme nezměnili.',
  request_conflict: 'Platba se právě zakládá – zkus to prosím za chvíli znovu. Nic jsme nezměnili.',
}
const fail = (code: string, status = errorStatus(code)) => refuse(status, code, {}, TXT[code] ?? TXT.crypto_unavailable)

/** `pay_method:'crypto'` u toku, který krypto neumí (rezervace jde přes crypto-payment). */
export const cryptoNotSupported = () => fail('crypto_flow_unsupported', 400)

/** Kanál platby z těla: web = checkout z webu; appka posílá `crypto_source` nebo (R2-11) `source` ∈ 'app' | 'app_ios'. */
export function cryptoSource(raw: Record<string, unknown>, webCheckout: boolean): Source {
  if (webCheckout) return 'web'
  // mimo checkout webu nikdy 'web' — tělo požadavku nesmí obejít vypnutý přepínač appky (L22); iPhone i přes `source` (R2-11)
  return raw.crypto_source === 'app_ios' || raw.source === 'app_ios' ? 'app_ios' : 'app'
}

export async function cryptoChangeFlow(sb: Sb, a: {
  bookingId: string; userId: string | null; change: Record<string, unknown>
  /** výsledek serverového dry-runu (totéž, co jde u karty do metadata.srv) */
  srv: string | null
  /** přesný doplatek v Kč (server) */
  due: number
  locale: unknown; asset: unknown; source: Source; privileged: boolean
}): Promise<Response> {
  const av = await cryptoAvailable(sb, a.source, a.privileged)
  if (!av.ok) return fail(av.code, av.status)
  if (!isAsset(a.asset)) return fail('asset_disabled', 400)
  const number = a.bookingId.slice(-8).toUpperCase()
  let email = '', name = '', bLang: unknown = null
  try {
    const { data } = await sb.from('bookings').select('id, language, profiles(full_name, email)').eq('id', a.bookingId).maybeSingle()
    const p = (Array.isArray(data?.profiles) ? data.profiles[0] : data?.profiles) as { full_name?: string; email?: string } | null
    email = p?.email || ''; name = p?.full_name || ''; bLang = data?.language ?? null
  } catch { /* bez e-mailu — údaje má zákazník na stránce */ }
  const lang = cryptoLang(a.locale, bLang)
  if (!a.privileged) {
    // H2: trvalý strop zakládání (e-mail zákazníka / účet) — dřív než se sáhne na adresu peněženky
    const g = await requestGuard(sb, { asset: a.asset, email: email || (a.userId ? 'user:' + a.userId : null), target: 'chg:' + a.bookingId })
    if (!g.ok) return fail(g.code, 429)
  }
  const res = await createCryptoRequest(sb, {
    kind: 'booking_change', asset: a.asset, amountCzk: a.due, bookingId: a.bookingId, chg: JSON.stringify(a.change), srv: a.srv,
    changeKind: bankChangeKind(a.change), lang, source: a.source === 'web' ? 'web' : 'app', createdBy: a.userId,
  })
  if (!res.ok) return fail(res.code === 'not_found' || res.code === 'missing_change' ? 'wrong_status' : res.code)
  let mailed = false
  if (!res.reused) {
    if (email && res.details.address && res.details.expires_at) {
      mailed = await sendCryptoRequestMail({ lang, email, name, kind: 'booking_change', number, asset: a.asset,
        address: String(res.details.address), amountCrypto: res.details.amount_crypto, amountCzk: res.details.amount_czk,
        expiresAt: String(res.details.expires_at), bookingId: a.bookingId })
    }
    try {
      await sb.from('debug_log').insert({ source: 'process-payment', action: 'crypto_change_request_created', component: 'extension', status: 'ok',
        request_data: { booking_id: a.bookingId, request_id: res.details.request_id, asset: a.asset, amount_czk: res.details.amount_czk } })
    } catch { /* ignore */ }
  }
  return respond(200, { success: true, pay_method: 'crypto', reused: res.reused, mailed,
    booking_id: a.bookingId, booking_number: number, ...res.details })
}

/** Zákazník začal platit TUTÉŽ úpravu kartou → čekající krypto požadavek zrušit (adresa se sleduje dál —
 *  pozdější platba jde obsluze). Bez SQL / bez požadavku nic nedělá; nikdy nevyhodí. */
export async function cancelPendingCryptoChange(sb: Sb, bookingId: string): Promise<void> {
  try {
    const { data, error } = await sb.from('crypto_payment_requests').select('id').eq('booking_id', bookingId)
      .eq('kind', 'booking_change').eq('status', 'pending').limit(1)
    if (error || !Array.isArray(data) || !data.length) return
    await sb.rpc('cancel_crypto_payment_request', { p_request_id: (data[0] as { id: string }).id, p_note: 'zákazník zvolil platbu kartou' })
  } catch { /* ignore */ }
}
