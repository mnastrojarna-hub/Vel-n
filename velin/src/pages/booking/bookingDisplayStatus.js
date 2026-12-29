// JEDEN zobrazený stav rezervace: štítek, filtr „Stav“, počty i export. Pravidlo je tu dvakrát vedle sebe —
// pro jeden řádek (displayBookingStatus) a pro dotaz na server (statusOrFilter); mění se vždy obojí najednou.
// Totéž pro platbu: štítek = paymentStatusInfo (bookingConstants.js), dotaz = paymentOrFilter.
const midnight = (d, plus = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus)

/**
 * Stav, který obsluha vidí:
 *  pending · upcoming (potvrzená, nevyzvednutá) · active · completed · completed_sos · cancelled
 *  not_picked_up = potvrzená, termín skončil a nikdo ji nevyzvedl (dřív se tvářila jako „Dokončeno“).
 *  Aktivní NEVRÁCENÁ po termínu zůstává „Aktivní“ — motorka je pořád venku.
 */
export function displayBookingStatus(b, now = new Date()) {
  if (!b) return 'pending'
  if (b.status === 'completed') return b.ended_by_sos === true ? 'completed_sos' : 'completed'
  if (b.status !== 'reserved' && b.status !== 'active') return b.status || 'pending'
  const ended = !!b.end_date && new Date(b.end_date) < midnight(now)
  if (b.status === 'reserved') return !ended ? 'upcoming' : b.picked_up_at ? 'completed' : 'not_picked_up'
  if (ended) return b.returned_at ? 'completed' : 'active'
  return b.start_date && new Date(b.start_date) >= midnight(now, 1) ? 'upcoming' : 'active'
}

/** Volby filtru „Stav“ (pořadí = život rezervace). */
export const STATUS_FILTER_KEYS = ['pending', 'upcoming', 'active', 'not_picked_up', 'completed', 'completed_sos', 'cancelled']

/** Podmínka pro `.or()`: přesně řádky, jejichž štítek je jeden z `keys`. Bez voleb null. */
export function statusOrFilter(keys, now = new Date()) {
  const t0 = `"${midnight(now).toISOString()}"`, t1 = `"${midnight(now, 1).toISOString()}"`
  const rules = {
    pending: ['status.eq.pending'],
    upcoming: [`and(status.eq.reserved,end_date.gte.${t0})`, `and(status.eq.active,end_date.gte.${t0},start_date.gte.${t1})`],
    active: [`and(status.eq.active,end_date.gte.${t0},start_date.lt.${t1})`, `and(status.eq.active,end_date.lt.${t0},returned_at.is.null)`],
    not_picked_up: [`and(status.eq.reserved,end_date.lt.${t0},picked_up_at.is.null)`],
    completed: ['and(status.eq.completed,ended_by_sos.not.is.true)', `and(status.eq.active,end_date.lt.${t0},returned_at.not.is.null)`,
      `and(status.eq.reserved,end_date.lt.${t0},picked_up_at.not.is.null)`],
    completed_sos: ['and(status.eq.completed,ended_by_sos.is.true)'],
    cancelled: ['status.eq.cancelled'],
  }
  const out = (keys || []).flatMap(k => rules[k] || [])
  return out.length ? out.join(',') : null
}

/**
 * Podmínka pro `.or()`: přesně řádky, jejichž štítek platby je jeden z `keys`.
 * `openRefundIds` = rezervace s nevyřízenou vratkou (RPC admin_open_refunds); null = RPC není → každé storno
 * zaplacené rezervace „Čeká na vrácení“ (stejně jako štítek).
 */
export function paymentOrFilter(keys, openRefundIds = null) {
  const ids = openRefundIds?.length ? openRefundIds.join(',') : null
  const paidCancelled = 'payment_status.eq.paid,status.eq.cancelled'
  const waiting = openRefundIds == null ? `and(${paidCancelled})` : ids ? `and(${paidCancelled},id.in.(${ids}))` : null
  const kept = openRefundIds == null ? null : ids ? `and(${paidCancelled},id.not.in.(${ids}))` : `and(${paidCancelled})`
  const rules = {
    paid: ['and(payment_status.eq.paid,status.not.in.(pending,cancelled))', kept],
    refund_pending: ['payment_status.eq.refund_pending', waiting],
    partial_refund: ['payment_status.eq.partial_refund'],
    refunded: ['payment_status.eq.refunded'],
    unpaid: ['payment_status.eq.unpaid', 'payment_status.is.null', 'and(payment_status.eq.paid,status.eq.pending)'],
  }
  const out = (keys || []).flatMap(k => rules[k] || []).filter(Boolean)
  return out.length ? out.join(',') : null
}
