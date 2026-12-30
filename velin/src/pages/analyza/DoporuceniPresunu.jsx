import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { num, pct, plural } from '../../lib/format'
import { UTIL_HINT } from '../../lib/metrics'
import { useAnalyza, failedWhat } from './analyzaData'
import { periodStats, catLabel } from './analyzaCalc'
import { branchCategories, moveTips, seasonRows, buyAndRetire } from './fleetPlan'
import { Section, DataTable } from './analyzaUi'
import OdhadPruh, { readLocal, saveLocal } from './OdhadPruh'

// Plánování → Doporučení přesunů: jen návrhy. Motorku skutečně přesune tlačítko „Přesunout“ v jejím detailu (Flotila).
const NOTE = 'Poznamenat si v tomto prohlížeči', NOTED = 'Poznamenáno — zrušit'
const LINK = { color: '#1a8a18' }
const seasonCell = k => r => (r[k] == null ? '—' : <span style={{ background: r[k] > 0.7 ? '#dcfce7' : r[k] >= 0.4 ? '#fef9c3' : '#fee2e2', color: r[k] > 0.7 ? '#166534' : r[k] >= 0.4 ? '#854d0e' : '#991b1b', borderRadius: 6, padding: '2px 8px', fontWeight: 700 }}>{pct(r[k])}</span>)
const SEASON_COLUMNS = [
  { label: 'Pobočka', key: 'branch', str: true },
  { label: 'Kategorie', key: 'cat', str: true, cell: r => catLabel(r.cat) },
  { label: 'Léto', key: 'leto', cell: seasonCell('leto'), title: 'Červen až srpen' },
  { label: 'Jaro a podzim', key: 'jaro_podzim', cell: seasonCell('jaro_podzim'), title: 'Březen až květen, září a říjen' },
  { label: 'Zima', key: 'zima', cell: seasonCell('zima'), title: 'Listopad až únor' },
  { label: 'Doporučení', key: 'advice', str: true, cell: r => <b style={{ color: r.swings ? '#854d0e' : '#166534' }}>{r.advice}</b> },
]
const ADVICE = { Dokoupit: '#166534', Sledovat: '#854d0e', Nedokupovat: '#991b1b', 'Málo dat': '#6b7280' }
const BUY_COLUMNS = [
  { label: 'Model', key: 'model', str: true },
  { label: 'Kategorie', key: 'cat', str: true, cell: r => catLabel(r.cat) },
  { label: 'Kusů', key: 'pieces' },
  { label: 'Vytížení', key: 'ratio', cell: r => pct(r.ratio), title: UTIL_HINT },
  { label: 'Rezervací na kus', key: 'count', cell: r => num(r.count) },
  { label: 'Vráceno z ceny', key: 'back', cell: r => pct(r.back), title: 'Tržba po odečtení servisu za období ÷ pořizovací cena. „—“ = u některého servisu chybí cena.' },
  { label: 'Doporučení', key: 'advice', str: true, cell: r => <b style={{ color: ADVICE[r.advice] }}>{r.advice}</b> },
]

export default function DoporuceniPresunu({ period }) {
  const { loading, d, err, reload } = useAnalyza(['invoices', 'fleet', 'branches', 'services'])
  const [single, setSingle] = useState(() => { const l = readLocal('velin_relocations', []); return Array.isArray(l) ? l : [] })
  const [bulk, setBulk] = useState(() => { const l = readLocal('velin_bulk_relocations', []); return Array.isArray(l) ? l : [] })
  const ok = !!(d.invoices && d.fleet && d.branches)
  const calc = useMemo(() => {
    if (!ok) return null
    const s = periodStats(d, period), name = id => d.branches.find(b => b.id === id)?.name || '—'
    return { tips: moveTips(s, d.fleet, d.branches, branchCategories(s, d.fleet)), seasons: seasonRows(s, d.fleet, name), ...buyAndRetire(s, d.fleet) }
  }, [ok, d, period])

  if (loading) return <Loading />
  const fail = Object.keys(err).length > 0 && <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (!calc) return fail

  const noteSingle = id => { const next = single.includes(id) ? single.filter(k => k !== id) : [...single, id]; setSingle(next); saveLocal('velin_relocations', next) }
  const bulkKey = b => `${b.category}_${b.fromLocationId}_${b.toLocationId}`
  const noteBulk = r => {
    const next = bulk.some(b => bulkKey(b) === r.id) ? bulk.filter(b => bulkKey(b) !== r.id) : [...bulk, { category: r.cat, fromLocationId: r.fromId, toLocationId: r.toId, count: r.count, plannedAt: new Date().toISOString() }]
    setBulk(next); saveLocal('velin_bulk_relocations', next)
  }
  const bulkColumns = [
    { label: 'Kategorie', key: 'cat', str: true, cell: r => catLabel(r.cat) },
    { label: 'Odkud', key: 'from', str: true, cell: r => `${r.from} (${pct(r.fromRatio)})` },
    { label: 'Kam', key: 'to', str: true, cell: r => `${r.to} (${pct(r.toRatio)})` },
    { label: 'Kolik', key: 'count', cell: r => plural(r.count, 'motorka', 'motorky', 'motorek') },
    { label: 'Poznámka', key: 'note', value: r => (bulk.some(b => bulkKey(b) === r.id) ? 1 : 0), cell: r => <Button small onClick={() => noteBulk(r)} className="max-lg:min-h-[40px]">{bulk.some(b => bulkKey(b) === r.id) ? NOTED : NOTE}</Button> },
  ]
  const { tips, seasons, models, retire } = calc

  return (
    <div>
      {fail}
      <OdhadPruh real="vytížení, rezervace, tržba z dokladů a ceny servisů." guess="že přesunutá motorka bude na nové pobočce jezdit jako tamní motorky stejné kategorie.">
        Doporučení nic nepřesouvá. Motorku skutečně přesunete v jejím detailu tlačítkem „Přesunout“, víc motorek najednou ve <Link to="/flotila" className="underline font-bold">Flotile</Link>.
      </OdhadPruh>
      <Section title="Které motorky přesunout" hint="Motorka s vytížením pod 60 % a pobočka, kde stejná kategorie jede přes 75 %.">
        {tips.single.length === 0 ? <Empty compact>Žádný přesun teď nevychází</Empty> : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {tips.single.map(r => (
              <div key={r.id} className="rounded-card text-sm" style={{ background: '#f1faf7', padding: 14 }}>
                <div className="font-bold" style={{ color: '#1a2e22' }}>{r.moto.brand} {r.moto.model}{r.moto.spz ? ` · ${r.moto.spz}` : ''}</div>
                <div style={{ color: '#6b7280' }}>{catLabel(r.cat)}</div>
                <div className="mt-2">Z: <b>{r.from}</b> (vytížení {pct(r.fromRatio)})</div>
                <div>Do: <b style={{ color: '#166534' }}>{r.to}</b> (stejná kategorie {pct(r.toRatio)})</div>
                <div className="flex flex-wrap items-center gap-3 mt-3">
                  <Button small onClick={() => noteSingle(r.id)} className="max-lg:min-h-[40px]">{single.includes(r.id) ? NOTED : NOTE}</Button>
                  <Link to={`/flotila/${r.moto.id}`} className="text-sm font-bold underline" style={LINK}>Otevřít motorku a přesunout</Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
      <DataTable title="Přesun celých kategorií" columns={bulkColumns} rows={tips.bulk} empty="Žádný přesun kategorie teď nevychází" hint="Kategorie s vytížením pod 50 % a pobočka, kde jede přes 80 %. Navrhuje se polovina motorek.">
        {tips.bulk.length > 0 && <div className="mb-3 text-sm"><Link to="/flotila" className="font-bold underline" style={LINK}>Otevřít Flotilu a přesunout</Link></div>}
      </DataTable>
      <DataTable title="Vytížení podle ročního období" columns={SEASON_COLUMNS} rows={seasons} empty="Zatím žádné půjčení." hint={UTIL_HINT} />
      <DataTable title="Které modely dokoupit" columns={BUY_COLUMNS} rows={models} sort={{ key: 'ratio', dir: 'desc' }} empty="Žádné modely k porovnání." pageSize={10}
        hint="Dokoupit = vytížení nad 60 % a model po servisu vydělává. Sledovat = vytížení 40 až 60 %. Málo dat = ve flotile méně než 30 dní." />
      <Section title="Zvažte vyřazení" hint="Ve flotile aspoň 30 dní, vytížení pod 40 % nebo servis dražší než tržba.">
        {retire.length === 0 ? <Empty compact>Žádná motorka k vyřazení</Empty> : (
          <ul className="space-y-2">
            {retire.map(x => (
              <li key={x.m.id} className="rounded-card text-sm" style={{ background: '#fffbeb', border: '1px solid #fde68a', padding: '10px 14px' }}>
                <Link to={`/flotila/${x.m.id}`} className="font-bold underline" style={{ color: '#854d0e' }}>{x.m.brand} {x.m.model}</Link> — vytížení {pct(x.ratio)}, vráceno z ceny {pct(x.back)}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
