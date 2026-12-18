// ===== _shared/crypto/request.ts =====
// Požadavek na platbu kryptoměnou (crypto_payment_requests, SQL 20261214a/b1) — sdílené pro crypto-payment
// (rezervace, doplatek z Velína) a process-payment (e-shop, poukaz, doplatek úpravy). Vzor _shared/bank-request.ts.
//   cryptoAvailable   SQL nasazené? přepínač kanálu zapnutý (nebo volá admin — tichý režim K7 §2)?
//   createCryptoRequest  RPC create_crypto_payment_request (částku v minci, adresu a platnost určuje SQL)
//   requestDetails    veřejné údaje pro web / appku (+ QR matice, odkaz pro peněženku) — nikdy xpub
// Bez nasazeného SQL vrací { ok:false, code:'crypto_unavailable' } — volající nabídne kartu; nic nevznikne.
import { ASSETS, type AssetCode, assetOf, isAsset } from './assets.ts'
import { holdMinutesFrom, holdUnified, loadPayCaps } from '../pay-hold.ts'
import { fromUnits, toUnits } from './math.ts'
import { qrFor } from './qr.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

/** Chybí tabulka / sloupec / funkce (SQL krypta ještě není nasazené)? */
export function cryptoSqlMissing(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false
  return /PGRST20[245]|42P01|42703|42883|could not find the (function|table|'?\w+'? column)|does not exist/i
    .test(`${e.code || ''} ${e.message || ''}`)
}

export type Source = 'web' | 'app' | 'app_ios'
export const normSource = (v: unknown): Source => (v === 'app' || v === 'app_ios' ? v : 'web')

export type CryptoSettings = {
  quote_minutes_booking: number; quote_minutes_other: number; underpay_tolerance_pct: number; refund_days: number
  min_czk: number; rate_max_age_minutes: number
}
export const SETTINGS_DEFAULT: CryptoSettings = { quote_minutes_booking: 180, quote_minutes_other: 1440, underpay_tolerance_pct: 1, refund_days: 30, min_czk: 50, rate_max_age_minutes: 15 }

export async function cryptoSettings(sb: Sb): Promise<CryptoSettings> {
  const out = { ...SETTINGS_DEFAULT }
  try {
    const { data } = await sb.from('app_settings').select('value').eq('key', 'crypto_payments').maybeSingle()
    const v = (data?.value ?? {}) as Row
    for (const k of Object.keys(out) as Array<keyof CryptoSettings>) {
      const n = Number(v?.[k])
      if (v?.[k] != null && v[k] !== '' && Number.isFinite(n)) out[k] = n
    }
  } catch { /* výchozí */ }
  // Sjednocení plateb (SQL 20261219a/h): se zapnutou jednotnou lhůtou platí pro krypto stejná lhůta jako
  // pro QR / převod (Velín → Finance → Banka). Bez SQL / bez nastavení = hodnoty krypta jako dosud.
  const caps = await loadPayCaps(sb)
  if (holdUnified(caps)) {
    out.quote_minutes_booking = holdMinutesFrom(caps, 'booking')
    out.quote_minutes_other = holdMinutesFrom(caps, 'order')
  }
  return out
}

/** Je SQL krypta nasazené (tabulka požadavků existuje)? */
export async function cryptoSqlPresent(sb: Sb): Promise<boolean> {
  try {
    const { error } = await sb.from('crypto_payment_requests').select('id').limit(1)
    return !error
  } catch { return false }
}

/** Přepínač kanálu (chybějící řádek = vypnuto; iPhone = app A ZÁROVEŇ app_ios). */
export async function flagOn(sb: Sb, source: Source): Promise<boolean> {
  const keys = source === 'web' ? ['crypto_payments_web'] : source === 'app' ? ['crypto_payments_app'] : ['crypto_payments_app', 'crypto_payments_app_ios']
  try {
    const { data, error } = await sb.from('feature_flags').select('key, enabled').in('key', keys)
    if (error || !Array.isArray(data)) return false
    return keys.every((k) => (data as Row[]).some((r) => r.key === k && r.enabled === true))
  } catch { return false }
}

export type Avail = { ok: true } | { ok: false; status: number; code: 'crypto_unavailable' | 'crypto_not_allowed' }

/** SQL + přepínač (admin / server smí i při vypnutém přepínači — tichý režim pro ostrou zkoušku). */
export async function cryptoAvailable(sb: Sb, source: Source, privileged: boolean): Promise<Avail> {
  if (!(await cryptoSqlPresent(sb))) return { ok: false, status: 503, code: 'crypto_unavailable' }
  if (!privileged && !(await flagOn(sb, source))) return { ok: false, status: 403, code: 'crypto_not_allowed' }
  return { ok: true }
}

/** Mince zapnutá a s čerstvým kurzem? (levná kontrola PŘED založením objednávky) */
export async function assetReady(sb: Sb, asset: unknown, s?: CryptoSettings): Promise<{ ok: true } | { ok: false; code: 'asset_disabled' | 'rate_stale' }> {
  if (!isAsset(asset)) return { ok: false, code: 'asset_disabled' }
  const st = s ?? await cryptoSettings(sb)
  try {
    const { data: w } = await sb.from('crypto_wallets').select('enabled').eq('asset', asset).maybeSingle()
    if (!w || w.enabled !== true) return { ok: false, code: 'asset_disabled' }
    const { data: r } = await sb.from('crypto_rates').select('fetched_at').eq('asset', asset).maybeSingle()
    const age = r?.fetched_at ? Date.now() - Date.parse(String(r.fetched_at)) : Infinity
    if (!(age < st.rate_max_age_minutes * 60_000)) return { ok: false, code: 'rate_stale' }
    return { ok: true }
  } catch { return { ok: false, code: 'asset_disabled' } }
}

/** Částka v minci jako řetězec s přesným počtem míst mince. */
export const amountStr = (asset: AssetCode, v: unknown) => {
  try { return fromUnits(toUnits(String(v ?? '0'), ASSETS[asset].decimals, 'round'), ASSETS[asset].decimals) } catch { return String(v ?? '') }
}

/** Veřejné údaje požadavku (řádek tabulky, odpověď create RPC nebo get_crypto_payment_request). */
export function requestDetails(r: Row) {
  const a = assetOf(r.asset)
  const id = String(r.request_id ?? r.id ?? '')
  if (!a) return { request_id: id, status: r.status ?? null }
  const amount = amountStr(a.code, r.amount_crypto)
  const status = r.status === 'pending' && r.expires_at && Date.parse(String(r.expires_at)) <= Date.now() ? 'expired' : r.status
  const q = r.address ? qrFor(a.code, String(r.address), amount) : { pay_uri: null, qr: [] as string[] }
  return {
    request_id: id, kind: r.kind ?? null, status, reason: r.status === 'review' || r.status === 'failed' ? (r.reason ?? null) : null,
    asset: a.code, asset_name: a.name, symbol: a.symbol, network: a.network, token: a.chain !== 'utxo', decimals: a.decimals,
    address: r.address ?? null, amount_crypto: amount, amount_czk: Number(r.amount_czk) || 0, rate_czk: Number(r.rate_czk) || 0,
    expires_at: r.expires_at ?? null, min_confirmations: Number(r.min_confirmations) || 0, confirmations: Number(r.confirmations) || 0,
    received_crypto: amountStr(a.code, r.received_crypto ?? 0),
    // viděno v síti, zatím nepotvrzeno (H1) — vždy přítomné, i v odpovědi na založení (tam 0)
    pending_crypto: amountStr(a.code, r.pending_crypto ?? 0), booking_id: r.booking_id ?? null, order_id: r.order_id ?? null,
    change_kind: r.change_kind ?? null, created_at: r.created_at ?? null, paid_at: r.paid_at ?? null,
    pay_uri: q.pay_uri, qr: q.qr,
  }
}
export type CryptoDetails = ReturnType<typeof requestDetails>

export type CreateArgs = {
  kind: 'booking' | 'surcharge' | 'shop_order' | 'booking_change'; asset: AssetCode; amountCzk: number
  bookingId?: string | null; orderId?: string | null; holdMinutes?: number | null
  chg?: string | null; srv?: string | null; changeKind?: string | null
  lang?: string | null; source?: 'web' | 'app' | 'velin' | null; createdBy?: string | null
}
export type CreateResult =
  | { ok: true; reused: boolean; details: CryptoDetails; row: Row }
  | { ok: false; code: string; detail?: string }

export async function createCryptoRequest(sb: Sb, a: CreateArgs): Promise<CreateResult> {
  let data: Row | null = null
  try {
    const res = await sb.rpc('create_crypto_payment_request', {
      p_kind: a.kind, p_asset: a.asset, p_amount_czk: Math.round((Number(a.amountCzk) || 0) * 100) / 100,
      p_booking_id: a.bookingId ?? null, p_order_id: a.orderId ?? null, p_hold_minutes: a.holdMinutes ?? null,
      p_chg: a.chg ?? null, p_srv: a.srv ?? null, p_change_kind: a.changeKind ?? null,
      p_language: a.lang ?? null, p_source: a.source ?? null, p_created_by: a.createdBy ?? null,
    })
    if (res.error) return { ok: false, code: 'crypto_unavailable', detail: cryptoSqlMissing(res.error) ? 'sql_missing' : res.error.message }
    data = (res.data || null) as Row | null
  } catch (e) { return { ok: false, code: 'crypto_unavailable', detail: (e as Error).message } }
  if (!data || data.success !== true || !data.id || !data.address) return { ok: false, code: String(data?.error || 'crypto_unavailable') }
  return { ok: true, reused: data.reused === true, details: requestDetails(data), row: data }
}

/** H2: strop zakládání podle IP a e-mailu (SQL crypto_request_guard, 20261214d3) — volat PŘED založením objednávky /
 *  požadavku u nepřihlášeného i přihlášeného zákazníka (admin / server ne). Bez SQL (RPC chybí) nebo při chybě
 *  propouští: strop na minci a na cíl hlídá create_crypto_payment_request sám. */
export async function requestGuard(sb: Sb, a: { asset: unknown; ip?: string | null; email?: string | null; target?: string | null }):
  Promise<{ ok: true } | { ok: false; code: 'too_many_requests'; scope: string }> {
  try {
    const { data, error } = await sb.rpc('crypto_request_guard', { p_asset: String(a.asset || ''), p_ip: a.ip ?? null,
      p_email: a.email ?? null, p_target: a.target ?? null })
    if (error || !data) return { ok: true }
    const d = data as Row
    if (d.allowed === false) return { ok: false, code: 'too_many_requests', scope: String(d.scope || '') }
  } catch { /* propustit */ }
  return { ok: true }
}

/** HTTP stav pro chybový kód z RPC / kontrol (stabilní API pro web a appku). */
export function errorStatus(code: string): number {
  if (code === 'not_found') return 404
  if (code === 'already_paid' || code === 'wrong_status' || code === 'missing_change' || code === 'request_conflict') return 409
  if (code === 'too_many_requests') return 429
  if (code === 'crypto_not_allowed' || code === 'forbidden') return 403
  if (code === 'asset_disabled' || code === 'below_minimum' || code === 'invalid_amount' || code === 'bad_target') return 400
  return 503 // crypto_unavailable, rate_stale, no_free_address, no_free_amount
}
