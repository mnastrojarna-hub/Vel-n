// Finance → Krypto: komunikace s backendem (kontrakt SQL 20261214a–d + edge crypto-sync).
// ČTENÍ: tabulky crypto_* (RLS: jen admin). ZÁPIS: výhradně auditované RPC admin_crypto_* a akce edge crypto-sync.
// Dokud databázová část / edge funkce neexistuje, vrací volání { ok:false, missing:true } a obrazovka ukáže jen
// klidné upozornění. Moduly: cryptoCore.js (jádro volání), cryptoRefundApi.js (vratky), cryptoWalletApi.js
// (peněženky), cryptoHardening.js (akce ze zpevnění serveru) — tento soubor je pro ostatní obrazovky jediný vstup.
import { supabase } from '../../../lib/supabase'
import { cryptoEdge, rpc, rpcAction, safe, selectCols } from './cryptoCore'
import { REQ_FILTER_STATUSES } from './cryptoFormat'

export { cryptoEdge, rpc, rpcAction, safe } from './cryptoCore'
export * from './cryptoRefundApi'
export * from './cryptoWalletApi'

// ── Přehled (brána obrazovky) ──
export async function loadOverview() {
  const r = await rpc('admin_crypto_overview')
  if (r.ok && r.data && typeof r.data === 'object' && 'assets' in r.data) return { ok: true, overview: r.data }
  if (r.ok) return { ok: false, missing: true, code: 'missing' }
  return r
}

// ── Požadavky na platbu ──
export const REQ_COLS = 'id, kind, booking_id, order_id, change_kind, asset, match_mode, address, amount_czk, rate_czk, amount_crypto, min_confirmations, status, reason, followup, followup_done_at, received_crypto, confirmations, txids, note, created_at, expires_at, detected_at, paid_at, source'
// zpevnění (d1): viděno, zatím nepotvrzeno sítí + okamžik předání obsluze
const REQ_EXTRA = 'pending_crypto, review_at'
const reqSelect = (build) => selectCols('crypto_payment_requests', REQ_COLS, REQ_EXTRA, build)
export async function loadRequests({ filter = 'open', search = '', page = 1, perPage = 25 } = {}) {
  const r = await reqSelect((from, cols) => {
    let q = from.select(cols, { count: 'exact' })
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
  const r = await reqSelect((from, cols) => from.select(cols).eq('id', id).maybeSingle())
  return r.ok ? { ok: true, row: r.data || null } : r
}
export async function loadRequestTransactions(id) {
  const r = await safe(() => supabase.from('crypto_transactions').select('*').eq('request_id', id).order('first_seen_at', { ascending: false }))
  return r.ok ? { ok: true, rows: r.data || [] } : r
}
/** Krypto platby jedné rezervace (řádek „Způsob platby“ v detailu rezervace) — zaplacené / zachycené, nejnovější první. */
export async function loadBookingPayments(bookingId) {
  const r = await reqSelect((from, cols) => from.select(cols).eq('booking_id', bookingId)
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
    reqSelect((from, cols) => from.select(cols)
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

// ── Nastavení (jen superadmin; RPC to hlídá samo) ──
export async function loadSettings() {
  const r = await safe(() => supabase.from('app_settings').select('value').eq('key', 'crypto_payments').maybeSingle())
  return r.ok ? { ok: true, value: (r.data && r.data.value) || null } : r
}
export const saveSettings = (patch) => rpcAction('settings_save', 'admin_crypto_settings_save', { p_patch: patch })
