// ===== crypto-sync/admin-actions.ts =====
// Akce Velínu (Finance → Krypto). Rozhodnutí obsluhy jde přes admin RPC POD JWT VOLAJÍCÍHO (is_admin + auth.uid
// do auditu) a hned potom ho dokončí stejná rutina jako automatika (processOne):
//   pair           {tx_id, request_id, accept?, note?}    ruční spárování převodu s požadavkem
//   resolve        {request_id, action, note?}            accept | refund (→ e-mail o adrese) | dismiss | followup_done
//   refund_open    {booking_id | order_id, amount_czk, credit_note_id?, mail?}   vratka (server / admin)
//   refund_address {refund_id, address}                  adresa zadaná obsluhou (kontrola sítě a formátu)
//   refund_sent    {refund_id, txid, note?}               vratka odeslána → e-mail zákazníkovi
//   refund_mail    {refund_id}                            znovu poslat žádost o adresu
import { validateAddress } from '../_shared/crypto/address-validate.ts'
import type { OpsEnv } from '../_shared/crypto/ops.ts'
import { mailRefundAddress, mailRefundSent, openCryptoRefund } from '../_shared/crypto/refund.ts'
import { cryptoSqlMissing } from '../_shared/crypto/request.ts'
import { processOne } from './run.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const note = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : null)

export type AdminCtx = { sb: Sb; caller: () => Sb; env: OpsEnv; service: boolean }

async function callerRpc(a: AdminCtx, fn: string, args: Row): Promise<Row> {
  const { data, error } = await a.caller().rpc(fn, args)
  if (error) return { success: false, error: cryptoSqlMissing(error) ? 'crypto_unavailable' : 'rpc_failed' }
  return (data || { success: false, error: 'rpc_failed' }) as Row
}

const refundRow = async (sb: Sb, id: string): Promise<Row | null> =>
  ((await sb.from('crypto_refunds').select('*').eq('id', id).maybeSingle()).data || null) as Row | null

export async function adminAction(a: AdminCtx, action: string, body: Row): Promise<{ status: number; body: Row } | null> {
  const ok = (b: Row) => ({ status: b.success === false ? 400 : 200, body: b })
  if (action === 'pair') {
    const txId = Number(body.tx_id)
    if (!Number.isInteger(txId) || txId <= 0 || !isUuid(body.request_id)) return ok({ success: false, error: 'bad_input' })
    const r = await callerRpc(a, 'admin_crypto_pair_transaction', { p_tx_id: txId, p_request_id: body.request_id,
      p_accept: body.accept === true, p_note: note(body.note) })
    if (r.success !== true) return ok(r)
    return ok({ ...r, processed: r.ready === true ? await processOne(a.sb, a.env, body.request_id) : null })
  }
  if (action === 'resolve') {
    if (!isUuid(body.request_id) || typeof body.action !== 'string') return ok({ success: false, error: 'bad_input' })
    const r = await callerRpc(a, 'admin_crypto_resolve_request', { p_request_id: body.request_id, p_action: body.action, p_note: note(body.note) })
    if (r.success !== true) return ok(r)
    if (body.action === 'accept') return ok({ ...r, processed: r.ready === true ? await processOne(a.sb, a.env, body.request_id) : null })
    if (body.action === 'refund' && isUuid(r.refund_id)) {
      const f = await refundRow(a.sb, r.refund_id)
      return ok({ ...r, mailed: f ? await mailRefundAddress(a.sb, f, null, a.env) : false })
    }
    return ok(r)
  }
  if (action === 'refund_open') {
    const amount = Number(body.amount_czk)
    const bId = isUuid(body.booking_id) ? body.booking_id : null
    const oId = isUuid(body.order_id) ? body.order_id : null
    if (!(amount > 0) || (!bId) === (!oId)) return ok({ success: false, error: 'bad_input' })
    const res = await openCryptoRefund(a.sb, { bookingId: bId, orderId: oId, creditNoteId: isUuid(body.credit_note_id) ? body.credit_note_id : null,
      amountCzk: amount, mail: body.mail !== false, env: a.env })
    if (!res.ok) return ok({ success: false, error: res.code })
    const f = res.refund
    return ok({ success: true, reused: res.reused, mailed: res.mailed, refund_id: f.id, asset: f.asset, amount_crypto: f.amount_crypto,
      amount_czk: f.amount_czk, status: f.status, due_at: f.due_at })
  }
  if (action === 'refund_address') {
    if (!isUuid(body.refund_id)) return ok({ success: false, error: 'bad_input' })
    const f = await refundRow(a.sb, body.refund_id)
    if (!f) return ok({ success: false, error: 'not_found' })
    const chk = validateAddress(f.asset, body.address)
    if (!chk.ok) return ok({ success: false, error: chk.error })
    return ok(await callerRpc(a, 'admin_crypto_refund_set_address', { p_refund_id: f.id, p_address: chk.address }))
  }
  if (action === 'refund_sent') {
    if (!isUuid(body.refund_id)) return ok({ success: false, error: 'bad_input' })
    const r = await callerRpc(a, 'admin_crypto_refund_sent', { p_refund_id: body.refund_id,
      p_txid: typeof body.txid === 'string' ? body.txid.trim() : '', p_note: note(body.note) })
    if (r.success !== true) return ok(r)
    const f = await refundRow(a.sb, body.refund_id)
    return ok({ ...r, mailed: f ? await mailRefundSent(a.sb, f, a.env) : false })
  }
  if (action === 'refund_mail') {
    if (!isUuid(body.refund_id)) return ok({ success: false, error: 'bad_input' })
    const f = await refundRow(a.sb, body.refund_id)
    if (!f) return ok({ success: false, error: 'not_found' })
    if (f.status !== 'awaiting_address' && f.status !== 'ready') return ok({ success: false, error: 'wrong_status' })
    return ok({ success: true, mailed: await mailRefundAddress(a.sb, f, null, a.env) })
  }
  return null
}
