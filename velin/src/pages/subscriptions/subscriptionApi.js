// Předplatné (P3 §3, kontrakt P12 / P12b) — veškerá komunikace Velínu s backendem.
// ČTENÍ: tabulky subscription_* (RLS: SELECT jen admin), app_settings.subscription.
// ZÁPIS: výhradně RPC admin_subscription_* (+ subscription_create_order / apply_subscription_to_booking,
// které admina pouštějí) — nikdy přímo do tabulek.
// Dokud databázová část neexistuje (chybí tabulka / RPC), vrací volání { ok:false, missing:true } a sekce je
// skrytá (subscriptionProbe.js) — Velín je v každém commitu bezpečně nasaditelný.
// Druhá vlna (P13 C3 / B2): RPC, která v databázi ještě nejsou, se po první odpovědi „chybí“ do konce sezení
// nevolají (rpcMissing) — tlačítko zmizí / použije se dosavadní cesta, nic nespadne.
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { isMissing } from '../accounting/bank/bankApi'

function fromPostgrest({ data, error, status, count }) {
  if (error) {
    if (isMissing(error, status)) return { ok: false, missing: true, code: error.code || 'missing' }
    if (!status) return { ok: false, lost: true, code: 'network' }
    return { ok: false, code: status === 401 || status === 403 ? 'forbidden' : (error.message || error.code || 'error') }
  }
  if (data && typeof data === 'object' && !Array.isArray(data) && data.success === false) {
    return { ok: false, code: data.error || 'error', data }
  }
  return { ok: true, data, count }
}

async function safe(fn) {
  try { return fromPostgrest(await fn()) } catch (e) { return { ok: false, lost: true, code: e?.message || 'network' } }
}
// RPC, o kterých už víme, že v databázi nejsou (PGRST202) — jedno zjištění za sezení
const missingRpc = new Set()
export const rpcMissing = (name) => missingRpc.has(name)
function noteMissing(name, r) { if (r && r.missing) missingRpc.add(name); return r }
const act = async (label, name, args) => {
  if (missingRpc.has(name)) return { ok: false, missing: true, code: 'missing' }
  return noteMissing(name, await safe(() => debugAction('subscription.' + label, 'Předplatné', () => supabase.rpc(name, args), args)))
}

const PROFILE = 'profiles(id, full_name, email, phone)'

// ── Čtení ────────────────────────────────────────────────────────────────────
export const listSubscriptions = () => safe(() => supabase.from('subscriptions')
  .select(`*, ${PROFILE}`).order('created_at', { ascending: false }).limit(1000))

export const getSubscription = (id) => safe(() => supabase.from('subscriptions').select(`*, ${PROFILE}`).eq('id', id).maybeSingle())

export async function loadSubscriptionDetail(id) {
  const [pay, ev, debts, refunds, bookings] = await Promise.all([
    safe(() => supabase.from('subscription_payments').select('*').eq('subscription_id', id).order('created_at', { ascending: false })),
    safe(() => supabase.from('subscription_events').select('*').eq('subscription_id', id).order('created_at', { ascending: false }).limit(300)),
    safe(() => supabase.from('subscription_debts').select('*').eq('subscription_id', id).order('created_at', { ascending: false })),
    safe(() => supabase.from('subscription_refunds').select('*').eq('subscription_id', id).order('created_at', { ascending: false })),
    safe(() => supabase.from('bookings').select('id, status, payment_status, start_date, end_date, total_price, subscription_list_price, subscription_conflict, subscription_pause_counts, subscription_extra_days, motorcycles!moto_id(model, spz)')
      .eq('subscription_id', id).order('start_date', { ascending: false })),
  ])
  return {
    payments: pay.ok ? pay.data || [] : [], events: ev.ok ? ev.data || [] : [], debts: debts.ok ? debts.data || [] : [],
    refunds: refunds.ok ? refunds.data || [] : [], bookings: bookings.ok ? bookings.data || [] : [],
  }
}

export const listPayments = (fromIso) => safe(() => supabase.from('subscription_payments')
  .select('subscription_id, kind, amount, status, paid_at').eq('status', 'paid').gte('paid_at', fromIso))

export const listDebts = () => safe(() => supabase.from('subscription_debts')
  .select(`*, subscriptions(id, number, plan_name, status, user_id, ${PROFILE})`).order('created_at', { ascending: false }).limit(500))

export const listRefunds = () => safe(() => supabase.from('subscription_refunds')
  .select(`*, subscriptions(id, number, plan_name, user_id, ${PROFILE})`).order('created_at', { ascending: false }).limit(500))

export const listPlans = () => safe(() => supabase.from('subscription_plans').select('*').order('sort_order'))

export const listTesters = () => safe(() => supabase.from('subscription_testers').select(`*, ${PROFILE}`).order('created_at', { ascending: false }))

export async function loadSettings() {
  const r = await safe(() => supabase.from('app_settings').select('value').eq('key', 'subscription').maybeSingle())
  return r.ok ? { ok: true, data: (r.data?.value && typeof r.data.value === 'object') ? r.data.value : {} } : r
}

/** Živé předplatné zákazníka (karta v detailu zákazníka, volba v nové rezervaci). */
export const customerSubscriptions = (userId) => safe(() => supabase.from('subscriptions')
  .select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(10))

/** Číslo + tarif předplatných pro seznam rezervací (štítek PŘEDPLATNÉ {TARIF}). */
export const subscriptionLabels = (ids) => safe(() => supabase.from('subscriptions').select('id, number, plan_name, plan_code').in('id', ids))

export async function searchCustomers(term) {
  const t = String(term || '').trim()
  if (t.length < 2) return { ok: true, data: [] }
  const like = `%${t.replace(/[%,()]/g, ' ')}%`
  return safe(() => supabase.from('profiles').select('id, full_name, email, phone, date_of_birth')
    .or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`).limit(12))
}

// ── Zápisy (admin RPC, P12b §4) ──────────────────────────────────────────────
export const adminCreate = (a) => act('create', 'admin_subscription_create', {
  p_user: a.user, p_plan: a.plan, p_billing: a.billing, p_pay_channel: a.payChannel, p_paid: !!a.paid,
  p_amount: a.amount === '' || a.amount == null ? null : Number(a.amount), p_method: a.method || 'bank',
  p_early_start: !!a.earlyStart, p_note: a.note || null,
})
export const adminAction = (id, action, note) => act(action, 'admin_subscription_action', { p_id: id, p_action: action, p_note: note || null })
export const adminUpdate = (id, fields, note) => act('update', 'admin_subscription_update', { p_id: id, p_fields: fields, p_note: note || null })
export const debtWriteOff = (debtId, note) => act('debt_write_off', 'admin_subscription_debt_write_off', { p_debt_id: debtId, p_note: note || null })
export const refundDone = (refundId, status, note) => act('refund_' + status, 'admin_subscription_refund_done', { p_refund_id: refundId, p_status: status, p_note: note || null })
export const savePlan = (code, fields) => act('save_plan', 'admin_subscription_save_plan', { p_code: code, p_fields: fields })
export const saveSettings = (value) => act('save_settings', 'admin_subscription_save_settings', { p_value: value })
export const setTester = (userId, add, note) => act(add ? 'tester_add' : 'tester_remove', 'admin_subscription_tester', { p_user: userId, p_add: add, p_note: note || null })
/** Výzva k úhradě převodem (objednávka → QR / převod; zaplacení potvrdí běžná cesta objednávky). */
export const createOrder = (id, purpose) => act('create_order', 'subscription_create_order', { p_id: id, p_purpose: purpose, p_plan: null, p_payment_method: 'bank' })

export const changeBooking = (a) => act(a.dryRun ? 'change_booking_quote' : 'change_booking', 'admin_subscription_change_booking', {
  p_booking_id: a.bookingId, p_new_start: a.start || null, p_new_end: a.end || null, p_new_moto_id: a.motoId || null,
  p_dry_run: !!a.dryRun, p_override: !!a.override, p_note: a.note || null, p_new_pickup_time: a.pickupTime || null,
})
/** Nová rezervace ve Velínu „Čerpat z předplatného“: rezervace pending/unpaid → server ji převede na 0 Kč. */
export const applyToBooking = (bookingId) => act('apply_to_booking', 'apply_subscription_to_booking', { p_booking_id: bookingId })

// ── Druhá vlna (P13 C3, B2) — každé volání umí odpověď „RPC chybí“ ({ missing:true }) ─────────────────────────
/** Roční ↔ měsíční platba dalšího období → { next_billing, needs_card } (needs_card = zákazník dostal e-mail s odkazem na kartu). */
export const setBilling = (id, billing, note) => act('set_billing', 'admin_subscription_set_billing', { p_id: id, p_billing: billing, p_note: note })
/** Označit jako zaplacené: what = 'debt:<uuid>' | 'renewal' | 'installment' | 'purchase'; method = cash | bank | card | crypto. */
export const markPaid = (id, what, amount, method, note) => act('mark_paid', 'admin_subscription_mark_paid', {
  p_id: id, p_what: what, p_amount: Number(amount), p_method: method, p_note: note,
})
/** Poslat znovu: what = 'contract' | 'confirmation' | 'payment_request' (server jen zapíše událost, e-mail odešle subscription-cron). */
export const resend = (id, what) => act('resend_' + what, 'admin_subscription_resend', { p_id: id, p_what: what })
/** Nová rezervace z předplatného bez mezistavu „čekající nezaplacená“ → { booking_id, overridden[] }. */
export const createSubBooking = (a) => act('create_booking', 'admin_create_subscription_booking', {
  p_user: a.user, p_moto: a.moto, p_start: a.start, p_end: a.end, p_fields: a.fields || {},
  p_override: !!a.override, p_note: a.note || null,
})
export const CREATE_BOOKING_RPC = 'admin_create_subscription_booking'
/** Storno podmínky rezervace (P13 B2) → { refund_pct, free_cancel, reason, refund_amount }; chybí-li RPC → { missing:true }. */
export async function cancelTerms(bookingId) {
  const name = 'get_booking_cancel_terms'
  if (missingRpc.has(name)) return { ok: false, missing: true, code: 'missing' }
  return noteMissing(name, await safe(() => supabase.rpc(name, { p_booking_id: bookingId })))
}
