import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import { Table, TRow, TH, TD } from '../components/ui/Table'
import Button from '../components/ui/Button'
import StatusBadge from '../components/ui/StatusBadge'
import SearchInput from '../components/ui/SearchInput'
import Pagination from '../components/ui/Pagination'
import Modal from '../components/ui/Modal'
import MotoActionModal from '../components/fleet/MotoActionModal'
import FleetBulkActionsModal from '../components/fleet/FleetBulkActionsModal'
import AddMotoModal from './FleetAddMotoModal'
import { useIsMobile } from '../hooks/useIsMobile'
import { FleetMobileFilters, FleetMobileCards, NextService } from './FleetListMobile'
import { fetchServiceDue, nearestDueByMoto } from '../lib/serviceBook'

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
  { value: 'utilization', label: 'Nejvíce vytížené' },
  { value: 'acquired_desc', label: 'Datum ↓ nejnovější' },
  { value: 'acquired_asc', label: 'Datum ↑ nejstarší' },
  { value: 'mileage_desc', label: 'Km ↓ nejvyšší' },
  { value: 'mileage_asc', label: 'Km ↑ nejnižší' },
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
  const [bookingCounts, setBookingCounts] = useState({})
  const [todayOccupied, setTodayOccupied] = useState(new Set())
  const [dateOccupied, setDateOccupied] = useState(new Set())
  const [missingAssetDocs, setMissingAssetDocs] = useState(new Set())

  useEffect(() => {
    loadBranches()
    loadBookingStats()
    loadAssetDocStatus()
  }, [])

  useEffect(() => {
    loadMotos()
  }, [page, filters])

  // Realtime: změna motorky (stav, pobočka, kóje) nebo servisního záznamu
  // (i z DB triggeru / cronu) → seznam se obnoví hned, bez reloadu stránky.
  const loadMotosRef = useRef(null)
  const [nextService, setNextService] = useState({})   // nejbližší servis podle km (stejná data jako sekce Servis)
  useEffect(() => { fetchServiceDue(null).then(d => setNextService(nearestDueByMoto(d))).catch(() => {}) }, [])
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

  useEffect(() => {
    if (filters.occupiedFrom && filters.occupiedTo) loadDateOccupied()
    else setDateOccupied(new Set())
  }, [filters.occupiedFrom, filters.occupiedTo])

  async function loadBranches() {
    try {
      const { data } = await supabase.from('branches').select('id, name').order('name')
      if (data) setBranches(data)
    } catch {
    }
  }

  async function loadBookingStats() {
    try {
      const today = new Date().toISOString().slice(0, 10)
      const { data: allBookings } = await supabase
        .from('bookings').select('moto_id, start_date, end_date')
        .in('status', ['pending', 'active', 'reserved'])
        // Testovací rezervace (obsazenost kalendáře) nepatří do statistik flotily
        .not('is_test', 'is', true)
      const counts = {}
      const todaySet = new Set()
      ;(allBookings || []).forEach(b => {
        if (!b.moto_id) return
        counts[b.moto_id] = (counts[b.moto_id] || 0) + 1
        const s = b.start_date?.split('T')[0], e = b.end_date?.split('T')[0]
        if (s && e && today >= s && today <= e) todaySet.add(b.moto_id)
      })
      setBookingCounts(counts)
      setTodayOccupied(todaySet)
    } catch {}
  }

  async function loadAssetDocStatus() {
    try {
      const { data } = await supabase.from('acc_long_term_assets')
        .select('motorcycle_id, missing_purchase_doc, invoice_number')
        .not('motorcycle_id', 'is', null)
      const missing = new Set()
      for (const a of (data || [])) {
        if (a.missing_purchase_doc || (!a.invoice_number && a.motorcycle_id)) {
          missing.add(a.motorcycle_id)
        }
      }
      setMissingAssetDocs(missing)
    } catch {}
  }

  async function loadDateOccupied() {
    try {
      // ZÁMĚRNĚ BEZ filtru is_test: testovací rezervace reálně blokují kalendář
      // motorky (moto-level overlap trigger je nezná) — filtr „volné v období"
      // musí ukazovat skutečnou dostupnost, jinak by admin zarezervoval kolizi.
      const { data } = await supabase
        .from('bookings').select('moto_id')
        .in('status', ['pending', 'active', 'reserved'])
        .lte('start_date', filters.occupiedTo)
        .gte('end_date', filters.occupiedFrom)
      setDateOccupied(new Set((data || []).map(b => b.moto_id)))
    } catch {}
  }

  async function loadMotos() {
    setLoading(true)
    setError(null)
    try {
      // Stav motorek dle termínu servisu řeší DB (sync_moto_service_status):
      // servis, který začíná dnes → maintenance; jen budoucí servis → active.
      try { await supabase.rpc('sync_moto_service_status') } catch {}
      const result = await debugAction('fleet.load', 'Fleet', () => {
        let query = supabase.from('motorcycles').select('*, branches(name), image_url, images', { count: 'exact' })
        if (filters.statuses?.length > 0) query = query.in('status', filters.statuses)
        else if (filters.status) query = query.eq('status', filters.status)
        if (filters.branch) query = query.eq('branch_id', filters.branch)
        if (filters.category) query = query.eq('category', filters.category)
        if (filters.search) query = query.or(`model.ilike.%${filters.search}%,spz.ilike.%${filters.search}%`)
        const sortMap = { model: 'model', manual: 'sort_order', acquired_desc: 'acquired_at', acquired_asc: 'acquired_at', mileage_desc: 'mileage', mileage_asc: 'mileage' }
        const sortCol = sortMap[filters.sort] || 'model'
        const sortAsc = filters.sort === 'mileage_asc' || filters.sort === 'acquired_asc' || filters.sort === 'model' || filters.sort === 'manual'
        let q = query.order(sortCol, { ascending: sortAsc, nullsFirst: false })
        if (filters.sort === 'manual') q = q.order('model', { ascending: true })
        return q.range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
      }, { page, filters })
      if (result?.error) throw result.error
      let data = result?.data || []
      // Auto-reactivate motorcycles past unavailable_until → active; skutečný
      // stav (active ⇄ maintenance) pak srovná DB RPC sync_moto_service_status
      // (motorka je „V servisu" JEN po dobu otevřeného servisu se service_date
      // <= dnes; budoucí servis ji nevyřazuje).
      const now = new Date().toISOString()
      const toReactivate = data.filter(m =>
        m.status === 'unavailable' && m.unavailable_until && m.unavailable_until <= now
      )
      for (const m of toReactivate) {
        await supabase.from('motorcycles').update({ status: 'active', unavailable_until: null, unavailable_reason: null }).eq('id', m.id)
        m.status = 'active'; m.unavailable_until = null; m.unavailable_reason = null
        try {
          await supabase.rpc('sync_moto_service_status', { p_moto_id: m.id })
          const { data: fresh } = await supabase.from('motorcycles').select('status').eq('id', m.id).maybeSingle()
          if (fresh?.status) m.status = fresh.status
        } catch {}
      }
      if (filters.occupiedToday) data = data.filter(m => todayOccupied.has(m.id))
      if (filters.occupiedFrom && filters.occupiedTo) data = data.filter(m => dateOccupied.has(m.id))
      if (filters.sort === 'utilization') data.sort((a, b) => (bookingCounts[b.id] || 0) - (bookingCounts[a.id] || 0))
      setMotos(data)
      setTotal(result?.count || 0)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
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
        <Button onClick={() => navigate('/flotila/obleceni')} className="w-full justify-center mb-4 min-h-[44px]">👕 Půjčení oblečení</Button>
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
          Reset
        </button>
        <div className="ml-auto flex items-center gap-2">
          <Button onClick={() => setShowBulk(true)} disabled={selected.size === 0}
            style={{ background: selected.size > 0 ? '#fde68a' : '#f1faf7', color: '#92400e', opacity: selected.size === 0 ? 0.5 : 1 }}>
            ☰ Hromadná správa{selected.size > 0 ? ` (${selected.size})` : ''}
          </Button>
          <Button onClick={() => navigate('/flotila/obleceni')}>👕 Půjčení oblečení</Button>
          <Button green onClick={() => setShowAdd(true)}>+ Nová motorka</Button>
        </div>
      </div>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>
          {error}
          <button onClick={loadMotos} className="ml-3 underline cursor-pointer">Zkusit znovu</button>
        </div>
      )}

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA Fleet</strong><br/>
        <div>motorcycles: {motos.length} zobrazeno / {total} celkem (strana {page}/{totalPages || 1})</div>
        <div>filtry: status={filters.statuses?.length > 0 ? filters.statuses.join(',') : 'vše'}, branch={filters.branch || 'vše'}, category={filters.category || 'vše'}, search="{filters.search}", sort={filters.sort}</div>
        <div>branches: {branches.length}, todayOccupied: {todayOccupied.size}, bookingCounts: {Object.keys(bookingCounts).length} motorek</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {error}</div>}
      </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-gd" />
        </div>
      ) : (
        <>
          {isMobile ? (
            <FleetMobileCards motos={motos} nextService={nextService} selected={selected} setSelected={setSelected} missingAssetDocs={missingAssetDocs}
              catLabels={CAT_LABELS} onOpen={m => navigate(`/flotila/${m.id}`)} onAction={setActionMoto} />
          ) : (
          <Table>
            <thead>
              <TRow header>
                <TH>
                  <input type="checkbox" className="accent-[#1a8a18] cursor-pointer" style={{ width: 16, height: 16 }}
                    checked={motos.length > 0 && motos.every(m => selected.has(m.id))}
                    onChange={e => {
                      const next = new Map(selected)
                      if (e.target.checked) motos.forEach(m => next.set(m.id, m))
                      else motos.forEach(m => next.delete(m.id))
                      setSelected(next)
                    }} />
                </TH>
                <TH>Foto</TH><TH>Model</TH><TH>SPZ</TH><TH>Kategorie</TH><TH>Pobočka</TH>
                <TH>Status</TH><TH>Cena/den</TH><TH>Km</TH><TH>Pořízeno</TH><TH>Další servis</TH><TH>Akce</TH>
              </TRow>
            </thead>
            <tbody>
              {motos.map(m => {
                const thumb = m.image_url || (m.images && m.images[0]) || null
                return (
                <tr
                  key={m.id}
                  onClick={() => navigate(`/flotila/${m.id}`)}
                  className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
                  style={{ borderBottom: '1px solid #d4e8e0', background: selected.has(m.id) ? '#fef9c3' : undefined }}
                >
                  <TD>
                    <input type="checkbox" className="accent-[#1a8a18] cursor-pointer" style={{ width: 16, height: 16 }}
                      checked={selected.has(m.id)}
                      onClick={e => e.stopPropagation()}
                      onChange={e => {
                        const next = new Map(selected)
                        if (e.target.checked) next.set(m.id, m); else next.delete(m.id)
                        setSelected(next)
                      }} />
                  </TD>
                  <TD>
                    {thumb ? (
                      <img src={thumb} alt={m.model} loading="lazy" decoding="async" style={{ width: 48, height: 36, objectFit: 'cover', borderRadius: 6, background: '#f1faf7' }} onError={e => { e.target.style.display = 'none'; e.target.parentElement.innerHTML = '<div style="width:48px;height:36px;border-radius:6px;background:#f1faf7;display:flex;align-items:center;justify-content:center;font-size:16px;color:#1a2e22">🏍️</div>' }} />
                    ) : (
                      <div style={{ width: 48, height: 36, borderRadius: 6, background: '#f1faf7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#1a2e22' }}>🏍️</div>
                    )}
                  </TD>
                  <TD bold>
                    {m.sort_order != null && (
                      <span className="mr-1.5 text-xs font-extrabold rounded" style={{ padding: '1px 5px', background: '#e8fde8', color: '#1a8a18' }} title="Pořadí zobrazení na webu">#{m.sort_order}</span>
                    )}
                    <span>{m.model}</span>
                    {missingAssetDocs.has(m.id) && (
                      <span className="ml-1 text-xs font-bold" style={{ color: '#dc2626' }} title="Chybí doklad o nabytí v majetku">!</span>
                    )}
                  </TD>
                  <TD mono>{m.spz}</TD>
                  <TD>{CAT_LABELS[m.category] || m.category || '—'}</TD>
                  <TD>{m.branches?.name || '—'}</TD>
                  <TD><StatusBadge status={m.status} /></TD>
                  <TD mono>{(() => {
                    const days = [m.price_mon, m.price_tue, m.price_wed, m.price_thu, m.price_fri, m.price_sat, m.price_sun].map(Number).filter(v => v > 0)
                    if (!days.length) return <span style={{ color: '#9ca3af' }}>—</span>
                    const min = Math.min(...days), max = Math.max(...days)
                    return min === max
                      ? `${min.toLocaleString('cs-CZ')} Kč`
                      : `${min.toLocaleString('cs-CZ')}–${max.toLocaleString('cs-CZ')} Kč`
                  })()}</TD>
                  <TD mono>{m.mileage != null ? `${m.mileage.toLocaleString('cs-CZ')}${m.tracking_unit === 'mh' ? ' MH' : ''}` : '—'}</TD>
                  <TD>{m.acquired_at ? new Date(m.acquired_at).toLocaleDateString('cs-CZ') : '—'}</TD>
                  <TD><NextService due={nextService[m.id]} /></TD>
                  <TD>
                    <button
                      onClick={e => { e.stopPropagation(); setActionMoto(m) }}
                      className="rounded-btn text-sm font-extrabold uppercase cursor-pointer"
                      style={{ padding: '4px 10px', background: '#dbeafe', color: '#2563eb', border: 'none' }}>
                      Správa
                    </button>
                  </TD>
                </tr>
                )
              })}
              {motos.length === 0 && (
                <TRow><TD>Žádné motorky</TD></TRow>
              )}
            </tbody>
          </Table>
          )}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <AddMotoModal branches={branches} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); loadMotos() }} />}
      <MotoActionModal open={!!actionMoto} moto={actionMoto} onClose={() => setActionMoto(null)} onUpdated={() => { loadMotos(); setActionMoto(null) }} />
      <FleetBulkActionsModal open={showBulk} onClose={() => { setShowBulk(false); setSelected(new Map()) }}
        selectedMotos={[...selected.values()]}
        onUpdated={() => { loadMotos(); loadBookingStats() }} />
    </div>
  )
}

function CheckboxFilterGroup({ label, values, onChange, options }) {
  const toggle = val => {
    if (values.includes(val)) onChange(values.filter(v => v !== val))
    else onChange([...values, val])
  }
  return (
    <div className="flex items-center gap-1 flex-wrap rounded-btn"
      style={{ padding: '4px 10px', background: values.length > 0 ? '#e8fde8' : '#f1faf7', border: '1px solid #d4e8e0' }}>
      <span className="text-sm font-extrabold uppercase tracking-wide mr-1" style={{ color: '#1a2e22' }}>{label}:</span>
      {options.map(o => (
        <label key={o.value} className="flex items-center gap-1 cursor-pointer"
          style={{ padding: '3px 6px', borderRadius: 6, background: values.includes(o.value) ? '#74FB71' : 'transparent' }}>
          <input type="checkbox" checked={values.includes(o.value)} onChange={() => toggle(o.value)}
            className="accent-[#1a8a18]" style={{ width: 14, height: 14 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22', whiteSpace: 'nowrap' }}>{o.label}</span>
        </label>
      ))}
    </div>
  )
}

function FilterSelect({ value, onChange, options }) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none"
      style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}
    >
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

// AddMotoModal moved to ./FleetAddMotoModal.jsx
