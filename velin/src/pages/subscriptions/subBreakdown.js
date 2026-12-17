// Rozpis ceny výpůjčky z předplatného ze serveru (RPC get_subscription_booking_breakdown, migrace 20261215b7a):
// řádky s důvodem a hotovou českou větou, název tarifu, limit dní; součet řádků = cena rezervace.
// Chybí-li RPC (starší databáze) nebo dotaz selže, vrací null a obrazovky použijí dosavadní odvození ze sloupců.
import { useState, useEffect } from 'react'
import { bookingBreakdown } from './subscriptionApi'

const cache = new Map()
const keyOf = (b) => `${b.id}|${b.total_price}|${b.start_date}|${b.end_date}|${b.moto_id}|${b.delivery_fee}|${b.subscription_extra_waived}|${b.updated_at || ''}`

/** Text serveru je psaný pro zákazníka („vašeho předplatného“) — obsluze stejná věta bez oslovení. */
export const staffText = (t) => String(t || '').replace(/\bvašeho\s+/g, '').replace(/\bVaše\s+/g, '').trim()

function normalize(d) {
  if (!d || d.ok === false || !Array.isArray(d.lines)) return null
  const lines = d.lines.filter(l => l && typeof l === 'object').map(l => ({ ...l, amount: Number(l.amount) || 0, text: staffText(l.text_cs) }))
  return { planName: d.plan_name || '', limitDays: d.limit_days ?? null, number: d.subscription_number || '', lines,
    total: Number(d.total) || 0, listPrice: d.list_price ?? null, summary: staffText(d.summary_cs) }
}

export function loadSubBreakdown(booking) {
  const k = keyOf(booking)
  if (!cache.has(k)) {
    if (cache.size > 200) cache.clear()
    cache.set(k, bookingBreakdown(booking.id).then(r => (r.ok ? normalize(r.data) : null)).catch(() => null))
  }
  return cache.get(k)
}

/** { planName, limitDays, lines[{code, amount, reason, text}], total, summary } | null (RPC není / není z předplatného). */
export function useSubBreakdown(booking) {
  const [bd, setBd] = useState(null)
  const k = booking?.subscription_id && booking?.id ? keyOf(booking) : null
  useEffect(() => {
    setBd(null)
    if (!k) return undefined
    let on = true
    loadSubBreakdown(booking).then(v => { if (on) setBd(v) })
    return () => { on = false }
  }, [k]) // eslint-disable-line react-hooks/exhaustive-deps
  return bd
}
