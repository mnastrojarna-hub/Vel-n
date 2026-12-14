import { useState, useEffect } from 'react'
import { customerSubscriptions, applyToBooking } from './subscriptionApi'
import { useSubscriptionState } from './subscriptionProbe'
import { errText } from './subscriptionFormat'

// Nová rezervace ve Velínu (P3 §3, P11a 2.8): u předplatitele volba „Čerpat z předplatného“. Rezervace se založí jako
// čekající nezaplacená a server (apply_subscription_to_booking) ji se STEJNÝMI kontrolami jako u zákazníka převede na 0 Kč
// a potvrdí; zamítnutí = rezervace se smaže a obsluha vidí důvod. Bez SQL / bez aktivního předplatného se nic nezobrazí.
export default function SubBookingOption({ customer, value, onChange }) {
  const { available } = useSubscriptionState()
  const [sub, setSub] = useState(null)
  useEffect(() => {
    setSub(null); onChange(false)
    if (!available || !customer?.id) return undefined
    let on = true
    customerSubscriptions(customer.id).then(r => {
      if (on && r.ok) setSub((r.data || []).find(s => s.status === 'active') || null)
    })
    return () => { on = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available, customer?.id])
  if (!sub) return null
  return (
    <label className="flex items-center gap-2 mt-4 cursor-pointer p-3 rounded-lg" style={{ background: '#f5f3ff', border: '1px solid #a78bfa' }}>
      <input type="checkbox" checked={value} onChange={e => onChange(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#7c3aed' }} />
      <div>
        <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>Čerpat z předplatného {sub.plan_name} ({sub.number})</div>
        <div className="text-sm" style={{ color: '#1a2e22' }}>
          {value ? 'Nájem a výbava 0 Kč — server ověří pravidla tarifu (pauza, délka, pobočka, platnost) a rezervaci rovnou potvrdí.' : 'Zákazník má aktivní předplatné.'}
        </div>
      </div>
    </label>
  )
}

/** Po vložení rezervace (pending / unpaid) ji převede na výpůjčku z předplatného; při zamítnutí vrací text chyby. */
export async function applySubscriptionToNewBooking(bookingId) {
  const r = await applyToBooking(bookingId)
  return r.ok ? { ok: true, data: r.data } : { ok: false, text: errText(r) }
}
