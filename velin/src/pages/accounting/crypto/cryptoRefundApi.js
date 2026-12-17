// Finance → Krypto → Vratky: čtení crypto_refunds a akce obsluhy nad vratkou (kontrakt SQL 20261214b4 + d6 / d6b,
// edge crypto-sync/refund-admin.ts). Každá akce jde nejdřív přes edge; na přímé RPC se přepíná JEN po výslovné
// odpovědi „tuhle akci neznám“ (nikdy po výpadku spojení — akce mohla proběhnout).
import { NIL_UUID, capability, cryptoEdge, edgeActionUnknown, edgeFirst, noteEdgeUnknown, rpc, rpcAction, selectCols } from './cryptoCore'

const REFUND_COLS = 'id, booking_id, order_id, credit_note_id, request_id, asset, amount_czk, rate_czk, amount_crypto, address, address_set_at, address_set_by, status, due_at, sent_txid, sent_at, note, created_at'
// zpevnění (d1): část, kterou kryptem nešlo pokrýt (jde převodem), a platnost odkazu pro zadání adresy
const REFUND_EXTRA = 'uncovered_czk, token_expires_at'

export async function loadRefunds({ open = true, bookingId = null, orderId = null } = {}) {
  const r = await selectCols('crypto_refunds', REFUND_COLS, REFUND_EXTRA, (from, cols) => {
    let q = from.select(cols)
    if (bookingId) q = q.eq('booking_id', bookingId)
    if (orderId) q = q.eq('order_id', orderId)
    if (open) q = q.in('status', ['awaiting_address', 'ready'])
    return q.order(open ? 'due_at' : 'created_at', { ascending: open }).limit(200)
  })
  return r.ok ? { ok: true, rows: r.data || [] } : r
}
/** Jedna krypto vratka podle id (propojení z vratky předplatného, obnovení po změně adresy zákazníkem). */
export async function loadRefundById(id) {
  const r = await selectCols('crypto_refunds', REFUND_COLS, REFUND_EXTRA, (from, cols) => from.select(cols).eq('id', id).maybeSingle())
  return r.ok ? { ok: true, row: r.data || null } : r
}

/** Adresa zadaná obsluhou. Odpověď: changed, mail_queued (e-mail zákazníkovi o adrese jde ze serveru),
 *  warning 'no_checksum' (adresa 0x… bez kontroly velikosti písmen — překlep nejde poznat). */
export const setRefundAddress = (id, address) => edgeFirst({ action: 'refund_address', refund_id: id, address },
  () => rpcAction('refund_address', 'admin_crypto_refund_set_address', { p_refund_id: id, p_address: address }, { refund_id: id }))

/** Žádost o adresu pro vratku e-mailem zákazníkovi (znovu) — jen edge; { missing } = starší nasazení. */
export const mailRefundAddressRequest = (refundId) => (edgeActionUnknown('refund_mail') ? Promise.resolve({ ok: false, missing: true, code: 'missing' })
  : cryptoEdge({ action: 'refund_mail', refund_id: refundId }).then(r => { if (r.missing) noteEdgeUnknown('refund_mail'); return r }))
export const refundMailMissing = () => edgeActionUnknown('refund_mail')

/**
 * „Vratka odeslána“ — s adresou, na kterou obsluha skutečně poslala (server ji porovná s uloženou).
 * Odpověď: payment_status, remainder_open, txid, mail_queued / mailed. viaEdge = volání vyřídil edge.
 * Starší nasazení: edge bez adresy nad novější databází odpoví address_required (nic nezapsal) → přímé RPC
 * s adresou; databáze bez čtvrtého argumentu funkci „nenajde“ (nic nezapsala) → původní volání bez adresy.
 */
export async function markRefundSent(id, txid, address, note) {
  if (!edgeActionUnknown('refund_sent')) {
    const r = await cryptoEdge({ action: 'refund_sent', refund_id: id, txid, address, note: note || null })
    const oldEdge = !r.ok && r.code === 'address_required' && !!address
    if (!r.missing && !oldEdge) return { ...r, viaEdge: true }
    noteEdgeUnknown('refund_sent')
  }
  const args = { p_refund_id: id, p_txid: txid, p_note: note || null }
  const withAddr = await rpcAction('refund_sent', 'admin_crypto_refund_sent', { ...args, p_address: address }, { refund_id: id })
  if (!withAddr.missing) return withAddr
  return rpcAction('refund_sent', 'admin_crypto_refund_sent', args, { refund_id: id })
}

/** Zrušit neodeslanou vratku (omyl / dohoda jinak). Odpověď: credit_note_id, request_id. */
export const cancelRefund = (id, note) => edgeFirst({ action: 'refund_cancel', refund_id: id, note: note || null },
  () => rpcAction('refund_cancel', 'admin_crypto_refund_cancel', { p_refund_id: id, p_note: note || null }))

/** Prodloužit odkaz pro zadání adresy o 60 dní + nový e-mail zákazníkovi. Odpověď: token_expires_at, mail_queued / mailed. */
export const renewRefundLink = (id) => edgeFirst({ action: 'refund_renew', refund_id: id },
  () => rpcAction('refund_renew', 'admin_crypto_refund_renew_token', { p_refund_id: id }))

/** Umí server zrušení vratky a prodloužení odkazu (SQL d6b)? Dotaz bez vedlejších účinků: neexistující vratka →
 *  „not_found“ = funkce existuje; chybějící funkce = starší databáze → tlačítka se neukážou. */
export const refundActionsAvailable = capability(async () => {
  const r = await rpc('admin_crypto_refund_cancel', { p_refund_id: NIL_UUID })
  return r.missing ? false : r.code === 'not_found' ? true : null
})

const DAY = 86400000
/** Platnost odkazu pro zadání adresy: null = server ji nevede; jinak { at, expired, soon } (soon = do 7 dní). */
export function refundLinkState(f, now = Date.now()) {
  const t = f && f.token_expires_at ? Date.parse(f.token_expires_at) : NaN
  if (!Number.isFinite(t)) return null
  return { at: f.token_expires_at, expired: f.token_expired === true || t < now, soon: t >= now && t - now < 7 * DAY }
}
