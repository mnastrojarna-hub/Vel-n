import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import BulkActionsBar from '../components/ui/BulkActionsBar'
import { exportToCsv, bulkDelete } from '../lib/bulkActions'
import { useDebugMode } from '../hooks/useDebugMode'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'
import Button from '../components/ui/Button'
import SearchInput from '../components/ui/SearchInput'
import Pagination from '../components/ui/Pagination'
import { Loading, Empty, LoadError } from '../components/ui/States'
import { SkuConventionInfo } from '../components/ui/SkuTag'
import { ask, tell } from '../lib/ask'
import { staffErr } from '../lib/staffError'
import { plural } from '../lib/format'
import { CATEGORIES, PER_PAGE, categoryLabel, countLow, isLow, loadStock } from './stock/stockItems'
import { CheckboxFilterGroup, ResetFilters } from './stock/FilterParts'
import StockInventoryCards from './stock/StockInventoryCards'
import StockTable from './stock/StockTable'
import AddItemModal from './stock/AddItemModal'
import IssueToBranchModal from './stock/IssueToBranchModal'

const LS_KEY = 'velin_inventory_filters'
const NO_FILTERS = { search: '', category: '', stocks: [] }

// Centrální sklad (Sklad a výbava → Sklad): co je na skladě, co je pod minimem, výdej na pobočku.
export default function Inventory() {
  const debugMode = useDebugMode()
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const isPhone = useMediaQuery('(max-width: 639px)')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [low, setLow] = useState(null) // null = nezjištěno
  const [filters, setFilters] = useState(() => {
    try { return { ...NO_FILTERS, ...JSON.parse(localStorage.getItem(LS_KEY) || '{}') } } catch { return NO_FILTERS }
  })
  const [showAdd, setShowAdd] = useState(false)
  const [selected, setSelected] = useState(() => new Map()) // id → položka; výběr drží i přes strany
  const [issueItem, setIssueItem] = useState(null)
  const turn = useRef(0)

  useEffect(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(filters)) } catch { /* plné nebo blokované úložiště */ } }, [filters])
  useEffect(() => { load() }, [page, filters])   // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    const mine = ++turn.current
    setLoading(true); setError(null)
    countLow().then(n => { if (mine === turn.current) setLow(n) }, () => { if (mine === turn.current) setLow(null) })
    try {
      const r = await loadStock(filters, page)
      if (mine !== turn.current) return   // mezitím se filtr změnil — stará odpověď se zahodí
      setItems(r.items); setTotal(r.total)
    } catch (e) { if (mine === turn.current) setError(e) }
    if (mine === turn.current) setLoading(false)
  }

  const change = (patch) => { setPage(1); setFilters(f => ({ ...f, ...patch })) }
  const totalPages = Math.ceil(total / PER_PAGE)
  const filtered = !!(filters.search || filters.category || filters.stocks?.length)
  const selectedIds = new Set(selected.keys())
  const setSelectedIds = (ids) => setSelected(prev => {
    const known = new Map([...prev, ...items.map(i => [i.id, i])])
    return new Map([...ids].map(id => [id, known.get(id)]))
  })
  const list = { items, selectedIds, setSelectedIds, onOpen: item => navigate(`/sklady/${item.id}`), onIssue: setIssueItem }

  async function removeSelected() {
    const ids = [...selected.keys()]
    const names = [...selected.values()].slice(0, 5).map(i => `${i?.name || '?'} (${i?.stock ?? 0} ks)`).join(', ')
    if (!(await ask(`Trvale smazat ${plural(ids.length, 'položku', 'položky', 'položek')} skladu?\n${names}${ids.length > 5 ? ' …' : ''}\nTato akce je nevratná.`, { title: 'Smazat položky', danger: true, confirmLabel: 'Smazat' }))) return
    const r = await bulkDelete('inventory', ids, 'inventory_bulk_deleted')
    if (r.error) await tell(staffErr(r.error, 'Položky se nepodařilo smazat.'), { danger: true })
    else setSelected(new Map())
    load()
  }

  const exportSelected = () => exportToCsv('sklad', [
    { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Název' },
    { key: 'category', label: 'Kategorie', format: v => categoryLabel(v) }, { key: 'stock', label: 'Na skladě' },
    { key: 'min_stock', label: 'Minimum' }, { key: 'unit_price', label: 'Cena/ks' },
    { key: 'suppliers', label: 'Dodavatel', format: (_, r) => r.suppliers?.name || '' },
  ], [...selected.values()].filter(Boolean))

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <SearchInput fullWidth={isPhone} value={filters.search} onChange={v => change({ search: v })} placeholder="Hledat SKU, název…" />
        <select value={filters.category} onChange={e => change({ category: e.target.value })} aria-label="Kategorie"
          className="rounded-btn text-sm font-bold outline-none cursor-pointer max-lg:min-h-[40px]"
          style={{ padding: '8px 12px', background: filters.category ? '#e8fde8' : '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="">Všechny kategorie</option>
          {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <CheckboxFilterGroup label="Zásoby" values={filters.stocks || []} onChange={v => change({ stocks: v })}
          options={[{ value: 'low', label: low ? `Pod minimem (${low})` : 'Pod minimem' }, { value: 'ok', label: 'Dostatečné' }]} />
        {filtered && <ResetFilters onClick={() => change(NO_FILTERS)} />}
        {/* telefon a tablet: vlastní řádek zarovnaný vlevo, nápověda ke SKU se pak vejde na displej */}
        <div className="ml-auto flex items-center gap-2 max-lg:ml-0 max-lg:w-full max-lg:justify-between">
          <SkuConventionInfo />
          <Button green onClick={() => setShowAdd(true)}>+ Nová položka</Button>
        </div>
      </div>

      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Sklad</strong>
          <div>zobrazeno {items.length} z {total} (strana {page}/{totalPages || 1}), pod minimem {items.filter(isLow).length} na straně / {low ?? '?'} celkem</div>
          <div>filtry: {JSON.stringify(filters)}</div>
        </div>
      )}

      {error ? <LoadError error={error} what="sklad" onRetry={load} /> : loading ? <Loading /> : (
        <>
          <BulkActionsBar count={selected.size} onClear={() => setSelected(new Map())} actions={[
            { label: 'Export CSV', icon: '⬇', onClick: exportSelected },
            { label: 'Smazat', icon: '🗑', danger: true, onClick: removeSelected },
          ]} />
          {items.length === 0
            ? <Empty hint={filtered ? 'Zkuste upravit nebo zrušit filtry.' : 'Položky přibudou naskladněním dokladu nebo tlačítkem „+ Nová položka“.'}>{filtered ? 'Filtru neodpovídá žádná položka.' : 'Sklad je prázdný.'}</Empty>
            : isMobile ? <StockInventoryCards {...list} /> : <StockTable {...list} />}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <AddItemModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load() }} />}
      {issueItem && <IssueToBranchModal item={issueItem} onClose={() => setIssueItem(null)} onSaved={() => { setIssueItem(null); load() }} />}
    </div>
  )
}
