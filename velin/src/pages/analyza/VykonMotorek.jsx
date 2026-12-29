import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { REVENUE_HINT, UTIL_HINT } from '../../lib/metrics'
import { czk, num, pct, kmText } from '../../lib/format'
import { rentalDays } from '../../lib/rentalDays'
import { subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { useAnalyza, failedWhat } from './analyzaData'
import { isRetired } from '../../lib/branchFleet'
import { periodStats, leftOf, avgMotos, paidByBooking, pricePerDay, catLabel, BOOKINGS_HINT, LEFT_HINT, RETIRED_HINT } from './analyzaCalc'
import { DataTable, Bar100, LeftAmount, MUTED } from './analyzaUi'
import NavratnostKapitalu from './NavratnostKapitalu'

const kc = v => czk(v, { round: true })
const Sub = ({ children }) => <div className="text-xs font-medium" style={{ color: MUTED }}>{children}</div>

const COLUMNS = [
  { label: 'Motorka', key: 'model', str: true, cell: m => <>{m.model}<Sub>{[m.brand, m.spz].filter(Boolean).join(' · ') || '—'}</Sub></> },
  { label: 'Kategorie', key: 'catName', str: true, cell: m => <>{m.catName}<Sub>{m.branchName}</Sub></>, title: 'Kategorie a dnešní pobočka' },
  { label: 'Tržba', key: 'revenue', cell: m => <b>{kc(m.revenue)}</b>, title: REVENUE_HINT },
  { label: 'Servis', key: 'service', cell: m => (m.svcMissing ? <>{kc(m.service)}<Sub>{m.svcMissing}× bez ceny</Sub></> : kc(m.service)), title: 'Dokončené servisy podle servisní knihy' },
  { label: 'Zbývá po servisu', key: 'left', cell: m => <LeftAmount value={m.left} missing={m.svcMissing} />, title: LEFT_HINT },
  { label: 'Rezervací', key: 'count', cell: m => <>{m.count}{m.avgDays ? <Sub>Ø {num(m.avgDays)} dne</Sub> : null}</>, title: BOOKINGS_HINT },
  { label: 'Dní', key: 'rentedDays', title: `Půjčené dny. ${BOOKINGS_HINT}` },
  { label: 'Vytížení', key: 'ratio', cell: m => <Bar100 ratio={m.ratio} text={pct(m.ratio)} />, title: UTIL_HINT },
  { label: 'Cena za den', key: 'perDay', cell: m => kc(m.perDay), title: 'Kolik zákazníci opravdu zaplatili za rezervace z období ÷ všechny jejich dny (bez výpůjček z předplatného)' },
  { label: 'Najeto celkem', key: 'driven', cell: m => kmText(m.driven, m.tracking_unit), title: 'Dnešní stav tachometru − stav při nákupu' },
  { label: 'Tržba na 1 km', key: 'perKm', title: 'Za celou dobu: tržba motorky ÷ najeto celkem. U motohodin v Kč/MH (neřadí se s km).',
    cell: m => (m.perUnit == null ? '—' : m.tracking_unit === 'mh' ? `${num(m.perUnit)} Kč/MH` : <>{num(m.perUnit)} Kč<Sub>{kc(m.perUnit * 100)} / 100 km</Sub></>) },
]
const BRAND_COLUMNS = [
  { label: 'Značka', key: 'brand', str: true },
  { label: 'Motorek', key: 'count' },
  { label: 'Tržba', key: 'revenue', cell: b => kc(b.revenue) },
  { label: 'Tržba na motorku', key: 'perMoto', cell: b => kc(b.perMoto), title: 'Tržba ÷ průměrný počet motorek značky ve flotile v období' },
  { label: 'Vytížení', key: 'ratio', cell: b => <Bar100 ratio={b.ratio} text={pct(b.ratio)} />, title: UTIL_HINT },
]

export default function VykonMotorek({ period }) {
  const navigate = useNavigate()
  const { loading, d, err, reload } = useAnalyza(['invoices', 'fleet', 'branches', 'services'])
  const ok = !!(d.fleet && d.invoices)
  const s = useMemo(() => (ok ? periodStats(d, period) : null), [ok, d, period])
  const all = useMemo(() => (ok ? { rev: periodStats({ ...d, services: null }, { type: 'all' }).split.byMoto, paid: paidByBooking(d.invoices) } : null), [ok, d])

  if (loading) return <Loading />
  const fail = Object.keys(err).length > 0 && <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (!s) return fail
  if (d.fleet.motorcycles.length === 0) return <Empty>Žádné motorky</Empty>

  const branchName = Object.fromEntries((d.branches || []).map(b => [b.id, b.name]))
  const rows = d.fleet.motorcycles.filter(m => !isRetired(m) && (!m.is_trailer || s.split.byMoto[m.id])).map(m => {
    const u = s.util.byMoto[m.id], svc = s.svc.byMoto[m.id], list = s.byMoto[m.id] || [], revenue = s.split.byMoto[m.id] || 0
    const driven = m.mileage > 0 ? Math.max(0, Number(m.mileage) - (Number(m.purchase_mileage) || 0)) : null
    const perUnit = driven > 0 && all.rev[m.id] ? all.rev[m.id] / driven : null
    return { ...m, u, revenue, branchName: branchName[m.branch_id] || '—', catName: catLabel(m.category), service: s.hasServices ? svc?.cost || 0 : null, svcMissing: svc?.missing || 0, left: leftOf(revenue, svc, s.hasServices),
      count: list.length, avgDays: list.length ? list.reduce((a, b) => a + rentalDays(b.start_date, b.end_date), 0) / list.length : null, rentedDays: u?.rentedDays || 0, ratio: u?.ratio ?? null, perDay: pricePerDay(list, all.paid),
      driven, perUnit, perKm: m.tracking_unit === 'mh' ? null : perUnit }
  })
  const gone = s.retired
  const footer = [
    Math.abs(s.noMoto) > 0.5 && { id: 'none', label: 'Rezervace bez motorky (smazaná motorka)', revenue: s.noMoto },
    (Math.abs(gone.revenue) > 0.5 || gone.count > 0 || gone.cost > 0) && { id: 'retired', label: 'Trvale vyřazené motorky', revenue: gone.revenue, count: gone.count, service: s.hasServices ? gone.cost : null, svcMissing: gone.missing, left: leftOf(gone.revenue, gone, s.hasServices) },
    { id: 'gear', label: 'Výpůjčky jen výbavy', revenue: s.split.gear, count: s.gear.length },
    { id: 'other', label: 'Mimo motorky (e-shop, poukazy, předplatné)', revenue: s.split.other },
    { id: 'sum', label: 'Celkem', total: true, revenue: s.split.total, service: s.hasServices ? s.svc.cost : null, svcMissing: s.svc.missing, left: leftOf(s.split.total, s.svc, s.hasServices), count: s.list.length, rentedDays: s.util.total.rentedDays, ratio: s.util.total.ratio },
  ]
  const brands = Object.values(rows.filter(m => !m.is_trailer).reduce((acc, m) => {
    const k = m.brand || 'neuvedeno', b = (acc[k] ||= { id: k, brand: k, count: 0, revenue: 0, motoDays: 0, rented: 0, avail: 0 })
    b.count++; b.revenue += m.revenue; b.motoDays += m.u?.motoDays || 0; b.rented += m.u?.rentedDays || 0; b.avail += m.u?.availableDays || 0
    return acc
  }, {})).map(b => { const n = avgMotos(b, s.win); return { ...b, perMoto: n ? b.revenue / n : null, ratio: b.avail ? b.rented / b.avail : null } })

  return (
    <div>
      {fail}
      <SubBookingsNote summary={subBookingSummary(s.moto)}>Počítají se do rezervací, půjčených dní a vytížení; do „Ceny za den“ ne. Tržbu za ně nese předplatné — je v řádku „Mimo motorky“.</SubBookingsNote>
      <DataTable title="Pořadí motorek" columns={COLUMNS} rows={rows} sort={{ key: 'revenue', dir: 'desc' }} footer={footer} onRow={m => navigate(`/flotila/${m.id}`)}
        hint="Klepnutím na sloupec se řadí, klepnutím na motorku se otevře její detail." help={<>{REVENUE_HINT} {BOOKINGS_HINT} {UTIL_HINT} {LEFT_HINT} {RETIRED_HINT}</>} />
      <NavratnostKapitalu rows={rows.filter(m => !m.is_trailer)} />
      <DataTable title="Výkon podle značek" columns={BRAND_COLUMNS} rows={brands} sort={{ key: 'perMoto', dir: 'desc' }} />
    </div>
  )
}
