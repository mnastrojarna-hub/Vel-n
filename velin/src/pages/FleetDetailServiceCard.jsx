import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Card from '../components/ui/Card'
import { LoadError } from '../components/ui/States'
import { dateText, plural } from '../lib/format'
import { STATUS_COLORS, SEVERITY_MAP } from './SOSConstants'
import { fetchServiceDue, DUE_STATE, dueText, intervalText, fmtKm } from '../lib/serviceBook'

const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10)

/** Detail motorky → Údaje: skutečný nájezd (najezdCalc.motoKmStats) a nejbližší servisy podle km (get_service_due, stejné jako Servis). */
export function ServiceScheduleCard({ moto, kmStats, unitLabel, onOpenService }) {
  const [due, setDue] = useState(null)
  const [error, setError] = useState(null)   // výpadek ≠ „žádné servisní plány“
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let on = true
    fetchServiceDue(moto.id).then(d => { if (on) { setDue(d); setError(null) } }).catch(e => { if (on) setError(e) })
    return () => { on = false }
  }, [moto.id, attempt])
  const stats = [
    ['Tachometr', fmtKm(moto.mileage, unitLabel)],
    ['Najeto od nákupu', fmtKm(kmStats?.driven, unitLabel)],
    ['Na kalendářní den', fmtKm(round1(kmStats?.perCalDay), unitLabel)],
    ['Na půjčený den', fmtKm(round1(kmStats?.perRentalDay), unitLabel), kmStats?.rentals ? `ze ${kmStats.known} z ${kmStats.rentals} vrácených půjčení` : null],
  ]
  const known = (due || []).filter(d => d.km_remaining != null).sort((a, b) => a.km_remaining - b.km_remaining)
  const todo = known.filter(d => d.state !== 'ok')
  const shown = todo.length > 0 ? todo : known.slice(0, 3)   // nic do 1 000 km → tři nejbližší pro přehled
  const missing = (due || []).length - known.length

  return (
    <Card>
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <h3 className="text-sm font-extrabold uppercase tracking-widest" style={{ color: '#1a2e22' }}>Nájezd a servis</h3>
        {onOpenService && <button type="button" onClick={onOpenService} className="ml-auto text-sm font-bold cursor-pointer max-lg:min-h-[36px]" style={{ color: '#2563eb', background: 'none', border: 'none' }}>Celá servisní knížka →</button>}
      </div>
      <div className="flex gap-4 mb-3 flex-wrap max-sm:grid max-sm:grid-cols-2 max-sm:gap-3">
        {stats.map(([label, value, sub]) => (
          <div key={label} className="p-3 rounded-lg" style={{ background: '#f1faf7' }}>
            <div className="text-sm font-extrabold uppercase" style={{ color: '#1a2e22' }}>{label}</div>
            <div className="text-lg font-extrabold">{value}</div>
            {sub && <div style={{ fontSize: 12, color: '#6b7280' }}>{sub}</div>}
          </div>
        ))}
      </div>
      <LoadError error={error} onRetry={() => setAttempt(n => n + 1)} what="servisní plány" />
      {due && todo.length === 0 && known.length > 0 && <p className="text-sm font-bold mb-2" style={{ color: '#1a8a18' }}>Do 1 000 km není potřeba žádný servis. Nejbližší:</p>}
      {shown.map(d => (
        <div key={d.schedule_id} className="flex items-center gap-3 max-lg:flex-wrap max-lg:gap-y-1 p-2 rounded-lg mb-1" style={{ background: d.state === 'ok' ? '#f1faf7' : DUE_STATE[d.state].bg, fontSize: 12 }}>
          <span className="font-bold">{d.label}</span>
          <span style={{ color: '#1a2e22' }}>{intervalText(d, unitLabel)}</span>
          {d.open_log_id && <span className="font-bold" style={{ color: '#4f46e5' }}>naplánováno</span>}
          <span className="ml-auto font-bold" style={{ color: DUE_STATE[d.state].color }}>{dueText(d, unitLabel)}</span>
        </div>
      ))}
      {missing > 0 && <p style={{ color: '#6b7280', fontSize: 12 }}>U {plural(missing, 'úkonu', 'úkonů', 'úkonů')} chybí km posledního servisu — doplňte je v servisní knížce.</p>}
      {due && due.length === 0 && <p style={{ color: '#1a2e22', fontSize: 12 }}>Žádné servisní plány — přidejte je v záložce Servis.</p>}
    </Card>
  )
}

export function SOSIncidentsCard({ sosIncidents, motoId }) {
  const navigate = useNavigate()
  if (sosIncidents.length === 0) return null

  return (
    <Card>
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#dc2626' }}>🆘 SOS události ({sosIncidents.length})</h3>
      <div className="space-y-2">
        {sosIncidents.map(inc => {
          const typeLabels = { theft: '🔒 Krádež', accident_minor: '💥 Lehká nehoda', accident_major: '💥 Závažná nehoda', breakdown_minor: '🔧 Drobná závada', breakdown_major: '🔧 Velká porucha', defect_question: '❓ Dotaz', location_share: '📍 Poloha', other: '📋 Jiné' }
          const statusColors = { reported: '#fee2e2', acknowledged: '#fef3c7', in_progress: '#dbeafe', resolved: '#dcfce7', closed: '#f3f4f6' }
          return (
            <div key={inc.id} className="flex items-center gap-3 p-2 rounded-lg cursor-pointer max-lg:flex-wrap max-lg:gap-y-1" style={{ background: statusColors[inc.status] || '#f3f4f6', fontSize: 12 }}
              onClick={() => navigate('/sos', { state: { openIncidentId: inc.id } })}>
              <span className="font-extrabold">{typeLabels[inc.type] || inc.type}</span>
              <span style={{ color: '#1a2e22' }}>{STATUS_COLORS[inc.status]?.label || inc.status}</span>
              {inc.severity && <span className="font-bold" style={{ color: inc.severity === 'critical' ? '#dc2626' : inc.severity === 'high' ? '#b91c1c' : '#1a2e22' }}>Závažnost: {(SEVERITY_MAP[inc.severity]?.label || inc.severity).toLowerCase()}</span>}
              <span className="ml-auto" style={{ color: '#1a2e22' }}>{dateText(inc.created_at)}</span>
              {inc.booking_id && <span className="font-mono text-[10px]" style={{ color: '#1a2e22' }}>#{inc.booking_id.slice(-8).toUpperCase()}</span>}
            </div>
          )
        })}
      </div>
    </Card>
  )
}
