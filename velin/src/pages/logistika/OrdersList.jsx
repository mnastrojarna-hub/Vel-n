import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Pagination from '../../components/ui/Pagination'
import BulkActionsBar from '../../components/ui/BulkActionsBar'
import { exportToCsv, bulkDelete } from '../../lib/bulkActions'
import { ask } from '../../lib/ask'
import { czk, dateText, plural } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { TAB2_GRID, TOUCH_BTNS, CB_ROW } from '../accounting/FinanceBStack'
import { StackSelectAll, StackRowCheck } from '../purchases/EshopStackChecks'
import NewOrderModal from './NewOrderModal'
import OrderDetailModal from './OrderDetailModal'
import { Notice } from './ui'
import { ORDER_SELECT, ORDER_STATUS, isOpenOrder, kusu, loadOrderItems, loadOrders, orderNo, piecesOf, receiveOrder, sendOrderEmail, setOpenOrders, supplierEmail } from './orders'

const PER_PAGE = 25
const objednavek = (n) => plural(n, 'objednávka', 'objednávky', 'objednávek')
const objednavku = (n) => plural(n, 'objednávku', 'objednávky', 'objednávek')

export default function OrdersList() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [showNew, setShowNew] = useState(false)
  const [detail, setDetail] = useState(null)
  const [msg, setMsg] = useState(null)
  const [sel, setSel] = useState(new Set())
  const [sending, setSending] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    const { data, count, error: e } = await supabase.from('purchase_orders').select(ORDER_SELECT, { count: 'exact' })
      .order('created_at', { ascending: false }).range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
    if (e) setError(e); else { setOrders(data || []); setTotal(count || 0) }
    setLoading(false)
  }, [page])
  useEffect(() => { load() }, [load])

  const finish = (m) => { setMsg(m); setSel(new Set()); load() }
  const ids = [...sel]
  // Hromadná akce nad čerstvě načtenými objednávkami (výběr drží i přes stránky)
  const bulk = (fn) => async () => {
    setMsg(null)
    try { await fn(await loadOrders(ids)) } catch (e) { setMsg({ err: true, t: 'Akce se nepodařila: ' + staffErr(e) }) }
  }
  const skipText = (n) => n ? `\nPřeskočí se ${objednavek(n)} — už jsou přijaté nebo zrušené.` : ''

  const bulkStatus = (label, confirmLabel, patch, audit) => bulk(async (rows) => {
    const open = rows.filter(isOpenOrder)
    if (!open.length) { setMsg({ err: true, t: 'Vybrané objednávky už jsou přijaté nebo zrušené — není co měnit.' }); return }
    if (!(await ask(`${label} ${objednavku(open.length)}?${skipText(rows.length - open.length)}`, { confirmLabel, danger: patch.status === 'cancelled' }))) return
    const r = await setOpenOrders(open.map(o => o.id), patch, audit)
    finish(r.error ? { err: true, t: 'Změna se nepodařila: ' + r.error } : { t: `Hotovo: ${objednavek(r.count)}.` })
  })

  const bulkReceive = bulk(async (rows) => {
    const open = rows.filter(isOpenOrder)
    if (!open.length) { setMsg({ err: true, t: 'Vybrané objednávky už jsou přijaté nebo zrušené — na sklad se nic nepřičte.' }); return }
    const items = await loadOrderItems(open.map(o => o.id))
    const pieces = piecesOf(items), empty = open.filter(o => !piecesOf(items.filter(i => i.order_id === o.id))).length
    const text = `Přijmout ${objednavku(open.length)}? Na sklad se přičte ${kusu(pieces)}.`
      + (empty ? `\n${objednavek(empty)} bez skladových položek — jen se označí jako přijaté.` : '') + skipText(rows.length - open.length)
    if (!(await ask(text, { title: 'Příjem na sklad', confirmLabel: 'Přijmout na sklad' }))) return
    let done = 0, added = 0
    const problems = []
    for (const o of open) {
      const r = await receiveOrder(o)
      if (r.ok) { done++; added += r.pieces; r.failed.forEach(f => problems.push(`${orderNo(o)} — nepřičteno ${f} (doplňte ručně ve Skladu)`)) }
      else problems.push(`${orderNo(o)} — ${r.already ? 'mezitím ji přijal nebo zrušil někdo jiný, nic se nepřičetlo' : r.error}`)
    }
    finish({ err: problems.length > 0, t: [`Přijato: ${objednavek(done)}, na sklad přičteno ${kusu(added)}.`, ...problems].join('\n') })
  })

  const bulkRemove = async () => {
    if (!(await ask(`Trvale smazat ${objednavku(ids.length)}? Stav skladu se tím nezmění.`, { danger: true, confirmLabel: 'Smazat' }))) return
    const r = await bulkDelete('purchase_orders', ids, 'purchase_orders_bulk_deleted')
    finish(r.error ? { err: true, t: 'Smazání se nepodařilo: ' + staffErr(r.error) } : { t: `Smazáno: ${objednavek(ids.length)}.` })
  }
  const exportCsv = bulk(async (rows) => exportToCsv('objednavky-dodavatelum', [
    { key: 'id', label: 'Číslo', format: (_, r) => orderNo(r) },
    { key: 'suppliers', label: 'Dodavatel', format: (_, r) => r.suppliers?.name || '' },
    { key: 'email', label: 'E-mail', format: (_, r) => supplierEmail(r.suppliers) },
    { key: 'created_at', label: 'Datum', format: v => v ? dateText(v) : '' },
    { key: 'total_amount', label: 'Celkem' },
    { key: 'status', label: 'Stav', format: v => ORDER_STATUS[v]?.label || v },
  ], rows))

  async function email(o) {
    const to = supplierEmail(o.suppliers)
    setMsg(null)
    if (!to) { setMsg({ err: true, t: 'Dodavatel nemá vyplněný e-mail — doplňte ho v záložce Dodavatelé.' }); return }
    if (!(await ask(`${o.status === 'draft' ? 'Odeslat' : 'Znovu poslat'} objednávku ${orderNo(o)} na ${to}?`, { confirmLabel: 'Odeslat e-mail' }))) return
    setSending(o.id)
    try { await sendOrderEmail(o); setMsg({ t: `Objednávka ${orderNo(o)} odeslaná na ${to}.` }); load() }
    catch (e) { setMsg({ err: true, t: 'E-mail se nepodařilo odeslat: ' + staffErr(e) }) } finally { setSending(null) }
  }
  // Klik na řádek otevře detail — kromě zaškrtávátka (první buňka) a tlačítek (poslední)
  function openDetail(e, o) {
    const td = e.target.closest('td'), tr = e.currentTarget
    if (td && (td === tr.firstElementChild || td === tr.lastElementChild)) return
    setDetail(o)
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <p className="text-sm flex-1 min-w-[220px]" style={{ color: '#4a6357' }}>Příjem objednávky přičte její kusy na sklad — jednou, ať z detailu nebo hromadně.</p>
        <Button green onClick={() => setShowNew(true)}>+ Nová objednávka</Button>
      </div>
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <LoadError error={error} onRetry={load} what="objednávky" />
      {loading ? <Loading /> : error ? null : (
        <>
          <BulkActionsBar count={sel.size} onClear={() => setSel(new Set())} actions={[
            { label: 'Označit odeslané', icon: '📤', onClick: bulkStatus('Označit jako odeslané', 'Označit', { status: 'ordered', sent_at: new Date().toISOString() }, 'purchase_orders_bulk_sent') },
            { label: 'Přijmout na sklad', icon: '✓', onClick: bulkReceive },
            { label: 'Zrušit objednávky', icon: '✗', onClick: bulkStatus('Zrušit', 'Ano, zrušit', { status: 'cancelled' }, 'purchase_orders_bulk_cancelled') },
            { label: 'Export CSV', icon: '⬇', onClick: exportCsv },
            { label: 'Smazat', icon: '🗑', danger: true, onClick: bulkRemove },
          ]} />
          {orders.length === 0 ? <Empty hint="Založte ji tlačítkem „+ Nová objednávka“ nebo ze záložky Chybí kus.">Žádné objednávky.</Empty> : (
            <Table stack="tablet" className={`${TAB2_GRID} ${CB_ROW} ${TOUCH_BTNS}`}>
              <thead><TRow header>
                <TH><StackSelectAll items={orders} selectedIds={sel} setSelectedIds={setSel} /></TH>
                <TH>Číslo</TH><TH>Dodavatel</TH><TH>E-mail</TH><TH>Datum</TH><TH>Celkem</TH><TH>Stav</TH><TH>Akce</TH>
              </TRow></thead>
              <tbody>
                {orders.map(o => {
                  const st = ORDER_STATUS[o.status] || { label: o.status, color: '#1a2e22', bg: '#f3f4f6' }
                  return (
                    <tr key={o.id} onClick={e => openDetail(e, o)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
                      style={{ borderBottom: '1px solid #d4e8e0', background: sel.has(o.id) ? '#fef9c3' : undefined }}>
                      <TD label=""><StackRowCheck id={o.id} selectedIds={sel} setSelectedIds={setSel} /></TD>
                      <TD mono bold>{orderNo(o)}</TD>
                      <TD>{o.suppliers?.name || '—'}</TD>
                      <TD color="#4a6357">{supplierEmail(o.suppliers) || '—'}</TD>
                      <TD className="whitespace-nowrap">{dateText(o.created_at)}</TD>
                      <TD bold className="whitespace-nowrap">{czk(o.total_amount)}</TD>
                      <TD><Badge {...st} /></TD>
                      <TD label="" className="mg-stack-full">
                        {(o.status === 'draft' || o.status === 'ordered') && (
                          <button type="button" disabled={sending === o.id} onClick={() => email(o)} className="rounded-btn text-sm font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                            style={{ padding: '4px 10px', background: '#dbeafe', color: '#2563eb', border: 'none' }}>
                            {sending === o.id ? 'Odesílám…' : o.status === 'draft' ? 'Odeslat e-mail' : 'Poslat znovu'}
                          </button>
                        )}
                      </TD>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          )}
          <Pagination page={page} totalPages={Math.ceil(total / PER_PAGE)} onPageChange={setPage} />
        </>
      )}
      {showNew && <NewOrderModal onClose={() => setShowNew(false)} onSaved={(m) => { setShowNew(false); setMsg(m); load() }} />}
      {detail && <OrderDetailModal order={detail} onClose={() => setDetail(null)} onDone={(m) => { setDetail(null); setMsg(m); load() }} onSendEmail={(o) => { setDetail(null); email(o) }} />}
    </div>
  )
}
