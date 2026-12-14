// ===== _shared/crypto/confirm.ts =====
// Potvrzení cíle zaplaceného kryptoměnou (K3 §4) — STEJNÉ RPC a rutiny jako karta a převod:
//   booking        confirm_payment(…, 'crypto') → afterBookingPaid z fio-sync (doklady, e-mail, zpráva do appky, audit)
//   surcharge      confirm_booking_surcharge(…, 'crypto', ref)            — doplatek zadaný ve Velínu
//   shop_order     confirmShopPayment(…, 'crypto') (confirm-more.ts)     — e-shop / dárkový poukaz
//   booking_change applyPaidExtension (confirm-more.ts)                  — doplatek úpravy z webu / appky
// processReady = vstup (požadavek „ready“ z crypto_record_transfer / _crypto_recalc_request): rozhodne, potvrdí,
// zapíše konečný stav (crypto_finish_request — přeplatek si označí SQL), audit a provozní e-mail jen u review/failed.
// Rozhodování opsané z fio-sync/confirm-*.ts bez sčítání částí v Kč (to dělá SQL v minci).
import { afterBookingPaid, BOOKING_SELECT } from '../../fio-sync/confirm-booking.ts'
import type { Tx } from '../../fio-sync/util.ts'
import { notifyCryptoReview, type OpsEnv } from './ops.ts'
import { bookingPaidBySubscription } from '../subscription/paid-over.ts'
import { confirmChange, confirmOrder } from './confirm-more.ts'

// deno-lint-ignore no-explicit-any
export type Sb = any
export type Row = Record<string, unknown>
export type ConfirmCtx = { sb: Sb; env: OpsEnv; now?: () => number }
export type Outcome = {
  status: 'paid' | 'review' | 'failed' | 'retry'
  reason?: string | null
  result?: Row
  note?: string | null
  /** provozní e-mail (jen review / failed) */
  ops?: { title: string; text: string }
  /** L17: zákazník zaplatil víc, než cíl nakonec stál (cena mezitím klesla) → přeplatek k vrácení */
  followup?: 'overpaid'
}

/** Po kolika hodinách od zachycení přestat zkoušet (přechodná chyba) a předat obsluze. */
export const RETRY_LIMIT_H = 6
const now = (c: ConfirmCtx) => (c.now ? c.now() : Date.now())
export const short = (v: unknown) => String(v || '').slice(-8).toUpperCase()

/** Odkaz na platbu na rezervaci / v historii: „KRYPTO BTC 1a2b3c4d5e6f“ — z ID POŽADAVKU (ne z transakce: ta se
 *  u nahrazené / vícenásobné platby mění a opakované zpracování by pak vypadalo jako duplicitní platba). */
export function refOf(r: Row): string {
  return ('KRYPTO ' + String(r.asset || '').toUpperCase() + ' ' + String(r.id || '').replace(/-/g, '').slice(0, 12)).trim()
}

/** L17: zaplaceno víc, než cíl stojí (cena po vytvoření platby klesla) — nad 50 Kč a 2 % → přeplatek pro obsluhu. */
export const OVERPAID_MIN_CZK = 50
export const OVERPAID_MIN_PCT = 2
export function overpaid(paid: number, need: number): Pick<Outcome, 'followup' | 'result'> {
  const over = Math.round((paid - need) * 100) / 100
  if (!(over > OVERPAID_MIN_CZK) || !(over > need * OVERPAID_MIN_PCT / 100)) return {}
  return { followup: 'overpaid', result: { overpaid_czk: over, target_czk: need } }
}

export const pragueDate = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' })

/** Umělý pohyb pro sdílené rutiny převodu (afterBookingPaid): fio_id 0, částka v Kč z požadavku. */
export const fakeTx = (c: ConfirmCtx, r: Row): Tx => ({
  fio_id: 0, tx_date: pragueDate(now(c)), amount: Number(r.amount_czk) || 0, currency: 'CZK', vs: null,
  counter_account: null, counter_bank: null, counter_name: null, message: refOf(r), tx_type: 'crypto',
})

/** Jiný ZAPLACENÝ krypto požadavek téhož cíle (= tahle platba je druhá). */
export async function otherPaid(c: ConfirmCtx, r: Row): Promise<boolean> {
  try {
    let q = c.sb.from('crypto_payment_requests').select('id').eq('status', 'paid').eq('kind', r.kind).neq('id', r.id)
    q = r.order_id ? q.eq('order_id', r.order_id) : q.eq('booking_id', r.booking_id)
    const { data } = await q.limit(1)
    return Array.isArray(data) && data.length > 0
  } catch { return false }
}

export const dup = (what: string): Outcome => ({ status: 'review', reason: 'duplicate', note: 'duplicitní platba — vraťte',
  ops: { title: 'duplicitní platba', text: `${what} už je zaplacená. Tato platba kryptoměnou je navíc — vraťte ji zákazníkovi (Velín → Finance → Krypto → Vrátit).` } })
export const closed = (what: string, st: string): Outcome => ({ status: 'review', reason: 'target_closed', note: `cíl ve stavu ${st}`,
  ops: { title: 'platba k uzavřenému cíli', text: `${what} je ve stavu „${st}“ — platba se nepotvrdila. Vraťte ji zákazníkovi, nebo rozhodněte ručně.` } })
export const changed = (what: string, paid: number, now: number): Outcome => ({ status: 'review', reason: 'amount_changed', note: `cena se změnila: požadavek ${paid} Kč, nyní ${now} Kč`,
  ops: { title: 'cena se po vytvoření platby změnila', text: `${what}: zákazník zaplatil částku požadavku (${paid} Kč), ale cena je nyní ${now} Kč. Rozhodněte: přijmout, nebo vrátit.` } })

async function confirmBooking(c: ConfirmCtx, r: Row): Promise<Outcome> {
  const { sb } = c
  const bId = String(r.booking_id)
  const what = 'Rezervace #' + short(bId)
  const ref = refOf(r)
  const { data: b, error } = await sb.from('bookings').select(BOOKING_SELECT + ', payment_reference').eq('id', bId).maybeSingle()
  if (error) return { status: 'retry', note: 'bookings: ' + error.message }
  if (!b) return closed(what, 'smazaná')
  if (b.payment_status === 'paid') {
    if (b.payment_method === 'crypto' && b.payment_reference === ref) return { status: 'paid', note: 'už potvrzeno (opakované zpracování)' }
    return dup(what)
  }
  const st = String(b.status)
  let late = false
  if (!['pending', 'reserved', 'active'].includes(st)) {
    late = st === 'cancelled' && b.payment_status === 'unpaid' && String(b.cancelled_by_source || '') === 'auto'
    if (!late) return closed(what, st)
  }
  const price = Math.round((Number(b.total_price) || 0) * 100) / 100
  const paid = Number(r.amount_czk) || 0
  const accepted = (r.result as Row | null)?.accept_underpaid === true
  if (paid + 1 < price && !accepted) return changed(what, paid, price)
  // M12: zrušená rezervace, jejíž termín už začal, se sama NEobnovuje (zákazník nemusel přijet) — rozhodne obsluha
  if (late && !accepted && Date.parse(String(b.start_date || '')) <= now(c)) {
    return { status: 'review', reason: 'late_started', note: 'pozdní platba — termín už začal',
      ops: { title: 'pozdní platba — termín rezervace už začal', text: `Platba přišla po automatickém zrušení rezervace <strong>#${short(bId)}</strong> a její termín už začal. Rezervace se sama neobnovila — domluvte se se zákazníkem a platbu přijměte, nebo vraťte.` } }
  }
  const over = overpaid(paid, price)

  await sb.from('bookings').update({ payment_reference: ref }).eq('id', bId)
  const { data: cp, error: cpErr } = await sb.rpc('confirm_payment', { p_booking_id: bId, p_method: 'crypto' })
  if (cpErr || (cp as Row | null)?.success === false) {
    const msg = cpErr?.message || String((cp as Row | null)?.error || 'rpc_failed')
    if (late && !cpErr) {
      const { data: again } = await sb.from('bookings').select('status').eq('id', bId).maybeSingle()
      if ((again as Row | null)?.status === 'cancelled') {
        return { status: 'failed', reason: 'late_cancelled', note: 'pozdní platba — rezervaci nešlo obnovit, vraťte',
          ops: { title: 'pozdní platba — termín už není volný', text: `Platba přišla po automatickém zrušení rezervace <strong>#${short(bId)}</strong> a rezervaci už nešlo obnovit (termín nebo výbava jsou mezitím obsazené). Rezervace zůstává zrušená — vraťte platbu zákazníkovi.` } }
      }
    }
    return { status: 'retry', note: 'confirm_payment: ' + msg }
  }
  // R1-1: souběh s předplatným (rezervaci mezitím potvrdilo za 0 Kč) → platba je navíc, do fronty obsluhy k vrácení
  if ((cp as Row | null)?.was_already_paid) return await bookingPaidBySubscription(sb, bId) ? dup(what) : { status: 'paid', note: 'souběh — už potvrzeno' }
  await afterBookingPaid({ sb, caps: { state: true, requests: true }, env: c.env }, fakeTx(c, r), b as Row, '',
    { method: 'crypto', auditAction: 'booking_payment_confirmed_crypto' })
  return { status: 'paid', followup: over.followup, result: { ...(over.result || {}), ...(late ? { late_revived: true } : {}) },
    note: late ? 'pozdní platba — rezervace obnovena' : null }
}

async function confirmSurcharge(c: ConfirmCtx, r: Row): Promise<Outcome> {
  const { sb } = c
  const bId = String(r.booking_id)
  const what = 'Doplatek rezervace #' + short(bId)
  const ref = refOf(r)
  const { data: b, error } = await sb.from('bookings').select('id, status, mod_surcharge_due, payment_reference').eq('id', bId).maybeSingle()
  if (error) return { status: 'retry', note: 'bookings: ' + error.message }
  if (!b) return closed(what, 'smazaná')
  if (String(b.status) === 'cancelled') return closed(what, 'cancelled')
  const due = Math.round((Number(b.mod_surcharge_due) || 0) * 100) / 100
  if (!(due > 0)) return b.payment_reference === ref ? { status: 'paid', note: 'už potvrzeno' } : dup(what)
  const paid = Number(r.amount_czk) || 0
  if (paid + 1 < due && (r.result as Row | null)?.accept_underpaid !== true) return changed(what, paid, due)
  const { data: cs, error: csErr } = await sb.rpc('confirm_booking_surcharge', {
    p_booking_id: bId, p_method: 'crypto', p_vs: null, p_paid_date: pragueDate(now(c)), p_transaction_ref: ref,
  })
  if (csErr) return { status: 'retry', note: 'confirm_booking_surcharge: ' + csErr.message }
  if ((cs as Row | null)?.success === false) {
    return (cs as Row).error === 'no_surcharge_pending' ? dup(what) : { status: 'retry', note: 'confirm_booking_surcharge: ' + String((cs as Row).error) }
  }
  return { status: 'paid', ...overpaid(paid, due) }
}

async function dispatch(c: ConfirmCtx, r: Row): Promise<Outcome> {
  if (r.kind === 'booking') return await confirmBooking(c, r)
  if (r.kind === 'surcharge') return await confirmSurcharge(c, r)
  if (r.kind === 'shop_order') return await confirmOrder(c, r)
  if (r.kind === 'booking_change') return await confirmChange(c, r)
  return { status: 'review', reason: 'bad_target', note: 'neznámý druh požadavku' }
}

async function debug(sb: Sb, action: string, status: string, data: Row, err?: string | null) {
  try { await sb.from('debug_log').insert({ source: 'crypto-sync', action, component: 'crypto', status, request_data: data, error_message: err || null }) } catch { /* ignore */ }
}

/** Potvrdí „ready“ požadavek a zapíše konečný stav. Přechodná chyba → retry (zkusí se při dalším běhu). */
export async function processReady(c: ConfirmCtx, r: Row): Promise<Outcome> {
  let out: Outcome
  try { out = await dispatch(c, r) } catch (e) { out = { status: 'retry', note: (e as Error).message } }
  const id = String(r.id)
  if (out.status === 'retry') {
    // „Zpracovat znovu“ z Velínu (result.retry_since) dává novou lhůtu — jinak by starý požadavek spadl hned zpět
    const since = Math.max(Date.parse(String(r.detected_at || r.created_at || '')) || 0,
      Date.parse(String((r.result as Row | null)?.retry_since || '')) || 0)
    if (!(since > 0 && now(c) - since > RETRY_LIMIT_H * 3600_000)) {
      await debug(c.sb, 'confirm_retry', 'warning', { request_id: id, kind: r.kind }, out.note)
      return out
    }
    out = { status: 'review', reason: 'confirm_failed', note: out.note,
      ops: { title: 'platbu se nedaří potvrdit', text: `Platba je v síti potvrzená, ale potvrzení cíle opakovaně selhává (${String(out.note || '').slice(0, 200)}). Zkontrolujte cíl a potvrďte ručně (Zpracovat znovu), nebo platbu vraťte.` } }
  }
  const { data: fin, error } = await c.sb.rpc('crypto_finish_request', {
    p_id: id, p_status: out.status, p_reason: out.reason ?? null, p_followup: out.status === 'paid' ? (out.followup ?? null) : null,
    // ops_mail: e-mail obsluze posíláme sami níže → SQL si požadavek označí a crypto_claim_notifications ho nepošle znovu
    p_result: { ...(out.result || {}), state: out.status, ...(out.note ? { note: out.note } : {}),
      ...(out.status !== 'paid' && out.ops ? { ops_mail: true } : {}) },
  })
  if (error || (fin as Row | null)?.success === false) {
    await debug(c.sb, 'finish_failed', 'error', { request_id: id, status: out.status }, error?.message || String((fin as Row | null)?.error || ''))
  }
  try {
    await c.sb.from('admin_audit_log').insert({ admin_id: null, action: 'crypto_request_' + out.status, entity_type: 'crypto_payment_request',
      entity_id: id, new_data: { kind: r.kind, booking_id: r.booking_id ?? null, order_id: r.order_id ?? null, asset: r.asset,
        amount_czk: r.amount_czk, received_crypto: r.received_crypto, reason: out.reason ?? null, note: out.note ?? null,
        followup: (fin as Row | null)?.followup ?? null } })
  } catch { /* ignore */ }
  await debug(c.sb, 'request_' + out.status, out.status === 'paid' ? 'ok' : 'warning', { request_id: id, kind: r.kind, reason: out.reason ?? null })
  if (out.status !== 'paid' && out.ops) await notifyCryptoReview(c.env, r, out.ops.title, out.ops.text)
  return out
}
