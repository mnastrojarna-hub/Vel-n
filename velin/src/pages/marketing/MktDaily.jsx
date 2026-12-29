import { ResponsiveContainer, ComposedChart, BarChart, Bar, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import Card from '../../components/ui/Card'
import { H, Muted, czk, num, dayShort } from './mktUi'
import { Fold, plural } from './mktFold'
import { HBars, SortTable } from './mktStats'

// Denní čísla (mkt_daily_facts, počítá je zpracování na pozadí): zaplacené rezervace proti očekávání, útrata,
// příchody na web podle zdroje a tabulka den po dni.
const SRC = { paid: 'reklama', search: 'vyhledávače', social: 'sociální sítě', direct: 'přímo', referral: 'odkazy z jiných webů', email: 'e-mail', ai: 'umělá inteligence', other: 'ostatní' }
const GREEN = '#1a8a18', BAND = '#e5e7eb', MID = '#6b7280'
const axis = { fontSize: 11, fill: '#6b7280' }
const X = <XAxis dataKey="day" tickFormatter={dayShort} tick={axis} tickLine={false} axisLine={{ stroke: '#d4e8e0' }} minTickGap={28} />

function Tip({ active, payload, weather }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload, w = weather.get(r.day)
  return (
    <div className="rounded-card text-xs" style={{ background: '#fff', border: '1px solid #d4e8e0', padding: 10, color: '#1a2e22' }}>
      <b>{dayShort(r.day)}</b>
      <div>Zaplacené rezervace: <b>{r.bookings_paid}</b>{r.expected != null && ` (očekáváno ${num(r.expected, 1)}, běžně ${num(r.expected_low, 1)}–${num(r.expected_high, 1)})`}</div>
      <div>Cena zaplacených rezervací: {czk(r.revenue_czk)} · noví zákazníci: {r.new_customers}</div>
      <div>Návštěvníci webu: {num(r.visits)} · reklama: {czk(r.ad_cost_czk)}</div>
      {w && <div>Počasí: {num(w.tmax)} °C, srážky {num(w.precip_mm, 1)} mm</div>}
    </div>
  )
}

export function PaidChart({ rows, weather, paid }) {
  const withExp = rows.filter(r => r.expected != null)
  const got = withExp.reduce((a, r) => a + r.bookings_paid, 0), exp = withExp.reduce((a, r) => a + r.expected, 0)
  const total = rows.reduce((a, r) => a + r.bookings_paid, 0)
  const key = (style, text) => <span><span style={{ display: 'inline-block', width: 14, verticalAlign: 'middle', ...style }} /> {text}</span>
  return (
    <Card>
      <H right={<div className="flex gap-3 text-xs flex-wrap" style={{ color: '#4b5563' }}>
        {key({ height: 3, background: GREEN }, 'skutečnost')}{key({ borderTop: `2px dashed ${MID}` }, 'očekávání')}{key({ height: 10, background: BAND }, 'běžné rozmezí')}
      </div>}>Zaplacené rezervace za den</H>
      {exp > 0 && <div className="text-sm mb-2">Skutečnost <b>{num(got)}</b> proti očekávání <b>{num(exp, 0)}</b> — <b style={{ color: got >= exp ? '#15803d' : '#b91c1c' }}>{got >= exp ? '+' : '−'}{num(Math.abs(got / exp - 1) * 100)} %</b></div>}
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={rows} margin={{ top: 5, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke="#eef5f1" />
          {X}
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip weather={weather} />} />
          <Area dataKey="band" stroke="none" fill={BAND} fillOpacity={0.8} isAnimationActive={false} activeDot={false} />
          <Line dataKey="expected" stroke={MID} strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />
          <Line dataKey="bookings_paid" stroke={GREEN} strokeWidth={2} dot={rows.length < 3} activeDot={{ r: 4 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <Muted>Očekávání vychází ze stejných dnů v týdnu za posledních 8 týdnů a z loňské sezóny. Když skutečnost dlouhodobě leží nad rozmezím, něco funguje — i když to reklamní systém nezměřil.</Muted>
      {paid != null && total !== paid && <div className="mt-1"><Muted>Součet v grafu ({num(total)}) se liší od dlaždice nahoře ({num(paid)}): denní čísla počítají i rezervace po zaplacení zrušené nebo vrácené a z předplatného a přepočítávají se jednou denně.</Muted></div>}
    </Card>
  )
}

export const CostChart = ({ rows, weather }) => (
  <Fold id="measure.cost" title="Útrata za reklamu za den" summary={`${plural(rows.filter(r => r.ad_cost_czk > 0).length, ['den', 'dny', 'dní'])} s útratou`}>
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={rows} margin={{ top: 5, right: 8, bottom: 0, left: -8 }}>
        <CartesianGrid vertical={false} stroke="#eef5f1" />
        {X}
        <YAxis tick={axis} tickLine={false} axisLine={false} />
        <Tooltip content={<Tip weather={weather} />} cursor={{ fill: '#f1faf7' }} />
        <Bar dataKey="ad_cost_czk" fill={GREEN} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  </Fold>
)

export function VisitSources({ rows }) {
  const src = {}
  rows.forEach(r => Object.entries(r.visits_by || {}).forEach(([k, v]) => { src[k] = (src[k] || 0) + Number(v) }))
  const list = Object.entries(src).sort((a, b) => b[1] - a[1]), total = list.reduce((a, [, v]) => a + v, 0)
  if (!total) return null
  return (
    <Fold id="measure.visits" title="Odkud přišli návštěvníci webu" summary={`${num(total)} příchodů · nejvíc ${SRC[list[0][0]] || list[0][0]}`}>
      <HBars rows={list.map(([k, v]) => ({ label: SRC[k] || k, value: v }))} max={total} text={r => `${num(r.value)} (${num((r.value / total) * 100)} %)`} />
      <div className="mt-2"><Muted>Kdo ten den přišel dvěma cestami, počítá se u obou — součet proto může být vyšší než počet návštěvníků.</Muted></div>
    </Fold>
  )
}

const DAY_COLS = (weather) => [
  { key: 'day', label: 'Den', str: true, bold: true, full: true, cell: r => dayShort(r.day) },
  { key: 'bookings_paid', label: 'Zaplacené', right: true, bold: true, cell: r => r.bookings_paid },
  { key: 'expected', label: 'Očekáváno', right: true, cell: r => (r.expected == null ? '—' : num(r.expected, 1)) },
  { key: 'revenue_czk', label: 'Cena rezervací', right: true, cell: r => czk(r.revenue_czk) },
  { key: 'new_customers', label: 'Noví zákazníci', right: true, cell: r => r.new_customers },
  { key: 'visits', label: 'Návštěvníci', right: true, cell: r => num(r.visits) },
  { key: 'ad_cost_czk', label: 'Reklama', right: true, cell: r => czk(r.ad_cost_czk) },
  { key: 'tmax', label: 'Nejvyšší teplota', right: true, value: r => weather.get(r.day)?.tmax, cell: r => (weather.get(r.day)?.tmax != null ? `${num(weather.get(r.day).tmax)} °C` : '—') },
]
export const DaysTable = ({ rows, weather }) => (
  <Fold id="measure.days" title="Jednotlivé dny" summary={`${plural(rows.length, ['den', 'dny', 'dní'])} · tabulka den po dni`}>
    <SortTable columns={DAY_COLS(weather)} rows={[...rows].reverse()} rowKey={r => r.day} />
  </Fold>
)
