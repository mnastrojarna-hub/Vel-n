// ===== _shared/extension-apply-gear-add.ts =====
// „Přidat kus“ k výpůjčce JEN výbavy (2026-12-04): zaplacený doplatek za DALŠÍ DRUH výbavy
// (helma / bunda / kalhoty / rukavice / boty), který v rezervaci ještě není. Payload změny:
//   { _gear_add: { key, size }, _base?: { p, s, e }, new_total? }   — nic dalšího.
// Kus se do rezervace zapisuje AŽ PO zaplacení: RPC apply_paid_gear_add (SQL 20261204c) pod
// zámkem řádku znovu ověří proveditelnost (okno úprav, sklad se zámkem pobočky, velikost)
// i cenu a zapíše kus + doplatek (+ dorovnání karty) se značkou platby (payment_ref) —
// opakování téže platby nic nepřičte. Volá ji applyPaidExtension (webhook-receiver,
// complete_extension, odpuštění do 1 Kč, fio-sync po převodu).
// Zákazník kus zaplacené rezervace sám zapsat NEMŮŽE (customer_add_gear_item vrací
// payment_required), proto tu není žádné „změnu už zapsal klient“ ani samostatné dorovnání.
// Bez nasazeného SQL platba za přidání kusu vůbec nevznikne (process-payment/gear-add.ts).
import type { ApplyArgs, ApplyResult, Sb } from './extension-apply-types.ts'
import { isMissingFunction, isPermanentDbError, logDebug, otherPaymentEntry, round2 } from './extension-apply-types.ts'

export type GearAdd = { key: string; size: string }

const ALLOWED_KEYS = new Set(['_gear_add', '_base', 'new_total'])

/** ČISTÝ požadavek „Přidat kus“ z payloadu změny — jinak null (smíšený payload se neuznává:
 *  ostatní klíče by po platbě nikdo nezapsal, nebo by je zapsal mimo pravidla výbavy). */
export function gearAddOf(change: unknown): GearAdd | null {
  if (!change || typeof change !== 'object' || Array.isArray(change)) return null
  const c = change as Record<string, unknown>
  const g = c._gear_add as Record<string, unknown> | null | undefined
  if (!g || typeof g !== 'object' || Array.isArray(g)) return null
  if (Object.keys(c).some((k) => !ALLOWED_KEYS.has(k))) return null
  const key = typeof g.key === 'string' ? g.key.trim().toLowerCase() : ''
  const size = typeof g.size === 'string' ? g.size.trim() : (typeof g.size === 'number' && Number.isFinite(g.size) ? String(g.size) : '')
  return key ? { key, size } : null
}

export async function applyGearAdd(sb: Sb, args: ApplyArgs, add: GearAdd, hash: string | null): Promise<ApplyResult> {
  const bookingId = args.bookingId
  const r = round2(Number(args.rounding || 0))
  const p: Record<string, unknown> = {
    p_booking_id: bookingId, p_key: add.key, p_size: add.size || null, p_payment_ref: args.payRef || null, p_chg_hash: hash,
  }
  // Zaplacená částka (dorovnání / odpuštění si z ní RPC spočítá sama a ověří proti aktuálnímu doplatku).
  if (args.paidCzk != null && Number.isFinite(args.paidCzk)) p.p_paid = round2(args.paidCzk)
  else if (r !== 0) p.p_card_rounding = r

  let data: Record<string, unknown> | null = null
  let error: { code?: string; message?: string } | null = null
  try {
    const res = await sb.rpc('apply_paid_gear_add', p)
    data = (res.data || null) as Record<string, unknown> | null
    error = res.error || null
  } catch (e) { error = { message: (e as Error).message } }

  let out: ApplyResult
  if (error) {
    // Chybějící funkce / síť / 5xx = zkusit znovu (webhook opakuje Stripe, převod fio-sync);
    // odmítnutí zápisu pojistkou v DB (trigger, omezení) = trvalé → doplatek vrátit.
    out = !isMissingFunction(error) && isPermanentDbError(error)
      ? { state: 'failed', code: 'change_failed', reason: 'gear_add_rejected', detail: error.message }
      : { state: 'retry', code: isMissingFunction(error) ? 'gear_add_unavailable' : 'apply_failed', detail: error.message }
  } else if (!data || typeof data !== 'object') {
    out = { state: 'retry', code: 'apply_failed', detail: 'empty rpc result' }
  } else if (data.success === true) {
    const total = Number(data.new_total)
    out = { state: data.already_applied === true ? 'already_applied' : 'applied', bookingId,
      ...(Number.isFinite(total) ? { totalPrice: total } : {}) }
  } else {
    const code = String(data.error || 'gear_add_failed')
    // Kus už v rezervaci je a TUTÉŽ změnu (chg_hash) od vytvoření této platby zapsala JINÁ platba
    // (druhá záložka, karta + převod) → tahle platba je navíc → vrátit celou jako duplicitu.
    const other = code === 'already_has_item' && hash ? await otherRefWithHash(sb, bookingId, hash, args) : null
    out = other ? { state: 'duplicate', bookingId, otherRef: other } : { state: 'failed', code: 'change_failed', reason: code }
  }
  const ok = out.state === 'applied' || out.state === 'already_applied'
  await logDebug(sb, ok ? 'gear_add_applied' : out.state === 'duplicate' ? 'gear_add_duplicate' : 'gear_add_apply_failed', ok ? 'ok' : 'error',
    { booking_id: bookingId, gear_add: add, paid_czk: args.paidCzk, card_rounding: r, payment_ref: args.payRef, state: out.state, rpc_result: data },
    error?.message || (!ok && data ? String(data.error || '') : null))
  return out
}

async function otherRefWithHash(sb: Sb, bookingId: string, hash: string, args: ApplyArgs): Promise<string | null> {
  try {
    const { data } = await sb.from('bookings').select('modification_history').eq('id', bookingId).maybeSingle()
    const hist = Array.isArray(data?.modification_history) ? (data.modification_history as Array<Record<string, unknown> | null>) : []
    const sinceMs = args.since ? Date.parse(args.since) : NaN
    const e = hist.find((h) => !!h && h.chg_hash === hash && otherPaymentEntry(h, args.payRef, Number.isFinite(sinceMs) ? sinceMs : null))
    return e ? String(e.payment_ref) : null
  } catch { return null }
}
