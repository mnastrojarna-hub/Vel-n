// Předplatné (P3 §3, kontrakt P12 / P12b) — veškerá komunikace Velínu s backendem.
// ČTENÍ: tabulky subscription_* (RLS: SELECT jen admin), app_settings.subscription.
// ZÁPIS: výhradně RPC admin_subscription_* (+ subscription_create_order / apply_subscription_to_booking,
// které admina pouštějí) — nikdy přímo do tabulek.
// Dokud databázová část neexistuje (chybí tabulka / RPC), vrací volání { ok:false, missing:true } a sekce je
// skrytá (subscriptionProbe.js) — Velín je v každém commitu bezpečně nasaditelný.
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
const act = (label, name, args) => safe(() => debugAction('subscription.' + label, 'Předplatné', () => supabase.rpc(name, args), args))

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
