import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import BulkActionsBar from '../components/ui/BulkActionsBar'
import { exportToCsv } from '../lib/bulkActions'
import { useDebugMode } from '../hooks/useDebugMode'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'
import Button from '../components/ui/Button'
import SearchInput from '../components/ui/SearchInput'
import Pagination from '../components/ui/Pagination'
import { Loading, Empty, LoadError } from '../components/ui/States'
import { SkuConventionInfo } from '../components/ui/SkuTag'
import { plural } from '../lib/format'
import { CATEGORIES, categoryLabel, countLow, isLow, loadStock } from './stock/stockItems'
import { CheckboxFilterGroup, ResetFilters } from './stock/FilterParts'
import { bulkWrite, useRows, useSelection, useStoredFilters } from './stock/listState'
import StockInventoryCards from './stock/StockInventoryCards'
import StockTable from './stock/StockTable'
import AddItemModal from './stock/AddItemModal'
import IssueToBranchModal from './stock/IssueToBranchModal'

const NO_FILTERS = { search: '', category: '', stocks: [] }

// Centrální sklad (Sklad a výbava → Sklad): co je na skladě, co je pod minimem, výdej na pobočku.
export default function Inventory() {
  const debugMode = useDebugMode()
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const isPhone = useMediaQuery('(max-width: 639px)')
  const { filters, change, reset, page, setPage } = useStoredFilters('velin_inventory_filters', NO_FILTERS)
  const { rows: items, total, totalPages, loading, error, reload } = useRows(() => loadStock(filters, page), [filters, page], setPage)
  const sel = useSelection(items)
  const [low, setLow] = useState(null) // kolik je pod minimem; null = nezjištěno
  const [showAdd, setShowAdd] = useState(false)
  const [issueItem, setIssueItem] = useState(null)

  useEffect(() => { let live = true; countLow().then(n => { if (live) setLow(n) }, () => { if (live) setLow(null) }); return () => { live = false } }, [items])

  const filtered = !!(filters.search || filters.category || filters.stocks?.length)
  const list = { items, selectedIds: sel.selectedIds, setSelectedIds: sel.setSelectedIds, onOpen: item => navigate(`/sklady/${item.id}`), onIssue: setIssueItem }

  async function removeSelected() {
    const names = sel.picked.slice(0, 5).map(i => `${i.name || '?'} (${i.stock ?? 0} ks)`).join(', ')
    if (await bulkWrite('inventory', sel, null, 'inventory_bulk_deleted', {
      text: `Trvale smazat ${plural(sel.ids.length, 'položku', 'položky', 'položek')} skladu?\n${names}${sel.ids.length > 5 ? ' …' : ''}\nTato akce je nevratná.`,
      title: 'Smazat položky', danger: true, confirmLabel: 'Smazat',
    })) reload()
  }

  const exportSelected = () => exportToCsv('sklad', [
    { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Název' },
    { key: 'category', label: 'Kategorie', format: v => categoryLabel(v) }, { key: 'stock', label: 'Na skladě' },
    { key: 'min_stock', label: 'Minimum' }, { key: 'unit_price', label: 'Cena/ks' },
    { key: 'suppliers', label: 'Dodavatel', format: (_, r) => r.suppliers?.name || '' },
  ], sel.picked)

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
        {filtered && <ResetFilters onClick={reset} />}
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

      {error ? <LoadError error={error} what="sklad" onRetry={() => reload()} /> : loading ? <Loading /> : (
        <>
          <BulkActionsBar count={sel.ids.length} onClear={sel.clear} actions={[
            { label: 'Export CSV', icon: '⬇', onClick: exportSelected },
            { label: 'Smazat', icon: '🗑', danger: true, onClick: removeSelected },
          ]} />
          {items.length === 0
            ? <Empty hint={filtered ? 'Zkuste upravit nebo zrušit filtry.' : 'Položky přibudou naskladněním dokladu nebo tlačítkem „+ Nová položka“.'}>{filtered ? 'Filtru neodpovídá žádná položka.' : 'Sklad je prázdný.'}</Empty>
            : isMobile ? <StockInventoryCards {...list} /> : <StockTable {...list} />}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <AddItemModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); reload() }} />}
      {issueItem && <IssueToBranchModal item={issueItem} onClose={() => setIssueItem(null)} onSaved={() => { setIssueItem(null); reload() }} />}
    </div>
  )
}
