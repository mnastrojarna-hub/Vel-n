import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { FLEET_CALC, calcLocationEconomics } from '../../lib/fleetCalc'
import TimePeriodSelector, { filterByPeriod } from './TimePeriodSelector'
import { isRealizedBooking } from '../../lib/revenueUtils'
import { subBookingCols, subBookingSummary, SubBookingsNote } from '../../lib/subBookings'
import { effBranchId } from '../../lib/bookingBranch'
import { fetchAllRows, loadMotoMoves, periodWindow, buildFleetTimeline, summarizeByBranch, profitPerMotoYear, MIN_EXPOSURE_DAYS } from '../../lib/branchFleet'
import { useTableSort, sortRows, SortableHeaderRow } from '../../components/sortableTable'

const FLEET_COLUMNS = [
  { label: 'Kategorie', key: 'category', str: true },
  { label: 'Ks', key: 'count' },
  { label: 'Rev/ks/rok', key: 'annualRevenue' },
  { label: 'Zisk/ks/rok', key: 'annualProfit' },
]

function DataSourceBadge({ source, derivedFrom }) {
  if (source === 'real') return <span style={{ background: 'rgba(116,251,113,0.15)', color: '#166534', fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99 }}>📊 Real data</span>
  if (source === 'derived') return <span style={{ background: 'rgba(59,130,246,0.12)', color: '#1e40af', fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99 }}>📊 Odvozeno z: {derivedFrom || 'existující pobočky'}</span>
  return <span style={{ background: 'rgba(0,0,0,0.06)', color: '#6b7280', fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99 }}>📐 Odhad</span>
}

function resolveLocationType(env) {
  const map = { 'Centrum města': 'centrum', 'Předměstí': 'předměstí', 'Letiště': 'letiště', 'Hory': 'horská', 'Přehrada/jezero': 'rekreační voda', 'Turistická oblast': 'turistická' }
  return map[env] || 'turistická'
}

function resolveRisk(season) {
  if (season === 'Převážně léto') return 'Nízká zimní obsazenost — zvažte sezónní přesuny'
  if (season === 'Převážně zima') return 'Nízká letní obsazenost — zvažte doplnění touring kategorií'
  if (season === 'Léto + zima') return 'Slabé jaro/podzim — zvažte promo akce v přechodných měsících'
  return 'Celoroční provoz — udržujte rovnoměrné pokrytí kategorií'
}

export default function DoporuceniLokaci() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [raw, setRaw] = useState(null)
  const [period, setPeriod] = useState({ type: 'all' })
  const [calcEnv, setCalcEnv] = useState('Centrum města')
  const [calcSeason, setCalcSeason] = useState('Celoroční')
  const [calcResult, setCalcResult] = useState(null)
  const fleetSort = useTableSort(FLEET_COLUMNS)

  useEffect(() => { loadData() }, [])

  async function loadData() {
    setLoading(true); setError(null)
    try {
      const subX = await subBookingCols()   // sloupce předplatného jen když je SQL nasazené
      const [lRes, bookings, mRes, moves] = await Promise.all([
        supabase.from('branches').select('id, name, city, location, type'),
        fetchAllRows(() => supabase.from('bookings').select('id, moto_id, trailer_moto_id, branch_id, start_date, end_date, total_price, status, created_at, payment_status, is_test' + subX).not('is_test', 'is', true).order('id')),
        supabase.from('motorcycles').select('id, branch_id, category, model, purchase_price, status, acquired_at, created_at, is_trailer'),
        loadMotoMoves(),
      ])
      if (lRes.error) throw lRes.error; if (mRes.error) throw mRes.error
      setRaw({ locations: lRes.data || [], bookings, motorcycles: mRes.data || [], moves })
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }

  // Flotila pobočky v čase (moto-dny, lib/branchFleet.js) — ne aktuální flotila
  const fleet = useMemo(() => {
    if (!raw) return null
    const win = periodWindow(period, raw.bookings)
    const tl = buildFleetTimeline({ motorcycles: raw.motorcycles, bookings: raw.bookings, moves: raw.moves, fromDay: win.fromDay, toDay: win.toDay })
    return { win, byBranch: summarizeByBranch(tl, m => (m.category || '').toLowerCase()) }
  }, [raw, period])

  if (loading) return <div className="flex items-center justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-t-2" style={{ borderColor: '#74FB71' }} /></div>
  if (error) return <div className="p-4 text-center" style={{ color: '#dc2626' }}>{error}</div>
  if (!raw || raw.locations.length === 0) return <div className="p-8 text-center" style={{ color: '#888' }}>Žádné pobočky</div>

  const { locations, bookings, motorcycles } = raw
  const completed = filterByPeriod(bookings.filter(isRealizedBooking), period, 'created_at')
  // JEDNO přiřazení: rezervace/obrat = pobočka rezervace (bookings.branch_id, u NULL pobočka motorky);
  // flotila, obsazenost a fixní náklady = moto-dny motorek, které na pobočce v období reálně stály.
  const motoBranchMap = Object.fromEntries(motorcycles.map(m => [m.id, m.branch_id]))
  const motosById = Object.fromEntries(motorcycles.map(m => [m.id, m]))
  const completedAt = locId => completed.filter(b => effBranchId(b, motoBranchMap) === locId)
  const { win, byBranch } = fleet

  // Build real utilization map by branchType × category (dny pronájmu / moto-dny kategorie na pobočce)
  const realUtilByType = {}
  const typeSourceNames = {} // track which branch name provides real data per type
  for (const loc of locations) {
    const bt = loc.location || 'turistická'
    const locCompleted = completedAt(loc.id)
    if (locCompleted.length === 0) continue
    if (!realUtilByType[bt]) { realUtilByType[bt] = {}; typeSourceNames[bt] = loc.name }
    for (const cat of Object.keys(FLEET_CALC.categoryParams)) {
      const c = byBranch[loc.id]?.cats[cat]
      if (!c || c.motoDays < MIN_EXPOSURE_DAYS) continue
      const realUtil = c.rentedDays / c.motoDays
      const existing = realUtilByType[bt][cat]
      realUtilByType[bt][cat] = existing !== undefined ? (existing + realUtil) / 2 : realUtil
    }
  }

  // Reálná ekonomika pobočky z moto-dnů (stejně jako Výkon poboček). Zisk = roční projekce na motorku × průměrná flotila.
  function branchEconomics(locId) {
    const st = byBranch[locId], locCompleted = completedAt(locId)
    if (!st || st.motoDays === 0 || locCompleted.length === 0 || win.days === 0) return { hasRealData: false }
    const avgFleet = st.motoDays / win.days
    const totalRevenue = locCompleted.reduce((s, b) => s + (Number(b.total_price) || 0), 0)
    const perYear = profitPerMotoYear(st, motosById)
    const totalProfit = perYear != null ? perYear * avgFleet : null
    let totalInvestment = 0
    for (const [id, d] of Object.entries(st.perMoto)) {
      const m = motosById[id] || {}, cat = (m.category || 'naked').toLowerCase()
      const pp = Number(m.purchase_price) > 0 ? Number(m.purchase_price) : (FLEET_CALC.categoryParams[cat] ?? FLEET_CALC.categoryParams.naked).avgPurchasePrice
      totalInvestment += pp * FLEET_CALC.purchasePriceMarkup * d / win.days
    }
    return {
      dataSource: 'real', hasRealData: true, lowExposure: st.motoDays < MIN_EXPOSURE_DAYS, avgFleet,
      totalRevenue, totalProfit, totalInvestment, revenuePerSlot: totalRevenue / avgFleet,
      paybackMonths: totalProfit > 0 ? (totalInvestment / totalProfit) * 12 : null,
      avgUtilization: st.rentedDays / st.motoDays, breakdown: [],
    }
  }

  // Per-branch economics z moto-dnů (branchEconomics); calcLocationEconomics jen pro Kalkulátor.
  // Pobočka BEZ realizovaných rezervací (nikdy neotevřená / nová) se v přehledu
  // NEodhaduje z benchmarků — odhad by se tvářil jako obrat a hodnocení
  // (viz Velké Němčice: 233 600 Kč, 40 %, „Výkonná" bez jediného pronájmu).
  // Benchmark zůstává jen v Kalkulátoru nové pobočky níže.
  const NO_DATA = { totalRevenue: 0, totalProfit: 0, totalInvestment: 0, revenuePerSlot: 0, paybackMonths: null, avgUtilization: 0, breakdown: [] }
  const locStats = locations.map(loc => {
    const econ = branchEconomics(loc.id)
    // Karta „N motorek“: s daty průměrná flotila v období, bez dat aktuální počet motorek (bez vozíků)
    const curCount = motorcycles.filter(m => m.branch_id === loc.id && !m.is_trailer).length
    return { ...loc, ...(econ.hasRealData ? econ : { ...econ, ...NO_DATA }), motoCount: econ.hasRealData ? econ.avgFleet : curCount }
  }).sort((a, b) => b.totalRevenue - a.totalRevenue)

  const rated = locStats.filter(l => l.hasRealData)
  const noDataCount = locStats.length - rated.length
  const totalRevenue = rated.reduce((s, l) => s + l.totalRevenue, 0)
  const avgUtil = rated.length > 0 ? rated.reduce((s, l) => s + l.avgUtilization, 0) / rated.length * 100 : 0
  const totalMotos = rated.reduce((s, l) => s + l.motoCount, 0)
  const avgRevPerSlot = totalMotos > 0 ? totalRevenue / totalMotos : 0

  for (const l of rated) {
    if (avgRevPerSlot === 0 || l.lowExposure) { l.stars = 3; continue } // < MIN moto-dní = bez hodnocení
    const r = l.revenuePerSlot / avgRevPerSlot
    l.stars = r >= 1.5 ? 5 : r >= 1.2 ? 4 : r >= 0.8 ? 3 : r >= 0.5 ? 2 : 1
  }

  function handleCalc() {
    const locType = resolveLocationType(calcEnv)
    const fleet = FLEET_CALC.defaultFleet[locType] || FLEET_CALC.defaultFleet['turistická']
    const risk = resolveRisk(calcSeason)
    const econ = calcLocationEconomics([], [], locType, fleet, realUtilByType)
    const derivedFrom = typeSourceNames[locType] || null
    setCalcResult({ locType, fleet, risk, econ, derivedFrom })
  }

  const cardStyle = { background: '#fff', borderRadius: 14, padding: 16, boxShadow: '0 1px 4px rgba(0,0,0,.06)' }
  const selStyle = { padding: '8px 14px', borderRadius: 10, border: '2px solid #e5e7eb', background: '#fff', color: '#1a2e22', cursor: 'pointer', fontSize: 13, fontWeight: 600, minWidth: 180 }

  return (
    <div>
      <TimePeriodSelector value={period} onChange={setPeriod} />
      <SubBookingsNote summary={subBookingSummary(completed)}>Obsazují motorku (počítají se do pronajatých dní a obsazenosti), ale obrat za ně nese předplatné (stránka Předplatné) — obrat na motorku / slot je o ně nižší, než odpovídá vytížení.</SubBookingsNote>

      {/* Branch cards */}
      <div style={{ marginBottom: 32, paddingBottom: 24, borderBottom: '2px solid #e5e7eb' }}>
        <div className="text-lg font-extrabold mb-2" style={{ color: '#1a2e22' }}>Přehled poboček</div>
        <div className="text-sm mb-5" style={{ color: '#888' }}>{locStats.length} poboček{noDataCount > 0 ? ` (${noDataCount} bez dat)` : ''}, prům. obsazenost {avgUtil.toFixed(1)}%, celkový obrat {Math.round(totalRevenue).toLocaleString('cs-CZ')} Kč</div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {locStats.map(l => {
            const status = l.stars >= 4 ? { icon: '🟢', text: 'Výkonná' } : l.stars >= 3 ? { icon: '🟡', text: 'Průměrná' } : { icon: '🔴', text: 'Podvýkonná' }
            return (
              <div key={l.id} style={cardStyle}>
                <div className="flex items-start justify-between mb-2">
                  <div><div className="font-bold text-sm" style={{ color: '#1a2e22' }}>{l.name}</div><div className="text-xs" style={{ color: '#888' }}>{l.city}</div></div>
                  <span style={{ background: '#f3f4f6', color: '#6b7280', borderRadius: 8, padding: '2px 8px', fontSize: 10, fontWeight: 700 }}>{l.type || '⚠️ Nenastaveno'}</span>
                </div>
                {l.motoCount === 0 ? <div className="text-sm" style={{ color: '#888' }}>Žádná data</div> : !l.hasRealData ? (
                  <div className="text-sm" style={{ color: '#888' }}>Žádná data — {l.motoCount} motorek, zatím bez realizovaných rezervací</div>
                ) : (
                  <>
                    <div className="text-xl font-extrabold mb-1" style={{ color: '#166534' }}>{Math.round(l.totalRevenue).toLocaleString('cs-CZ')} Kč</div>
                    <div className="text-xs mb-1" style={{ color: '#854d0e' }}>Zisk / motorku: {l.totalProfit != null && l.motoCount > 0 ? `${Math.round(l.totalProfit / l.motoCount).toLocaleString('cs-CZ')} Kč/rok` : '—'}</div>
                    <div className="flex items-center gap-2 mb-2">
                      <div style={{ flex: 1, height: 8, borderRadius: 4, background: '#e5e7eb' }}><div style={{ width: `${Math.min(l.avgUtilization * 100, 100)}%`, height: '100%', borderRadius: 4, background: '#74FB71' }} /></div>
                      <span className="text-xs font-bold" style={{ minWidth: 40 }}>{(l.avgUtilization * 100).toFixed(1)}%</span>
                    </div>
                    <div className="flex items-center justify-between text-xs" style={{ color: '#888' }}>
                      <span title="Průměrný počet motorek, které na pobočce v období reálně stály (moto-dny ÷ dny období)">{Number(l.motoCount.toFixed(1)).toLocaleString('cs-CZ')} motorek</span>
                      <DataSourceBadge source={l.dataSource} />
                      <span>{status.icon} {status.text}</span>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Calculator */}
      <div>
        <div className="text-lg font-extrabold mb-4" style={{ color: '#1a2e22' }}>Kalkulátor nové pobočky</div>
        <div style={cardStyle}>
          <div className="flex flex-wrap gap-4 mb-4">
            <div>
              <div className="text-xs font-bold mb-1" style={{ color: '#888' }}>Typ prostředí</div>
              <select value={calcEnv} onChange={e => setCalcEnv(e.target.value)} style={selStyle}>
                {['Centrum města', 'Předměstí', 'Letiště', 'Turistická oblast', 'Hory', 'Přehrada/jezero'].map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <div className="text-xs font-bold mb-1" style={{ color: '#888' }}>Sezónnost</div>
              <select value={calcSeason} onChange={e => setCalcSeason(e.target.value)} style={selStyle}>
                {['Celoroční', 'Převážně léto', 'Převážně zima', 'Léto + zima'].map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          </div>
          <button onClick={handleCalc} className="text-sm font-extrabold cursor-pointer" style={{ padding: '10px 24px', borderRadius: 10, border: 'none', background: '#74FB71', color: '#1a2e22' }}>Spočítat ekonomiku</button>

          {calcResult && (
            <div className="mt-5" style={{ borderTop: '2px solid #e5e7eb', paddingTop: 16 }}>
              <div className="mb-3 flex items-center gap-3">
                <span className="text-sm font-extrabold" style={{ background: '#74FB71', color: '#1a2e22', borderRadius: 10, padding: '6px 18px' }}>{calcResult.locType}</span>
                <DataSourceBadge source={calcResult.econ.dataSource} derivedFrom={calcResult.derivedFrom} />
              </div>
              {calcResult.econ.dataSource !== 'real' && (
                <p style={{ fontSize: 11, color: '#9ca3af', marginBottom: 12 }}>Odhad z benchmarků odvětví — zpřesní se automaticky po nasbírání dat</p>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                {[
                  { label: 'Roční revenue', value: `${Math.round(calcResult.econ.totalRevenue).toLocaleString('cs-CZ')} Kč`, color: '#166534' },
                  { label: 'Roční zisk', value: `${Math.round(calcResult.econ.totalProfit).toLocaleString('cs-CZ')} Kč`, color: calcResult.econ.totalProfit > 0 ? '#166534' : '#dc2626' },
                  { label: 'Investice', value: `${Math.round(calcResult.econ.totalInvestment).toLocaleString('cs-CZ')} Kč`, color: '#1a2e22' },
                  { label: 'Návratnost', value: calcResult.econ.paybackMonths ? `~${Math.round(calcResult.econ.paybackMonths)} měsíců` : '—', color: '#1a2e22' },
                ].map(k => (
                  <div key={k.label} style={{ background: '#f1faf7', borderRadius: 10, padding: 12 }}>
                    <div className="text-xs font-bold" style={{ color: '#888' }}>{k.label}</div>
                    <div className="text-lg font-extrabold" style={{ color: k.color }}>{k.value}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-bold mb-2" style={{ color: '#888' }}>Doporučená flotila ({calcResult.fleet.reduce((s, f) => s + f.n, 0)} motorek)</div>
                  {/* Telefon: kategorie jako karty (mg-stack) — 4 sloupce se do úzké karty nevešly */}
                  <div className="md:overflow-x-auto">
                  <table className="w-full text-sm mg-stack" style={{ borderCollapse: 'collapse' }}>
                    <thead><SortableHeaderRow columns={FLEET_COLUMNS} sort={fleetSort.sort} toggle={fleetSort.toggle} /></thead>
                    <tbody>
                      {sortRows(calcResult.econ.breakdown, FLEET_COLUMNS, fleetSort.sort).map((b, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td className="py-1 px-2 font-semibold mg-stack-full">{b.category}</td>
                          <td className="py-1 px-2 font-bold" style={{ color: '#166534' }}>{b.count}×</td>
                          <td className="py-1 px-2">{Math.round(b.annualRevenue).toLocaleString('cs-CZ')} Kč</td>
                          <td className="py-1 px-2" style={{ color: b.annualProfit > 0 ? '#166534' : '#dc2626' }}>{Math.round(b.annualProfit).toLocaleString('cs-CZ')} Kč</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold mb-2" style={{ color: '#888' }}>Klíčové riziko</div>
                  <div style={{ background: '#fffbeb', borderRadius: 10, padding: '8px 12px', border: '1px solid #fde68a', fontSize: 12, color: '#854d0e', fontWeight: 600 }}>⚠️ {calcResult.risk}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
