import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Legend } from 'recharts'
import { STATUS_MAP, getDisplayStatus } from '../../components/ui/StatusBadge'
import { Empty } from '../../components/ui/States'
import { isRealizedBooking } from '../../lib/revenueUtils'
import { localIso } from '../../lib/localDate'
import { Section } from '../analyza/analyzaUi'

const COLORS = { active: '#74FB71', pending: '#fbbf24', completed: '#94a3b8', completed_sos: '#b91c1c', cancelled: '#f87171', upcoming: '#7c3aed', not_picked_up: '#f97316' }

/** Rezervace podle stavu — stejný zobrazený stav (štítek) jako v Rezervacích. */
export function BookingsByStatus({ bookings }) {
  const counts = {}
  for (const b of bookings) { const s = getDisplayStatus(b), k = s === 'reserved' ? 'upcoming' : s; counts[k] = (counts[k] || 0) + 1 }
  const data = Object.entries(counts).map(([k, value]) => ({ name: STATUS_MAP[k]?.label || k, value, color: COLORS[k] || '#94a3b8' })).sort((a, b) => b.value - a.value)
  return (
    <Section title="Rezervace podle stavu" hint="Všechny rezervace s termínem ve zvoleném období — i nezaplacené, zrušené a budoucí. Bez testovacích.">
      {data.length === 0 ? <Empty compact>Za zvolené období není žádná rezervace.</Empty> : (
        <div className="flex items-center gap-3 max-sm:flex-col">
          <div className="w-[60%] max-sm:w-full">
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={80}>
                  {data.map(d => <Cell key={d.name} fill={d.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex-1 space-y-2 max-sm:w-full">
            {data.map(d => (
              <div key={d.name} className="flex items-center gap-2">
                <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ background: d.color }} />
                <span className="text-sm font-medium" style={{ color: '#1a2e22' }}>{d.name}</span>
                <span className="ml-auto text-sm font-bold" style={{ color: '#0f1a14' }}>{d.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  )
}

/** Kolik různých lidí v měsíci začalo půjčení a kolik z nich už u nás někdy předtím jelo (posledních 12 měsíců). */
export function CustomerRetention({ bookings }) {
  const now = new Date(), today = localIso(now), paid = (bookings || []).filter(b => b.user_id && isRealizedBooking(b) && String(b.start_date || '').slice(0, 10) <= today).map(b => ({ u: b.user_id, m: String(b.start_date || '').slice(0, 7), d: String(b.start_date || '') }))
  const first = {}
  for (const b of paid) if (!first[b.u] || b.d < first[b.u]) first[b.u] = b.d
  const data = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const starts = paid.filter(b => b.m === key), people = new Set(starts.map(b => b.u))
    return { name: d.toLocaleDateString('cs-CZ', { month: 'short', year: '2-digit' }), 'všichni zákazníci': people.size, 'vracející se': new Set(starts.filter(b => first[b.u] < b.d).map(b => b.u)).size }
  })
  return (
    <Section title="Vracejí se zákazníci?" hint="Kolik různých lidí v daném měsíci začalo půjčení a kolik z nich u nás jelo už dřív. Posledních 12 měsíců, nezávisle na zvoleném období.">
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={data} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#d4e8e0" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#1a2e22' }} />
          <YAxis tick={{ fontSize: 11, fill: '#1a2e22' }} allowDecimals={false} width={32} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          <Line type="monotone" dataKey="všichni zákazníci" stroke="#74FB71" strokeWidth={2.5} />
          <Line type="monotone" dataKey="vracející se" stroke="#14532d" strokeWidth={2} strokeDasharray="5 5" />
        </LineChart>
      </ResponsiveContainer>
    </Section>
  )
}
