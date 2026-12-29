import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubscriptionState } from './subscriptionProbe'
import { fmtDate } from './subscriptionFormat'

// Dashboard (P6 §5, P11b 6.4): co u předplatného čeká na obsluhu — chybí podpis protokolu (přistavení ze samoobsluhy
// aktivované noční pojistkou), kolize výpůjčky po pozdním vrácení, předplatná po splatnosti / pozastavená / zesplatněná.
// Bez nasazeného SQL nic (žádný dotaz). Zmizí až vyřízením. Jméno zákazníka = profiles(full_name) — bookings sloupec
// customer_name nemá (ten je jen na objednávkách e-shopu).
export default function SubAlertsBanner({ onOpen }) {
  const { available } = useSubscriptionState()
  const [items, setItems] = useState([])
  const [failed, setFailed] = useState(false)   // část se nenačetla → prázdno pak neznamená „nic nečeká“

  useEffect(() => {
    if (!available) return undefined
    let on = true
    const load = async () => {
      const [sig, conf, subs] = await Promise.all([
        supabase.from('bookings').select('id, start_date, profiles(full_name)').eq('status', 'active')
          .not('handover_prefilled_at', 'is', null).is('handover_protocol_filled_at', null).limit(20),
        supabase.from('bookings').select('id, start_date, subscription_conflict, profiles(full_name)').not('subscription_conflict', 'is', null)
          .in('status', ['pending', 'reserved']).limit(20),
        supabase.from('subscriptions').select('id, number, status, overdue_since, profiles(full_name)')
          .or('status.eq.suspended,status.eq.defaulted,overdue_since.not.is.null').in('status', ['active', 'suspended', 'defaulted']).limit(30),
      ])
      if (!on) return
      setFailed(!!(sig.error || conf.error || subs.error))
      const out = []
      for (const b of sig.data || []) out.push({ key: 'sig' + b.id, to: `/rezervace/${b.id}`, who: b.profiles?.full_name || `#${String(b.id).slice(-8).toUpperCase()}`, text: `chybí podpis předávacího protokolu (od ${fmtDate(b.start_date)})` })
      for (const b of conf.data || []) out.push({ key: 'c' + b.id, to: `/rezervace/${b.id}`, who: b.profiles?.full_name || `#${String(b.id).slice(-8).toUpperCase()}`, text: `výpůjčka z předplatného ${fmtDate(b.start_date)} koliduje s pauzou` })
      for (const s of subs.data || []) {
        const t = s.status === 'defaulted' ? 'zesplatněno — pohledávka' : s.status === 'suspended' ? 'pozastaveno (neplacení)' : `po splatnosti od ${fmtDate(s.overdue_since)}`
        out.push({ key: 's' + s.id, to: `/predplatne?id=${s.id}`, who: s.profiles?.full_name || s.number, text: `předplatné ${s.number}: ${t}` })
      }
      setItems(out)
    }
    const safe = () => load().catch(() => { if (on) setFailed(true) })
    safe()
    const t = setInterval(() => { if (!document.hidden) safe() }, 120000)
    return () => { on = false; clearInterval(t) }
  }, [available])

  if (!items.length && !failed) return null
  return (
    <div className="mb-5 rounded-card" style={{ background: '#f5f3ff', border: '2px solid #7c3aed', padding: 14 }}>
      <div className="font-black uppercase tracking-wide mb-2" style={{ color: '#5b21b6', fontSize: 15 }}>🎫 Předplatné — k vyřízení ({items.length}{failed ? '+' : ''})</div>
      {failed && <div className="mb-2" style={{ fontSize: 13, color: '#92400e', fontWeight: 700 }}>Část údajů se nepodařilo načíst — zkusí se to znovu samo.</div>}
      <div className="space-y-1.5">
        {items.slice(0, 10).map(i => (
          <div key={i.key} className="flex flex-wrap items-center gap-2 rounded-btn" style={{ background: '#fff', padding: '6px 10px', fontSize: 13, color: '#1a2e22' }}>
            <button onClick={() => onOpen(i.to)} className="font-extrabold underline cursor-pointer border-none p-0" style={{ background: 'none', color: '#5b21b6' }}>{i.who}</button>
            <span>{i.text}</span>
          </div>
        ))}
        {items.length > 10 && <div style={{ fontSize: 13, color: '#5b21b6', fontWeight: 700 }}>… a dalších {items.length - 10}</div>}
      </div>
    </div>
  )
}
