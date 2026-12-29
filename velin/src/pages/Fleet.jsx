import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import Button from '../components/ui/Button'
import SearchInput from '../components/ui/SearchInput'
import Pagination from '../components/ui/Pagination'
import MotoActionModal from '../components/fleet/MotoActionModal'
import FleetBulkActionsModal from '../components/fleet/FleetBulkActionsModal'
import AddMotoModal from './FleetAddMotoModal'
import { useIsMobile } from '../hooks/useIsMobile'
import { FleetMobileFilters, FleetMobileCards } from './FleetListMobile'
import FleetTable from '../components/fleet/FleetTable'
import { loadFleetPage, loadUtilization } from '../components/fleet/fleetListQuery'
import { CheckboxFilterGroup, FilterSelect } from './booking/BookingsFilters'
import { Loading, LoadError } from '../components/ui/States'
import { fetchServiceDue, nearestDueByMoto } from '../lib/serviceBook'
import { localIso } from '../lib/localDate'
import { plural } from '../lib/format'

const PER_PAGE = 25

const CATEGORIES = [
  { value: 'cestovni', label: 'Cestovní' },
  { value: 'sportovni', label: 'Sportovní' },
  { value: 'naked', label: 'Naked' },
  { value: 'supermoto', label: 'Supermoto' },
  { value: 'chopper', label: 'Chopper' },
  { value: 'scootery', label: 'Skútry' },
  { value: 'detske', label: 'Dětské' },
  { value: 'ostatni', label: 'Ostatní (přívěs…)' },
]

const STATUS_OPTIONS = [{ value: 'active', label: 'Aktivní' }, { value: 'maintenance', label: 'V servisu' }, { value: 'unavailable', label: 'Dočasně vyřazené' }, { value: 'retired', label: 'Trvale vyřazené' }]
const SORT_OPTIONS = [
  { value: 'model', label: 'Dle názvu' },
  { value: 'manual', label: 'Dle pořadí (ruční)' },
  { value: 'utilization', label: 'Nejvíce vytížené (90 dní)' },
  { value: 'acquired_desc', label: 'Datum ↓ nejnovější' },
  { value: 'acquired_asc', label: 'Datum ↑ nejstarší' },
  { value: 'mileage_desc', label: 'Nájezd ↓ nejvyšší' },
  { value: 'mileage_asc', label: 'Nájezd ↑ nejnižší' },
]

const CAT_LABELS = { cestovni: 'Cestovní', sportovni: 'Sportovní', naked: 'Naked', supermoto: 'Supermoto', chopper: 'Chopper', scootery: 'Skútry', detske: 'Dětské', ostatni: 'Ostatní' }

export default function Fleet() {
  const debugMode = useDebugMode()
  const navigate = useNavigate()
  // Telefon + tablet (≤ 1023 px): skládací filtry a karty místo tabulky; desktop beze změny.
  const isMobile = useIsMobile()
  const [motos, setMotos] = useState([])
  const [branches, setBranches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const defaultFilters = { statuses: [], branch: '', category: '', search: '', sort: 'model', occupiedToday: false, occupiedFrom: '', occupiedTo: '' }
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('velin_fleet_filters')
      if (saved) return { ...defaultFilters, ...JSON.parse(saved) }
    } catch {}
    return defaultFilters
  })
  useEffect(() => { try { localStorage.setItem('velin_fleet_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])
  const [showAdd, setShowAdd] = useState(false)
  const [showBulk, setShowBulk] = useState(false)
  // Map<id, row> — drží celé řádky napříč stránkami, aby hromadná akce zahrnula i výběr z jiných stránek
  const [selected, setSelected] = useState(new Map())
  const [actionMoto, setActionMoto] = useState(null)
  const [util, setUtil] = useState(null)               // vytížení za 90 dní; null = počítá se, false = nepovedlo se
  const [nextService, setNextService] = useState(null)   // nejbližší servis podle km (stejná data jako sekce Servis)
  const [extrasError, setExtrasError] = useState(null)   // pobočky, vytížení, servis, doklady k majetku
  const [missingAssetDocs, setMissingAssetDocs] = useState(new Set())

  useEffect(() => { loadExtras() }, [])
  useEffect(() => { loadMotos() }, [page, filters])

  // Vytížení se počítá jednou na pozadí; řazení „Nejvíce vytížené“ na stejný výpočet počká.
  const utilRef = useRef(null)
  const getUtil = () => (utilRef.current ||= loadUtilization().catch(e => { utilRef.current = null; throw e }))

  // Doplňky seznamu — jejich výpadek seznam motorek neblokuje, ale musí být vidět (prázdná buňka by lhala)
  async function loadExtras() {
    setExtrasError(null)
    const fail = (what) => (e) => { setExtrasError(prev => ({ error: e, what: prev ? `${prev.what}, ${what}` : what })) }
    supabase.from('branches').select('id, name').order('name').then(({ data, error: e }) => (e ? fail('pobočky')(e) : setBranches(data || [])))
    getUtil().then(setUtil).catch(e => { setUtil(false); fail('vytížení')(e) })
    fetchServiceDue(null).then(d => setNextService(nearestDueByMoto(d))).catch(fail('termíny servisu'))
    loadAssetDocStatus().catch(fail('doklady k majetku'))
  }

  // Realtime: změna motorky (stav, pobočka, kóje) nebo servisního záznamu
  // (i z DB triggeru / cronu) → seznam se obnoví hned, bez reloadu stránky.
  const loadMotosRef = useRef(null)
  useEffect(() => { loadMotosRef.current = loadMotos })
  useEffect(() => {
    let timer = null
    const bump = () => { clearTimeout(timer); timer = setTimeout(() => { loadMotosRef.current?.() }, 600) }
    const channel = supabase.channel('fleet-list-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'motorcycles' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_log' }, bump)
      .subscribe()
    return () => { clearTimeout(timer); supabase.removeChannel(channel) }
  }, [])

  async function loadAssetDocStatus() {
    const { data, error: e } = await supabase.from('acc_long_term_assets')
      .select('motorcycle_id, missing_purchase_doc, invoice_number')
      .not('motorcycle_id', 'is', null)
    if (e) throw e
    setMissingAssetDocs(new Set((data || []).filter(a => a.missing_purchase_doc || !a.invoice_number).map(a => a.motorcycle_id)))
  }

  // Pořadí odpovědí: starší dotaz nesmí přepsat výsledek novějšího filtru
  const seqRef = useRef(0)
  async function loadMotos() {
    const seq = ++seqRef.current
    setLoading(true)
    setError(null)
    try {
      // Stav motorek drží server: servis (sync_moto_service_status) i návrat po „nedostupná do“ (velin_upkeep), každých 10 minut.
      const { data, count } = await debugAction('fleet.load', 'Fleet', () =>
        loadFleetPage({ filters, page, perPage: PER_PAGE, todayIso: localIso(), getUtil }), { page, filters })
      if (seq !== seqRef.current) return
      if (page > 1 && !data.length) { setPage(1); return }   // stránka za koncem seznamu
      setMotos(data)
      setTotal(count)
    } catch (e) {
      if (seq !== seqRef.current) return
      if (page > 1 && e?.code === 'PGRST103') { setPage(1); return }
      setError(e); setMotos([]); setTotal(0)
    } finally {
      if (seq === seqRef.current) setLoading(false)
    }
  }

  const totalPages = Math.ceil(total / PER_PAGE)

  const resetFilters = () => { setPage(1); setFilters({ ...defaultFilters }); localStorage.removeItem('velin_fleet_filters') }

  return (
    <div>
      {isMobile ? (
        <>
        <FleetMobileFilters filters={filters} update={patch => { setPage(1); setFilters(f => ({ ...f, ...patch })) }} onReset={resetFilters}
          branches={branches} categories={CATEGORIES} statusOptions={STATUS_OPTIONS} sortOptions={SORT_OPTIONS}
          selectedCount={selected.size} onBulk={() => setShowBulk(true)} onAdd={() => setShowAdd(true)} />
        <Button onClick={() => navigate('/flotila/obleceni')} className="w-full justify-center mb-4 min-h-[44px]">👕 Půjčení výbavy</Button>
        </>
      ) : (
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <SearchInput
          value={filters.search}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }}
          placeholder="Hledat model, SPZ…"
        />
        <CheckboxFilterGroup label="Stav" values={filters.statuses || []}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, statuses: v })) }}
          options={STATUS_OPTIONS} />
        <FilterSelect
          value={filters.branch}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, branch: v })) }}
          options={[
            { value: '', label: 'Všechny pobočky' },
            ...branches.map(b => ({ value: b.id, label: b.name })),
          ]}
        />
        <FilterSelect
          value={filters.category}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, category: v })) }}
          options={[
            { value: '', label: 'Všechny kategorie' },
            ...CATEGORIES,
          ]}
        />
        <FilterSelect
          value={filters.sort}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, sort: v })) }}
          options={SORT_OPTIONS}
        />
        <label className="flex items-center gap-1.5 cursor-pointer rounded-btn text-sm font-extrabold uppercase tracking-wide"
          style={{ padding: '8px 14px', background: filters.occupiedToday ? '#74FB71' : '#f1faf7', border: '1px solid #d4e8e0', color: filters.occupiedToday ? '#1a2e22' : '#1a2e22' }}>
          <input type="checkbox" checked={filters.occupiedToday} onChange={e => { setPage(1); setFilters(f => ({ ...f, occupiedToday: e.target.checked })) }} className="accent-[#1a8a18]" />
          Dnes obsazené
        </label>
        <div className="flex items-center gap-1">
          <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Od</span>
          <input type="date" value={filters.occupiedFrom} onChange={e => { setPage(1); setFilters(f => ({ ...f, occupiedFrom: e.target.value })) }}
            className="rounded-btn text-sm outline-none cursor-pointer"
            style={{ padding: '7px 10px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }} />
          <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Do</span>
          <input type="date" value={filters.occupiedTo} onChange={e => { setPage(1); setFilters(f => ({ ...f, occupiedTo: e.target.value })) }}
            className="rounded-btn text-sm outline-none cursor-pointer"
            style={{ padding: '7px 10px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }} />
        </div>
        <button onClick={resetFilters}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
          style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
          Zrušit filtry
        </button>
        <div className="ml-auto flex items-center gap-2">
          <Button onClick={() => setShowBulk(true)} disabled={selected.size === 0}
            style={{ background: selected.size > 0 ? '#fde68a' : '#f1faf7', color: '#92400e', opacity: selected.size === 0 ? 0.5 : 1 }}>
            ☰ Hromadná správa{selected.size > 0 ? ` (${selected.size})` : ''}
          </Button>
          <Button onClick={() => navigate('/flotila/obleceni')}>👕 Půjčení výbavy</Button>
          <Button green onClick={() => setShowAdd(true)}>+ Nová motorka</Button>
        </div>
      </div>
      )}

      <LoadError error={extrasError?.error} what={extrasError?.what} onRetry={loadExtras} />

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA Fleet</strong><br/>
        <div>motorcycles: {motos.length} zobrazeno / {total} celkem (strana {page}/{totalPages || 1})</div>
        <div>filtry: status={filters.statuses?.length > 0 ? filters.statuses.join(',') : 'vše'}, branch={filters.branch || 'vše'}, category={filters.category || 'vše'}, search="{filters.search}", sort={filters.sort}</div>
        <div>branches: {branches.length}, vytížení: {util ? Object.keys(util).length : '—'} motorek</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {error.message}</div>}
      </div>
      )}

      {loading ? <Loading /> : error ? <LoadError error={error} onRetry={loadMotos} what="motorky" /> : (
        <>
          <div className="mb-2 text-sm" style={{ color: '#6b7280' }}>Nalezeno: <b style={{ color: '#1a2e22' }}>{plural(total, 'motorka', 'motorky', 'motorek')}</b>
            {total === 0 && filters.search && !filters.statuses?.length && ' — trvale vyřazené motorky se ukážou po zaškrtnutí Stav → Trvale vyřazené'}</div>
          {isMobile ? (
            <FleetMobileCards motos={motos} util={util} nextService={nextService} selected={selected} setSelected={setSelected} missingAssetDocs={missingAssetDocs}
              catLabels={CAT_LABELS} onOpen={m => navigate(`/flotila/${m.id}`)} onAction={setActionMoto} />
          ) : (
            <FleetTable motos={motos} util={util} nextService={nextService} selected={selected} setSelected={setSelected} missingAssetDocs={missingAssetDocs}
              catLabels={CAT_LABELS} onOpen={m => navigate(`/flotila/${m.id}`)} onAction={setActionMoto} />
          )}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <AddMotoModal branches={branches} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); loadMotos() }} />}
      <MotoActionModal open={!!actionMoto} moto={actionMoto} onClose={() => setActionMoto(null)} onUpdated={() => { loadMotos(); setActionMoto(null) }} />
      <FleetBulkActionsModal open={showBulk} onClose={() => { setShowBulk(false); setSelected(new Map()) }}
        selectedMotos={[...selected.values()]}
        onUpdated={loadMotos} />
    </div>
  )
}
