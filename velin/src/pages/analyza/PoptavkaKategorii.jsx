import { useMemo } from 'react'
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { REVENUE_HINT, UTIL_HINT } from '../../lib/metrics'
import { czk, num, pct } from '../../lib/format'
import { subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { useMediaQuery } from '../../hooks/useIsMobile'
import { PHONE_QUERY, WrapTick, sideLegend } from './AnalyzaWrapTick'
import { useAnalyza, failedWhat } from './analyzaData'
import { isRetired } from '../../lib/branchFleet'
import { periodStats, avgMotos, catLabel, BOOKINGS_HINT, RETIRED_HINT } from './analyzaCalc'
import { DataTable, Section, Bar100, GREEN } from './analyzaUi'

const COLORS = ['#74FB71', '#16a34a', '#14532d', '#eab308', '#f97316', '#2563eb', '#7c3aed', '#94a3b8', '#dc2626', '#0e7490']
const kc = v => czk(v, { round: true })
const catOf = m => (m?.category || 'naked').toLowerCase()   // stejně jako vytížení v lib/metrics

const COLUMNS = [
  { label: 'Kategorie', key: 'name', str: true },
  { label: 'Motorek', key: 'motos', title: 'Motorky, které v období byly ve flotile' },
  { label: 'Rezervací', key: 'count', title: BOOKINGS_HINT },
  { label: 'Vytížení', key: 'ratio', cell: c => <Bar100 ratio={c.ratio} text={pct(c.ratio)} />, title: UTIL_HINT },
  { label: 'Tržba', key: 'revenue', cell: c => <b>{kc(c.revenue)}</b>, title: REVENUE_HINT },
  { label: 'Tržba na motorku', key: 'perMoto', cell: c => kc(c.perMoto), title: 'Tržba ÷ průměrný počet motorek kategorie ve flotile v období' },
]

export default function PoptavkaKategorii({ period }) {
  const { loading, d, err, reload } = useAnalyza(['invoices', 'fleet'])
  const isPhone = useMediaQuery(PHONE_QUERY)
  const ok = !!(d.fleet && d.invoices)
  const s = useMemo(() => (ok ? periodStats(d, period) : null), [ok, d, period])
  if (loading) return <Loading />
  if (!s) return <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (d.fleet.motorcycles.length === 0) return <Empty>Žádné motorky</Empty>

  const cats = {}
  for (const m of d.fleet.motorcycles) {
    if (isRetired(m) || (m.is_trailer && !s.split.byMoto[m.id])) continue
    const c = (cats[catOf(m)] ||= { id: catOf(m), motos: 0, count: 0, revenue: 0 })
    if (s.util.byMoto[m.id]?.motoDays) c.motos++
    c.count += (s.byMoto[m.id] || []).length
    c.revenue += s.split.byMoto[m.id] || 0
  }
  const rows = Object.values(cats).filter(c => c.motos || c.revenue || c.count).map(c => {
    const u = s.util.byCategory[c.id], n = avgMotos(u, s.win)
    return { ...c, name: catLabel(c.id), ratio: u?.ratio ?? null, perMoto: n ? c.revenue / n : null }
  })
  const footer = [
    (Math.abs(s.retired.revenue) > 0.5 || s.retired.count > 0) && { id: 'retired', label: 'Trvale vyřazené motorky', revenue: s.retired.revenue, count: s.retired.count },
    { id: 'rest', label: 'Mimo kategorie (jen výbava, e-shop, poukazy, předplatné)', revenue: s.split.gear + s.split.other + s.noMoto, count: s.gear.length },
    { id: 'sum', label: 'Celkem', total: true, revenue: s.split.total, count: s.list.length, ratio: s.util.total.ratio },
  ]
  const pie = rows.filter(c => c.revenue > 0).sort((a, b) => b.revenue - a.revenue).map(c => ({ name: c.name, value: Math.round(c.revenue) }))
  const bars = rows.filter(c => c.ratio != null).sort((a, b) => b.ratio - a.ratio).map(c => ({ name: c.name, vytížení: Math.round(c.ratio * 1000) / 10 }))

  return (
    <div>
      <SubBookingsNote summary={subBookingSummary(s.moto)}>Počítají se do rezervací a vytížení, tržbu za ně nese předplatné.</SubBookingsNote>
      <DataTable title="Poptávka podle kategorií" columns={COLUMNS} rows={rows} sort={{ key: 'ratio', dir: 'desc' }} footer={footer} help={<>{REVENUE_HINT} {BOOKINGS_HINT} {UTIL_HINT} {RETIRED_HINT}</>} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Podíl kategorií na tržbě motorek">
          {pie.length === 0 ? <Empty compact>Za zvolené období není žádná tržba motorek.</Empty> : (
            <ResponsiveContainer width="100%" height={isPhone ? 310 : 260}>
              <PieChart>
                <Pie data={pie} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={55} outerRadius={100} paddingAngle={2}>
                  {pie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={v => [czk(v), 'Tržba']} />
                <Legend {...sideLegend(isPhone)} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Section>
        <Section title="Vytížení podle kategorie">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bars} margin={{ top: 18, right: 4, left: 0, bottom: 0 }}>
              <XAxis dataKey="name" tick={isPhone ? <WrapTick /> : { fontSize: 11 }} interval={0} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={v => `${v} %`} width={48} />
              <Tooltip formatter={v => [`${num(v)} %`, 'Vytížení']} />
              <Bar dataKey="vytížení" fill={GREEN} radius={[6, 6, 0, 0]} maxBarSize={70} label={{ position: 'top', fontSize: 11, formatter: v => `${num(v)} %` }} />
            </BarChart>
          </ResponsiveContainer>
        </Section>
      </div>
    </div>
  )
}
