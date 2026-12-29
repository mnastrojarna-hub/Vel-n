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
import BookingsQuickFilters from './booking/BookingsQuickFilters'
import { CANCEL_REASONS } from './booking/bookingConstants'
import { cancelBookingFromVelin, paidForRefund } from './booking/bookingMessageHelpers'
import BookingsToolbarPhone from './booking/BookingsToolbarPhone'
import { loadBookingsPage, loadPaidTotals } from './booking/bookingsQuery'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { Loading, LoadError } from '../components/ui/States'
import { plural } from '../lib/format'
import { staffErr } from '../lib/staffError'
// Výpůjčky z předplatného: štítek + filtr „Jen předplatné“ (bez SQL nic)
import { attachSubscriptionLabels, useKindOptions } from './subscriptions/subscriptionBookings'
// Nevyřízené vratky všech způsobů platby (RPC admin_open_refunds; bez SQL přehled beze změny) — K4 §3
import { useOpenRefunds, withRefundInfo, refreshOpenRefunds } from './booking/refundBadgeStore'

const PER_PAGE = 25
// pohled je v adrese (?view=…) — obnovení stránky ani odkaz ho neztratí
const VIEWS = [{ key: 'seznam', label: 'Seznam' }, { key: 'kalendar', label: 'Kalendář' }, { key: 'odjezdy', label: 'Odjezdy a návraty' }]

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
  const [searchParams, setSearchParams] = useSearchParams()
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)         // akce obsluhy (smazání…)
  const [loadError, setLoadError] = useState(null)  // načtení seznamu
  const [metaError, setMetaError] = useState(null)  // pobočky do přepínače a sloupce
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
  const [view, setView] = useTabParam(VIEWS.map(v => v.key), { param: 'view', page: 'Bookings' })
  const [showFilters, setShowFilters] = useState(false)
  const [branches, setBranches] = useState([])
  const [motos, setMotos] = useState([])
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelReasonCustom, setCancelReasonCustom] = useState('')
  const [cancelSaving, setCancelSaving] = useState(false)
  const [cancelError, setCancelError] = useState(null)
  const [paidTotals, setPaidTotals] = useState({})   // { booking_id: zaplaceno podle dokladů }
  const deletingRef = useRef(false)
  // { user_id: fotky dokladů } pro sloupec „Doklady“ (loadDocScans)
  const [scanStatus, setScanStatus] = useState({})
  // Map<user_id, {active, platforms, lastSeen}> — indikátor „má nainstalovanou appku"
  const [appInstalls, setAppInstalls] = useState({})

  // „Čeká vratka“: filtr podle ID rezervací z admin_open_refunds (jen když RPC existuje; jinak se filtr ignoruje)
  const openRefunds = useOpenRefunds()
  const kindOptions = useKindOptions()
  const refundIds = useMemo(() => [...new Set(openRefunds.rows.map(r => r.booking_id).filter(Boolean))], [openRefunds])
  // vratky ovlivní dotaz jen u filtru „Čeká vratka“ a u platby Zaplaceno / Čeká na vrácení (storno bez vratky × s vratkou)
  const needsRefunds = filters.refundDue || filters.paymentStatuses.some(k => k === 'paid' || k === 'refund_pending')
  const refundKey = needsRefunds && openRefunds.available ? 'ids:' + refundIds.join(',') : ''
  const rows = useMemo(() => withRefundInfo(bookings, openRefunds), [bookings, openRefunds])
  // ?refund=1 (zvonek, Dashboard) se použije jednou a z adresy zmizí — jinak by přepnutí pohledu skákalo zpět na Seznam
  useEffect(() => {
    if (searchParams.get('refund') !== '1') return
    setPage(1); setFilters(f => (f.refundDue ? f : { ...f, refundDue: true }))
    setSearchParams(prev => { const p = new URLSearchParams(prev); p.delete('refund'); p.delete('view'); return p }, { replace: true })
  }, [searchParams])
  useEffect(() => { if (view === 'seznam') loadBookings() }, [page, filters, view, refundKey])
  useEffect(() => { loadMeta() }, [])
  async function loadMeta() {
    const [br, mo] = await Promise.all([
      supabase.from('branches').select('id, name').order('name'),
      supabase.from('motorcycles').select('id, model').eq('status', 'active').order('model'),
    ])
    setMetaError(br.error || null)
    setBranches(br.data || [])
    setMotos(mo.data || [])
  }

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
        if (viewRef.current !== 'seznam') return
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
    setLoadError(null)
    try {
      const result = await debugAction('bookings.load', 'Bookings', () =>
        loadBookingsPage({ filters, page, perPage: PER_PAGE, openRefundIds: openRefunds.available ? refundIds : null }), { page, filters })
      if (seq !== loadSeqRef.current) return   // mezitím odešel novější dotaz
      // stránka za koncem seznamu (např. po smazání) → zpět na první
      if (page > 1 && (result?.error?.code === 'PGRST103' || (!result?.error && !result?.data?.length))) { setPage(1); return }
      if (result?.error) throw result.error
      const data = result?.data || []
      await attachSubscriptionLabels(data)
      await attachSwapChains(data)   // výměna motorky = jeden pronájem (štítek „VÝMĚNA 1/2“)
      if (seq !== loadSeqRef.current) return
      setBookings(data)
      setTotal(result?.count || 0)
      const [paid, scans, installs] = await Promise.all([
        loadPaidTotals(data.map(b => b.id)).catch(() => ({})),   // jen doplněk „zaplaceno X“ — cena se ukáže i bez něj
        loadDocScans(supabase, data.map(b => b.user_id)),
        loadAppInstalls(supabase, data.map(b => b.user_id)),
      ])
      if (seq !== loadSeqRef.current) return
      setPaidTotals(paid); setScanStatus(scans); setAppInstalls(installs)
    } catch (e) {
      if (seq === loadSeqRef.current) { setLoadError(e); setBookings([]); setTotal(0) }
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
    if (deletingRef.current) return   // dvojklik na „Potvrdit“
    deletingRef.current = true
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
      setError(staffErr(e))
    } finally { deletingRef.current = false }
  }

  const quickFilters = <BookingsQuickFilters filters={filters} setF={setF} kindOptions={kindOptions} openRefunds={openRefunds} refundCount={refundIds.length} />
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
        <Tabs tabs={VIEWS} active={view} onChange={setView} className="!mb-0 !gap-3" />
        {view === 'seznam' && (
          <>
            <SearchInput value={filters.search} onChange={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }} placeholder="Hledat zákazníka, motorku…" />
            {quickFilters}
            {filtersBtn}
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {view === 'seznam' && (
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

      {showFilters && view === 'seznam' && (
        <BookingsExtendedFilters filters={filters} setF={setF} branches={branches} resetFilters={resetFilters} quick={isPhone ? quickFilters : null} />
      )}

      {error && (
        <div className="mb-4 p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>
          {error}
          <button onClick={() => setError(null)} className="ml-3 underline cursor-pointer">Zavřít</button>
        </div>
      )}

      <LoadError error={metaError} onRetry={loadMeta} what="pobočky" />

      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA Bookings</strong><br/>
        <div>bookings: {bookings.length} zobrazeno / {total} celkem (strana {page}/{totalPages || 1})</div>
        <div>filtry: status={filters.statuses.length > 0 ? filters.statuses.join(',') : 'vše'}, payment={filters.paymentStatuses.length > 0 ? filters.paymentStatuses.join(',') : 'vše'}, kind={filters.kind || 'vše'}, search="{filters.search}", future={filters.futureOnly ? 'ano' : 'ne'}</div>
        <div>branches: {branches.length}, motos: {motos.length}</div>
        {(error || loadError) && <div style={{ color: '#dc2626' }}>ERROR: {error || loadError.message}</div>}
      </div>
      )}

      {view === 'odjezdy' ? (
        <PickupsReturns branchId={filters.branch || ''} />
      ) : view === 'kalendar' ? (
        <GlobalCalendar branchId={filters.branch || ''} branches={branches} />
      ) : loading ? (
        <Loading />
      ) : loadError ? (
        <LoadError error={loadError} onRetry={loadBookings} what="rezervace" />
      ) : (
        <>
          <div className="mb-2 text-sm" style={{ color: '#6b7280' }}>Nalezeno: <b style={{ color: '#1a2e22' }}>{plural(total, 'rezervace', 'rezervace', 'rezervací')}</b></div>
          <BookingsTable bookings={rows} navigate={navigate} fmtDateRange={fmtDateRange} paidTotals={paidTotals} scanStatus={scanStatus} appInstalls={appInstalls} setDeleteConfirm={setDeleteConfirm} setCancelTarget={setCancelTarget}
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
          message={`Opravdu chcete TRVALE smazat rezervaci #${deleteConfirm.id?.slice(-8).toUpperCase()} (${deleteConfirm.profiles?.full_name || 'zákazník'})? Tato akce je nevratná.`}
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
