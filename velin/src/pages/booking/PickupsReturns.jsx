import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import StatusBadge, { getDisplayStatus } from '../../components/ui/StatusBadge'
import Card from '../../components/ui/Card'
import DocsStatusPills, { loadDocScans } from '../../components/DocsStatusPills'
import DocsPillsTouch from './DocsPillsTouch'
import CheckInModal from './CheckInModal'
import SwapModal from './SwapModal'
import { shortBranchName } from './BranchChips'
import { effBranchId, effBranch, BOOKING_BRANCH_EMBED } from '../../lib/bookingBranch'
import { useIsMobile } from '../../hooks/useIsMobile'
import { revealBelowOnMobile } from './bookingsMobileScroll'
import { isGearBooking, bookingNeedsLicense, gearSizeSummary } from '../../lib/bookingKind'
import { isDeliverySide } from './protocolPrefill'   // 🚚 i u webového přistavení (metoda 'store' + adresa) — P11b 6.6

// Odjezdy (vyzvednutí) a návraty (vrácení) — události seřazené podle data a času,
// kdy se zákazník má dostavit na pobočku. Plus kalendář (heatmapa) zvýrazňující
// světlostí barvy pracovně náročné dny + odkazy na konkrétní rezervace.

function localIso(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
const dateOnly = (s) => (s ? String(s).split('T')[0] : '')
const fmtTime = (t) => (t ? String(t).slice(0, 5) : null)
// Default čas, když u rezervace chybí: vyzvednutí 9:00, vrácení 20:00.
const DEFAULT_TIME = { pickup: '09:00', return: '20:00' }
function eventDateTime(dateStr, time) {
  const d = dateOnly(dateStr)
  if (!d) return null
  const t = fmtTime(time) || '00:00'
  const dt = new Date(`${d}T${t}:00`)
  return isNaN(dt.getTime()) ? new Date(`${d}T00:00:00`) : dt
}
// Řazení událostí: dle data+času, při shodě je vyzvednutí (pickup) vždy před vrácením.
const typeRank = (e) => (e.type === 'pickup' ? 0 : 1)
function cmpEvents(a, b) {
  const diff = (a.when?.getTime() || 0) - (b.when?.getTime() || 0)
  return diff !== 0 ? diff : typeRank(a) - typeRank(b)
}
const fmtDay = (s) => {
  const d = dateOnly(s)
  if (!d) return '—'
  return new Date(`${d}T00:00:00`).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' })
}
const fmtDayShort = (s) => {
  const d = dateOnly(s)
  if (!d) return '—'
  return new Date(`${d}T00:00:00`).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })
}
const bookingNo = (id) => (id ? '#' + String(id).slice(-8).toUpperCase() : '—')

// Detekce „výměny motorky bez přerušení": stejný zákazník má dvě NAVAZUJÍCÍ
// rezervace na RŮZNÉ motorky, obě na OBSLUŽNÉ pobočce, kde B začíná den po konci A
// (B.start = A.end + 1). Vrací mapu next.id → předchozí rezervace (A).
function detectSwapPairs(bookings) {
  const byUser = {}
  for (const b of bookings) {
    if (!b.user_id) continue
    ;(byUser[b.user_id] || (byUser[b.user_id] = [])).push(b)
  }
  const pairs = {}
  for (const list of Object.values(byUser)) {
    for (const a of list) {
      const aEnd = dateOnly(a.end_date)
      if (!aEnd) continue
      const nextDay = new Date(aEnd + 'T00:00:00'); nextDay.setDate(nextDay.getDate() + 1)
      const nextIso = localIso(nextDay)
      for (const b of list) {
        if (a.id === b.id || a.moto_id === b.moto_id) continue
        // výpůjčka jen výbavy (bez motorky) není výměna motorky — ani jako předchozí, ani jako navazující
        if (isGearBooking(a) || isGearBooking(b)) continue
        if (dateOnly(b.start_date) !== nextIso) continue
        if (effBranch(a)?.type !== 'obslužná') continue
        if (effBranch(b)?.type !== 'obslužná') continue
        pairs[b.id] = a
      }
    }
  }
  return pairs
}

const DAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne']
const MONTHS_FULL = ['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec']
const navBtnStyle = { background: '#f1faf7', border: '1px solid #d4e8e0', borderRadius: 8, padding: '4px 12px', cursor: 'pointer', fontWeight: 800 }
const NAV_TOUCH = 'max-lg:min-h-[40px] max-lg:min-w-[44px]'
// Tablet (768–1023 px): dvouřádkové karty (dense) ve 2 sloupcích — jednořádkový řádek tam ořezával
// motorku, SPZ i zákazníka. Mezera 1 px s podkladem = dělicí čáry mřížky. Desktop beze změny.
const DENSE_GRID = ' md:max-lg:grid md:max-lg:grid-cols-2 md:max-lg:gap-px md:max-lg:bg-[#eef5f1]'

// odjezd = vyzvednutí (zákazník odjíždí na motorce), návrat = vrácení.
// Ikona = šipka: odjezd ➡️ (ven), návrat ⬅️ (zpět na pobočku).
const TYPE = {
  pickup: { label: 'Odjezd', emoji: '➡️', color: '#1a8a18' },
  return: { label: 'Návrat', emoji: '⬅️', color: '#b45309' },
}

// Heatmapa pracovní náročnosti dne dle počtu událostí (odjezdy + návraty).
// Bílá = žádný odjezd ani návrat; čím víc, tím tmavší/sytější zelená.
function heatColor(count, max) {
  if (!count) return { bg: '#ffffff', color: '#9ca3af', border: '#e5e7eb' }
  // poměr vůči nejrušnějšímu dni měsíce (min. škála 4, ať jsou rozdíly vidět)
  const ratio = Math.min(1, count / Math.max(4, max))
  // interpolace světle → tmavě zelená
  const stops = [
    [0.0001, '#e7f9ee', '#15803d'],
    [0.25, '#bbf7d0', '#15803d'],
    [0.5, '#74e88a', '#0f1a14'],
    [0.7, '#34c759', '#0f1a14'],
    [0.85, '#1a9e3a', '#ffffff'],
    [1.01, '#13803d', '#ffffff'],
  ]
  for (const [thr, bg, color] of stops) if (ratio <= thr) return { bg, color, border: bg }
  return { bg: '#13803d', color: '#fff', border: '#13803d' }
}

// Odjezd je vyřízený, když je rezervace vyzvednutá (picked_up_at), je už ve stavu
// active/completed, má vyplněný samoobslužný protokol, NEBO existuje předávací
// protokol v dokladech (`protocolIds`). Návrat je vyřízený při returned_at nebo
// stavu completed. Vyřízené události se neukazují v „nadcházejících".
function pickupDone(b, protocolIds) {
  if (!!b.picked_up_at || b.status === 'active' || b.status === 'completed') return true
  // Samoobslužná pobočka (2026-09-28): zákazník podepisuje protokol PŘED zadáním kódu
  // motorky — samotný podpis převzetí neznamená („Vydáno" = kód + protokol).
  if (effBranch(b)?.type === 'samoobslužná') return false
  return !!b.handover_protocol_filled_at || protocolIds?.has(b.id)
}
function returnDone(b) {
  return !!b.returned_at || b.status === 'completed'
}

function buildEvents(bookings, protocolIds, swapPairs) {
  const out = []
  // Rezervace, které jsou PŘEDCHŮDCEM výměny (pokračují switchem) — jejich NÁVRAT
  // se nezobrazuje; místo něj je „🔄 Výměna" na odjezdu navazující rezervace
  // (v datu/čase startu nové rezervace). Vrácení staré řeší přímo SwapModal.
  const predIds = swapPairs ? new Set(Object.values(swapPairs).map(a => a.id)) : new Set()
  for (const b of bookings) {
    // Pobočka rezervace (bookings.branch_id; aktivní = kde převzal), u NULL pobočka motorky
    const branch = effBranch(b)?.name || null
    const base = {
      booking: b,
      customer: b.profiles?.full_name || 'Zákazník',
      moto: isGearBooking(b) ? `Jen výbava${gearSizeSummary(b) ? ` · ${gearSizeSummary(b)}` : ''}` : (b.motorcycles?.model || '—'),
      spz: isGearBooking(b) ? null : (b.motorcycles?.spz || null),
      branch,
      branchType: effBranch(b)?.type || null,
      // Odjezd vyřízen (i protokolem/aktivací) + nejlepší známý čas vyzvednutí pro
      // pravidlo „návrat nejdříve 2 h po vyzvednutí".
      pickupDone: pickupDone(b, protocolIds),
      pickupAt: b.picked_up_at || b.handover_protocol_filled_at || null,
    }
    if (b.start_date) {
      // stará samoobsluha „bez času“ (00:01) = výchozí čas, ne odjezd o půlnoci
      const legacyNoTime = String(b.pickup_time || '').startsWith('00:01')
      const time = (!legacyNoTime && fmtTime(b.pickup_time)) || DEFAULT_TIME.pickup
      // Je tento odjezd výměnou motorky (navazuje na předchozí rezervaci)?
      const swapPrev = swapPairs ? swapPairs[b.id] : null
      out.push({ ...base, type: 'pickup', day: dateOnly(b.start_date), time, timeDefault: legacyNoTime || !fmtTime(b.pickup_time),
        when: eventDateTime(b.start_date, time), done: pickupDone(b, protocolIds),
        delivery: isDeliverySide(b.pickup_method, b.pickup_address), address: b.pickup_address, swapPrev })
    }
    // Návrat rezervace, která pokračuje výměnou, se NEzobrazuje (řeší ho „Výměna").
    if (b.end_date && !predIds.has(b.id)) {
      const time = fmtTime(b.return_time) || DEFAULT_TIME.return
      out.push({ ...base, type: 'return', day: dateOnly(b.end_date), time, timeDefault: !fmtTime(b.return_time),
        when: eventDateTime(b.end_date, time), done: returnDone(b),
        delivery: isDeliverySide(b.return_method, b.return_address), address: b.return_address })
    }
  }
  return out
}

// Přistavení ze samoobsluhy (P9b): obsluha protokol předvyplnila na kiosku, chybí podpis zákazníka ve Velínu
// (aktivní = noční pojistka aktivovala bez podpisu → „chybí podpis“). Bez sloupců předplatného nic.
const PrefillTag = ({ ev }) => {
  const b = ev.booking
  if (ev.type !== 'pickup' || !b.handover_prefilled_at || b.handover_protocol_filled_at) return null
  const missing = b.status === 'active'
  return <span className="ml-1 text-[10px] font-extrabold rounded-btn" style={{ padding: '1px 6px', background: missing ? '#dc2626' : '#dbeafe', color: missing ? '#fff' : '#1e3a8a' }}
    title={missing ? 'Aktivováno bez podpisu protokolu — doplňte podpis zákazníka' : 'Předvyplněno na kiosku — čeká na podpis zákazníka ve Velínu'}>{missing ? 'CHYBÍ PODPIS' : 'PŘEDVYPLNĚNO'}</span>
}

const TimeCell = ({ ev, t }) => (
  <span className="font-extrabold" style={{ color: '#0f1a14' }}>
    {fmtDayShort(ev.day)} <span className="font-mono" style={{ color: t.color }} title={ev.timeDefault ? 'Výchozí čas (není zadán)' : undefined}>{ev.timeDefault ? '~' : ''}{ev.time}</span>
  </span>
)

// Tlačítko „Odbavit" — otevře CheckInModal pro danou událost (odjezd/návrat).
const checkInBtnStyle = {
  background: '#74FB71', border: 'none', borderRadius: 8, padding: '4px 10px',
  fontSize: 12, fontWeight: 800, color: '#1a2e22', cursor: 'pointer', whiteSpace: 'nowrap',
  boxShadow: '0 2px 8px rgba(116,251,113,.35)',
}
// max-lg: dotyková plocha ≥ 36 px na mobilu/tabletu (desktop beze změny)
const TOUCH_BTN = 'max-lg:min-h-[36px] max-lg:min-w-[72px]'
const CheckInBtn = ({ ev, onCheckIn }) => (
  <button title="Odbavit" style={checkInBtnStyle} className={TOUCH_BTN}
    onClick={(e) => { e.stopPropagation(); onCheckIn(ev) }}>Odbavit</button>
)

// Tlačítko „Výměna" — odjezd, který navazuje na předchozí rezervaci (switch motorky).
const swapBtnStyle = {
  background: '#2563eb', border: 'none', borderRadius: 8, padding: '4px 10px',
  fontSize: 12, fontWeight: 800, color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap',
  boxShadow: '0 2px 8px rgba(37,99,235,.35)',
}
const SwapBtn = ({ ev, onSwap }) => (
  <button title="Výměna motorky (bez přerušení)" style={swapBtnStyle} className={TOUCH_BTN}
    onClick={(e) => { e.stopPropagation(); onSwap(ev) }}>🔄 Výměna</button>
)

// Jednořádková kompaktní položka události. `dense` = úzký dvouřádkový layout
// (pro boční panel detailu dne, kde by horizontální řádek přetékal).
// Stav dokladů zákazníka (Č = vypsaná čísla, 📷 = sken/fotka) — stejné pilulky
// jako v seznamu rezervací (BookingsTable), ať je před odbavením hned vidět,
// jestli má zákazník nahrané fotky dokladů a vyplněná čísla.
// Mobil/tablet: DocsPillsTouch (11 px + co chybí přímo v pilulce); desktop beze změny.
function DocsPills({ ev, scans }) {
  const touch = useIsMobile()
  if (!ev.booking.user_id) return null
  const Pills = touch ? DocsPillsTouch : DocsStatusPills
  return <Pills profile={ev.booking.profiles} scan={scans?.[ev.booking.user_id]}
    requireLicense={bookingNeedsLicense(ev.booking)} />
}

function EventRow({ ev, onClick, showStatus, dense, onCheckIn, onSwap, scans, showBranch }) {
  const t = TYPE[ev.type]
  const wrap = {
    padding: dense ? '8px 10px' : '7px 10px', borderLeft: `4px solid ${t.color}`,
    background: ev.done ? '#f3f4f6' : '#f8fdfb', borderBottom: '1px solid #eef5f1', opacity: ev.done ? 0.6 : 1,
  }
  const place = ev.delivery ? '🚚 ' + (ev.address || 'na adresu') : '🏍️ ' + (ev.branch || 'pobočka')
  // Odjezd navazující na předchozí rezervaci → nabídni „Výměna" místo běžného „Odbavit".
  const canSwap = onSwap && ev.swapPrev && !ev.done && ev.type === 'pickup'
  const canCheckIn = onCheckIn && !ev.done && !canSwap
  const typeTag = (
    <span className="inline-flex items-center gap-1 shrink-0">
      <span className="text-base" title={t.label}>{t.emoji}</span>
      <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: t.color }}>{t.label}</span>
    </span>
  )

  if (dense) {
    return (
      <div onClick={onClick} className="cursor-pointer hover:bg-[#e9f7f1] transition-colors md:max-lg:!border-b-0" style={wrap}>
        <div className="flex items-center gap-2">
          {typeTag}
          {/* stav jako u jednořádkového řádku (od 1280 px) — jen „⇆ Rozdělit“ na desktopu, mobil beze změny */}
          {showStatus && <span className="shrink-0 hidden xl:inline"><StatusBadge status={getDisplayStatus(ev.booking)} /></span>}
          <span className="ml-auto text-sm"><TimeCell ev={ev} t={t} /></span>
        </div>
        <div className="font-extrabold text-sm mt-1 truncate" style={{ color: '#0f1a14' }}>{ev.moto}{ev.spz ? ` · ${ev.spz}` : ''}<PrefillTag ev={ev} /></div>
        {/* mobil/tablet: delší pilulky dokladů (co chybí) se zalomí pod jméno, ať ho neořežou */}
        <div className="flex items-center gap-2 max-lg:flex-wrap max-lg:gap-y-1">
          <span className="text-sm truncate" style={{ color: '#1a2e22', minWidth: 0 }}>{ev.customer} <span className="font-mono" style={{ color: '#64748b' }}>{bookingNo(ev.booking.id)}</span></span>
          <span className="shrink-0 ml-auto"><DocsPills ev={ev} scans={scans} /></span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm truncate" style={{ color: '#64748b' }}>{place}</span>
          {canSwap && <span className="ml-auto"><SwapBtn ev={ev} onSwap={onSwap} /></span>}
          {canCheckIn && <span className="ml-auto"><CheckInBtn ev={ev} onCheckIn={onCheckIn} /></span>}
        </div>
      </div>
    )
  }

  return (
    <div onClick={onClick}
      className="flex items-center gap-2 cursor-pointer hover:bg-[#e9f7f1] transition-colors"
      style={wrap}>
      <span className="shrink-0 hidden sm:flex" style={{ width: 86 }}>{typeTag}</span>
      <span className="shrink-0 sm:hidden text-base" title={t.label}>{t.emoji}</span>
      <span className="font-extrabold text-sm truncate" style={{ color: '#0f1a14', minWidth: 0, flex: '1 1 130px' }}>{ev.moto}{ev.spz ? ` · ${ev.spz}` : ''}<PrefillTag ev={ev} /></span>
      {/* pobočka jen v přehledu „Všechny pobočky“ (Rezervace) a jen na úzkém displeji, kde chybí sloupec místa;
          zúžená a zkracovaná, ať nevytlačí čas ani tlačítko Odbavit (Dashboard beze změny) */}
      {showBranch && <span className="text-[11px] font-extrabold lg:hidden rounded-btn truncate" style={{ padding: '1px 6px', background: '#e0f2fe', color: '#0369a1', maxWidth: 72, minWidth: 0, flex: '0 1 auto' }}>{ev.delivery ? '🚚' : shortBranchName(ev.branch) || 'pobočka'}</span>}
      <span className="text-sm truncate hidden md:block" style={{ color: '#1a2e22', flex: '1 1 100px', minWidth: 0 }}>{ev.customer}</span>
      <span className="shrink-0"><DocsPills ev={ev} scans={scans} /></span>
      <span className="text-sm font-mono shrink-0 hidden lg:inline" style={{ color: '#64748b' }}>{bookingNo(ev.booking.id)}</span>
      <span className="text-sm truncate hidden lg:block" style={{ color: '#64748b', flex: '1 1 90px', minWidth: 0 }}>{ev.delivery ? '🚚 ' + (ev.address || 'na adresu') : '🏍️ ' + (ev.branch || 'pobočka')}</span>
      <span className="shrink-0 text-sm text-right" style={{ minWidth: 96 }}><TimeCell ev={ev} t={t} /></span>
      {showStatus && <span className="shrink-0 hidden xl:inline"><StatusBadge status={getDisplayStatus(ev.booking)} /></span>}
      {ev.done
        ? <span className="shrink-0 text-sm font-bold" style={{ color: '#15803d' }}>✓</span>
        : (canSwap ? <SwapBtn ev={ev} onSwap={onSwap} /> : (canCheckIn && <CheckInBtn ev={ev} onCheckIn={onCheckIn} />))}
    </div>
  )
}

// dense = dvouřádkové karty (mobil/tablet < 1024 px — jednořádkový řádek by se nevešel; tablet ve 2 sloupcích)
function EventList({ events, onOpen, limit, showStatus, onCheckIn, onSwap, scans, showBranch, dense = false }) {
  const shown = limit ? events.slice(0, limit) : events
  if (shown.length === 0) return <p className="text-sm" style={{ color: '#64748b', padding: '8px 4px' }}>Žádné nadcházející odjezdy ani návraty</p>
  return (
    <div className={'rounded-lg overflow-hidden' + (dense ? DENSE_GRID : '')} style={{ border: '1px solid #eef5f1' }}>
      {shown.map((ev, i) => <EventRow key={ev.booking.id + '_' + ev.type + '_' + i} ev={ev} dense={dense} showStatus={showStatus} onCheckIn={onCheckIn} onSwap={onSwap} scans={scans} showBranch={showBranch} onClick={() => onOpen(ev.booking.id)} />)}
    </div>
  )
}

// branchId (Rezervace → přepínač Pobočka): '' = všechny, id = jen ta pobočka; undefined (Dashboard) = vlastní výběr
export default function PickupsReturns({ compact = false, onExpand, branchId }) {
  const navigate = useNavigate()
  const isMobile = useIsMobile() // mobil/tablet → události jako dvouřádkové karty (dense)
  const dayDetailRef = useRef(null) // detail dne v kalendáři — na mobilu pod kalendářem
  const [bookings, setBookings] = useState([])
  const [branches, setBranches] = useState([])
  const [branchFilter, setBranchFilter] = useState('')
  const [month, setMonth] = useState(new Date())
  const [loading, setLoading] = useState(true)
  const [selectedDay, setSelectedDay] = useState(localIso(new Date()))
  const [subView, setSubView] = useState('list') // 'list' | 'calendar'
  const [splitList, setSplitList] = useState(false) // seznam: společně vs. dvě tabulky
  const [checkInEvent, setCheckInEvent] = useState(null) // událost odbavovaná v CheckInModal
  const [swapEvent, setSwapEvent] = useState(null) // odjezd odbavovaný jako výměna motorky
  const [protocolIds, setProtocolIds] = useState(() => new Set()) // rezervace s předávacím protokolem
  const [scanStatus, setScanStatus] = useState({}) // user_id → { license, id, passport } (skeny dokladů)

  useEffect(() => { loadData() }, [])
  useEffect(() => {
    if (compact) return
    supabase.from('branches').select('id, name').order('name').then(({ data }) => setBranches(data || []))
  }, [compact])

  async function loadData() {
    setLoading(true)
    const { data } = await supabase.from('bookings')
      // `*` (ne výčet): booking_kind + velikosti výpůjčky výbavy bez závislosti na pořadí nasazení migrace
      .select(`*, ${BOOKING_BRANCH_EMBED}, profiles(full_name, id_number, license_number, id_verified_at, license_verified_at, passport_verified_at), motorcycles!moto_id(model, spz, branch_id, license_required, branches(name, type))`)
      .in('status', ['reserved', 'active', 'pending'])
      // Nezaplacené rezervace (unpaid) se v odjezdech a návratech nezobrazují —
      // dokud zákazník nezaplatí, není co odbavovat.
      .neq('payment_status', 'unpaid')
      .order('start_date', { ascending: true })
    const list = data || []
    setBookings(list)
    // Zjisti, které rezervace už mají vystavený předávací protokol (odjezd odbaven).
    const ids = list.map(b => b.id)
    let pSet = new Set()
    if (ids.length) {
      const { data: docs } = await supabase.from('documents')
        .select('booking_id, type').in('booking_id', ids).in('type', ['protocol', 'handover_protocol'])
      pSet = new Set((docs || []).map(d => d.booking_id))
    }
    setProtocolIds(pSet)
    // Skeny dokladů pro pilulky „Č / 📷" (stejný dávkový dotaz jako Rezervace/Zákazníci).
    loadDocScans(supabase, list.map(b => b.user_id)).then(setScanStatus)
    setLoading(false)
  }

  const activeBranch = branchId !== undefined ? branchId : branchFilter
  const filtered = useMemo(
    () => (activeBranch ? bookings.filter(b => effBranchId(b) === activeBranch) : bookings),
    [bookings, activeBranch]
  )
  const swapPairs = useMemo(() => detectSwapPairs(bookings), [bookings])
  const events = useMemo(() => buildEvents(filtered, protocolIds, swapPairs), [filtered, protocolIds, swapPairs])

  const todayIso = localIso(new Date())
  const upcoming = useMemo(() => events
    .filter(e => !e.done && e.day && e.day >= todayIso)
    .sort(cmpEvents), [events, todayIso])
  const upcomingPickups = useMemo(() => upcoming.filter(e => e.type === 'pickup'), [upcoming])
  const upcomingReturns = useMemo(() => upcoming.filter(e => e.type === 'return'), [upcoming])

  const openBooking = (id) => navigate(`/rezervace/${id}`)
  const handleCheckInDone = () => { setCheckInEvent(null); loadData() }
  const handleSwapDone = () => { setSwapEvent(null); loadData() }

  // ── Compact (Dashboard widget) ──
  if (compact) {
    return (
      <Card style={{ padding: 16 }}>
        <div className="flex items-center gap-2 mb-3 cursor-pointer" onClick={onExpand}>
          <span className="text-base">➡️⬅️</span>
          <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#0f1a14' }}>Odjezdy a návraty</h3>
          <span className="inline-block rounded-full text-sm font-extrabold" style={{ background: '#dcfce7', color: '#15803d', padding: '1px 9px' }}>{upcoming.length}</span>
          <span className="ml-auto text-sm font-bold max-lg:whitespace-nowrap" style={{ color: '#1a8a18' }}>Otevřít kalendář →</span>
        </div>
        {loading ? (
          <div className="py-6 text-center"><div className="animate-spin inline-block rounded-full h-6 w-6 border-t-2 border-brand-gd" /></div>
        ) : (
          <EventList events={upcoming} onOpen={openBooking} limit={8} onSwap={setSwapEvent} scans={scanStatus} dense={isMobile} />
        )}
        {swapEvent && (
          <SwapModal open prev={swapEvent.swapPrev} next={swapEvent.booking} onClose={() => setSwapEvent(null)} onDone={handleSwapDone} />
        )}
      </Card>
    )
  }

  // ── Full (Rezervace → Odjezdy a návraty) ──
  const year = month.getFullYear()
  const mon = month.getMonth()
  const daysInMonth = new Date(year, mon + 1, 0).getDate()
  const firstDayOfWeek = (new Date(year, mon, 1).getDay() + 6) % 7
  const dayStr = (day) => `${year}-${String(mon + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const dayEvents = (iso) => events.filter(e => e.day === iso).sort(cmpEvents)
  const selected = selectedDay ? dayEvents(selectedDay) : []
  const monthMax = useMemo(() => {
    let m = 0
    for (let d = 1; d <= daysInMonth; d++) m = Math.max(m, dayEvents(dayStr(d)).length)
    return m
  }, [events, month])

  if (loading) return <div className="py-8 text-center"><div className="animate-spin inline-block rounded-full h-6 w-6 border-t-2 border-brand-gd" /></div>

  const toggleBtn = (key, label) => (
    <button onClick={() => setSubView(key)}
      className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
      style={{ padding: '7px 14px', border: '1px solid #d4e8e0',
        background: subView === key ? '#74FB71' : '#f1faf7', color: '#1a2e22',
        boxShadow: subView === key ? '0 4px 14px rgba(116,251,113,.35)' : 'none' }}>
      {label}
    </button>
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        {toggleBtn('list', '☰ Seznam')}
        {toggleBtn('calendar', '🗓️ Kalendář')}
        {subView === 'list' && (
          <button onClick={() => setSplitList(s => !s)}
            className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
            style={{ padding: '7px 14px', border: '1px solid #d4e8e0', background: splitList ? '#74FB71' : '#f1faf7', color: '#1a2e22' }}>
            {splitList ? '⇆ Společně' : '⇆ Rozdělit'}
          </button>
        )}
        <span className="inline-block rounded-full text-sm font-extrabold" style={{ background: '#dcfce7', color: '#15803d', padding: '2px 10px' }}>{upcoming.length} nadcházejících</span>
        {branchId === undefined && branches.length > 1 && (
          <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)}
            className="rounded-btn text-sm font-bold cursor-pointer ml-auto"
            style={{ padding: '7px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
            <option value="">Všechny pobočky</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
      </div>

      {subView === 'list' ? (
        splitList ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card style={{ padding: 14 }}>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-base">➡️</span>
                <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: TYPE.pickup.color }}>Odjezdy (vyzvednutí)</h3>
                <span className="inline-block rounded-full text-sm font-extrabold ml-auto" style={{ background: '#dcfce7', color: '#15803d', padding: '1px 9px' }}>{upcomingPickups.length}</span>
              </div>
              {/* „⇆ Rozdělit“: půlka šířky na jednořádkový řádek nestačí ani na 1440 px (motorka a zákazník oříznuté
                  na 0 px, „Odbavit“ za okrajem karty) → vždy dvouřádkové karty jako na mobilu/tabletu */}
              <EventList events={upcomingPickups} onOpen={openBooking} showStatus onCheckIn={setCheckInEvent} onSwap={setSwapEvent} scans={scanStatus} showBranch={branchId === ''} dense />
            </Card>
            <Card style={{ padding: 14 }}>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-base">⬅️</span>
                <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: TYPE.return.color }}>Návraty (vrácení)</h3>
                <span className="inline-block rounded-full text-sm font-extrabold ml-auto" style={{ background: '#fef3c7', color: '#b45309', padding: '1px 9px' }}>{upcomingReturns.length}</span>
              </div>
              <EventList events={upcomingReturns} onOpen={openBooking} showStatus onCheckIn={setCheckInEvent} scans={scanStatus} showBranch={branchId === ''} dense />
            </Card>
          </div>
        ) : (
          <Card style={{ padding: 14 }}>
            <EventList events={upcoming} onOpen={openBooking} showStatus onCheckIn={setCheckInEvent} onSwap={setSwapEvent} scans={scanStatus} showBranch={branchId === ''} dense={isMobile} />
          </Card>
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2">
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <button onClick={() => setMonth(new Date(year, mon - 1, 1))} style={navBtnStyle} className={NAV_TOUCH}>←</button>
                <span style={{ fontWeight: 800, fontSize: 15 }}>{MONTHS_FULL[mon]} {year}</span>
                <button onClick={() => setMonth(new Date(year, mon + 1, 1))} style={navBtnStyle} className={NAV_TOUCH}>→</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
                {DAYS.map(d => <div key={d} style={{ textAlign: 'center', fontSize: 13, fontWeight: 800, color: '#1a2e22', padding: 4 }}>{d}</div>)}
                {Array.from({ length: firstDayOfWeek }).map((_, i) => <div key={`e${i}`} />)}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1
                  const iso = dayStr(day)
                  const evs = dayEvents(iso)
                  const pickups = evs.filter(e => e.type === 'pickup').length
                  const returns = evs.filter(e => e.type === 'return').length
                  const isToday = iso === todayIso
                  const isSel = iso === selectedDay
                  const h = heatColor(evs.length, monthMax)
                  return (
                    <div key={day} onClick={() => { setSelectedDay(iso); revealBelowOnMobile(dayDetailRef.current) }}
                      title={evs.length ? `${evs.length} událostí (➡️ ${pickups} / ⬅️ ${returns})` : 'Žádný odjezd ani návrat'}
                      style={{ minHeight: 60, padding: '5px 4px', borderRadius: 8, cursor: 'pointer',
                        background: h.bg, color: h.color, border: `1px solid ${h.border}`,
                        outline: isSel ? '2px solid #0f1a14' : (isToday ? '2px solid #15803d' : 'none') }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 12, fontWeight: 800 }}>{day}</span>
                        {evs.length > 0 && <span style={{ fontSize: 15, fontWeight: 900 }}>{evs.length}</span>}
                      </div>
                      {evs.length > 0 && (
                        <div style={{ fontSize: 9, fontWeight: 800, marginTop: 2, opacity: 0.85 }}>
                          ➡️{pickups} ⬅️{returns}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <div style={{ marginTop: 14, fontSize: 13, fontWeight: 700 }}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span style={{ color: '#1a2e22' }}>Méně</span>
                  {['#ffffff', '#e7f9ee', '#bbf7d0', '#74e88a', '#34c759', '#1a9e3a', '#13803d'].map((c, i) => (
                    <span key={i} style={{ width: 18, height: 14, borderRadius: 3, background: c, border: '1px solid #e5e7eb', display: 'inline-block' }} />
                  ))}
                  <span style={{ color: '#1a2e22' }}>Více odjezdů/návratů</span>
                </div>
                <div className="mt-1 text-sm" style={{ color: '#64748b' }}>Bílá = žádný odjezd ani návrat. Číslo v buňce = celkový počet (➡️ odjezdy / ⬅️ návraty).</div>
              </div>
            </Card>
          </div>
          <div ref={dayDetailRef}>
            <Card>
              <h3 className="text-sm font-extrabold mb-3" style={{ color: '#0f1a14' }}>{selectedDay ? fmtDay(selectedDay) : 'Vyberte den'}</h3>
              {selected.length === 0 ? (
                <p className="text-sm" style={{ color: '#64748b' }}>Žádné odjezdy ani návraty v tento den</p>
              ) : (
                <div className={'rounded-lg overflow-hidden' + DENSE_GRID} style={{ border: '1px solid #eef5f1' }}>
                  {selected.map((ev, i) => <EventRow key={ev.booking.id + '_' + ev.type + '_' + i} ev={ev} dense onCheckIn={setCheckInEvent} onSwap={setSwapEvent} scans={scanStatus} onClick={() => openBooking(ev.booking.id)} />)}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {checkInEvent && (
        <CheckInModal
          open
          event={checkInEvent}
          onClose={() => setCheckInEvent(null)}
          onDone={handleCheckInDone}
        />
      )}
      {swapEvent && (
        <SwapModal open prev={swapEvent.swapPrev} next={swapEvent.booking} onClose={() => setSwapEvent(null)} onDone={handleSwapDone} />
      )}
    </div>
  )
}
