// Nevyřízené vratky VŠECH způsobů platby (K4 §3) — jediný zdroj pravdy = RPC admin_open_refunds()
// (kind: manual_bank | manual_crypto | card_pending | undecided | overpaid). Sdílený singleton pro přehled rezervací
// (štítek VRATKA, rychlý filtr), odznak menu Rezervace, kartu na Dashboardu a zvonek. Vzor bankBadgeStore.js:
// realtime + kontrola po 2 min; dokud RPC chybí (SQL nenasazené), zeptá se jednou a 30 min se neptá —
// všechna místa se pak chovají přesně jako dřív (available = false).
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { probeSubscriptions } from '../subscriptions/subscriptionProbe'

const SKIP_KEY = 'velin_refunds_missing_at'
const SKIP_MS = 30 * 60000
const listeners = new Set()
let state = { available: false, rows: [] }
let known = null
let channel = null
let subChannel = null
let poll = null
let timer = null
let running = false

const emit = () => listeners.forEach(fn => fn(state))
function skipUntil() { try { return Number(sessionStorage.getItem(SKIP_KEY) || 0) + SKIP_MS } catch { return 0 } }
function remember(missing) { try { if (missing) sessionStorage.setItem(SKIP_KEY, String(Date.now())); else sessionStorage.removeItem(SKIP_KEY) } catch { /* soukromý režim */ } }

function startLive() {
  if (channel || !listeners.size) return
  const bump = () => schedule(3000)
  channel = supabase.channel('velin-open-refunds')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, bump)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, bump)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crypto_refunds' }, bump)
    .subscribe()
  poll = setInterval(() => { if (!document.hidden) recompute() }, 120000)
  // Vratky předplatného (řádky kind 'subscription') — vlastní kanál a jen když tabulka existuje (subscriptionProbe),
  // aby chybějící tabulka neshodila odběr rezervací a faktur.
  probeSubscriptions().then(s => {
    if (!s.available || subChannel || !channel) return
    subChannel = supabase.channel('velin-open-refunds-sub')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subscription_refunds' }, bump)
      .subscribe()
  }, () => {})
}
function stopLive() {
  clearTimeout(timer); clearInterval(poll)
  if (channel) supabase.removeChannel(channel)
  if (subChannel) supabase.removeChannel(subChannel)
  channel = null; subChannel = null; poll = null
}

async function recompute() {
  if (running) return
  running = true
  try {
    const { data, error, status } = await supabase.rpc('admin_open_refunds')
    if (!error && Array.isArray(data)) {
      known = true; remember(false); state = { available: true, rows: data }; startLive(); emit()
    } else if (status) {
      known = false; remember(true); state = { available: false, rows: [] }; stopLive(); emit()
    }
  } catch { /* nesmí shodit stránku */ } finally { running = false }
}
function schedule(delay = 1500) { clearTimeout(timer); timer = setTimeout(recompute, delay) }

/** Odběr { available, rows }; vrací odhlášení. */
export function subscribeOpenRefunds(fn) {
  listeners.add(fn)
  fn(state)
  if (known === true) startLive()
  else if (Date.now() > skipUntil()) recompute()
  return () => { listeners.delete(fn); if (!listeners.size) stopLive() }
}
/** Po akci obsluhy (storno, vratka odeslána…) přepočítat hned. */
export function refreshOpenRefunds() { if (known !== false) schedule(300) }

export function useOpenRefunds(enabled = true) {
  const [s, setS] = useState(state)
  useEffect(() => (enabled ? subscribeOpenRefunds(setS) : undefined), [enabled])
  return s
}

/** Vyžaduje zásah obsluhy (kartová vratka v běžné lhůtě jen informuje). */
export const isUrgent = (r) => !(r.kind === 'card_pending' && !r.overdue)
const PRIORITY = ['manual_crypto', 'manual_bank', 'undecided', 'overpaid', 'card_pending']

/** Map<booking_id, { main, all }> — hlavní položka podle priority, všechny pro popisek. */
export function refundsByBooking(rows) {
  const m = new Map()
  for (const r of rows || []) {
    if (!r.booking_id) continue
    const cur = m.get(r.booking_id) || { main: null, all: [] }
    cur.all.push(r)
    if (!cur.main || PRIORITY.indexOf(r.kind) < PRIORITY.indexOf(cur.main.kind)) cur.main = r
    m.set(r.booking_id, cur)
  }
  return m
}
/** Počet rezervací s vratkou, která čeká na obsluhu (odznak Rezervace, zvonek). */
export function urgentBookingCount(rows) {
  return new Set((rows || []).filter(r => r.booking_id && isUrgent(r)).map(r => r.booking_id)).size
}
export const anyOverdue = (rows) => (rows || []).some(r => r.booking_id && r.overdue && isUrgent(r))

/** Vratky předplatného (odstoupení do 14 dnů apod. — řádky bez rezervace, kind 'subscription'): zvonek a odznak Předplatné. */
const isSubRefund = (r) => !r.booking_id && (r.kind === 'subscription' || !!r.subscription_id)
export function urgentSubscriptionRefundCount(rows) {
  return new Set((rows || []).filter(r => isSubRefund(r) && isUrgent(r)).map(r => r.refund_id || r.subscription_id)).size
}
export const anySubscriptionRefundOverdue = (rows) => (rows || []).some(r => isSubRefund(r) && r.overdue && isUrgent(r))

/** Řádky přehledu: _refund pro štítek VRATKA a refund_none u zrušené zaplacené bez nároku na vratku
 *  (není v seznamu jako „undecided“ = storno s rozhodnutím „bez vratky“). Bez RPC beze změny. */
export function withRefundInfo(bookings, open) {
  if (!open?.available) return bookings
  const map = refundsByBooking(open.rows)
  return bookings.map(b => {
    const r = map.get(b.id) || null
    const none = !r && b.status === 'cancelled' && b.payment_status === 'paid'
    return r || none ? { ...b, _refund: r, refund_none: b.refund_none || none } : b
  })
}
