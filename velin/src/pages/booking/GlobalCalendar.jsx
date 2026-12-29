import { useState, useEffect, useRef, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import { shortBranchName } from './BranchChips'
import { effBranchId } from '../../lib/bookingBranch'
import { fetchAllRows, loadMotoMoves, buildFleetTimeline, dayNum } from '../../lib/branchFleet'
import { revealBelowOnMobile } from './bookingsMobileScroll'
import { localIso } from '../../lib/localDate'
import { Loading, LoadError } from '../../components/ui/States'
import GlobalCalendarDay from './GlobalCalendarDay'

const DAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne']
const MONTHS_FULL = ['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec']
const navBtnStyle = { background: '#f1faf7', border: '1px solid #d4e8e0', borderRadius: 8, padding: '4px 12px', cursor: 'pointer', fontWeight: 800 }
const NAV_TOUCH = 'max-lg:min-h-[40px] max-lg:min-w-[44px] max-lg:shrink-0' // dotyková plocha na mobilu/tabletu

// Všechny motorky kromě trvale vyřazených. Motorka v servisu / dočasně vyřazená (stav TEĎ) se dnes a dál nepočítá
// mezi půjčitelné — ukáže se zvlášť jako „mimo provoz“; její rezervace v kalendáři zůstávají.
// branchId = '' → všechny pobočky dohromady (+ rozpad obsazenosti po pobočkách), jinak jen motorky té pobočky
export default function GlobalCalendar({ branchId = '', branches = [] }) {
  const [bookings, setBookings] = useState([])
  const [motos, setMotos] = useState([])
  const [month, setMonth] = useState(new Date())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedDay, setSelectedDay] = useState(null)
  const detailRef = useRef(null) // detail dne — na mobilu pod kalendářem
  // Skrýt testovací rezervace (is_test) z kalendáře — jen pohled admina;
  // pro zákazníky (web/app přes get_moto_booked_dates) zůstávají obsazené vždy.
  const [hideTest, setHideTest] = useState(() => localStorage.getItem('velin_calendar_hide_test') === '1')
  useEffect(() => { try { localStorage.setItem('velin_calendar_hide_test', hideTest ? '1' : '0') } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [hideTest])

  useEffect(() => { loadData() }, [month])

  // Historie (rezervace + zalogované přesuny) → kde motorky v daný den stály (lib/branchFleet.js), aby
  // obsazenost minulých měsíců nepočítala s DNEŠNÍ flotilou pobočky. Bez historie = dnešní flotila.
  const [hist, setHist] = useState(null)
  useEffect(() => { loadHist() }, [])
  async function loadHist() {
    try {
      const [anchors, moves] = await Promise.all([
        fetchAllRows(() => supabase.from('bookings').select('id, moto_id, trailer_moto_id, branch_id, start_date, end_date, status, payment_status, is_test')
          .not('is_test', 'is', true).neq('status', 'cancelled').order('id')),
        loadMotoMoves(),
      ])
      setHist({ anchors, moves })
    } catch (e) { console.warn('GlobalCalendar: historie flotily', e?.message || e); setHist(null) }
  }
  const fleetDays = useMemo(() => {
    if (!hist || !motos.length) return null
    const fromDay = dayNum(new Date(month.getFullYear(), month.getMonth(), 1)), toDay = dayNum(new Date(month.getFullYear(), month.getMonth() + 1, 0))
    const tl = buildFleetTimeline({ motorcycles: motos, bookings: hist.anchors, moves: hist.moves, fromDay, toDay, includeTrailers: true })
    const days = Array.from({ length: toDay - fromDay + 1 }, () => ({ all: [], by: {} }))
    for (const t of tl.motos) {
      for (let i = 0; i < t.loc.length; i++) {
        const cell = days[t.start + i - fromDay], b = t.loc[i]
        cell.all.push(t.moto)
        if (b) (cell.by[b] ||= []).push(t.moto)
      }
    }
    return days
  }, [hist, motos, month])

  async function loadData() {
    setLoading(true); setError(null)
    const startStr = localIso(new Date(month.getFullYear(), month.getMonth(), 1))
    const endStr = localIso(new Date(month.getFullYear(), month.getMonth() + 1, 0))
    try {
      const [bk, mt] = await Promise.all([
        // trailer_moto_id = kus přiřazený jako příslušenství „Vozík" — blokuje
        // jeho kalendář stejně jako přímá rezervace (parita s get_moto_booked_dates).
        // `*` kvůli booking_kind + velikostem výpůjčky JEN výbavy (sloupec z 20261023a — explicitní seznam by
        // před migrací shodil celý kalendář); obsazenost motorek dál jen podle moto_id / trailer_moto_id.
        fetchAllRows(() => supabase.from('bookings')
          .select('*, profiles(full_name), motorcycles!moto_id(model, spz, branch_id), trailer:motorcycles!trailer_moto_id(model, spz, branch_id)')
          .in('status', ['pending', 'active', 'reserved', 'completed'])
          .gte('end_date', startStr).lte('start_date', endStr).order('start_date').order('id')),
        fetchAllRows(() => supabase.from('motorcycles').select('id, model, spz, branch_id, status, acquired_at, created_at, is_trailer, branches(name)')
          .neq('status', 'retired').order('model').order('id')),
      ])
      setBookings(bk); setMotos(mt)
    } catch (e) { setError(e) }
    setLoading(false)
  }

  const year = month.getFullYear()
  const mon = month.getMonth()
  const daysInMonth = new Date(year, mon + 1, 0).getDate()
  const firstDayOfWeek = (new Date(year, mon, 1).getDay() + 6) % 7
  const todayStr = localIso(new Date())
  // Pobočka: motorky (a vozíky) té pobočky; rezervace té pobočky (bookings.branch_id = kde zákazník
  // převzal, u NULL pobočka motorky — lib/bookingBranch.js) nebo jejíž vozík na ní stojí
  const branchNameOf = Object.fromEntries([
    ...motos.filter(m => m.branch_id && m.branches?.name).map(m => [m.branch_id, shortBranchName(m.branches.name)]),
    ...(branches || []).map(b => [b.id, shortBranchName(b.name)]),
  ])
  // Motorky pobočky (id) v daný den měsíce: dle historie, jinak dnešní flotila; bez id = celá flotila
  const motosOn = (day, id) => {
    const cell = fleetDays?.[day - 1]
    if (!cell) return id ? motos.filter(m => m.branch_id === id) : motos
    return id ? (cell.by[id] || []) : cell.all
  }
  // Mimo provoz (servis, dočasně vyřazená) a bez rezervace v ten den — jen dnes a dál; u minulých dnů dnešní stav nic neříká
  const dayIso = (day) => `${year}-${String(mon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const offOn = (day, id, busy) => dayIso(day) < todayStr ? [] : motosOn(day, id).filter(m => m.status !== 'active' && !busy.has(m.id))
  const branchIds = [...new Set([
    ...motos.map(m => m.branch_id), ...bookings.map(b => effBranchId(b)), ...(fleetDays || []).flatMap(c => Object.keys(c.by)),
  ].filter(Boolean))].sort((a, b) => (branchNameOf[a] || '').localeCompare(branchNameOf[b] || '', 'cs'))

  const visibleBookings = (hideTest ? bookings.filter(b => !b.is_test) : bookings)
    .filter(b => !branchId || effBranchId(b) === branchId || b.trailer?.branch_id === branchId)
  // Obsazené kusy pobočky = motorky rezervací TÉ pobočky (pobočka rezervace) + jejich vozíky / vozíky pobočky
  const occupiedIds = (list, id = branchId) => new Set(list.flatMap(b => [
    !id || effBranchId(b) === id ? b.moto_id : null,
    !id || effBranchId(b) === id || b.trailer?.branch_id === id ? b.trailer_moto_id : null,
  ].filter(Boolean)))
  // „Všechny pobočky“: obsazenost každé pobočky zvlášť (tooltip dne + panel vybraného dne)
  function branchBreakdown(dayList, day) {
    return branchIds.map(id => {
      const busy = occupiedIds(dayList, id), off = offOn(day, id, busy).length
      return { id, name: branchNameOf[id] || 'Pobočka', busy: busy.size, off, total: Math.max(motosOn(day, id).length - off, busy.size) }
    })
  }

  function getDayBookings(day) {
    const dateStr = dayIso(day)
    return visibleBookings.filter(b => dateStr >= b.start_date.split('T')[0] && dateStr <= b.end_date.split('T')[0])
  }

  function getDayInfo(day) {
    const dayBookings = getDayBookings(day)
    const busy = occupiedIds(dayBookings), count = busy.size
    const off = offOn(day, branchId, busy).length
    const total = Math.max(motosOn(day, branchId).length - off, count, 1)
    const ratio = count / total
    const tail = (off ? ` · ${off} mimo provoz (servis)` : '') + (!branchId && branchIds.length > 1
      ? '\n' + branchBreakdown(dayBookings, day).map(x => `${x.name}: ${x.busy}/${x.total}${x.off ? ` · ${x.off} mimo provoz` : ''}`).join('\n') : '')
    const base = { count, total, off }
    if (count === 0 && off && motosOn(day, branchId).length <= off) return { ...base, bg: '#e5e7eb', color: '#4b5563', label: 'Žádná motorka v provozu' + tail }
    if (count === 0) return { ...base, bg: dayIso(day) === todayStr ? '#bbf7d0' : '#dcfce7', color: '#15803d', label: 'Vše volné' + tail }
    if (ratio >= 1) return { ...base, bg: '#166534', color: '#fff', label: `Plně obsazeno (${count}/${total})` + tail }
    if (ratio >= 0.5) return { ...base, bg: '#15803d', color: '#fff', label: `${count}/${total} obsazeno` + tail }
    return { ...base, bg: '#4ade80', color: '#0f1a14', label: `${count}/${total} obsazeno` + tail }
  }

  const prevMonth = () => setMonth(new Date(year, mon - 1, 1))
  const nextMonth = () => setMonth(new Date(year, mon + 1, 1))

  if (loading) return <Loading />
  if (error) return <LoadError error={error} onRetry={loadData} what="kalendář rezervací" />

  const dayDetail = selectedDay ? getDayBookings(selectedDay) : []
  const dayBusy = new Set(dayDetail.flatMap(b => [b.moto_id, b.trailer_moto_id].filter(Boolean)))
  const dayOff = selectedDay ? offOn(selectedDay, branchId, dayBusy) : []
  const offIds = new Set(dayOff.map(m => m.id))
  const statusNow = Object.fromEntries(motos.filter(m => m.status !== 'active').map(m => [m.id, m.status]))

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2">
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <button onClick={prevMonth} style={navBtnStyle} className={NAV_TOUCH}>←</button>
            <span className="max-lg:text-center max-lg:px-2" style={{ fontWeight: 800, fontSize: 15 }}>{MONTHS_FULL[mon]} {year} · {branchId ? (branchNameOf[branchId] || 'Pobočka') : 'všechny pobočky'}</span>
            <button onClick={nextMonth} style={navBtnStyle} className={NAV_TOUCH}>→</button>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer mb-3 text-sm font-extrabold uppercase tracking-wide"
            title="Skrýt testovací rezervace z kalendáře — pro zákazníky na webu/v appce zůstávají obsazené"
            style={{ color: hideTest ? '#1a8a18' : '#1a2e22', width: 'fit-content' }}>
            <input type="checkbox" checked={hideTest} onChange={e => setHideTest(e.target.checked)} className="accent-[#1a8a18]" />
            Skrýt testovací
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
            {DAYS.map(d => (
              <div key={d} style={{ textAlign: 'center', fontSize: 13, fontWeight: 800, color: '#1a2e22', padding: 4 }}>{d}</div>
            ))}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1
              const info = getDayInfo(day)
              return (
                <div key={day} title={info.label} onClick={() => { setSelectedDay(day); revealBelowOnMobile(detailRef.current) }}
                  style={{ textAlign: 'center', padding: '10px 2px', borderRadius: 8, background: info.bg, color: info.color, fontSize: 12, fontWeight: 800, cursor: 'pointer', outline: selectedDay === day ? '2px solid #0f1a14' : 'none' }}>
                  <div>{day}</div>
                  {info.count > 0 && <div style={{ fontSize: 9, marginTop: 2, opacity: 0.8 }}>{info.count}/{info.total}</div>}
                  {info.off > 0 && <div style={{ fontSize: 9, marginTop: 1, opacity: 0.75, fontWeight: 700 }}>🔧 {info.off}</div>}
                </div>
              )
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 14, fontSize: 13, fontWeight: 700 }}>
            <LegendItem bg="#dcfce7" color="#15803d" label="Vše volné" />
            <LegendItem bg="#4ade80" color="#0f1a14" label="Částečně" />
            <LegendItem bg="#15803d" color="#fff" label=">50% obsazeno" />
            <LegendItem bg="#166534" color="#fff" label="Plně obsazeno" />
            <span style={{ color: '#1a2e22' }}>🔧 mimo provoz (v servisu nebo dočasně vyřazené)</span>
          </div>
        </Card>
      </div>
      <div ref={detailRef}>
        {selectedDay ? (
          <GlobalCalendarDay title={`${selectedDay}. ${MONTHS_FULL[mon]} ${year}`} bookings={dayDetail}
            perBranch={!branchId && branchIds.length > 1 ? branchBreakdown(dayDetail, selectedDay) : []}
            free={motosOn(selectedDay, branchId).filter(m => !dayBusy.has(m.id) && !offIds.has(m.id))} off={dayOff}
            motoStatus={(id) => (dayIso(selectedDay) >= todayStr ? statusNow[id] : null)} branchId={branchId} branchNameOf={branchNameOf} />
        ) : <Card><p style={{ color: '#1a2e22', fontSize: 13 }}>Klikněte na den pro zobrazení detailu</p></Card>}
      </div>
    </div>
  )
}

function LegendItem({ bg, color, label }) {
  return <span className="flex items-center gap-1"><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: bg }} /><span style={{ color: '#1a2e22' }}>{label}</span></span>
}
