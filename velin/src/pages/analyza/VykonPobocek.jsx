import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import TimePeriodSelector, { filterByPeriod, hasMinimumData, diffDays } from './TimePeriodSelector'
import { isRealizedBooking } from '../../lib/revenueUtils'
import { subBookingCols, subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { effBranchId } from '../../lib/bookingBranch'
import { fetchAllRows, loadMotoMoves, periodWindow, buildFleetTimeline, summarizeByBranch, profitPerMotoYear, MIN_EXPOSURE_DAYS } from '../../lib/branchFleet'
import { useTableSort, sortRows, SortableHeaderRow, STACK_WRAP, TabScroll, TAB_STICKY } from '../../components/sortableTable'

const BRANCH_COLUMNS = [
  { label: 'Název', key: 'name', str: true },
  { label: 'Typ', key: 'location', str: true },
  { label: 'Obrat', key: 'revenue' },
  { label: 'Obrat/motorku', key: 'revenuePerMoto', title: `Obrat pobočky / průměrný počet motorek, které na pobočce v období reálně stály (moto-dny ÷ dny období). Motorka přesunutá na jinou pobočku se počítá jen za dny strávené na té pobočce (dny pronájmu = pobočka rezervace). Méně než ${MIN_EXPOSURE_DAYS} moto-dní = „—“.` },
  { label: 'Odhad ročního zisku/motorku', key: 'avgProfitPerBike', title: `Roční projekce zisku na motorku ze skutečných rezervací pobočky: (tržby pronájmů v období × (1 − marketing) − fixní roční náklady motorek poměrně dle dnů na pobočce) × 365 / moto-dny. Motorka přesunutá dnes nese náklady pobočky až ode dneška. NE zisk za zvolené období — proto není srovnatelný s Obratem/motorku za období. Méně než ${MIN_EXPOSURE_DAYS} moto-dní = „—“. Přesuny před 30. 9. 2026 nejsou zalogované — do té doby se bere poslední známá pobočka (rezervace).` },
  { label: 'Rezervace', key: 'reservationCount' },
  { label: 'Obsazenost %', key: 'utilizationPct', title: 'Dny pronájmu na pobočce / moto-dny pobočky v období (kolik dní tam motorky reálně stály; do dneška).' },
  { label: 'Klasifikace', key: 'classification', str: true },
]

const TYPE_COLUMNS = [
  { label: 'Typ', key: 'type', str: true },
  { label: 'Počet poboček', key: 'count' },
  { label: 'Průměrný obrat', key: 'avgRevenue' },
  { label: 'Průměrná obsazenost', key: 'avgUtilization' },
]

function classifyGrowth(cur, prev) {
  if (!prev || !cur) return 'Nedostatek dat'
  const ch = ((cur - prev) / prev) * 100
  if (ch > 10) return 'Rostoucí'
  if (ch < -5) return 'Klesající'
  if (ch >= -5 && ch <= 5) return 'Stagnující'
  return 'Nedostatek dat'
}

const classColors = {
  'Rostoucí': { bg: '#dcfce7', color: '#166534' },
  'Stagnující': { bg: '#fef9c3', color: '#854d0e' },
  'Klesající': { bg: '#fecaca', color: '#991b1b' },
  'Nedostatek dat': { bg: '#f3f4f6', color: '#6b7280' },
}

const NoData = () => (
  <div className="p-6 text-center" style={{ background: '#fffbeb', borderRadius: 14, border: '1px solid #fde68a', color: '#854d0e', fontSize: 13 }}>
    <div style={{ fontSize: 32 }}>⏳</div>
    <div className="font-bold mt-2">Zatím žádná data pro analýzu</div>
    <div className="mt-1">Jakmile přibude první rezervace, zobrazí se tu závěry (i orientačně za kratší období).</div>
  </div>
)

export default function VykonPobocek() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [raw, setRaw] = useState(null)
  const [period, setPeriod] = useState({ type: 'all' })
  const branchSort = useTableSort(BRANCH_COLUMNS)
  const typeSort = useTableSort(TYPE_COLUMNS)

  useEffect(() => { loadData() }, [])

  async function loadData() {
    setLoading(true); setError(null)
    try {
      // Rezervace stránkovaně (PostgREST vrací max. 1000 řádků) + přesuny motorek pro moto-dny poboček
      const subX = await subBookingCols()   // sloupce předplatného jen když je SQL nasazené
      const [bookings, mRes, lRes, moves] = await Promise.all([
        fetchAllRows(() => supabase.from('bookings').select('id, moto_id, trailer_moto_id, branch_id, start_date, end_date, total_price, status, created_at, payment_status, is_test' + subX).not('is_test', 'is', true).order('id')),
        supabase.from('motorcycles').select('id, branch_id, model, category, brand, status, acquired_at, created_at, is_trailer'),
        supabase.from('branches').select('id, name, city, location, type'),
        loadMotoMoves(),
      ])
      if (mRes.error) throw mRes.error
      if (lRes.error) throw lRes.error
      setRaw({ bookings, motorcycles: mRes.data || [], locations: lRes.data || [], moves })
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }

  // Flotila pobočky v čase (lib/branchFleet.js): kde motorky v období reálně stály — ne aktuální flotila.
  const fleet = useMemo(() => {
    if (!raw) return null
    const win = periodWindow(period, raw.bookings)
    const tl = buildFleetTimeline({ motorcycles: raw.motorcycles, bookings: raw.bookings, moves: raw.moves, fromDay: win.fromDay, toDay: win.toDay })
    return { win, byBranch: summarizeByBranch(tl) }
  }, [raw, period])

  if (loading) return <div className="flex items-center justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-t-2" style={{ borderColor: '#74FB71' }} /></div>
  if (error) return <div className="p-4 text-center" style={{ color: '#dc2626' }}>{error}</div>
  if (!raw || raw.locations.length === 0) return <div className="p-8 text-center" style={{ color: '#888' }}>Žádné pobočky</div>

  const { bookings, motorcycles, locations } = raw
  // Obrat = zaplacené rezervace (reserved/active/completed), ne jen completed.
  const completed = filterByPeriod(bookings.filter(isRealizedBooking), period, 'created_at')
  const has3mo = hasMinimumData(bookings)

  const motoBranchMap = {}
  for (const m of motorcycles) motoBranchMap[m.id] = m.branch_id
  const motosById = Object.fromEntries(motorcycles.map(m => [m.id, m]))
  const { win, byBranch } = fleet

  const now = new Date()
  const branchStats = locations.map(loc => {
    // JEDNO přiřazení pro vše: rezervace/obrat/dny pronájmu = pobočka rezervace (bookings.branch_id, u NULL
    // pobočka motorky); flotila = moto-dny motorek, které na pobočce v období reálně stály (lib/branchFleet.js).
    const atLoc = b => effBranchId(b, motoBranchMap) === loc.id
    const locCompleted = completed.filter(atLoc)
    const revenue = locCompleted.reduce((s, b) => s + (Number(b.total_price) || 0), 0)
    const reservationCount = locCompleted.length
    const st = byBranch[loc.id]
    const motoDays = st?.motoDays || 0
    const motorcycleCount = win.days > 0 ? motoDays / win.days : 0 // průměrná flotila v období
    const revenuePerMoto = motoDays >= MIN_EXPOSURE_DAYS && motorcycleCount > 0 ? revenue / motorcycleCount : null

    const days = locCompleted.map(b => diffDays(b.start_date, b.end_date))
    const avgDays = days.length > 0 ? days.reduce((a, b) => a + b, 0) / days.length : 0
    const rentedDays = st?.rentedDays || 0
    const utilizationPct = motoDays > 0 ? (rentedDays / motoDays) * 100 : 0

    // Odhad ročního zisku/motorku — JEN ze skutečných rezervací pobočky (ne benchmark). Fixní náklady
    // nese pobočka jen za dny, kdy u ní motorka stála → přesun dnes ji nepropadne do mínusu zpětně.
    const avgProfitPerBike = profitPerMotoYear(st, motosById)

    // Classification: compare current period to previous period (only if enough data)
    let classification = 'Nedostatek dat'
    if (has3mo && period.type === 'month') {
      const thisM = locCompleted.reduce((s, b) => s + (Number(b.total_price) || 0), 0)
      const prevCompleted = filterByPeriod(
        bookings.filter(isRealizedBooking),
        { type: 'month', year: period.month === 0 ? period.year - 1 : period.year, month: period.month === 0 ? 11 : period.month - 1 },
        'created_at'
      ).filter(atLoc)
      const prevM = prevCompleted.reduce((s, b) => s + (Number(b.total_price) || 0), 0)
      classification = classifyGrowth(thisM, prevM)
    } else if (has3mo) {
      const thisYear = now.getFullYear()
      const thisMonth = now.getMonth()
      const thisMonthRev = bookings.filter(b => isRealizedBooking(b) && atLoc(b))
        .filter(b => { const d = new Date(b.created_at); return d.getMonth() === thisMonth && d.getFullYear() === thisYear })
        .reduce((s, b) => s + (Number(b.total_price) || 0), 0)
      const lastYearRev = bookings.filter(b => isRealizedBooking(b) && atLoc(b))
        .filter(b => { const d = new Date(b.created_at); return d.getMonth() === thisMonth && d.getFullYear() === thisYear - 1 })
        .reduce((s, b) => s + (Number(b.total_price) || 0), 0)
      classification = classifyGrowth(thisMonthRev, lastYearRev)
    }

    return { ...loc, revenue, reservationCount, motorcycleCount, motoDays, rentedDays, revenuePerMoto, avgDays, utilizationPct, classification, avgProfitPerBike }
  })

  const totalRevenue = branchStats.reduce((s, b) => s + b.revenue, 0)
  const totalReservations = branchStats.reduce((s, b) => s + b.reservationCount, 0)
  const allDays = completed.map(b => diffDays(b.start_date, b.end_date))
  const avgDaysTotal = allDays.length > 0 ? allDays.reduce((a, b) => a + b, 0) / allDays.length : 0
  const totalMotoDays = branchStats.reduce((s, b) => s + b.motoDays, 0)
  const totalRented = branchStats.reduce((s, b) => s + b.rentedDays, 0)
  const avgUtilization = totalMotoDays > 0 ? (totalRented / totalMotoDays) * 100 : 0

  const typeMap = {}
  for (const b of branchStats) {
    const t = b.location || 'Neznámý'
    if (!typeMap[t]) typeMap[t] = { type: t, count: 0, totalRevenue: 0, totalUtilization: 0 }
    typeMap[t].count++
    typeMap[t].totalRevenue += b.revenue
    typeMap[t].totalUtilization += b.utilizationPct
  }
  const byType = Object.values(typeMap).map(t => ({ ...t, avgRevenue: t.count > 0 ? t.totalRevenue / t.count : 0, avgUtilization: t.count > 0 ? t.totalUtilization / t.count : 0 }))
  const chartData = [...branchStats].sort((a, b) => b.revenue - a.revenue).map(b => ({ name: b.name, revenue: b.revenue }))

  const kpis = [
    { label: 'Celkový obrat', value: `${Math.round(totalRevenue).toLocaleString('cs-CZ')} Kč` },
    { label: 'Počet rezervací', value: totalReservations },
    { label: 'Prům. délka pronájmu', value: `${avgDaysTotal.toFixed(1)} dní` },
    { label: 'Prům. obsazenost', value: `${avgUtilization.toFixed(1)} %` },
  ]

  return (
    <div>
      <TimePeriodSelector value={period} onChange={setPeriod} />
      <SubBookingsNote summary={subBookingSummary(completed)}>Obsazují motorku (počítají se do pronajatých dní a obsazenosti), ale obrat za ně nese předplatné (stránka Předplatné) — obrat na motorku / slot je o ně nižší, než odpovídá vytížení.</SubBookingsNote>
      {completed.length === 0 && <div className="p-4 text-center mb-4" style={{ background: '#f3f4f6', borderRadius: 14, color: '#6b7280' }}>Žádné dokončené rezervace pro vybrané období</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {kpis.map(k => (
          <div key={k.label} style={{ background: '#fff', borderRadius: 14, padding: '20px 16px', boxShadow: '0 1px 4px rgba(0,0,0,.06)' }}>
            <div className="text-xl font-extrabold" style={{ color: '#166534' }}>{k.value}</div>
            <div className="text-xs mt-1" style={{ color: '#888' }}>{k.label}</div>
          </div>
        ))}
      </div>

      {/* Telefon: řádky jako karty (mg-stack), obal bez bílé karty a paddingu */}
      <div className={STACK_WRAP} style={{ background: '#fff', borderRadius: 14, marginBottom: 24, overflowX: 'auto', boxShadow: '0 1px 4px rgba(0,0,0,.06)' }}>
        <TabScroll>
          <table className="w-full text-sm mg-stack" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <SortableHeaderRow columns={has3mo ? BRANCH_COLUMNS : BRANCH_COLUMNS.filter(c => c.key !== 'classification')} sort={branchSort.sort} toggle={branchSort.toggle} stickyFirst />
            </thead>
            <tbody>
              {sortRows(branchStats, BRANCH_COLUMNS, branchSort.sort).map(b => (
                <tr key={b.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td className={`py-2 px-3 font-semibold mg-stack-full ${TAB_STICKY}`}>{b.name}</td>
                  <td className="py-2 px-3">
                    <span style={{ background: '#f3f4f6', color: '#6b7280', borderRadius: 8, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>{b.location || '—'}</span>
                  </td>
                  <td className="py-2 px-3">{Math.round(b.revenue).toLocaleString('cs-CZ')} Kč</td>
                  <td className="py-2 px-3">{b.revenuePerMoto != null ? `${Math.round(b.revenuePerMoto).toLocaleString('cs-CZ')} Kč` : '—'}</td>
                  <td className="py-2 px-3">{b.avgProfitPerBike != null ? `${Math.round(b.avgProfitPerBike).toLocaleString('cs-CZ')} Kč` : '—'}</td>
                  <td className="py-2 px-3">{b.reservationCount}</td>
                  <td className="py-2 px-3">{b.utilizationPct.toFixed(1)} %</td>
                  {has3mo && (
                    <td className="py-2 px-3">
                      <span style={{ background: classColors[b.classification]?.bg, color: classColors[b.classification]?.color, borderRadius: 8, padding: '2px 10px', fontSize: 11, fontWeight: 700 }}>{b.classification}</span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </TabScroll>
      </div>

      {!has3mo && <NoData />}

      <div style={{ background: '#fff', borderRadius: 14, padding: 16, marginBottom: 24, boxShadow: '0 1px 4px rgba(0,0,0,.06)' }}>
        <div className="font-bold mb-3" style={{ color: '#1a2e22' }}>Obrat poboček</div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData}>
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}tis`} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => [`${Number(v).toLocaleString('cs-CZ')} Kč`, 'Obrat']} />
            <Bar dataKey="revenue" fill="#74FB71" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className={STACK_WRAP} style={{ background: '#fff', borderRadius: 14, boxShadow: '0 1px 4px rgba(0,0,0,.06)' }}>
        <div className="font-bold mb-3" style={{ color: '#1a2e22' }}>Srovnání podle typu pobočky</div>
        <table className="w-full text-sm mg-stack" style={{ borderCollapse: 'collapse' }}>
          <thead>
            <SortableHeaderRow columns={TYPE_COLUMNS} sort={typeSort.sort} toggle={typeSort.toggle} />
          </thead>
          <tbody>
            {sortRows(byType, TYPE_COLUMNS, typeSort.sort).map(t => (
              <tr key={t.type} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td className="py-2 px-3 font-semibold mg-stack-full">{t.type}</td>
                <td className="py-2 px-3">{t.count}</td>
                <td className="py-2 px-3">{Math.round(t.avgRevenue).toLocaleString('cs-CZ')} Kč</td>
                <td className="py-2 px-3">{t.avgUtilization.toFixed(1)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
