import { useState, useEffect } from 'react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid } from 'recharts'
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/branchFleet'

import Card from '../../components/ui/Card'
import { localIso, monthEndIso } from '../../lib/localDate'

const STATUS_COLORS = {
  active: '#74FB71',
  pending: '#fbbf24',
  completed: '#94a3b8',
  cancelled: '#f87171',
  reserved: '#2563eb',
}

const STATUS_LABELS = {
  active: 'Aktivní',
  pending: 'Čeká na platbu',
  completed: 'Dokončené',
  cancelled: 'Zrušené',
  reserved: 'Nadcházející',
}

export function BookingsByStatus() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { load() }, [])

  async function load() {
    let bookings = null
    try { bookings = await fetchAllRows(() => supabase.from('bookings').select('status').not('is_test', 'is', true).order('id')) } catch (e) { console.error('BookingsByStatus', e) }
    if (bookings) {
      const counts = {}
      bookings.forEach(b => { counts[b.status] = (counts[b.status] || 0) + 1 })
      setData(Object.entries(counts).map(([status, count]) => ({
        name: STATUS_LABELS[status] || status,
        value: count,
        color: STATUS_COLORS[status] || '#94a3b8',
      })))
    }
    setLoading(false)
  }

  if (loading) return <Card><div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-t-2 border-brand-gd" /></div></Card>

  return (
    <Card>
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Rezervace podle statusu</h3>
      <div className="flex items-center">
        <ResponsiveContainer width="60%" height={200}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={80}>
              {data.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
        <div className="flex-1 space-y-2">
          {data.map(d => (
            <div key={d.name} className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-full" style={{ background: d.color }} />
              <span className="text-sm font-medium" style={{ color: '#1a2e22' }}>{d.name}</span>
              <span className="ml-auto text-sm font-bold" style={{ color: '#0f1a14' }}>{d.value}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

export function CustomerRetention() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { load() }, [])

  async function load() {
    const months = []
    const now = new Date()
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      months.push({
        start: localIso(d),
        end: monthEndIso(d.getFullYear(), d.getMonth()),
        label: d.toLocaleDateString('cs-CZ', { month: 'short' }),
      })
    }

    let bookings = null
    try {
      bookings = await fetchAllRows(() => supabase.from('bookings').select('user_id, start_date')
        .not('is_test', 'is', true).gte('start_date', months[0].start).order('id'))
    } catch (e) { console.error('CustomerRetention', e) }

    if (bookings) {
      // Count users with >1 booking as "returning"
      const userBookingCounts = {}
      bookings.forEach(b => { userBookingCounts[b.user_id] = (userBookingCounts[b.user_id] || 0) + 1 })

      const chart = months.map(m => {
        // den z časového údaje — jinak by rezervace z posledního dne měsíce ('…-31T10:00' > '…-31') vypadla
        const mBookings = bookings.filter(b => { const day = (b.start_date || '').slice(0, 10); return day >= m.start && day <= m.end })
        const mUsers = [...new Set(mBookings.map(b => b.user_id))]
        const returning = mUsers.filter(u => userBookingCounts[u] > 1).length
        return {
          name: m.label,
          celkem: mUsers.length,
          vracející: returning,
        }
      })
      setData(chart)
    }
    setLoading(false)
  }

  if (loading) return <Card><div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-t-2 border-brand-gd" /></div></Card>

  return (
    <Card>
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Zákaznická retence</h3>
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#d4e8e0" />
          <XAxis dataKey="name" tick={{ fontSize: 13, fill: '#1a2e22' }} />
          <YAxis tick={{ fontSize: 13, fill: '#1a2e22' }} />
          <Tooltip />
          <Line type="monotone" dataKey="celkem" stroke="#74FB71" strokeWidth={2} name="Celkem zákazníků" />
          <Line type="monotone" dataKey="vracející" stroke="#3dba3a" strokeWidth={2} strokeDasharray="5 5" name="Vracející se" />
        </LineChart>
      </ResponsiveContainer>
    </Card>
  )
}
