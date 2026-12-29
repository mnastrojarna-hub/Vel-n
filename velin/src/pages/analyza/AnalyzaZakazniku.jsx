import { useMemo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { REVENUE_HINT } from '../../lib/metrics'
import { czk, num, dateText } from '../../lib/format'
import { rentalDays } from '../../lib/rentalDays'
import { isRealizedBooking } from '../../lib/revenueUtils'
import { dayNum, isRetired } from '../../lib/branchFleet'
import { subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { useMediaQuery } from '../../hooks/useIsMobile'
import { PHONE_QUERY, WrapTick, sideLegend } from './AnalyzaWrapTick'
import { useAnalyza, failedWhat } from './analyzaData'
import { periodStats, catLabel, BOOKINGS_HINT } from './analyzaCalc'
import { Tiles, Section, DataTable, GREEN, MUTED } from './analyzaUi'
import { CustomerRetention } from '../statistics/BookingCharts'

const kc = v => czk(v, { round: true })
const VIP_SPENT = 20000, VIP_COUNT = 5
const SEGMENTS = [['vip', 'VIP', '#74FB71'], ['regular', 'Pravidelní', '#16a34a'], ['occasional', 'Příležitostní', '#eab308'], ['inactive', 'Bez rezervace v období', '#94a3b8']]
const start = b => String(b.start_date || '').slice(0, 10)

const COLUMNS = [
  { label: 'Zákazník', key: 'name', str: true },
  { label: 'Město', key: 'city', str: true, cell: c => c.city || '—' },
  { label: 'Útrata', key: 'spent', cell: c => <b style={{ color: '#166534' }}>{kc(c.spent)}</b>, title: REVENUE_HINT },
  { label: 'Rezervací', key: 'count', title: BOOKINGS_HINT },
  { label: 'Ø dní', key: 'avgDays', cell: c => num(c.avgDays) },
  { label: 'Hodnocení', key: 'rating', cell: c => (c.rating == null ? '—' : `${num(c.rating)} z 5`) },
  { label: 'Kategorie', key: 'cats', value: c => c.cats.length, cell: c => (c.cats.length ? c.cats.join(', ') : '—') },
  { label: 'Poslední půjčení', key: 'last', value: c => Date.parse(c.last), cell: c => dateText(c.last) },
]

function Ranked({ rows, max, empty }) {
  if (!rows.length) return <Empty compact>{empty}</Empty>
  return rows.map(([name, value]) => (
    <div key={name} className="flex items-center gap-2 mb-2 text-sm">
      <span className="font-semibold truncate" style={{ width: 110 }} title={name}>{name}</span>
      <span style={{ flex: 1, height: 8, borderRadius: 4, background: '#e5e7eb' }}><span style={{ width: `${value / max * 100}%`, height: '100%', borderRadius: 4, background: GREEN, display: 'block' }} /></span>
      <span className="font-bold" style={{ minWidth: 28, textAlign: 'right' }}>{value}</span>
    </div>
  ))
}
const tally = (list) => { const m = {}; for (const x of list) m[x] = (m[x] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]) }

export default function AnalyzaZakazniku({ period }) {
  const navigate = useNavigate()
  const { loading, d, err, reload } = useAnalyza(['customers', 'invoices', 'fleet'])
  const isPhone = useMediaQuery(PHONE_QUERY)
  const ok = !!(d.customers && d.fleet && d.invoices)
  const s = useMemo(() => (ok ? periodStats(d, period) : null), [ok, d, period])
  // začátky všech půjčení každého zákazníka za celou dobu (podle začátku rezervace, ne podle data vytvoření)
  const history = useMemo(() => {
    const m = {}
    if (ok) for (const b of d.fleet.bookings) if (b.user_id && isRealizedBooking(b)) (m[b.user_id] ||= []).push(dayNum(b.start_date))
    return m
  }, [ok, d])
  if (loading) return <Loading />
  if (!s) return <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (d.customers.length === 0) return <Empty>Žádní zákazníci</Empty>

  const cat = Object.fromEntries(d.fleet.motorcycles.filter(m => !isRetired(m)).map(m => [m.id, m.category && catLabel(m.category)])), byUser = {}
  for (const b of s.list) if (b.user_id) (byUser[b.user_id] ||= []).push(b)
  const rows = d.customers.filter(p => byUser[p.id] || s.split.byCustomer[p.id]).map(p => {
    const list = byUser[p.id] || [], rated = list.filter(b => b.rating > 0)
    return { ...p, name: p.full_name || p.email || 'Bez jména', spent: s.split.byCustomer[p.id] || 0, count: list.length,
      avgDays: list.length ? list.reduce((a, b) => a + rentalDays(b.start_date, b.end_date), 0) / list.length : null,
      rating: rated.length ? rated.reduce((a, b) => a + b.rating, 0) / rated.length : null,
      cats: [...new Set(list.map(b => cat[b.moto_id]).filter(Boolean))], last: list.map(start).sort().pop() || null }
  })
  const riders = rows.filter(c => c.count > 0), payers = rows.filter(c => c.spent > 0)
  // vracející se = člověk, který měl v období rezervaci a do konce období jel aspoň podruhé
  const returning = riders.filter(c => (history[c.id] || []).filter(x => x <= s.win.toDay).length > 1).length
  const spent = rows.reduce((a, c) => a + c.spent, 0), rated = s.list.filter(b => b.rating > 0)
  const seg = { vip: 0, regular: 0, occasional: 0, inactive: d.customers.length - riders.length }
  for (const c of riders) seg[c.spent >= VIP_SPENT || c.count >= VIP_COUNT ? 'vip' : c.count >= 2 ? 'regular' : 'occasional']++
  const segData = SEGMENTS.map(([k, name, color]) => ({ name, value: seg[k], color })).filter(x => x.value > 0)
  const cats = tally(riders.flatMap(c => c.cats)).map(([name, value]) => ({ name, zákazníků: value }))
  const licences = tally(d.customers.flatMap(p => p.license_group || [])), cities = tally(riders.map(c => c.city || 'Neuvedeno')).slice(0, 10)

  return (
    <div>
      <SubBookingsNote summary={subBookingSummary(s.moto)}>Do počtu rezervací se počítají; do útraty jdou platby za předplatné podle dokladů.</SubBookingsNote>
      <Tiles className="lg:grid-cols-3" items={[
        { label: 'Zákazníků celkem', value: num(d.customers.length), sub: 'bez testovacích účtů' },
        { label: 'S rezervací v období', value: num(riders.length), sub: `Ø ${num(riders.length ? riders.reduce((a, c) => a + c.count, 0) / riders.length : null)} rezervace na zákazníka` },
        { label: 'Noví × vracející se', value: `${riders.length - returning} × ${returning}`, sub: 'lidé, ne rezervace' },
        { label: 'Průměrná útrata', value: kc(payers.length ? spent / payers.length : null), sub: `${payers.length} platících zákazníků v období` },
        { label: 'Průměrné hodnocení', value: rated.length ? `${num(rated.reduce((a, b) => a + b.rating, 0) / rated.length)} z 5` : '—', sub: `${rated.length} hodnocení` },
        { label: 'Útrata zákazníků', value: kc(spent), sub: Math.abs(s.split.total - spent) > 0.5 ? `+ ${kc(s.split.total - spent)} na dokladech bez zákazníka` : 'podle dokladů, jako Finance' },
      ]} />
      <div className="text-sm mb-5" style={{ color: MUTED }}>
        Vracející se = kdo jel do konce období aspoň podruhé. {BOOKINGS_HINT} Odkud zákazníci přicházejí, je v{' '}
        <Link to="/marketing?tab=vysledky&pohled=reklama" className="font-bold underline" style={{ color: '#1a8a18' }}>Marketing → Výsledky</Link>.
      </div>
      <DataTable title="Zákazníci podle útraty" columns={COLUMNS} rows={rows} sort={{ key: 'spent', dir: 'desc' }} pageSize={20} onRow={c => navigate(`/zakaznici/${c.id}`)}
        hint={<>{REVENUE_HINT} Klepnutím na zákazníka se otevře jeho karta.</>} empty="Za zvolené období není žádná rezervace ani platba." />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4">
        <Section title="Skupiny zákazníků" hint={`VIP = útrata aspoň ${kc(VIP_SPENT)} nebo ${VIP_COUNT} rezervací v období, pravidelní = 2 a víc rezervací, příležitostní = jedna.`}>
          <ResponsiveContainer width="100%" height={isPhone ? 270 : 220}>
            <PieChart>
              <Pie data={segData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={90} paddingAngle={2}>
                {segData.map(x => <Cell key={x.name} fill={x.color} />)}
              </Pie>
              <Tooltip />
              <Legend {...sideLegend(isPhone)} formatter={(v) => `${v}: ${segData.find(x => x.name === v)?.value ?? ''}`} />
            </PieChart>
          </ResponsiveContainer>
        </Section>
        <Section title="Oblíbené kategorie motorek" hint="Kolik zákazníků si v období motorku dané kategorie půjčilo.">
          {cats.length === 0 ? <Empty compact>Za zvolené období není žádná rezervace motorky.</Empty> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={cats}>
                <XAxis dataKey="name" tick={isPhone ? <WrapTick /> : { fontSize: 11 }} interval={0} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} width={32} />
                <Tooltip />
                <Bar dataKey="zákazníků" fill={GREEN} radius={[6, 6, 0, 0]} maxBarSize={70} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Section>
        <Section title="Řidičské skupiny" hint="Všichni zákazníci s vyplněnou skupinou řidičského průkazu."><Ranked rows={licences} max={d.customers.length} empty="Nikdo nemá skupinu vyplněnou." /></Section>
        <Section title="Odkud zákazníci jsou" hint="Deset nejčastějších měst zákazníků s rezervací v období."><Ranked rows={cities} max={cities[0]?.[1] || 1} empty="Za zvolené období není žádná rezervace." /></Section>
      </div>
      <CustomerRetention bookings={d.fleet.bookings} />
    </div>
  )
}
