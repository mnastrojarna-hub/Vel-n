import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Pill } from '../accounting/crypto/cryptoUi'
import { customerSubscriptions } from './subscriptionApi'
import { useSubscriptionState } from './subscriptionProbe'
import { statusOf, BILLING, lbl, needsCard, NEEDS_CARD_TEXT, fmtDate, fmtKc, isLive } from './subscriptionFormat'
import SubCreateModal from './SubCreateModal'

// Detail zákazníka → karta „Předplatné“ (P3 §3): živé i dřívější předplatné, odkaz do sekce, ruční založení.
// Bez nasazeného SQL se nevykreslí.
export default function CustomerSubscriptionCard({ customer }) {
  const { available } = useSubscriptionState()
  const [rows, setRows] = useState(null)
  const [create, setCreate] = useState(false)
  const load = useCallback(() => {
    if (!available || !customer?.id) return
    customerSubscriptions(customer.id).then(r => setRows(r.ok ? r.data || [] : null))
  }, [available, customer?.id])
  useEffect(() => { load() }, [load])
  if (!available || rows == null) return null
  const live = rows.find(isLive)
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>🎫 Předplatné</h3>
        {!live && <div className="ml-auto"><Button small onClick={() => setCreate(true)}>+ Založit předplatné</Button></div>}
      </div>
      {rows.length === 0 ? <div className="text-sm" style={{ color: '#6b8c7a' }}>Zákazník nemá předplatné.</div> : (
        <div className="space-y-1.5">
          {rows.map(s => (
            <div key={s.id} className="flex flex-wrap items-center gap-2 text-sm rounded-btn" style={{ padding: '6px 10px', background: isLive(s) ? '#f5f3ff' : '#f8fafc', color: '#1a2e22' }}>
              <Link to={`/predplatne?id=${s.id}`} className="font-mono font-extrabold" style={{ color: '#2563eb' }}>{s.number} ↗</Link>
              <strong>{s.plan_name}</strong>
              <Pill s={statusOf(s.status)} />
              <span>{lbl(BILLING, s.billing)} · {fmtKc(s.monthly_price)}/měs.</span>
              {s.starts_at && <span style={{ color: '#6b8c7a' }}>{fmtDate(s.starts_at)} – {fmtDate(s.ends_at)}</span>}
              {s.overdue_since && <span className="font-bold" style={{ color: '#b91c1c' }}>po splatnosti od {fmtDate(s.overdue_since)}</span>}
              {needsCard(s) && <span className="font-bold" style={{ color: '#b91c1c' }}>{NEEDS_CARD_TEXT.toLowerCase()}</span>}
            </div>
          ))}
        </div>
      )}
      {create && <SubCreateModal presetUser={customer} onClose={() => setCreate(false)} onDone={() => { setCreate(false); load() }} />}
    </Card>
  )
}
