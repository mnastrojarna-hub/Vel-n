import { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import { useMediaQuery } from '../hooks/useIsMobile'
import { loadDocScans } from '../components/DocsStatusPills'
import { loadAppInstalls } from '../components/AppInstallBadge'
import Button from '../components/ui/Button'
import SearchInput from '../components/ui/SearchInput'
import Pagination from '../components/ui/Pagination'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import NewBookingModal from './booking/NewBookingModal'
import BookingsBulkActionsModal from './booking/BookingsBulkActionsModal'
import GlobalCalendar from './booking/GlobalCalendar'
import PickupsReturns from './booking/PickupsReturns'
import BookingsTable from './booking/BookingsTable'
import { attachSwapChains } from './booking/swapChain'
import BookingsExtendedFilters from './booking/BookingsExtendedFilters'
import BookingCancelModal from './booking/BookingCancelModal'
import BranchChips from './booking/BranchChips'
import { CheckboxFilterGroup, FilterSelect } from './booking/BookingsFilters'
import { CANCEL_REASONS, PAYMENT_STATUS_FILTER_OPTIONS } from './booking/bookingConstants'
import { cancelBookingFromVelin, paidForRefund } from './booking/bookingMessageHelpers'
import BookingsToolbarPhone from './booking/BookingsToolbarPhone'
import { autoCancelStale, autoActivateReserved, autoFixPendingPaid, autoGenerateKF } from './booking/bookingsAutoFix'
import { branchOrFilter } from '../lib/bookingBranch'
import { applyKindFilter } from '../lib/bookingKind'
// Výpůjčky z předplatného: štítek + filtr „Jen předplatné“ (bez SQL nic)
import { attachSubscriptionLabels, applySubFilter, useKindOptions } from './subscriptions/subscriptionBookings'
import { probeSubscriptions } from './subscriptions/subscriptionProbe'
// Nevyřízené vratky všech způsobů platby (RPC admin_open_refunds; bez SQL přehled beze změny) — K4 §3
import { useOpenRefunds, withRefundInfo, refreshOpenRefunds } from './booking/refundBadgeStore'

function localIso(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const PER_PAGE = 25
const VIEWS = ['Seznam', 'Kalendář', 'Odjezdy a návraty']

export default function Bookings() {
  const debugMode = useDebugMode()
  // Telefon (< 768 px, i na šířku): kompaktní lišta — rychlé filtry schované pod „☰ Filtry“ (BookingsToolbarPhone).
  // Telefon na šířku poznáme podle kratší strany OBRAZOVKY (ne viewportu) — výška viewportu se mění
  // s klávesnicí a lišta by se při psaní do hledání přepnula (ztráta fokusu) na malých tabletech.
  const narrowPhone = useMediaQuery('(max-width: 767px)')
  const belowDesktop = useMediaQuery('(max-width: 1023px)')
  const phoneScreen = typeof window !== 'undefined' && Math.min(window.screen?.width || 9999, window.screen?.height || 9999) <= 520
  const isPhone = narrowPhone || (belowDesktop && phoneScreen)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const defaultFilters = {
    statuses: [], search: '', dateFrom: '', dateTo: '',
    paymentStatuses: [], customer: '', motoModel: '', branch: '',
    priceMin: '', priceMax: '', durationMin: '', durationMax: '',
    hasInvoice: '', hasContract: '', country: '', licenseGroup: '',
    sortBy: 'start_date', sortDir: 'desc', futureOnly: false, hideTest: false, kind: '', refundDue: false
  }
  const [filters, setFilters] = useState(() => {
    // ?kind=gear (odkaz z Flotila → Půjčení oblečení) má přednost před uloženým filtrem
    const urlKind = ['gear', 'moto'].includes(searchParams.get('kind')) ? { kind: searchParams.get('kind') } : {}
    if (searchParams.get('refund') === '1') urlKind.refundDue = true   // odkaz ze zvonku / Dashboardu „Nevrácené platby“
    try {
      const saved = localStorage.getItem('velin_bookings_filters')
      if (saved) return { ...defaultFilters, ...JSON.parse(saved), ...urlKind }
    } catch {}
    return { ...defaultFilters, ...urlKind }
  })
  useEffect(() => { try { localStorage.setItem('velin_bookings_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])
  const [showAdd, setShowAdd] = useState(false)
  const [showBulk, setShowBulk] = useState(false)
  // Map<id, row> — drží celé řádky napříč stránkami, aby hromadná akce zahrnula i výběr z jiných stránek
  const [selected, setSelected] = useState(new Map())
  const [view, setView] = useState(() => searchParams.get('view') === 'odjezdy' ? 'Odjezdy a návraty' : 'Seznam')
  const [showFilters, setShowFilters] = useState(false)
  const [branches, setBranches] = useState([])
  const [motos, setMotos] = useState([])
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelReasonCustom, setCancelReasonCustom] = useState('')
  const [cancelSaving, setCancelSaving] = useState(false)
  const [cancelError, setCancelError] = useState(null)
  const [dpTotals, setDpTotals] = useState({})
  // Map<user_id, {count, ok}> — počet nahraných skenů dokladů (OP/ŘP/pas) zákazníka
  // pro sloupec „Doklady" v seznamu (sken ano/ne + kolik ověřeno OCR).
  const [scanStatus, setScanStatus] = useState({})
  // Map<user_id, {active, platforms, lastSeen}> — indikátor „má nainstalovanou appku"
  const [appInstalls, setAppInstalls] = useState({})

  // „Čeká vratka“: filtr podle ID rezervací z admin_open_refunds (jen když RPC existuje; jinak se filtr ignoruje)
  const openRefunds = useOpenRefunds()
  const kindOptions = useKindOptions()
  const refundIds = useMemo(() => [...new Set(openRefunds.rows.map(r => r.booking_id).filter(Boolean))], [openRefunds])
  const refundKey = filters.refundDue && openRefunds.available ? 'ids:' + refundIds.join(',') : ''
  const rows = useMemo(() => withRefundInfo(bookings, openRefunds), [bookings, openRefunds])
  useEffect(() => { if (searchParams.get('refund') === '1') { setPage(1); setView('Seznam'); setFilters(f => (f.refundDue ? f : { ...f, refundDue: true })) } }, [searchParams])
  useEffect(() => { if (view === 'Seznam') loadBookings() }, [page, filters, view, refundKey])
  useEffect(() => {
    supabase.from('branches').select('id, name').order('name').then(({ data }) => setBranches(data || []))
    supabase.from('motorcycles').select('id, model').eq('status', 'active').order('model').then(({ data }) => setMotos(data || []))
  }, [])

  useEffect(() => {
    autoCancelStale()
    autoActivateReserved()
    autoFixPendingPaid()
    autoGenerateKF()
  }, [])

  // Realtime: seznam rezervací se dosud načítal jen při změně stránky/filtru/pohledu.
  // Potvrzení platby (Stripe webhook), storno z appky i auto-přechody z cronu se tedy
  // v otevřeném Velíně neprojevily, dokud admin ručně neobnovil. Přihlásíme se na změny
  // tabulky `bookings` (je v supabase_realtime publikaci) a debouncovaně přenačteme
  // aktuální seznam. Refy drží vždy nejnovější loadBookings/view (callback vzniká jen 1×).
  const loadBookingsRef = useRef(null)
  const viewRef = useRef(view)
  useEffect(() => { viewRef.current = view; loadBookingsRef.current = loadBookings })
  useEffect(() => {
    let timer = null
    const channel = supabase.channel('bookings-list-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        if (viewRef.current !== 'Seznam') return
        clearTimeout(timer)
        timer = setTimeout(() => { loadBookingsRef.current?.() }, 800)
      })
      .subscribe()
    return () => { clearTimeout(timer); supabase.removeChannel(channel) }
  }, [])

  // Pořadí odpovědí: rychlé přepnutí filtru (pobočka, stav…) nesmí nechat zobrazená data staršího dotazu
  const loadSeqRef = useRef(0)
  async function loadBookings() {
    const seq = ++loadSeqRef.current
    setLoading(true)
    setError(null)
    try {
      // Hledání dle zákazníka / modelu motorky se týká embedovaných tabulek,
      // které PostgREST neumí filtrovat v jednom top-level .or(). Proto si
      // nejdřív zjistíme odpovídající ID a poté filtrujeme bookings dle FK.
      let searchOr = null
      if (filters.search) {
        const term = `%${filters.search}%`
        const [motoRes, profRes] = await Promise.all([
          supabase.from('motorcycles').select('id').ilike('model', term),
          supabase.from('profiles').select('id').ilike('full_name', term),
        ])
        const motoIds = (motoRes.data || []).map(m => m.id)
        const profIds = (profRes.data || []).map(p => p.id)
        const parts = []
        if (motoIds.length > 0) parts.push(`moto_id.in.(${motoIds.join(',')})`)
        if (profIds.length > 0) parts.push(`user_id.in.(${profIds.join(',')})`)
        // Žádná shoda → vynutíme prázdný výsledek
        searchOr = parts.length > 0 ? parts.join(',') : 'id.eq.00000000-0000-0000-0000-000000000000'
      }
      let branchMotoIds = null
      if (filters.branch) {
        const { data: bm, error: bmErr } = await supabase.from('motorcycles').select('id').eq('branch_id', filters.branch)
        if (bmErr) throw bmErr
        branchMotoIds = (bm || []).map(m => m.id)
      }
      if (filters.kind === 'sub') await probeSubscriptions()
      const result = await debugAction('bookings.load', 'Bookings', () => {
        let query = supabase
          .from('bookings')
          .select('*, motorcycles!moto_id(model, spz, branch_id, license_required), profiles(full_name, email, phone, country, license_group, id_number, license_number, id_verified_at, license_verified_at, passport_verified_at, is_test_account)', { count: 'exact' })
        if (filters.statuses.length > 0) {
          const hasUpcoming = filters.statuses.includes('upcoming')
          const dbStatuses = filters.statuses.filter(s => s !== 'upcoming')
          if (hasUpcoming) dbStatuses.push('active', 'reserved')
          const unique = [...new Set(dbStatuses)]
          if (unique.length > 0) query = query.in('status', unique)
        }
        if (filters.paymentStatuses.length > 0) query = query.in('payment_status', filters.paymentStatuses)
        if (refundKey) query = query.in('id', refundIds.length ? refundIds : ['00000000-0000-0000-0000-000000000000'])
        if (filters.dateFrom) query = query.gte('start_date', filters.dateFrom)
        if (filters.dateTo) query = query.lte('end_date', filters.dateTo)
        if (filters.priceMin) query = query.gte('total_price', Number(filters.priceMin))
        if (filters.priceMax) query = query.lte('total_price', Number(filters.priceMax))
        if (filters.futureOnly) query = query.gte('start_date', localIso(new Date()))
        // Skrýt testovací rezervace (is_test) — NULL/false = reálná, projde vždy
        if (filters.hideTest) query = query.not('is_test', 'is', true)
        if (searchOr) query = query.or(searchOr)
        query = applySubFilter(applyKindFilter(query, filters.kind), filters.kind)
        // Pobočka rezervace = bookings.branch_id (kde zákazník převzal), u NULL záloha přes motorky pobočky;
        // filtrováno na serveru (dřív až po stránkování → stránka mohla být prázdná). Další .or() = AND se searchOr.
        if (branchMotoIds) query = query.or(branchOrFilter(filters.branch, branchMotoIds))
        return query.order(filters.sortBy, { ascending: filters.sortDir === 'asc' })
          .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
      }, { page, filters })
      if (seq !== loadSeqRef.current) return   // mezitím odešel novější dotaz
      if (result?.error) throw result.error
      let data = result?.data || []
      if (filters.statuses.includes('upcoming') && filters.statuses.length > 0) {
        const todayStr = localIso(new Date())
        data = data.filter(b => {
          if (filters.statuses.includes(b.status)) return true
          // `reserved` = potvrzeno, ale nevyzvednuto → vždy „nadcházející", i když
          // start je dnes/v minulosti (na obslužné pobočce se aktivuje až předáním
          // protokolu, takže reserved zůstává i pro dnešek — dřív ho půlnoční cron
          // překlopil na active a spadalo to sem přes `active & start > dnes`).
          if (b.status === 'reserved') return true
          if (b.status === 'active' && b.start_date?.split('T')[0] > todayStr) return true
          return false
        })
      }
      if (filters.customer) data = data.filter(b => b.profiles?.full_name?.toLowerCase().includes(filters.customer.toLowerCase()))
      if (filters.motoModel) data = data.filter(b => b.motorcycles?.model?.toLowerCase().includes(filters.motoModel.toLowerCase()))
      if (filters.country) data = data.filter(b => b.profiles?.country === filters.country)
      if (filters.licenseGroup) data = data.filter(b => b.profiles?.license_group?.includes?.(filters.licenseGroup))
      if (filters.durationMin || filters.durationMax) {
        data = data.filter(b => {
          const _s = new Date(b.start_date); _s.setHours(0,0,0,0)
          const _e = new Date(b.end_date); _e.setHours(0,0,0,0)
          const d = Math.max(1, Math.round((_e - _s) / 86400000) + 1)
          if (filters.durationMin && d < Number(filters.durationMin)) return false
          if (filters.durationMax && d > Number(filters.durationMax)) return false
          return true
        })
      }
      await attachSubscriptionLabels(data)
      await attachSwapChains(data)   // výměna motorky = jeden pronájem (štítek „VÝMĚNA 1/2“)
      if (seq !== loadSeqRef.current) return
      setBookings(data)
      setTotal(result?.count || 0)
      const bookingIds = data.map(b => b.id).filter(Boolean)
      if (bookingIds.length > 0) {
        const { data: dpInvoices } = await supabase.from('invoices')
          .select('booking_id, total').eq('type', 'payment_receipt').neq('status', 'cancelled')
          .in('booking_id', bookingIds)
        if (dpInvoices) {
          const map = {}
          dpInvoices.forEach(i => { map[i.booking_id] = (map[i.booking_id] || 0) + Number(i.total || 0) })
          setDpTotals(map)
        }
      }
      // Sken dokladů (sloupec „Doklady"): dávkově zjisti, které typy skenů (ŘP / OP /
      // pas) má každý zákazník ze zobrazené stránky. Jeden dotaz s `in`. Sken se počítá
      // BEZ ohledu na Mindee status (i ručně nahraná / neověřená fotka je sken).
      setScanStatus(await loadDocScans(supabase, data.map(b => b.user_id)))
      // Indikátor appky: dávkově zjisti, kdo ze zobrazené stránky má aktivní instalaci
      setAppInstalls(await loadAppInstalls(supabase, data.map(b => b.user_id)))
    } catch (e) {
      if (seq === loadSeqRef.current) setError(e.message)
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }

  const totalPages = Math.ceil(total / PER_PAGE)
  const fmtDateRange = d => d ? new Date(d).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' }) : '—'
  const setF = (k, v) => { setPage(1); setFilters(f => ({ ...f, [k]: v })) }
  const activeFilterCount = Object.entries(filters).filter(([k, v]) => {
    if (['search', 'sortBy', 'sortDir', 'futureOnly', 'hideTest', 'refundDue'].includes(k)) return false
    if (Array.isArray(v)) return v.length > 0
    return !!v
  }).length
  const resetFilters = () => { setPage(1); setFilters({ ...defaultFilters }); localStorage.removeItem('velin_bookings_filters') }

  // refund = { amount } ze storno modalu (výše vratky v Kč; undefined u nezaplacené).
  async function handleConfirmCancel(refund) {
    if (!cancelTarget) return
    setCancelSaving(true); setCancelError(null)
    const reasonObj = CANCEL_REASONS.find(r => r.value === cancelReason)
    const reasonText = cancelReason === 'admin' ? cancelReasonCustom : (reasonObj?.label || cancelReason)
    if (!reasonText) { setCancelError('Vyplňte důvod zrušení'); setCancelSaving(false); return }
    const result = await cancelBookingFromVelin(cancelTarget, reasonText, cancelReason, { refundAmount: refund?.amount })
    if (result?.error) { setCancelError(result.error); setCancelSaving(false); return }
    setCancelTarget(null); setCancelReason(''); setCancelReasonCustom(''); setCancelSaving(false)
    loadBookings(); refreshOpenRefunds()
  }

  async function handleDeleteBooking(booking) {
    try {
      const { error: err } = await supabase.from('bookings').delete().eq('id', booking.id)
      if (err) throw err
      const { data: { user } } = await supabase.auth.getUser()
      // admin_audit_log nemá sloupec `details` (STATE_1) — dřív INSERT tiše selhal a smazání nezanechalo stopu
      await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action: 'booking_deleted', entity_type: 'bookings', entity_id: booking.id,
        old_data: { booking_id: booking.id, status: booking.status, user_id: booking.user_id, moto_id: booking.moto_id, start_date: booking.start_date, end_date: booking.end_date } })
      setDeleteConfirm(null)
      loadBookings()
    } catch (e) {
      // DB odmítne smazat živou rezervaci (trg_guard_booking_delete, 2026-10-05 → „nejdřív Storno“) — zavřít dialog,
      // ať je hláška vidět
      setDeleteConfirm(null)
      setError(e.message)
    }
  }

  // Rychlé filtry seznamu — desktop/tablet v liště, telefon v panelu „☰ Filtry“
  const quickFilters = (
    <>
      <CheckboxFilterGroup label="Stav" values={filters.statuses}
        onChange={v => { setPage(1); setFilters(f => ({ ...f, statuses: v })) }}
        options={[{ value: 'pending', label: 'Čekající' }, { value: 'upcoming', label: 'Nadcházející' }, { value: 'active', label: 'Aktivní' }, { value: 'completed', label: 'Dokončeno' }, { value: 'cancelled', label: 'Zrušeno' }]} />
      <CheckboxFilterGroup label="Platba" values={filters.paymentStatuses}
        onChange={v => { setPage(1); setFilters(f => ({ ...f, paymentStatuses: v })) }}
        options={PAYMENT_STATUS_FILTER_OPTIONS} />
      <FilterSelect value={filters.kind || ''} onChange={v => setF('kind', v)} options={kindOptions} />
      <FilterSelect value={filters.sortBy} onChange={v => setF('sortBy', v)}
        options={[{ value: 'start_date', label: 'Datum začátku' }, { value: 'end_date', label: 'Datum konce' }, { value: 'total_price', label: 'Částka' }, { value: 'created_at', label: 'Vytvořeno' }]} />
      <FilterSelect value={filters.sortDir} onChange={v => setF('sortDir', v)}
        options={[{ value: 'desc', label: '↓ Sestupně' }, { value: 'asc', label: '↑ Vzestupně' }]} />
      <label className="flex items-center gap-1.5 cursor-pointer rounded-btn text-sm font-extrabold uppercase tracking-wide"
        style={{ padding: '8px 14px', background: filters.futureOnly ? '#74FB71' : '#f1faf7', border: '1px solid #d4e8e0', color: filters.futureOnly ? '#1a2e22' : '#1a2e22' }}>
        <input type="checkbox" checked={filters.futureOnly} onChange={e => setF('futureOnly', e.target.checked)} className="accent-[#1a8a18]" />
        Jen budoucí
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer rounded-btn text-sm font-extrabold uppercase tracking-wide"
        title="Skrýt testovací rezervace (obsazenost kalendáře) — pro zákazníky na webu/v appce zůstávají viditelné"
        style={{ padding: '8px 14px', background: filters.hideTest ? '#74FB71' : '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
        <input type="checkbox" checked={filters.hideTest} onChange={e => setF('hideTest', e.target.checked)} className="accent-[#1a8a18]" />
        Skrýt testovací
      </label>
      {openRefunds.available && (
        <label className="flex items-center gap-1.5 cursor-pointer rounded-btn text-sm font-extrabold uppercase tracking-wide"
          title="Jen rezervace s nevyřízenou vratkou (převod, kryptoměna, karta, nerozhodnuté storno, přeplatek)"
          style={{ padding: '8px 14px', background: filters.refundDue ? '#fecaca' : '#f1faf7', border: '1px solid #fca5a5', color: '#b91c1c' }}>
          <input type="checkbox" checked={!!filters.refundDue} onChange={e => setF('refundDue', e.target.checked)} className="accent-[#dc2626]" />
          Čeká vratka{refundIds.length ? ` (${refundIds.length})` : ''}
        </label>
      )}
    </>
  )
  const filtersBtn = (
    <button onClick={() => setShowFilters(!showFilters)}
      className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
      style={{ padding: '8px 14px', background: showFilters ? '#74FB71' : '#f1faf7', border: '1px solid #d4e8e0', color: showFilters ? '#1a2e22' : '#1a2e22' }}>
      ☰ Filtry {activeFilterCount > 0 && <span className="ml-1 inline-block rounded-full text-sm" style={{ background: '#74FB71', color: '#1a2e22', padding: '1px 6px' }}>{activeFilterCount}</span>}
    </button>
  )

  return (
    <div>
      {isPhone ? (
        <BookingsToolbarPhone views={VIEWS} view={view} setView={setView} search={filters.search}
          onSearch={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }}
          showFilters={showFilters} setShowFilters={setShowFilters}
          filterCount={activeFilterCount + (filters.futureOnly ? 1 : 0) + (filters.hideTest ? 1 : 0) + (filters.refundDue && openRefunds.available ? 1 : 0)}
          onNew={() => setShowAdd(true)} />
      ) : (
      <div className="flex flex-wrap items-center gap-3 mb-5">
        {VIEWS.map(v => (
          <button key={v} onClick={() => setView(v)}
            className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
            style={{ padding: '8px 16px', background: view === v ? '#74FB71' : '#f1faf7', color: view === v ? '#1a2e22' : '#1a2e22', border: 'none', boxShadow: view === v ? '0 4px 16px rgba(116,251,113,.35)' : 'none' }}>
            {v}
          </button>
        ))}
        {view === 'Seznam' && (
          <>
            <SearchInput value={filters.search} onChange={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }} placeholder="Hledat zákazníka, motorku…" />
            {quickFilters}
            {filtersBtn}
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {view === 'Seznam' && (
            <Button onClick={() => setShowBulk(true)} disabled={selected.size === 0}
              style={{ background: selected.size > 0 ? '#fde68a' : '#f1faf7', color: '#92400e', opacity: selected.size === 0 ? 0.5 : 1 }}>
              ☰ Hromadná správa{selected.size > 0 ? ` (${selected.size})` : ''}
            </Button>
          )}
          <Button green onClick={() => setShowAdd(true)}>+ Nová rezervace</Button>
        </div>
      </div>
      )}

      {/* Pobočka — společně pro seznam, kalendář i odjezdy a návraty (zadání majitele 2026-10-06) */}
      <BranchChips branches={branches} value={filters.branch} onChange={id => setF('branch', id)} />

      {showFilters && view === 'Seznam' && (
        <BookingsExtendedFilters filters={filters} setF={setF} branches={branches} resetFilters={resetFilters} quick={isPhone ? quickFilters : null} />
      )}

      {error && (
        <div className="mb-4 p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>
          {error}
          <button onClick={loadBookings} className="ml-3 underline cursor-pointer">Zkusit znovu</button>
        </div>
      )}

      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA Bookings</strong><br/>
        <div>bookings: {bookings.length} zobrazeno / {total} celkem (strana {page}/{totalPages || 1})</div>
        <div>filtry: status={filters.statuses.length > 0 ? filters.statuses.join(',') : 'vše'}, payment={filters.paymentStatuses.length > 0 ? filters.paymentStatuses.join(',') : 'vše'}, kind={filters.kind || 'vše'}, search="{filters.search}", future={filters.futureOnly ? 'ano' : 'ne'}</div>
        <div>branches: {branches.length}, motos: {motos.length}</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {error}</div>}
      </div>
      )}

      {view === 'Odjezdy a návraty' ? (
        <PickupsReturns branchId={filters.branch || ''} />
      ) : view === 'Kalendář' ? (
        <GlobalCalendar branchId={filters.branch || ''} branches={branches} />
      ) : loading ? (
        <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-gd" /></div>
      ) : (
        <>
          <BookingsTable bookings={rows} navigate={navigate} fmtDateRange={fmtDateRange} dpTotals={dpTotals} scanStatus={scanStatus} appInstalls={appInstalls} setDeleteConfirm={setDeleteConfirm} setCancelTarget={setCancelTarget}
            selected={selected} setSelected={setSelected} branches={branches} onBulk={() => setShowBulk(true)} />
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <NewBookingModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); loadBookings() }} />}

      <BookingsBulkActionsModal open={showBulk} onClose={() => { setShowBulk(false); setSelected(new Map()) }}
        selectedBookings={[...selected.values()]}
        onUpdated={() => { loadBookings() }} />

      {deleteConfirm && (
        <ConfirmDialog
          open title="Smazat rezervaci?"
          message={`Opravdu chcete TRVALE smazat rezervaci #${deleteConfirm.id?.slice(-8).toUpperCase()} (${deleteConfirm.profiles?.full_name || 'zákazník'})? Tato akce je nevratná a smaže rezervaci ze Supabase.`}
          danger onConfirm={() => handleDeleteBooking(deleteConfirm)}
          onCancel={() => setDeleteConfirm(null)}
        />
      )}

      <BookingCancelModal
        open={!!cancelTarget}
        onClose={() => { setCancelTarget(null); setCancelReason(''); setCancelReasonCustom(''); setCancelError(null) }}
        cancelReason={cancelReason} setCancelReason={setCancelReason}
        cancelReasonCustom={cancelReasonCustom} setCancelReasonCustom={setCancelReasonCustom}
        onCancel={handleConfirmCancel} saving={cancelSaving} error={cancelError}
        paid={paidForRefund(cancelTarget?.payment_status)} totalPrice={cancelTarget?.total_price} bookingId={cancelTarget?.id || null}
      />
    </div>
  )
}
