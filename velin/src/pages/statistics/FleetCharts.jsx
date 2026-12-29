import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useNavigate } from 'react-router-dom'
import { useIsMobile } from '../../hooks/useIsMobile'
import { Empty } from '../../components/ui/States'
import { czk, num } from '../../lib/format'
import { Section, GREEN } from '../analyza/analyzaUi'

/** Pět motorek s nejvyšší tržbou za období. `rows` = [{ id, name, tržba }]. */
export function TopMotoRevenue({ rows }) {
  const isMobile = useIsMobile() // mobil/tablet: širší osa Y, ať se názvy motorek neořezávají
  const navigate = useNavigate()
  return (
    <Section title="Nejvýdělečnější motorky" hint="Pět motorek s nejvyšší tržbou podle dokladů za zvolené období. Všechny jsou v záložce Motorky.">
      {rows.length === 0 ? <Empty compact>Za zvolené období není žádná tržba motorek.</Empty> : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#d4e8e0" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 11, fill: '#1a2e22' }} tickFormatter={v => `${num(v / 1000, 0)} tis.`} />
            <YAxis type="category" dataKey="name" width={isMobile ? 130 : 160} tick={{ fontSize: 12, fill: '#1a2e22' }} />
            <Tooltip formatter={v => [czk(v), 'tržba']} />
            <Bar dataKey="tržba" fill={GREEN} radius={[0, 4, 4, 0]} maxBarSize={28} cursor="pointer" onClick={b => { const id = b?.id || b?.payload?.id; if (id) navigate(`/flotila/${id}`) }} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </Section>
  )
}
