import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../components/ui/Button'
import { Loading, LoadError } from '../components/ui/States'
import { supabase } from '../lib/supabase'
import { debugAction, debugError } from '../lib/debugLog'
import { staffErr } from '../lib/staffError'
import { tell } from '../lib/ask'
import { REVENUE_HINT, UTIL_HINT, fleetUtilization, revenueByMonth, revenueIn, sumAmount } from '../lib/metrics'
import { classifyEntry } from '../lib/revenueUtils'
import { dayNum } from '../lib/branchFleet'
import { czk, num, pct } from '../lib/format'
import { monthStartIso, monthEndIso } from '../lib/localDate'
import { financeLink } from '../lib/financeLinks'
import { useAnalyza, failedWhat } from './analyza/analyzaData'
import { periodStats, periodRange, BOOKINGS_HINT } from './analyza/analyzaCalc'
import { Tiles, Section, Hint } from './analyza/analyzaUi'
import RezervaceDnyTydne from './analyza/RezervaceDnyTydne'
import RevenueChart, { UtilizationChart } from './statistics/RevenueChart'
import { TopMotoRevenue } from './statistics/FleetCharts'
import { BookingsByStatus } from './statistics/BookingCharts'

const kc = v => czk(v, { round: true })
const MARKETING = '/marketing?tab=vysledky&pohled=reklama'
const within = (day, r) => !!day && (!r.from || day >= r.from) && (!r.to || day <= r.to)
const absSum = rows => rows.reduce((s, e) => s + Math.abs(Number(e.amount) || 0), 0)

/** Posledních 12 měsíců: tržby (doklady), výdaje (účetní záznamy jako Finance) a vytížení. */
function monthly(d, now = new Date()) {
  const list = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1))
  const keys = list.map(x => monthStartIso(x.getFullYear(), x.getMonth()).slice(0, 7)), revenue = d.invoices ? revenueByMonth(d.invoices, keys) : null
  const expense = d.entries ? d.entries.filter(e => classifyEntry(e) === 'expense') : null, today = dayNum(now)
  return list.map((x, i) => {
    const u = d.fleet ? fleetUtilization(d.fleet, { fromDay: dayNum(x), toDay: dayNum(monthEndIso(x.getFullYear(), x.getMonth())), today }).total : null
    return { name: x.toLocaleDateString('cs-CZ', { month: 'short', year: '2-digit' }), tržby: revenue ? revenue[i] : null, výdaje: expense ? absSum(expense.filter(e => String(e.date || '').startsWith(keys[i]))) : null,
      vytížení: u?.ratio == null ? null : Math.round(u.ratio * 1000) / 10 }
  })
}

/** Stažení souhrnu pro účetní / techniky (edge generate-report → soubor JSON). Období z výběru, jinak tento měsíc. */
async function downloadReport(period) {
  const now = new Date(), r = periodRange(period), cur = { from: monthStartIso(now.getFullYear(), now.getMonth()), to: monthEndIso(now.getFullYear(), now.getMonth()) }
  const { from, to } = r.from && r.from !== '9999-01-01' ? r : cur
  const { data, error } = await debugAction('report.generate', 'Analyza', () => supabase.functions.invoke('generate-report', { body: { type: 'monthly', period_from: from, period_to: to } }))
  if (error) throw error
  if (data?.success === false) throw new Error(staffErr(data))
  if (data?.url) { window.open(data.url, '_blank'); return }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data?.data ?? data, null, 2)], { type: 'application/json' }))
  a.download = `motogo24-report-${from}_${to}.json`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

const Line = ({ label, value, total, note }) => (
  <div className="flex items-baseline gap-3 py-1.5" style={{ borderTop: total ? '2px solid #d4e8e0' : '1px solid #f3f4f6', fontWeight: total ? 800 : 600, color: '#1a2e22' }}>
    <span className="flex-1 min-w-0 text-sm">{label}{note && <span className="block text-xs font-medium" style={{ color: '#6b7280' }}>{note}</span>}</span>
    <span className="text-sm font-extrabold whitespace-nowrap" style={total ? { color: '#1a8a18' } : undefined}>{value}</span>
  </div>
)

// Analýza → Přehled (dříve „Statistiky“): všechna čísla ze stejného zdroje jako Dashboard a Finance (lib/metrics).
export default function Statistics({ period }) {
  const { loading, d, err, reload } = useAnalyza(['invoices', 'fleet', 'branches', 'services', 'entries', 'ads'])
  const [busy, setBusy] = useState(false)
  const s = useMemo(() => (d.fleet ? periodStats(d, period) : null), [d, period])
  const months = useMemo(() => (loading ? [] : monthly(d)), [loading, d])
  if (loading) return <Loading />

  const report = async () => {
    setBusy(true)
    try { await downloadReport(period) } catch (e) { debugError('Analyza', 'report', e); await tell(`Report se nepodařilo vytvořit. ${staffErr(e)}`, { danger: true }) }
    setBusy(false)
  }
  const range = periodRange(period), known = !!d.invoices, total = known ? sumAmount(revenueIn(d.invoices, range.from, range.to)) : null
  const expenses = d.entries ? d.entries.filter(e => classifyEntry(e) === 'expense' && within(String(e.date || '').slice(0, 10), range)) : null
  const refunds = expenses ? absSum(expenses.filter(e => e.category === 'refund')) : 0
  const adRows = (d.ads || []).filter(a => within(a.day, range)), ads = adRows.reduce((x, a) => x + Number(a.cost_czk || 0), 0)
  const inPeriod = d.fleet ? d.fleet.bookings.filter(b => { const a = String(b.start_date || '').slice(0, 10), z = String(b.end_date || '').slice(0, 10) || a; return (!range.to || a <= range.to) && (!range.from || z >= range.from) }) : []
  const model = Object.fromEntries((d.fleet?.motorcycles || []).map(m => [m.id, m.model]))
  const top = s ? Object.entries(s.split.byMoto).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, v]) => ({ id, name: model[id] || 'Motorka', tržba: Math.round(v) })) : []

  return (
    <div>
      {Object.keys(err).length > 0 && <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <Link to={MARKETING} className="flex-1 min-w-[260px] text-sm font-bold" style={{ color: '#1a8a18' }}>Odkud chodí zákazníci a návštěvnost webu → Marketing → Výsledky</Link>
        <Button small onClick={report} disabled={busy}>{busy ? 'Připravuji…' : 'Stáhnout report (soubor)'}</Button>
      </div>
      <Tiles items={[
        { label: 'Tržba', value: kc(total), sub: 'podle dokladů, jako Finance' },
        { label: 'Výdaje', value: expenses ? kc(absSum(expenses)) : '—', color: '#b45309', sub: refunds > 0 ? `z toho ${kc(refunds)} vrácené platby` : 'účetní záznamy, jako Finance' },
        { label: 'Vytížení', value: pct(s?.util.total.ratio), sub: s ? `${num(s.util.total.rentedDays)} půjčených dní` : null },
        { label: 'Rezervací', value: s ? num(s.list.length) : '—', sub: s?.gear.length ? `z toho ${s.gear.length}× jen výbava` : 'probíhaly v období' },
      ]} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4">
        {s && known && (
          <Section title="Z čeho je tržba" hint={REVENUE_HINT}>
            {(d.branches || []).filter(b => s.split.byBranch[b.id]).sort((a, b) => s.split.byBranch[b.id] - s.split.byBranch[a.id])
              .map(b => <Line key={b.id} label={b.name} value={kc(s.split.byBranch[b.id])} note={s.gearByBranch[b.id] ? `z toho výpůjčky jen výbavy ${kc(s.gearByBranch[b.id])}` : null} />)}
            {Math.abs(s.noBranch) > 0.5 && <Line label="Rezervace bez pobočky" value={kc(s.noBranch)} />}
            {!d.branches && <Line label="Pobočky celkem" value={kc(s.split.total - s.split.other - s.noBranch)} />}
            <Line label="Mimo pobočky (e-shop, poukazy, předplatné)" value={kc(s.split.other)} />
            <Line label="Tržba celkem" value={kc(s.split.total)} total />
          </Section>
        )}
        {s && known && (
          <Section title="Kolik z tržby zbude po servisu a reklamě" hint={<>Jen čísla, která opravdu známe. Nájem, pojištění, mzdy a další výdaje tu nejsou — celé hospodaření je ve <Link to={financeLink('Přehled')} className="underline font-bold">Financích</Link>.</>}>
            <Line label="Tržba" value={kc(s.split.total)} />
            <Line label="Servis podle servisní knihy" value={!d.services ? '—' : s.svc.cost ? `− ${kc(s.svc.cost)}` : kc(0)} note={d.services ? `${s.svc.count} dokončených servisů${s.svc.missing ? `, u ${s.svc.missing} chybí cena` : ''}` : 'nepodařilo se načíst'} />
            {ads > 0 ? <Line label="Útrata reklamy" value={`− ${kc(ads)}`} note="Google, Seznam, Facebook — dny, které Marketing stáhl" /> : <Line label="Útrata reklamy" value="—" note="za období nejsou stažená čísla, neodečítá se" />}
            <Line total label="Zbývá" value={d.services && !s.svc.missing ? kc(s.split.total - s.svc.cost - ads) : '—'} note={s.svc.missing ? 'Doplňte ceny servisů v servisní knize, pak se číslo spočítá.' : null} />
          </Section>
        )}
      </div>
      <RevenueChart months={months} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4">
        {d.fleet && <UtilizationChart months={months} />}
        {d.fleet && <BookingsByStatus bookings={inPeriod} />}
        {known && s && <TopMotoRevenue rows={top} />}
        {s && <Section title="Jak se čísla počítají"><div className="space-y-2"><Hint>{REVENUE_HINT}</Hint><Hint>{UTIL_HINT}</Hint><Hint>{BOOKINGS_HINT}</Hint></div></Section>}
      </div>
      {d.fleet && <RezervaceDnyTydne bookings={d.fleet.bookings} motorcycles={d.fleet.motorcycles} />}
    </div>
  )
}
