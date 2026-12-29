import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { czk, dateText, dateTimeText, plural } from '../../lib/format'
import { exportToCsv } from '../../lib/bulkActions'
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
import { bulkWrite, pageOf, useRows, useSelection, useStoredFilters } from '../stock/listState'
import { StackSelectAll, StackRowCheck } from './EshopStackChecks'
import { PAYMENT_LABELS, PaymentPill, STATUS_LABELS, StatusPill } from './ShopOrderParts'
import { cancelOrders, restockText } from './shopOrderStatus'
import NewShopOrderModal from './NewShopOrderModal'
import ShopOrderDetail from './ShopOrderDetail'

const NO_FILTERS = { search: '', statuses: [] }
const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))
const count3 = (n) => plural(n, 'objednávku', 'objednávky', 'objednávek')

function loadOrders(filters, page) {
  let q = supabase.from('shop_orders').select('*', { count: 'exact' }).order('created_at', { ascending: false })
  if (filters.statuses?.length > 0) q = q.in('status', filters.statuses)
  const s = cleanSearch(filters.search)
  if (s) q = q.or(`order_number.ilike.%${s}%,customer_name.ilike.%${s}%,customer_email.ilike.%${s}%`)
  return pageOf(q, page)
}

export default function ShopOrdersTab() {
  const debugMode = useDebugMode()
  const { filters, change, reset, page, setPage } = useStoredFilters('velin_shoporders_filters', NO_FILTERS)
  const { rows: orders, total, totalPages, loading, error, reload } = useRows(() => loadOrders(filters, page), [filters, page], setPage)
  const sel = useSelection(orders)
  const [detail, setDetail] = useState(null)
  const [showAdd, setShowAdd] = useState(false)
  const isPhone = useMediaQuery('(max-width: 767px)')
  const filtered = !!(filters.search || filters.statuses?.length)

  // změna objednávky odjinud → tichá obnova právě zobrazené strany
  useEffect(() => {
    const channel = supabase.channel('shop-orders-changes').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'shop_orders' }, () => reload(true)).subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [reload])

  const bulk = async (patch, audit, question) => { if (await bulkWrite('shop_orders', sel, patch, audit, question)) reload() }
  const n = count3(sel.ids.length)
  const cancelPicked = async () => {
    if (!(await ask(`Zrušit ${n}?\nZboží z neodeslaných objednávek se vrátí na sklad. Peníze za zaplacené se samy nevrátí.`, { title: 'Zrušit objednávky', danger: true, confirmLabel: 'Ano, zrušit', cancelLabel: 'Zpět' }))) return
    try {
      const r = await cancelOrders(sel.ids)
      sel.clear(); reload()
      await tell(`Zrušených objednávek: ${r.cancelled}. ${restockText(r)}${r.skipped ? ` Přeskočeno ${r.skipped} (zrušené nebo doručené).` : ''}`)
    } catch (e) { await tell(staffErr(e, 'Objednávky se nepodařilo zrušit.'), { danger: true }) }
  }
  // smazání živé objednávky by zboží na skladu nechalo odečtené → nejdřív zrušit (kusy se vrátí), pak smazat
  const removePicked = async (question) => {
    if (!(await ask(question.text, question))) return
    const live = sel.picked.filter(o => ['new', 'confirmed', 'processing'].includes(o.status)).map(o => o.id)
    try { if (live.length) await cancelOrders(live) } catch (e) { await tell(staffErr(e, 'Objednávky se nepodařilo smazat.'), { danger: true }); return }
    if (await bulkWrite('shop_orders', sel, null, 'shop_orders_bulk_deleted')) reload()
  }
  const bulkActions = [
    { label: 'Potvrdit', icon: '✓', onClick: () => bulk({ status: 'confirmed', confirmed_at: new Date().toISOString() }, 'shop_orders_bulk_confirmed') },
    { label: 'Odesláno', icon: '📦', onClick: () => bulk({ status: 'shipped' }, 'shop_orders_bulk_shipped') },
    { label: 'Doručeno', icon: '✅', onClick: () => bulk({ status: 'delivered' }, 'shop_orders_bulk_delivered') },
    { label: 'Zrušit objednávky', icon: '✗', onClick: cancelPicked },
    { label: 'Označit zaplaceno', icon: '💰', onClick: () => bulk({ payment_status: 'paid' }, 'shop_orders_bulk_paid', { text: `Potvrdit, že ${plural(sel.ids.length, 'objednávka je zaplacená', 'objednávky jsou zaplacené', 'objednávek je zaplacených')}?`, title: 'Označit zaplaceno', confirmLabel: 'Ano, je zaplaceno' }) },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('objednavky-eshop', [
      { key: 'order_number', label: 'Číslo' }, { key: 'customer_name', label: 'Zákazník' }, { key: 'customer_email', label: 'E-mail' },
      { key: 'created_at', label: 'Datum', format: v => v ? dateTimeText(v) : '' }, { key: 'total', label: 'Celkem' },
      { key: 'payment_status', label: 'Platba', format: v => PAYMENT_LABELS[v] || v || '' }, { key: 'status', label: 'Stav', format: v => STATUS_LABELS[v] || v || '' },
    ], sel.picked) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => removePicked({ text: `Trvale smazat ${n}?\nTato akce je nevratná.`, title: 'Smazat objednávky', danger: true, confirmLabel: 'Smazat' }) },
  ]

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <SearchInput value={filters.search || ''} onChange={v => change({ search: v })} placeholder="Hledat objednávku…" fullWidth={isPhone} />
        <CheckboxFilterGroup label="Stav" values={filters.statuses || []} onChange={v => change({ statuses: v })} options={STATUS_OPTIONS} />
        {filtered && <ResetFilters onClick={reset} />}
        <div className="ml-auto"><Button green onClick={() => setShowAdd(true)}>+ Nová objednávka</Button></div>
      </div>

      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Objednávky e-shopu</strong>
          <div>zobrazeno {orders.length} z {total} (strana {page}/{totalPages || 1}), filtry: {JSON.stringify(filters)}</div>
        </div>)}

      {error ? <LoadError error={error} what="objednávky zákazníků" onRetry={() => reload()} /> : loading ? <Loading /> : (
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

      {showAdd && <NewShopOrderModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); reload() }} />}
      {detail && <ShopOrderDetail order={detail} onClose={() => { setDetail(null); reload(true) }} onUpdated={() => { setDetail(null); reload() }} />}
    </div>
  )
}
