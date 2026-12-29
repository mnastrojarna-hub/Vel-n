import { useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { REVENUE_HINT, UTIL_HINT, revenueIn, splitRevenue } from '../../lib/metrics'
import { czk, num, pct } from '../../lib/format'
import { localIso, monthStartIso, monthEndIso } from '../../lib/localDate'
import { rentalDays } from '../../lib/rentalDays'
import { subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { useMediaQuery } from '../../hooks/useIsMobile'
import { PHONE_QUERY, WrapTick } from './AnalyzaWrapTick'
import { useAnalyza, failedWhat } from './analyzaData'
import { periodStats, leftOf, avgMotos, trend, placeLabel, BOOKINGS_HINT, LEFT_HINT, RETIRED_HINT } from './analyzaCalc'
import { Tiles, Section, DataTable, Bar100, LeftAmount, GREEN, MUTED } from './analyzaUi'

const TONES = { up: { background: '#dcfce7', color: '#166534' }, same: { background: '#fef9c3', color: '#854d0e' }, down: { background: '#fecaca', color: '#991b1b' }, none: { background: '#f3f4f6', color: '#6b7280' } }
const kc = v => czk(v, { round: true })

// Vývoj: vybraný měsíc proti předchozímu, jinak tento měsíc proti stejnému měsíci loni. U běžícího měsíce jen stejný počet dní.
function trendWindows(period, now = new Date()) {
  const month = period.type === 'month', y = month ? period.year : now.getFullYear(), m = month ? period.month : now.getMonth()
  const running = y === now.getFullYear() && m === now.getMonth()
  const win = (yy, mm) => ({ from: monthStartIso(yy, mm), to: running ? localIso(new Date(yy, mm, Math.min(now.getDate(), new Date(yy, mm + 1, 0).getDate()))) : monthEndIso(yy, mm) })
  return { cur: win(y, m), prev: month ? win(m ? y : y - 1, m ? m - 1 : 11) : win(y - 1, m), text: month ? 'proti předchozímu měsíci' : 'tento měsíc proti stejnému měsíci loni' }
}

const COLUMNS = (trendText) => [
  { label: 'Pobočka', key: 'name', str: true, cell: b => <>{b.name}<span className="block text-xs font-normal" style={{ color: MUTED }}>{[b.type, placeLabel(b.location)].filter(Boolean).join(' · ')}</span></> },
  { label: 'Tržba', key: 'revenue', cell: b => <b>{kc(b.revenue)}</b>, title: REVENUE_HINT },
  { label: 'Z toho výbava', key: 'gear', cell: b => kc(b.gear), title: 'Výpůjčky samotné výbavy bez motorky' },
  { label: 'Servis', key: 'service', cell: b => (b.svcMissing ? `${kc(b.service)} + ${b.svcMissing}× bez ceny` : kc(b.service)), title: 'Dokončené servisy podle servisní knihy' },
  { label: 'Zbývá po servisu', key: 'left', cell: b => <LeftAmount value={b.left} missing={b.svcMissing} />, title: LEFT_HINT },
  { label: 'Tržba na motorku', key: 'perMoto', cell: b => kc(b.perMoto), title: 'Tržba bez výpůjček jen výbavy a bez trvale vyřazených motorek ÷ průměrný počet motorek, které na pobočce v období stály' },
  { label: 'Rezervací', key: 'count', title: BOOKINGS_HINT },
  { label: 'Vytížení', key: 'ratio', cell: b => <Bar100 ratio={b.ratio} text={pct(b.ratio)} />, title: UTIL_HINT },
  { label: 'Vývoj', key: 'trendPct', title: `Vývoj tržby: ${trendText}`, cell: b => <span title={trendText} style={{ ...TONES[b.trend.tone], borderRadius: 8, padding: '2px 10px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{b.trend.label}{b.trend.pct != null ? ` ${b.trend.pct > 0 ? '+' : ''}${pct(b.trend.pct)}` : ''}</span> },
]
const TYPE_COLUMNS = [
  { label: 'Umístění', key: 'type', str: true },
  { label: 'Poboček', key: 'count' },
  { label: 'Průměrná tržba', key: 'avgRevenue', cell: t => kc(t.avgRevenue) },
  { label: 'Vytížení', key: 'ratio', cell: t => pct(t.ratio) },
]

export default function VykonPobocek({ period }) {
  const { loading, d, err, reload } = useAnalyza(['invoices', 'fleet', 'branches', 'services'])
  const isPhone = useMediaQuery(PHONE_QUERY)
  const ok = !!(d.fleet && d.branches && d.invoices)
  const s = useMemo(() => (ok ? periodStats(d, period) : null), [ok, d, period])
  const tw = useMemo(() => trendWindows(period), [period])
  const tr = useMemo(() => {
    if (!ok) return null
    const by = w => splitRevenue(revenueIn(d.invoices, w.from, w.to), d.fleet.bookings, d.fleet.motorcycles).byBranch
    return { cur: by(tw.cur), prev: by(tw.prev) }
  }, [ok, d, tw])

  if (loading) return <Loading />
  const fail = Object.keys(err).length > 0 && <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (!s) return fail
  if (d.branches.length === 0) return <Empty>Žádné pobočky</Empty>

  const rows = d.branches.map(b => {
    const u = s.util.byBranch[b.id], svc = s.svc.byBranch[b.id], motos = avgMotos(u, s.win), revenue = s.split.byBranch[b.id] || 0
    const t = trend(tr.cur[b.id], tr.prev[b.id])
    return { ...b, revenue, gear: s.gearByBranch[b.id] || 0, service: s.hasServices ? svc?.cost || 0 : null, svcMissing: svc?.missing || 0, left: leftOf(revenue, svc, s.hasServices),
      perMoto: motos ? (revenue - (s.gearByBranch[b.id] || 0) - (s.split.retiredByBranch[b.id] || 0)) / motos : null, count: (s.byBranch[b.id] || []).length, ratio: u?.ratio ?? null, util: u, trend: t, trendPct: t.pct }
  })
  const footer = [
    Math.abs(s.noBranch) > 0.5 && { id: 'none', label: 'Rezervace bez pobočky', revenue: s.noBranch, gear: s.gearByBranch.none || 0 },
    { id: 'other', label: 'Mimo pobočky (e-shop, poukazy, předplatné)', revenue: s.split.other },
    { id: 'sum', label: 'Celkem', total: true, revenue: s.split.total, gear: s.split.gear, service: s.hasServices ? s.svc.cost : null, svcMissing: s.svc.missing, left: leftOf(s.split.total, s.svc, s.hasServices), count: s.list.length, ratio: s.util.total.ratio },
  ]
  const byType = Object.values(rows.reduce((m, b) => {
    const k = placeLabel(b.location) || 'neuvedeno', t = (m[k] ||= { id: k, type: k, count: 0, revenue: 0, rented: 0, avail: 0 })
    t.count++; t.revenue += b.revenue; t.rented += b.util?.rentedDays || 0; t.avail += b.util?.availableDays || 0
    return m
  }, {})).map(t => ({ ...t, avgRevenue: t.revenue / t.count, ratio: t.avail ? t.rented / t.avail : null }))
  const days = s.moto.map(b => rentalDays(b.start_date, b.end_date))
  const chart = [...rows].sort((a, b) => b.revenue - a.revenue).map(b => ({ name: b.name, tržba: Math.round(b.revenue), rezervace: b.count }))

  return (
    <div>
      {fail}
      <Tiles items={[
        { label: 'Tržba celkem', value: kc(s.split.total), sub: 'podle dokladů, jako Finance' },
        { label: 'Rezervací', value: s.list.length, sub: s.gear.length ? `z toho ${s.gear.length}× jen výbava` : 'probíhaly v období' },
        { label: 'Průměrná délka pronájmu', value: days.length ? `${num(days.reduce((a, x) => a + x, 0) / days.length)} dne` : '—' },
        { label: 'Vytížení', value: pct(s.util.total.ratio), sub: `${num(s.util.total.rentedDays)} půjčených dní` },
      ]} />
      <SubBookingsNote summary={subBookingSummary(s.moto)}>Obsazují motorku (počítají se do půjčených dní a vytížení), tržbu za ně ale nese předplatné — je v řádku „Mimo pobočky“.</SubBookingsNote>
      <DataTable title="Výkon poboček" columns={COLUMNS(tw.text)} rows={rows} sort={{ key: 'revenue', dir: 'desc' }} footer={footer}
        hint={`Vývoj porovnává tržbu: ${tw.text}.`} help={<>{REVENUE_HINT} {BOOKINGS_HINT} {UTIL_HINT} {LEFT_HINT} {RETIRED_HINT}</>} />
      <Section title="Tržba poboček">
        <ResponsiveContainer width="100%" height={isPhone ? 250 : 220}>
          <BarChart data={chart}>
            <XAxis dataKey="name" tick={isPhone ? <WrapTick /> : { fontSize: 11 }} interval={0} height={isPhone ? 44 : 30} />
            <YAxis tickFormatter={v => `${num(v / 1000)} tis.`} tick={{ fontSize: 11 }} width={58} />
            <Tooltip formatter={(v, n) => [n === 'tržba' ? czk(v) : v, n]} />
            <Bar dataKey="tržba" fill={GREEN} radius={[6, 6, 0, 0]} maxBarSize={90} />
          </BarChart>
        </ResponsiveContainer>
      </Section>
      <DataTable title="Srovnání podle umístění pobočky" columns={TYPE_COLUMNS} rows={byType} sort={{ key: 'avgRevenue', dir: 'desc' }} />
    </div>
  )
}
