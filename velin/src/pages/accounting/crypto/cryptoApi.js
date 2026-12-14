// Finance → Krypto: veškerá komunikace s backendem (kontrakt SQL 20261214a–c + edge crypto-sync).
// ČTENÍ: tabulky crypto_* (RLS: jen admin). ZÁPIS: výhradně auditované RPC admin_crypto_* a akce edge crypto-sync.
// Dokud databázová část / edge funkce neexistuje, vrací volání { ok:false, missing:true } a obrazovka ukáže jen
// klidné upozornění. Veřejný klíč peněženky se z tohoto modulu ven nedostane celý (maskKey) a nikdy se neloguje.
import { supabase } from '../../../lib/supabase'
import { debugAction } from '../../../lib/debugLog'
import { isMissing } from '../bank/bankApi'
import { maskKey, REQ_FILTER_STATUSES } from './cryptoFormat'

const EDGE_MISSING = ['crypto_unavailable', 'unknown_action', 'bad_action', 'invalid_action', 'not_found_action']

function fromPostgrest({ data, error, status, count }) {
  if (error) {
    if (isMissing(error, status)) return { ok: false, missing: true, code: error.code || 'missing' }
    if (!status) return { ok: false, lost: true, code: 'network' }
    return { ok: false, code: status === 401 || status === 403 ? 'forbidden' : (error.code || 'error'), message: error.message }
  }
  if (data && typeof data === 'object' && !Array.isArray(data) && (data.success === false || (data.error && Object.keys(data).length === 1))) {
    return { ok: false, code: data.error || 'error', data }
  }
  return { ok: true, data, count }
}
export async function safe(fn) {
  try { return fromPostgrest(await fn()) } catch { return { ok: false, lost: true, code: 'network' } }
}
export const rpc = (name, args) => safe(() => supabase.rpc(name, args))
// Akce obsluhy jdou přes debugAction. Argumenty s klíčem / adresou peněženky se do logu NEPOSÍLAJÍ (jen „asset“).
export const rpcAction = (label, name, args, logArgs = args) => safe(() => debugAction('crypto.' + label, 'Krypto', () => supabase.rpc(name, args), logArgs))

/** Edge crypto-sync. `need` = klíč, který úspěšná odpověď musí mít (jinak starší nasazení akci nezná). */
export async function cryptoEdge(body, need = null, log = true) {
  let data = null
  let status = 200
  try {
    const call = () => supabase.functions.invoke('crypto-sync', { body })
    const res = log ? await debugAction('crypto.' + body.action, 'Krypto', call, { action: body.action, asset: body.asset || null }) : await call()
    data = res?.data ?? null
    if (res?.error) {
      const ctx = res.error.context
      status = Number(ctx?.status) || 0
      if (!status) return { ok: false, lost: true, code: 'network' }
      try { data = await ctx.json() } catch { data = null }
    }
  } catch { return { ok: false, lost: true, code: 'network' } }
  const code = (data && (data.error || data.code)) || null
  if (status === 404 || EDGE_MISSING.includes(code) || (status === 400 && !code)) return { ok: false, missing: true, code: code || 'missing' }
  if (status === 401 || status === 403) return { ok: false, code: 'forbidden' }
  if (data && data.success === false) return { ok: false, code: code || 'error', data }
  if (status >= 400 || !data || typeof data !== 'object') return { ok: false, code: code || `http_${status}`, data }
  if (need && !(need in data)) return { ok: false, missing: true, code: 'old_edge' }
  return { ok: true, data }
}

// ── Přehled (brána obrazovky) ──
export async function loadOverview() {
  const r = await rpc('admin_crypto_overview')
  if (r.ok && r.data && typeof r.data === 'object' && 'assets' in r.data) return { ok: true, overview: r.data }
  if (r.ok) return { ok: false, missing: true, code: 'missing' }
  return r
}

// ── Požadavky na platbu ──
export const REQ_COLS = 'id, kind, booking_id, order_id, change_kind, asset, match_mode, address, amount_czk, rate_czk, amount_crypto, min_confirmations, status, reason, followup, followup_done_at, received_crypto, confirmations, txids, note, created_at, expires_at, detected_at, paid_at, source'
export async function loadRequests({ filter = 'open', search = '', page = 1, perPage = 25 } = {}) {
  const r = await safe(() => {
    let q = supabase.from('crypto_payment_requests').select(REQ_COLS, { count: 'exact' })
    const st = REQ_FILTER_STATUSES[filter]
    if (st) q = q.in('status', st)
    const s = String(search || '').replace(/[,()"\\*%]/g, ' ').trim()
    if (s) {
      const parts = [`address.ilike.%${s}%`, `txids.cs.{${s}}`]
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) parts.push(`booking_id.eq.${s}`, `order_id.eq.${s}`, `id.eq.${s}`)
      q = q.or(parts.join(','))
    }
    return q.order('created_at', { ascending: false }).range((page - 1) * perPage, page * perPage - 1)
  })
  if (!r.ok) return r
  return { ok: true, rows: r.data || [], total: r.count || 0 }
}
export async function loadRequest(id) {
  const r = await safe(() => supabase.from('crypto_payment_requests').select(REQ_COLS).eq('id', id).maybeSingle())
  return r.ok ? { ok: true, row: r.data || null } : r
}
export async function loadRequestTransactions(id) {
  const r = await safe(() => supabase.from('crypto_transactions').select('*').eq('request_id', id).order('first_seen_at', { ascending: false }))
  return r.ok ? { ok: true, rows: r.data || [] } : r
}
/** Krypto platby jedné rezervace (řádek „Způsob platby“ v detailu rezervace) — zaplacené / zachycené, nejnovější první. */
export async function loadBookingPayments(bookingId) {
  const r = await safe(() => supabase.from('crypto_payment_requests').select(REQ_COLS).eq('booking_id', bookingId)
    .in('status', ['paid', 'detected', 'review']).order('created_at', { ascending: false }).limit(10))
  return r.ok ? { ok: true, rows: r.data || [] } : r
}
/** Cíl požadavku (rezervace / objednávka) jen pro zobrazení. */
export async function loadTarget(req) {
  if (req?.booking_id) {
    const r = await safe(() => supabase.from('bookings').select('id, status, payment_status, total_price, start_date, end_date, customer_name, profiles(full_name, email)').eq('id', req.booking_id).maybeSingle())
    return r.ok && r.data ? { type: 'booking', row: r.data } : null
  }
  if (req?.order_id) {
    const r = await safe(() => supabase.from('shop_orders').select('id, order_number, customer_name, customer_email, status, payment_status').eq('id', req.order_id).maybeSingle())
    return r.ok && r.data ? { type: 'order', row: r.data } : null
  }
  return null
}

// ── K vyřešení ──
export async function loadReview() {
  const [req, tx] = await Promise.all([
    safe(() => supabase.from('crypto_payment_requests').select(REQ_COLS)
      .or('status.in.(review,failed),and(followup.not.is.null,followup_done_at.is.null)').order('created_at', { ascending: false }).limit(100)),
    safe(() => supabase.from('crypto_transactions').select('*').eq('status', 'unmatched').order('first_seen_at', { ascending: false }).limit(100)),
  ])
  if (!req.ok) return req
  if (!tx.ok) return tx
  // selhané platby, ke kterým už vratka existuje, patří do záložky Vratky (stejně jako failed_open v přehledu)
  const failedIds = (req.data || []).filter(q => q.status === 'failed').map(q => q.id)
  let refunded = new Set()
  if (failedIds.length) {
    const f = await safe(() => supabase.from('crypto_refunds').select('request_id').in('request_id', failedIds).neq('status', 'cancelled'))
    refunded = new Set(((f.ok && f.data) || []).map(x => x.request_id))
  }
  return { ok: true, requests: (req.data || []).filter(q => !(q.status === 'failed' && refunded.has(q.id))), transfers: tx.data || [] }
}
/** Kandidáti ke spárování převodu: požadavky téže mince, které ještě nejsou zaplacené (nejbližší částka první). */
export async function pairCandidates(tx) {
  const r = await safe(() => supabase.from('crypto_payment_requests').select(REQ_COLS).eq('asset', tx.asset)
    .in('status', ['pending', 'detected', 'expired', 'cancelled', 'review']).order('created_at', { ascending: false }).limit(60))
  if (!r.ok) return r
  const amt = Number(tx.amount) || 0
  const t = Date.parse(tx.block_time || tx.first_seen_at) || Date.now()
  const rows = (r.data || []).map(q => ({ ...q, _diff: Math.abs(Number(q.amount_crypto) - amt) / (Number(q.amount_crypto) || 1), _dt: Math.abs(Date.parse(q.created_at) - t) }))
  rows.sort((a, b) => a._diff - b._diff || a._dt - b._dt)
  return { ok: true, rows: rows.slice(0, 10) }
}
export const pairTransaction = (txId, requestId, accept, note) =>
  rpcAction('pair', 'admin_crypto_pair_transaction', { p_tx_id: txId, p_request_id: requestId, p_accept: !!accept, p_note: note || null })
export const ignoreTransaction = (txId, note) => rpcAction('ignore', 'admin_crypto_ignore_transaction', { p_tx_id: txId, p_note: note })
export const resolveRequest = (id, action, note) => rpcAction('resolve_' + action, 'admin_crypto_resolve_request', { p_request_id: id, p_action: action, p_note: note || null })
/** Po ručním spárování / přijetí: edge potvrdí cíl stejnými rutinami jako automatika. */
export const processRequest = (id) => cryptoEdge({ action: 'process', request_id: id })
export const syncNow = () => cryptoEdge({ action: 'sync' })

// ── Vratky ──
const REFUND_COLS = 'id, booking_id, order_id, credit_note_id, request_id, asset, amount_czk, rate_czk, amount_crypto, address, address_set_at, address_set_by, status, due_at, sent_txid, sent_at, note, created_at'
export async function loadRefunds({ open = true, bookingId = null, orderId = null } = {}) {
  const r = await safe(() => {
    let q = supabase.from('crypto_refunds').select(REFUND_COLS)
    if (bookingId) q = q.eq('booking_id', bookingId)
    if (orderId) q = q.eq('order_id', orderId)
    if (open) q = q.in('status', ['awaiting_address', 'ready'])
    return q.order(open ? 'due_at' : 'created_at', { ascending: open }).limit(200)
  })
  return r.ok ? { ok: true, rows: r.data || [] } : r
}
/** Jedna krypto vratka podle id (propojení z vratky předplatného — subscription_refunds.crypto_refund_id). */
export async function loadRefundById(id) {
  const r = await safe(() => supabase.from('crypto_refunds').select(REFUND_COLS).eq('id', id).maybeSingle())
  return r.ok ? { ok: true, row: r.data || null } : r
}
// Akce nad vratkou jdou PŘEDNOSTNĚ přes edge crypto-sync (kontrola adresy podle sítě, e-mail zákazníkovi, audit pod
// účtem obsluhy); přímé RPC zůstává jen jako cesta pro nasazení, kde edge akci ještě nezná (odpověď „neznámá akce“).
// Při chybě spojení se na RPC NEPŘEPÍNÁ (akce mohla proběhnout) — obsluha uvidí chybu a zkusí to znovu.
const EDGE_ACTIONS = { refundAddress: 'refund_address', refundSent: 'refund_sent' }
const edgeUnknown = new Set()
async function edgeFirst(name, body, fallback) {
  const action = EDGE_ACTIONS[name]
  if (action && !edgeUnknown.has(action)) {
    const r = await cryptoEdge({ action, ...body })
    if (!r.missing) return { ...r, viaEdge: true }
    edgeUnknown.add(action)
  }
  return fallback()
}
export const setRefundAddress = (id, address) => edgeFirst('refundAddress', { refund_id: id, address },
  () => rpcAction('refund_address', 'admin_crypto_refund_set_address', { p_refund_id: id, p_address: address }, { refund_id: id }))
/** Žádost o adresu pro vratku e-mailem zákazníkovi (znovu / po založení vratky obsluhou) — edge; { missing } = starší nasazení. */
export const mailRefundAddressRequest = (refundId) => (edgeUnknown.has('refund_mail') ? Promise.resolve({ ok: false, missing: true, code: 'missing' })
  : cryptoEdge({ action: 'refund_mail', refund_id: refundId }).then(r => { if (r.missing) edgeUnknown.add('refund_mail'); return r }))
export const refundMailMissing = () => edgeUnknown.has('refund_mail')
/** viaEdge = e-mail zákazníkovi už poslal server (data.mailed); jinak ho posílá Velín (cryptoRefundMail.js). */
export const markRefundSent = (id, txid, note) => edgeFirst('refundSent', { refund_id: id, txid, note: note || null },
  () => rpcAction('refund_sent', 'admin_crypto_refund_sent', { p_refund_id: id, p_txid: txid, p_note: note || null }))

// ── Peněženky a nastavení (jen superadmin; RPC to hlídá samo) ──
export async function loadWallets() {
  const r = await safe(() => supabase.from('crypto_wallets').select('asset, enabled, mode, xpub, address, addr_type, min_confirmations, sort_order, verified_at, updated_at').order('sort_order'))
  if (!r.ok) return r
  // klíč / adresu dál posíláme jen zkráceně — celé hodnoty se v prohlížeči nikde nedrží
  return { ok: true, rows: (r.data || []).map(({ xpub, address, ...w }) => ({ ...w, key_masked: maskKey(w.mode === 'xpub' ? xpub : address), has_key: !!(w.mode === 'xpub' ? xpub : address) })) }
}
export async function loadFirstAddresses(asset) {
  const r = await safe(() => supabase.from('crypto_addresses').select('idx, address').eq('asset', asset).lt('idx', 5).order('idx'))
  return r.ok ? { ok: true, rows: r.data || [] } : r
}
/** Celá pevná adresa jen na vyžádání v kroku ověření (porovnání s peněženkou) — nikde se neukládá. */
export async function loadStaticAddress(asset) {
  const r = await safe(() => supabase.from('crypto_wallets').select('address').eq('asset', asset).maybeSingle())
  return r.ok ? (r.data && r.data.address) || null : null
}
export const saveWallet =({ asset, mode, xpub, address, addrType, minConf }) => rpcAction('wallet_save', 'admin_crypto_wallet_save',
  { p_asset: asset, p_mode: mode, p_xpub: xpub || null, p_address: address || null, p_addr_type: addrType || 'p2wpkh', p_min_conf: minConf ?? null },
  { asset, mode, addr_type: addrType, min_conf: minConf ?? null })
export const verifyWallet = (asset) => rpcAction('wallet_verify', 'admin_crypto_wallet_verify', { p_asset: asset })
export const enableWallet = (asset, on) => rpcAction('wallet_enable', 'admin_crypto_wallet_enable', { p_asset: asset, p_on: !!on })
/** Odvození zásoby adres z uloženého klíče (edge). Starší / jiná verze edge může akci znát jako `derive`. */
export async function fillAddresses(asset) {
  const a = await cryptoEdge({ action: 'wallet_fill', asset })
  if (a.ok || !a.missing) return a
  return cryptoEdge({ action: 'derive', asset })
}
export async function loadSettings() {
  const r = await safe(() => supabase.from('app_settings').select('value').eq('key', 'crypto_payments').maybeSingle())
  return r.ok ? { ok: true, value: (r.data && r.data.value) || null } : r
}
export const saveSettings = (patch) => rpcAction('settings_save', 'admin_crypto_settings_save', { p_patch: patch })
