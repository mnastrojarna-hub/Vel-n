import { useMemo, useState } from 'react'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { czk, pct } from '../../lib/format'
import { useAnalyza, failedWhat } from './analyzaData'
import { periodStats, catLabel, placeLabel } from './analyzaCalc'
import { branchCategories, perMotoOf, optimalFleet, SLOTS } from './fleetPlan'
import { Tiles, DataTable } from './analyzaUi'
import OdhadPruh from './OdhadPruh'

// Plánování → Optimální flotila: jaké složení 8 motorek by na pobočce podle dosavadních čísel vycházelo nejlépe.
const kc = v => czk(v, { round: true })
const COLUMNS = [
  { label: 'Kategorie', key: 'name', str: true },
  { label: 'Teď motorek', key: 'now' },
  { label: 'Doporučeno', key: 'plan', cell: c => <b>{c.plan ?? '—'}</b>, title: `Z ${SLOTS} motorek na pobočce` },
  { label: 'Rozdíl', key: 'diff', cell: c => (c.diff == null ? '—' : <span style={{ background: c.diff > 0 ? '#dcfce7' : c.diff < 0 ? '#fecaca' : '#f3f4f6', color: c.diff > 0 ? '#166534' : c.diff < 0 ? '#991b1b' : '#6b7280', borderRadius: 8, padding: '2px 10px', fontWeight: 700 }}>{c.diff > 0 ? `+${c.diff}` : c.diff}</span>) },
  { label: 'Vytížení', key: 'ratio', cell: c => pct(c.ratio) },
  { label: 'Tržba na motorku', key: 'perMoto', cell: c => kc(c.perMoto) },
]
const ALL_COLUMNS = [
  { label: 'Pobočka', key: 'name', str: true },
  { label: 'Umístění', key: 'location', str: true, cell: b => placeLabel(b.location) || '—' },
  { label: 'Tržba na motorku teď', key: 'current', cell: b => kc(b.current) },
  { label: 'Tržba na motorku podle doporučení', key: 'better', cell: b => kc(b.better) },
  { label: 'O kolik víc', key: 'gain', cell: b => (b.gain == null ? 'málo dat' : <b style={{ color: b.gain > 0 ? '#166534' : '#6b7280' }}>{b.gain > 0 ? '+' : ''}{pct(b.gain)}</b>) },
]

export default function OptimalniFlotila({ period }) {
  const { loading, d, err, reload } = useAnalyza(['invoices', 'fleet', 'branches'])
  const [branch, setBranch] = useState('')
  const ok = !!(d.invoices && d.fleet && d.branches)
  const calc = useMemo(() => {
    if (!ok) return null
    const s = periodStats(d, period), byCat = branchCategories(s, d.fleet)
    const list = d.branches.map(b => {
      const cats = Object.values(byCat[b.id] || {}).map(c => ({ ...c, id: c.cat, name: catLabel(c.cat), perMoto: perMotoOf(c.revenue, c.motoDays, s.win.days) }))
      const plan = optimalFleet(cats), sum = f => cats.reduce((a, c) => a + f(c), 0)
      const rows = cats.map(c => ({ ...c, plan: plan ? plan[c.cat] || 0 : null, diff: plan ? (plan[c.cat] || 0) - c.now : null }))
      const current = perMotoOf(sum(c => c.revenue), sum(c => c.motoDays), s.win.days)
      const better = plan ? rows.reduce((a, c) => a + c.plan * (c.perMoto || 0), 0) / SLOTS : null
      return { ...b, rows, current, better, gain: current > 0 && better != null ? better / current - 1 : null }
    })
    return { s, list }
  }, [ok, d, period])

  if (loading) return <Loading />
  if (!calc) return <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (calc.list.length === 0) return <Empty>Žádné pobočky</Empty>
  const cur = calc.list.find(b => b.id === branch) || calc.list[0]

  return (
    <div>
      <OdhadPruh real="tržba z dokladů, vytížení a počet motorek." guess={`doporučené složení pro ${SLOTS} motorek a tržba, kterou by přineslo — předpokládá, že další motorka vydělá stejně jako ty dosavadní.`} />
      <SubBookingsNote summary={subBookingSummary(calc.s.moto)}>Obsazují motorku (počítají se do vytížení), tržbu za ně ale nese předplatné — tržba na motorku je o ně nižší.</SubBookingsNote>
      <label className="text-sm font-bold block mb-4" style={{ color: '#1a2e22' }}>Pobočka
        <select value={cur.id} onChange={e => setBranch(e.target.value)} className="block mt-1 text-sm font-bold w-full md:w-auto max-lg:min-h-[40px]" style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid #d4e8e0', background: '#fff', minWidth: 220 }}>
          {calc.list.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <Tiles className="lg:grid-cols-3" items={[
        { label: 'Tržba na motorku teď', value: kc(cur.current) },
        { label: 'Podle doporučení', value: kc(cur.better), sub: 'odhad' },
        { label: 'O kolik víc', value: cur.gain == null ? '—' : `${cur.gain > 0 ? '+' : ''}${pct(cur.gain)}`, sub: 'odhad' },
      ]} />
      <DataTable title={`Složení pobočky ${cur.name}`} columns={COLUMNS} rows={cur.rows} sort={{ key: 'plan', dir: 'desc' }} empty="Na téhle pobočce zatím žádné motorky nestály."
        hint={cur.better == null ? 'Doporučení se ukáže, až některá kategorie na pobočce překročí vytížení 40 %.' : 'Doporučují se kategorie s vytížením nad 40 %, v poměru tržby na motorku a vytížení.'} />
      <DataTable title="Všechny pobočky" columns={ALL_COLUMNS} rows={calc.list} sort={{ key: 'gain', dir: 'desc' }} onRow={b => setBranch(b.id)} hint="Klepnutím na pobočku se nahoře ukáže její složení." />
    </div>
  )
}
