// ===== _shared/extension-apply-sub.ts =====
// MotoGo24 Předplatné (P-E, P11a 3.4–3.5): zaplacené DNY NAVÍC u rezervace z předplatného.
// Payload změny (process-payment metadata.chg, typ `extension` / alias `subscription_extra`):
//   { _sub_change: { s?, e?, m?, t? }, _base?, new_total? }   → subscription_change_booking
//   { _sub_swap:   { m, d, t? },       _base?, new_total? }   → subscription_swap_moto
// Částku spočítal server (dry-run pod JWT zákazníka); po zaplacení ji zapisují VŠECHNY potvrzovací cesty
// (webhook, complete-extension, odpuštění, fio-sync, krypto) přes applyPaidExtension → sem, s p_paid + p_payment_ref.
// SQL pod zámkem znovu ověří proveditelnost i cenu; opakování téže platby (payment_ref v historii) = already.
// Bez SQL předplatného payload vůbec nevznikne (process-payment/sub-extra.ts) → tady jen „retry“.
import type { ApplyArgs, ApplyResult, Sb } from './extension-apply-types.ts'
import { isMissingFunction, isPermanentDbError, logDebug, round2 } from './extension-apply-types.ts'

export type SubChange =
  | { kind: 'change'; s: string | null; e: string | null; m: string | null; t: string | null }
  | { kind: 'swap'; m: string; d: string; t: string | null }

const ALLOWED = new Set(['_sub_change', '_sub_swap', '_base', 'new_total'])
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** ČISTÝ požadavek předplatného z payloadu změny — jinak null (smíšený payload se neuznává). */
export function subChangeOf(change: unknown): SubChange | null {
  if (!change || typeof change !== 'object' || Array.isArray(change)) return null
  const c = change as Record<string, unknown>
  if (!('_sub_change' in c) && !('_sub_swap' in c)) return null
  if (Object.keys(c).some((k) => !ALLOWED.has(k)) || ('_sub_change' in c && '_sub_swap' in c)) return null
  const sw = c._sub_swap as Record<string, unknown> | undefined
  if (sw && typeof sw === 'object') {
    const m = str(sw.m), d = str(sw.d)
    return m && d && DAY.test(d) ? { kind: 'swap', m, d, t: str(sw.t) } : null
  }
  const ch = c._sub_change as Record<string, unknown> | undefined
  if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return null
  const s = str(ch.s), e = str(ch.e)
  if ((s && !DAY.test(s)) || (e && !DAY.test(e))) return null
  const out = { kind: 'change' as const, s, e, m: str(ch.m), t: str(ch.t) }
  return out.s || out.e || out.m || out.t ? out : null
}

/** Argumenty RPC (dry-run i zápis). */
export function subRpcArgs(bookingId: string, sc: SubChange, dry: boolean, paid?: number | null, ref?: string | null):
  { fn: string; args: Record<string, unknown> } {
  const pay = dry ? {} : { p_paid: paid ?? 0, p_payment_ref: ref ?? null }
  if (sc.kind === 'swap') {
    return { fn: 'subscription_swap_moto', args: { p_booking_id: bookingId, p_new_moto_id: sc.m, p_swap_date: sc.d,
      p_swap_time: sc.t, p_dry_run: dry, ...pay } }
  }
  return { fn: 'subscription_change_booking', args: { p_booking_id: bookingId, p_new_start: sc.s, p_new_end: sc.e,
    p_new_moto_id: sc.m, p_dry_run: dry, p_new_pickup_time: sc.t, ...pay } }
}

/** Doplatek z výsledku dry-runu (změna → net_diff, výměna → net). */
export function subDue(data: Record<string, unknown> | null): number | null {
  if (!data || data.success !== true) return null
  const v = data.net_diff ?? data.net
  return v != null && Number.isFinite(Number(v)) ? round2(Number(v)) : null
}

/** Trvalé odmítnutí SQL (motorka mezitím obsazená, stav, limit…) → vrátit doplatek; ostatní = zkusit znovu. */
const RETRY_CODES = new Set(['busy', 'lock_timeout'])

export async function applySubChange(sb: Sb, args: ApplyArgs, sc: SubChange): Promise<ApplyResult> {
  const bookingId = args.bookingId
  const r = round2(Number(args.rounding || 0))
  // odpuštěný doplatek do 1 Kč (r < 0) se počítá jako zaplacený; dorovnání na minimum karty (r > 0) SQL nepotřebuje
  let paid = round2(Math.max(Number(args.paidCzk ?? 0) - Math.max(r, 0), r < 0 ? -r : 0))
  // Část platby připadající na změnu nejde z platby přečíst (`paidCzk` null — např. doplatek zaplacený jednou platbou
  // s objednávkou e-shopu). Zákazník ZAPLATIL → změnu musí dostat: doplatek spočítá server znovu (dry-run) a platí
  // jako zaplacený, pokud ho celá potvrzená platba kryje. Vratka jen když částku platby opravdu nejde s doplatkem spárovat.
  if (args.paidCzk == null && r === 0) {
    const m = await matchUnknownPaid(sb, bookingId, sc, args)
    if ('out' in m) return m.out
    paid = m.paid
  }
  const { fn, args: p } = subRpcArgs(bookingId, sc, false, paid, args.payRef || null)
  let data: Record<string, unknown> | null = null
  let error: { code?: string; message?: string } | null = null
  try {
    const res = await sb.rpc(fn, p)
    data = (res.data || null) as Record<string, unknown> | null
    error = res.error || null
  } catch (e) { error = { message: (e as Error).message } }

  let out: ApplyResult
  if (error) {
    out = !isMissingFunction(error) && isPermanentDbError(error)
      ? { state: 'failed', code: 'change_failed', reason: 'sub_change_rejected', detail: error.message }
      : { state: 'retry', code: isMissingFunction(error) ? 'sub_change_unavailable' : 'apply_failed', detail: error.message }
  } else if (!data || typeof data !== 'object') {
    out = { state: 'retry', code: 'apply_failed', detail: 'empty rpc result' }
  } else if (data.success === true && data.payment_required === true && data.already !== true && data.already_applied !== true && !data.new_booking_id && data.new_total == null) {
    // RPC jen nacenilo (nic nezapsalo) — nesmí se počítat jako provedená změna; rozhodne obsluha (bez automatické vratky)
    out = { state: 'failed', code: 'change_failed', reason: 'payment_required', manual: true }
  } else if (data.success === true) {
    const total = Number(data.new_total)
    const nb = typeof data.new_booking_id === 'string' && data.new_booking_id !== bookingId ? data.new_booking_id : undefined
    out = { state: data.already === true || data.already_applied === true ? 'already_applied' : 'applied', bookingId,
      ...(nb ? { newBookingId: nb } : {}), ...(Number.isFinite(total) ? { totalPrice: total } : {}) }
  } else {
    const code = String(data.error || 'sub_change_failed')
    out = RETRY_CODES.has(code) ? { state: 'retry', code } : { state: 'failed', code: 'change_failed', reason: code }
  }
  const ok = out.state === 'applied' || out.state === 'already_applied'
  await logDebug(sb, ok ? 'sub_extra_applied' : 'sub_extra_apply_failed', ok ? 'ok' : 'error',
    { booking_id: bookingId, sub_change: sc, paid_czk: args.paidCzk, rounding: r, payment_ref: args.payRef, state: out.state, rpc_result: data },
    error?.message || (!ok && data ? String(data.error || '') : null))
  return out
}

/** `paidCzk` neznámé: doplatek z dry-runu (service role) + kontrola, že ho celá platba kryje.
 *  Neznámá i celá částka → obsluha (bez automatické vratky); platba doplatek nekryje → odmítnutí (vratka). */
async function matchUnknownPaid(sb: Sb, bookingId: string, sc: SubChange, args: ApplyArgs): Promise<{ paid: number } | { out: ApplyResult }> {
  const fail = async (out: ApplyResult, note: string, extra: Record<string, unknown> = {}) => {
    await logDebug(sb, 'sub_extra_apply_failed', 'error', { booking_id: bookingId, sub_change: sc, paid_czk: null, total_czk: args.totalCzk ?? null,
      payment_ref: args.payRef, state: out.state, ...extra }, note)
    return { out }
  }
  const { fn, args: p } = subRpcArgs(bookingId, sc, true)
  let due: number | null = null
  try {
    const res = await sb.rpc(fn, p)
    if (res.error) {
      return await fail({ state: 'retry', code: isMissingFunction(res.error) ? 'sub_change_unavailable' : 'apply_failed', detail: res.error.message }, res.error.message)
    }
    const d = (res.data || null) as Record<string, unknown> | null
    if (d && d.success !== true) {
      const code = String(d.error || 'sub_change_failed')
      return await fail(RETRY_CODES.has(code) ? { state: 'retry', code } : { state: 'failed', code: 'change_failed', reason: code }, code)
    }
    due = subDue(d)
  } catch (e) {
    return await fail({ state: 'retry', code: 'apply_failed', detail: (e as Error).message }, (e as Error).message)
  }
  if (due == null) return await fail({ state: 'retry', code: 'apply_failed', detail: 'dry-run without amount' }, 'dry-run without amount')
  if (due <= 0) return { paid: 0 }
  const total = args.totalCzk != null && Number.isFinite(Number(args.totalCzk)) ? round2(Number(args.totalCzk)) : null
  if (total == null) {
    return await fail({ state: 'failed', code: 'change_failed', reason: 'paid_amount_unknown', manual: true }, 'paid amount unknown', { due })
  }
  if (total < due - 0.5) {
    return await fail({ state: 'failed', code: 'change_failed', reason: 'paid_mismatch' }, 'payment does not cover the surcharge', { due })
  }
  await logDebug(sb, 'sub_extra_paid_matched', 'ok', { booking_id: bookingId, sub_change: sc, due, total_czk: total, payment_ref: args.payRef })
  return { paid: due }
}
