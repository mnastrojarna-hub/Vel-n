import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { czk, dateText, dateTimeText, plural } from '../../lib/format'
import { exportToCsv, bulkUpdate, bulkDelete } from '../../lib/bulkActions'
import { useDebugMode } from '../../hooks/useDebugMode'
import { useMediaQuery } from '../../hooks/useIsMobile'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Pagination from '../../components/ui/Pagination'
import SearchInput from '../../components/ui/SearchInput'
import BulkActionsBar from '../../components/ui/BulkActionsBar'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { CheckboxFilterGroup, ResetFilters } from '../stock/FilterParts'
import { cleanSearch } from '../stock/stockItems'
import { useSelection } from '../stock/useSelection'
import { StackSelectAll, StackRowCheck } from './EshopStackChecks'
import { PAYMENT_LABELS, PaymentPill, STATUS_LABELS, StatusPill } from './ShopOrderParts'
import NewShopOrderModal from './NewShopOrderModal'
import ShopOrderDetail from './ShopOrderDetail'

const PER_PAGE = 25
const LS_KEY = 'velin_shoporders_filters'
const NO_FILTERS = { search: '', statuses: [] }
const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))
const count3 = (n) => plural(n, 'objednávku', 'objednávky', 'objednávek')

export default function ShopOrdersTab() {
  const debugMode = useDebugMode()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [filters, setFilters] = useState(() => {
    try { return { ...NO_FILTERS, ...JSON.parse(localStorage.getItem(LS_KEY) || '{}') } } catch { return NO_FILTERS }
  })
  const [detail, setDetail] = useState(null)
  const [showAdd, setShowAdd] = useState(false)
  const sel = useSelection(orders)
  const isPhone = useMediaQuery('(max-width: 767px)')
  const turn = useRef(0)
  const reload = useRef(null)

  useEffect(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(filters)) } catch { /* plné nebo blokované úložiště */ } }, [filters])
  useEffect(() => { load() }, [page, filters])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload.current = () => load(true) })
  // změna objednávky odjinud → tichá obnova právě zobrazené strany
  useEffect(() => {
    const channel = supabase.channel('shop-orders-changes').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'shop_orders' }, () => reload.current?.()).subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  async function load(quiet = false) {
    const mine = ++turn.current
    if (!quiet) setLoading(true)
    setError(null)
    let q = supabase.from('shop_orders').select('*', { count: 'exact' }).order('created_at', { ascending: false })
    if (filters.statuses?.length > 0) q = q.in('status', filters.statuses)
    const s = cleanSearch(filters.search)
    if (s) q = q.or(`order_number.ilike.%${s}%,customer_name.ilike.%${s}%,customer_email.ilike.%${s}%`)
    const { data, count, error: err } = await q.range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
    if (mine !== turn.current) return
    if (err) setError(err); else { setOrders(data || []); setTotal(count || 0) }
    setLoading(false)
  }

  const change = (patch) => { setPage(1); setFilters(f => ({ ...f, ...patch })) }
  const filtered = !!(filters.search || filters.statuses?.length)
  const totalPages = Math.ceil(total / PER_PAGE)

  async function bulk(patch, audit, question) {
    if (question && !(await ask(question.text, question))) return
    const r = patch ? await bulkUpdate('shop_orders', sel.ids, patch, audit) : await bulkDelete('shop_orders', sel.ids, audit)
    if (r.error) await tell(staffErr(r.error, 'Změna se nepodařila.'), { danger: true }); else sel.clear()
    load()
  }
  const n = count3(sel.ids.length)
  const bulkActions = [
    { label: 'Potvrdit', icon: '✓', onClick: () => bulk({ status: 'confirmed', confirmed_at: new Date().toISOString() }, 'shop_orders_bulk_confirmed') },
    { label: 'Odesláno', icon: '📦', onClick: () => bulk({ status: 'shipped' }, 'shop_orders_bulk_shipped') },
    { label: 'Doručeno', icon: '✅', onClick: () => bulk({ status: 'delivered' }, 'shop_orders_bulk_delivered') },
    { label: 'Zrušit objednávky', icon: '✗', onClick: () => bulk({ status: 'cancelled' }, 'shop_orders_bulk_cancelled', { text: `Zrušit ${n}?`, title: 'Zrušit objednávky', danger: true, confirmLabel: 'Ano, zrušit' }) },
    { label: 'Označit zaplaceno', icon: '💰', onClick: () => bulk({ payment_status: 'paid' }, 'shop_orders_bulk_paid', { text: `Potvrdit, že ${plural(sel.ids.length, 'objednávka je zaplacená', 'objednávky jsou zaplacené', 'objednávek je zaplacených')}?`, title: 'Označit zaplaceno', confirmLabel: 'Ano, je zaplaceno' }) },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('objednavky-eshop', [
      { key: 'order_number', label: 'Číslo' }, { key: 'customer_name', label: 'Zákazník' }, { key: 'customer_email', label: 'E-mail' },
      { key: 'created_at', label: 'Datum', format: v => v ? dateTimeText(v) : '' }, { key: 'total', label: 'Celkem' },
      { key: 'payment_status', label: 'Platba', format: v => PAYMENT_LABELS[v] || v || '' }, { key: 'status', label: 'Stav', format: v => STATUS_LABELS[v] || v || '' },
    ], sel.picked) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => bulk(null, 'shop_orders_bulk_deleted', { text: `Trvale smazat ${n}?\nTato akce je nevratná.`, title: 'Smazat objednávky', danger: true, confirmLabel: 'Smazat' }) },
  ]

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <SearchInput value={filters.search || ''} onChange={v => change({ search: v })} placeholder="Hledat objednávku…" fullWidth={isPhone} />
        <CheckboxFilterGroup label="Stav" values={filters.statuses || []} onChange={v => change({ statuses: v })} options={STATUS_OPTIONS} />
        {filtered && <ResetFilters onClick={() => change(NO_FILTERS)} />}
        <div className="ml-auto"><Button green onClick={() => setShowAdd(true)}>+ Nová objednávka</Button></div>
      </div>

      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Objednávky e-shopu</strong>
          <div>zobrazeno {orders.length} z {total} (strana {page}/{totalPages || 1}), filtry: {JSON.stringify(filters)}</div>
        </div>)}

      {error ? <LoadError error={error} what="objednávky zákazníků" onRetry={() => load()} /> : loading ? <Loading /> : (
        <>
          <BulkActionsBar count={sel.ids.length} onClear={sel.clear} actions={bulkActions} />
          {orders.length === 0 ? <Empty hint={filtered ? 'Zkuste upravit nebo zrušit filtry.' : null}>{filtered ? 'Filtru neodpovídá žádná objednávka.' : 'Zatím žádné objednávky.'}</Empty> : (
            <Table stack>
              <thead><TRow header>
                <TH><StackSelectAll items={orders} selectedIds={sel.selectedIds} setSelectedIds={sel.setSelectedIds} /></TH>
                <TH>Číslo</TH><TH>Zákazník</TH><TH>Datum</TH><TH>Celkem</TH><TH>Platba</TH><TH>Stav</TH>
              </TRow></thead>
              <tbody>
                {orders.map(o => (
                  <tr key={o.id} onClick={() => setDetail(o)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
                    style={{ borderBottom: '1px solid #d4e8e0', background: sel.selectedIds.has(o.id) ? '#fef9c3' : undefined }}>
                    <TD label=""><StackRowCheck id={o.id} selectedIds={sel.selectedIds} setSelectedIds={sel.setSelectedIds} /></TD>
                    <TD mono bold>{o.order_number}</TD><TD>{o.customer_name || o.customer_email || '—'}</TD><TD>{dateText(o.created_at)}</TD><TD bold>{czk(o.total)}</TD>
                    <TD><PaymentPill status={o.payment_status} /></TD><TD><StatusPill status={o.status} /></TD>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <NewShopOrderModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load() }} />}
      {detail && <ShopOrderDetail order={detail} onClose={() => { setDetail(null); load(true) }} onUpdated={() => { setDetail(null); load() }} />}
    </div>
  )
}
