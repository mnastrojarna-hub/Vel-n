import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { czk, num } from '../../lib/format'
import { UTIL_HINT, REVENUE_HINT } from '../../lib/metrics'
import { Section, GREEN } from '../analyza/analyzaUi'

const axis = { fontSize: 11, fill: '#1a2e22' }

/** Tržby a výdaje po měsících. `months` = [{ name, tržby, výdaje }]; výdaje null = nepodařilo se je načíst. */
export default function RevenueChart({ months }) {
  const noExpense = months.every(m => m.výdaje == null)
  return (
    <Section title="Tržby a výdaje po měsících" hint={<>{REVENUE_HINT} {noExpense ? 'Výdaje se nepodařilo načíst.' : 'Výdaje = účetní záznamy ve Financích.'} Posledních 12 měsíců, nezávisle na zvoleném období.</>}>
      <ResponsiveContainer width="100%" height={250}>
        <BarChart data={months} margin={{ top: 5, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#d4e8e0" vertical={false} />
          <XAxis dataKey="name" tick={axis} />
          <YAxis tick={axis} width={58} tickFormatter={v => `${num(v / 1000, 0)} tis.`} />
          <Tooltip formatter={(v, n) => [czk(v), n]} />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          <Bar dataKey="tržby" fill={GREEN} radius={[4, 4, 0, 0]} maxBarSize={28} />
          {!noExpense && <Bar dataKey="výdaje" fill="#fca5a5" radius={[4, 4, 0, 0]} maxBarSize={28} />}
        </BarChart>
      </ResponsiveContainer>
    </Section>
  )
}

/** Vytížení po měsících = sezóna. `months` = [{ name, vytížení }] v procentech (null = žádná motorka ve flotile). */
export function UtilizationChart({ months }) {
  return (
    <Section title="Vytížení po měsících (sezóna)" hint={UTIL_HINT}>
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={months} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#d4e8e0" vertical={false} />
          <XAxis dataKey="name" tick={axis} />
          <YAxis tick={axis} width={48} domain={[0, 'auto']} tickFormatter={v => `${v} %`} />
          <Tooltip formatter={(v, n) => [`${num(v)} %`, n]} />
          <Line type="monotone" dataKey="vytížení" stroke="#3dba3a" strokeWidth={2.5} dot={{ fill: '#3dba3a', r: 3 }} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </Section>
  )
}
