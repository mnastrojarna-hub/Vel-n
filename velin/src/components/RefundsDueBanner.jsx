import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useOpenRefunds, isUrgent } from '../pages/booking/refundBadgeStore'
import { refundAmountText, refundKindText } from '../pages/booking/RefundDueTag'
import { cryptoLink } from '../lib/financeLinks'

const MAX_ROWS = 8
const days = (d) => Math.max(0, Math.floor((Date.now() - Date.parse(d)) / 86400000))

// Dashboard: červená karta „Nevrácené platby“ (K4 §3.5) — vratky, které čekají na obsluhu (všechny způsoby platby).
// Bez tlačítka „Potvrdit“: zmizí až skutečným vyřízením. Bez SQL (admin_open_refunds) nic nevykreslí.
export default function RefundsDueBanner({ onOpen }) {
  const open = useOpenRefunds()
  const items = open.available ? open.rows.filter(r => isUrgent(r) && (r.booking_id || r.order_id || r.subscription_id)) : []
  const ids = [...new Set(items.map(r => r.booking_id).filter(Boolean))]
  const key = ids.join(',')
  const [names, setNames] = useState({})

  useEffect(() => {
    if (!key) return undefined
    let on = true
    supabase.from('bookings').select('id, profiles(full_name)').in('id', key.split(','))   // bookings nemá customer_name
      .then(({ data }) => { if (on) setNames(Object.fromEntries((data || []).map(b => [b.id, b.profiles?.full_name || '']))) }, () => {})
    return () => { on = false }
  }, [key])

  if (!items.length) return null
  const sorted = [...items].sort((a, b) => (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0) || Date.parse(a.since) - Date.parse(b.since))
  return (
    <div className="mb-5 rounded-card" role="alert" style={{ background: '#fee2e2', border: '2px solid #dc2626', padding: 14 }}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-xl" aria-hidden>↩️</span>
        <div className="font-black uppercase tracking-wide" style={{ color: '#b91c1c', fontSize: 15 }}>Nevrácené platby ({items.length})</div>
        <button onClick={() => onOpen('/rezervace?refund=1')} className="ml-auto font-extrabold underline cursor-pointer border-none p-0 max-lg:py-1.5" style={{ background: 'none', color: '#b91c1c', fontSize: 13 }}>
          Přehled rezervací ↗
        </button>
      </div>
      <div className="space-y-1.5">
        {sorted.slice(0, MAX_ROWS).map((r, i) => (
          <div key={`${r.kind}:${r.booking_id || r.order_id}:${i}`} className="flex items-center gap-x-2 gap-y-0.5 flex-wrap lg:rounded-btn max-lg:rounded-xl"
            style={{ background: '#fff', padding: '6px 10px', fontSize: 13, color: '#1a2e22' }}>
            <button onClick={() => onOpen(r.booking_id ? `/rezervace/${r.booking_id}` : r.kind === 'subscription' ? `/predplatne?tab=Vratky&id=${r.subscription_id}` : (r.kind === 'manual_crypto' || r.method === 'crypto') ? cryptoLink('refunds') : '/finance')} className="font-extrabold underline cursor-pointer border-none p-0 max-lg:py-1.5"
              style={{ background: 'none', color: '#b91c1c' }}>
              {r.booking_id ? (names[r.booking_id] || `Rezervace #${String(r.booking_id).slice(-8).toUpperCase()}`) : (r.kind === 'subscription' || r.subscription_refund_id) ? 'Předplatné' : `Objednávka #${String(r.order_id).slice(-8).toUpperCase()}`}
            </button>
            {refundAmountText(r) && <span className="font-bold">{refundAmountText(r)}</span>}
            <span style={{ color: '#6b8c7a' }}>· {refundKindText(r)}</span>
            <span className="font-bold" style={{ color: r.overdue ? '#dc2626' : '#6b8c7a' }}>· čeká {days(r.since)} {days(r.since) === 1 ? 'den' : days(r.since) >= 2 && days(r.since) <= 4 ? 'dny' : 'dní'}{r.overdue ? ' — po lhůtě' : ''}</span>
          </div>
        ))}
        {items.length > MAX_ROWS && <div style={{ fontSize: 13, color: '#b91c1c', fontWeight: 700 }}>… a dalších {items.length - MAX_ROWS}</div>}
      </div>
    </div>
  )
}
