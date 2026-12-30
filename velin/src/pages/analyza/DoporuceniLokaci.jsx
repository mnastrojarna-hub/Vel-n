import { useMemo, useState } from 'react'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { FLEET_CALC, calcLocationEconomics } from '../../lib/fleetCalc'
import { MIN_EXPOSURE_DAYS } from '../../lib/branchFleet'
import { REVENUE_HINT } from '../../lib/metrics'
import { czk, num, pct, plural } from '../../lib/format'
import { subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { useAnalyza, failedWhat } from './analyzaData'
import { periodStats, avgMotos, catLabel, placeLabel } from './analyzaCalc'
import { branchCategories } from './fleetPlan'
import { Tiles, Section, DataTable, Bar100, Hint } from './analyzaUi'
import OdhadPruh from './OdhadPruh'

// Plánování → Doporučení lokací: jak si vedou dnešní pobočky (skutečná čísla) a kolik by asi vydělala nová (odhad
// z tabulky předpokladů lib/fleetCalc, vytížení z našich poboček se stejným umístěním, když nějaké je).
const kc = v => czk(v, { round: true })
const PLACES = { 'Centrum města': 'centrum', 'Předměstí': 'předměstí', 'Letiště': 'letiště', 'Turistická oblast': 'turistická', 'Hory': 'horská', 'Přehrada / jezero': 'rekreační voda' }
const SEASONS = {
  'Celoroční': 'Celoroční provoz — držet pokrytí všech kategorií.',
  'Převážně léto': 'Nízké vytížení v zimě — počítat se sezónními přesuny.',
  'Převážně zima': 'Nízké vytížení v létě — doplnit cestovní motorky.',
  'Léto a zima': 'Slabé jaro a podzim — pomůžou akce v přechodných měsících.',
}
const PLAN_COLUMNS = [
  { label: 'Kategorie', key: 'category', str: true, cell: b => catLabel(b.category) },
  { label: 'Kusů', key: 'count' },
  { label: 'Vytížení', key: 'utilization', cell: b => `${pct(b.utilization)} ${b.source === 'derived' ? '(naše)' : '(předpoklad)'}` },
  { label: 'Tržba na kus za rok', key: 'annualRevenue', cell: b => kc(b.annualRevenue) },
  { label: 'Zisk na kus za rok', key: 'annualProfit', cell: b => <span style={{ color: b.annualProfit > 0 ? '#166534' : '#dc2626' }}>{kc(b.annualProfit)}</span> },
]
const GRADES = [[1.2, 'Nad průměrem', '#dcfce7', '#166534'], [0.8, 'Průměr', '#fef9c3', '#854d0e'], [0, 'Pod průměrem', '#fee2e2', '#991b1b']]
const SEL = { padding: '8px 14px', borderRadius: 10, border: '1px solid #d4e8e0', background: '#fff', color: '#1a2e22', fontWeight: 600 }

export default function DoporuceniLokaci({ period }) {
  const { loading, d, err, reload } = useAnalyza(['invoices', 'fleet', 'branches'])
  const [place, setPlace] = useState('Centrum města')
  const [season, setSeason] = useState('Celoroční')
  const [shown, setShown] = useState(null)
  const ok = !!(d.invoices && d.fleet && d.branches)
  const calc = useMemo(() => {
    if (!ok) return null
    const s = periodStats(d, period), byCat = branchCategories(s, d.fleet)
    const list = d.branches.map(b => {
      const u = s.util.byBranch[b.id], motos = avgMotos(u, s.win), revenue = s.split.byBranch[b.id] || 0, motoRevenue = revenue - (s.gearByBranch[b.id] || 0) - (s.split.retiredByBranch[b.id] || 0)
      const now = d.fleet.motorcycles.filter(m => m.branch_id === b.id && !m.is_trailer && m.status !== 'retired').length
      return { ...b, revenue, motoRevenue, ratio: u?.ratio ?? null, motos, now, count: (s.byBranch[b.id] || []).length, perMoto: motos ? motoRevenue / motos : null }
    }).sort((a, b) => b.revenue - a.revenue)
    const known = list.filter(b => b.perMoto != null && b.count > 0)
    const avg = known.length ? known.reduce((a, b) => a + b.motoRevenue, 0) / known.reduce((a, b) => a + b.motos, 0) : 0
    // vytížení našich poboček podle umístění × kategorie — vážené dny, ne průměr průměrů
    const sums = {}, util = {}, from = {}
    for (const b of d.branches) for (const c of Object.values(byCat[b.id] || {})) {
      if (!b.location || c.motoDays < MIN_EXPOSURE_DAYS || !c.availableDays) continue
      const g = ((sums[b.location] ||= {})[c.cat] ||= { r: 0, a: 0 })
      g.r += c.rentedDays; g.a += c.availableDays
      ;(util[b.location] ||= {})[c.cat] = g.r / g.a
      ;(from[b.location] ||= new Set()).add(b.name)
    }
    return { s, list, avg, many: known.length > 1, util, from }
  }, [ok, d, period])

  if (loading) return <Loading />
  if (!calc) return <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (calc.list.length === 0) return <Empty>Žádné pobočky</Empty>

  const type = shown && PLACES[shown.place], fleet = type && (FLEET_CALC.defaultFleet[type] || FLEET_CALC.defaultFleet['turistická'])
  const econ = shown && calcLocationEconomics([], [], type, fleet, calc.util)
  const ours = shown && econ.dataSource === 'derived' ? [...(calc.from[type] || [])].join(', ') : null

  return (
    <div>
      <OdhadPruh real="karty dnešních poboček (tržba z dokladů, vytížení)." guess="celý výpočet nové pobočky — ceny, servis, pojištění i 15 % na reklamu jsou předpoklady, ne naše účetnictví." />
      <SubBookingsNote summary={subBookingSummary(calc.s.moto)}>Obsazují motorku (počítají se do vytížení), tržbu za ně ale nese předplatné — tržba na motorku je o ně nižší.</SubBookingsNote>
      <Section title="Jak si vedou dnešní pobočky" hint={`${REVENUE_HINT} Tržba na motorku je bez výpůjček jen výbavy; hodnocení ji porovnává s průměrem všech poboček.`}>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {calc.list.map(b => {
            const g = calc.many && b.perMoto != null && b.count > 0 && calc.avg > 0 ? GRADES.find(x => b.perMoto / calc.avg >= x[0]) : null
            return (
              <div key={b.id} className="rounded-card text-sm" style={{ background: '#f1faf7', padding: 14 }}>
                <div className="flex items-start gap-2"><div className="flex-1 font-bold" style={{ color: '#1a2e22' }}>{b.name}<div className="text-xs font-normal" style={{ color: '#6b7280' }}>{[b.city, b.type, placeLabel(b.location)].filter(Boolean).join(' · ') || '—'}</div></div>
                  {g && <span className="text-xs font-bold whitespace-nowrap" style={{ background: g[2], color: g[3], borderRadius: 8, padding: '2px 10px' }}>{g[1]}</span>}</div>
                {b.count === 0 && b.revenue === 0 ? <div className="mt-2" style={{ color: '#6b7280' }}>Teď {plural(b.now, 'motorka', 'motorky', 'motorek')}, ve zvoleném období zatím žádná rezervace.</div> : (
                  <>
                    <div className="text-xl font-extrabold mt-2" style={{ color: '#1a8a18' }}>{kc(b.revenue)}</div>
                    <div>Na motorku: <b>{kc(b.perMoto)}</b>{b.motos != null ? ` (průměrně ${num(b.motos)} motorky)` : ''}</div>
                    <div className="mt-1">Vytížení: <Bar100 ratio={b.ratio} text={pct(b.ratio)} /></div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </Section>
      <Section title="Kolik by asi vydělala nová pobočka">
        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-xs font-bold max-md:w-full" style={{ color: '#6b7280' }}>Kde bude
            <select value={place} onChange={e => setPlace(e.target.value)} className="block mt-1 text-sm max-md:w-full max-lg:min-h-[40px]" style={SEL}>{Object.keys(PLACES).map(o => <option key={o}>{o}</option>)}</select></label>
          <label className="text-xs font-bold max-md:w-full" style={{ color: '#6b7280' }}>Kdy se tam jezdí
            <select value={season} onChange={e => setSeason(e.target.value)} className="block mt-1 text-sm max-md:w-full max-lg:min-h-[40px]" style={SEL}>{Object.keys(SEASONS).map(o => <option key={o}>{o}</option>)}</select></label>
          <Button green onClick={() => setShown({ place, season })}>Spočítat odhad</Button>
        </div>
        {shown && (
          <div className="mt-5">
            <Hint>{shown.place}, {shown.season.toLowerCase()}. {ours ? `Vytížení vychází z pobočky ${ours}, ostatní jsou předpoklady.` : 'Pobočku s takovým umístěním zatím nemáme — všechno jsou předpoklady.'}</Hint>
            <Tiles className="mt-3" items={[
              { label: 'Tržba za rok', value: kc(econ.totalRevenue), sub: 'odhad' },
              { label: 'Zisk za rok', value: kc(econ.totalProfit), sub: 'odhad', color: econ.totalProfit > 0 ? undefined : '#dc2626' },
              { label: 'Nákup motorek', value: kc(econ.totalInvestment), sub: 'odhad', color: '#1a2e22' },
              { label: 'Vrátí se za', value: econ.paybackMonths ? plural(Math.round(econ.paybackMonths), 'měsíc', 'měsíce', 'měsíců') : '—', sub: 'odhad', color: '#1a2e22' },
            ]} />
            <DataTable title={`Doporučená flotila (${plural(fleet.reduce((a, f) => a + f.n, 0), 'motorka', 'motorky', 'motorek')})`} columns={PLAN_COLUMNS} rows={econ.breakdown.map(b => ({ ...b, id: b.category }))} />
            <Card style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#854d0e', padding: 14 }}><b>Na co si dát pozor:</b> {SEASONS[shown.season]}</Card>
          </div>
        )}
      </Section>
    </div>
  )
}
