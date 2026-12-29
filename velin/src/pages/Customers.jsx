import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import { useIsMobile } from '../hooks/useIsMobile'
import Pagination from '../components/ui/Pagination'
import { Loading, LoadError } from '../components/ui/States'
import { loadDocScans } from '../components/DocsStatusPills'
import { loadAppInstalls } from '../components/AppInstallBadge'
import { plural } from '../lib/format'
import CustomersBulkActionsModal from './CustomersBulkActionsModal'
import CustomersFilters from './customer/CustomersFilters'
import CustomersTable from './customer/CustomersTable'
import CustomerListMobile from './customer/CustomerListMobile'
import CustomerAddModal from './customer/CustomerAddModal'
import { loadCustomersPage, loadCustomerStats } from './customer/customersQuery'

const PER_PAGE = 25
const DEFAULT_FILTERS = {
  search: '', city: '', country: '', licenseGroups: [],
  regFrom: '', regTo: '', minBookings: '', maxBookings: '',
  registrationSource: '',
  sortBy: 'full_name', sortDir: 'asc'
}

export default function Customers() {
  const debugMode = useDebugMode()
  const navigate = useNavigate()
  // < 1024 px: místo 15sloupcové tabulky karty (CustomerListMobile); desktop beze změny
  const isMobile = useIsMobile()
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [showAdd, setShowAdd] = useState(false)
  const [showBulk, setShowBulk] = useState(false)
  // Map<id, row> — drží celé řádky napříč stránkami, aby hromadná akce zahrnula i výběr z jiných stránek
  const [selected, setSelected] = useState(new Map())
  const [scanStatus, setScanStatus] = useState({})      // fotky dokladů zákazníků na stránce (sloupec „Doklady“)
  const [appInstalls, setAppInstalls] = useState({})    // Map<user_id, …> — „má nainstalovanou appku"
  const [stats, setStats] = useState(null)              // údaje z rezervací; null = načítá se, { failed } = nepovedlo se
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('velin_customers_filters')
      if (saved) return { ...DEFAULT_FILTERS, ...JSON.parse(saved) }
    } catch {}
    return DEFAULT_FILTERS
  })
  useEffect(() => { try { localStorage.setItem('velin_customers_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])
  useEffect(() => { loadCustomers() }, [page, filters])

  // Pořadí odpovědí: starší dotaz nesmí přepsat výsledek novějšího filtru
  const seqRef = useRef(0)
  async function loadCustomers() {
    const seq = ++seqRef.current
    setLoading(true)
    setError(null)
    try {
      const { data, count } = await debugAction('customers.load', 'Customers', () => loadCustomersPage({ filters, page, perPage: PER_PAGE }), { page, filters })
      if (seq !== seqRef.current) return
      if (page > 1 && !data.length) { setPage(1); return }
      setCustomers(data)
      setTotal(count)
      const ids = data.map(c => c.id), mine = (fn) => (v) => { if (seq === seqRef.current) fn(v) }
      loadStats(ids, seq)
      loadDocScans(supabase, ids).then(mine(setScanStatus))
      loadAppInstalls(supabase, ids).then(mine(setAppInstalls)).catch(() => {})
    } catch (e) {
      if (seq !== seqRef.current) return
      if (page > 1 && e?.code === 'PGRST103') { setPage(1); return }
      setError(e); setCustomers([]); setTotal(0)
    } finally {
      if (seq === seqRef.current) setLoading(false)
    }
  }

  async function loadStats(ids, seq = seqRef.current) {
    setStats(null)
    const res = await loadCustomerStats(ids).catch(e => ({ failed: e }))
    if (seq === seqRef.current) setStats(res)
  }

  const totalPages = Math.ceil(total / PER_PAGE)
  const setF = (k, v) => { setPage(1); setFilters(f => ({ ...f, [k]: v })) }
  const resetFilters = () => { setPage(1); setFilters({ ...DEFAULT_FILTERS }); localStorage.removeItem('velin_customers_filters') }
  // Doklady se posuzují přes otevřené rezervace zákazníka — bez nich by výsledek mohl lhát
  const docsProps = (c) => ({ profile: c, userId: c.id, bookings: stats?.[c.id]?.bookings || [], scan: !stats ? undefined : stats.failed ? { failed: true } : scanStatus[c.id] })
  const list = {
    customers, selected, appInstalls, stats, docsProps,
    onOpen: cid => navigate(`/zakaznici/${cid}`),
    onToggle: (c, on) => { const next = new Map(selected); if (on) next.set(c.id, c); else next.delete(c.id); setSelected(next) },
    onToggleAll: on => { const next = new Map(selected); customers.forEach(c => on ? next.set(c.id, c) : next.delete(c.id)); setSelected(next) },
  }

  return (
    <div>
      <CustomersFilters filters={filters} setF={setF} onReset={resetFilters} selectedCount={selected.size}
        onBulk={() => setShowBulk(true)} onAdd={() => setShowAdd(true)} />

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA Customers</strong><br/>
        <div>profiles: {customers.length} zobrazeno / {total} celkem (strana {page}/{totalPages || 1})</div>
        <div>filtry: search="{filters.search}", city="{filters.city}", country={filters.country || 'vše'}, licenseGroups={filters.licenseGroups?.length > 0 ? filters.licenseGroups.join(',') : 'vše'}</div>
        <div>sort: {filters.sortBy} {filters.sortDir}, stats loaded: {stats && !stats.failed ? Object.keys(stats).length : 0} zákazníků</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {error.message}</div>}
      </div>
      )}

      {loading ? <Loading /> : error ? <LoadError error={error} onRetry={loadCustomers} what="zákazníky" /> : (
        <>
          <LoadError error={stats?.failed} onRetry={() => loadStats(customers.map(c => c.id))} what="rezervace zákazníků (počty, průměry a doklady)" />
          <div className="mb-2 text-sm" style={{ color: '#6b7280' }}>Nalezeno: <b style={{ color: '#1a2e22' }}>{plural(total, 'zákazník', 'zákazníci', 'zákazníků')}</b></div>
          {isMobile ? <CustomerListMobile {...list} /> : <CustomersTable {...list} />}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <CustomerAddModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); loadCustomers() }} />}

      <CustomersBulkActionsModal open={showBulk} onClose={() => { setShowBulk(false); setSelected(new Map()) }}
        selectedCustomers={[...selected.values()]}
        onUpdated={() => { loadCustomers() }} />
    </div>
  )
}
