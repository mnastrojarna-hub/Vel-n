import { useState, useEffect } from 'react'
import { openPrintWindow } from '../../lib/sanitize'
import { supabase } from '../../lib/supabase'
import { debugLog, debugError } from '../../lib/debugLog'
import { generateInvoiceHtml } from '../../lib/invoiceTemplate'
import { loadInvoiceData, printInvoiceHtml, invoiceCustomer } from '../../lib/invoiceUtils'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import SearchInput from '../../components/ui/SearchInput'
import DocScopeSelect from '../../components/ui/DocScopeSelect'
import { useDocScope, invoiceScopeOr, applyScope } from '../../lib/docScope'
import Pagination from '../../components/ui/Pagination'
import BulkActionsBar, { SelectAllCheckbox, RowCheckbox } from '../../components/ui/BulkActionsBar'
import { fetchAllRows } from '../../lib/branchFleet'
import { invoiceStatus } from '../finance/invoiceLabels'
import { exportToCsv, bulkDelete } from '../../lib/bulkActions'
import { TAB_ROW, ROWS_WHITE, STACK_CARD, STACK_CARD_TAB } from './FinanceAStack'
import { Loading, LoadError } from '../../components/ui/States'
import { runBulk } from '../finance/financeUi'
import { tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'

const PER_PAGE = 25

export default function CreditNotesTab() {
  const [creditNotes, setCreditNotes] = useState([])
  const [refundEntries, setRefundEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('date_desc')
  const [viewInvoice, setViewInvoice] = useState(null)
  const [viewHtml, setViewHtml] = useState(null)
  const [stats, setStats] = useState({ totalRefunded: 0, count: 0, thisMonth: 0, thisMonthCount: 0 })
  const [selectedIds, setSelectedIds] = useState(new Set())

  const [scope, setScope, scopeInfo] = useDocScope()
  useEffect(() => { if (scopeInfo !== undefined) load() }, [page, search, sort, scope, scopeInfo])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      debugLog('CreditNotesTab', 'load', { page, search, sort })

      // Load credit notes
      let query = supabase
        .from('invoices')
        .select('*, profiles:customer_id(full_name, email), bookings:booking_id(start_date, end_date, motorcycles!moto_id(model, spz))', { count: 'exact' })
        .eq('type', 'credit_note')
      query = applyScope(query, invoiceScopeOr(scope, scopeInfo), search ? `number.ilike.%${search}%` : null)
      const sortField = sort.startsWith('amount') ? 'total' : 'issue_date'
      const ascending = sort.endsWith('_asc')
      query = query.order(sortField, { ascending, nullsFirst: false }).range((page - 1) * PER_PAGE, page * PER_PAGE - 1)

      const { data, count, error: err } = await query
      if (err) throw err
      setCreditNotes(data || [])
      setTotal(count || 0)

      // Load refund accounting entries
      const { data: entries, error: entErr } = await supabase
        .from('accounting_entries')
        .select('*')
        .eq('category', 'refund')
        .order('date', { ascending: false })
        .limit(50)
      if (entErr) throw entErr
      setRefundEntries(entries || [])

      // Stats
      const all = await fetchAllRows(() => applyScope(supabase
        .from('invoices')
        .select('total, issue_date')
        .eq('type', 'credit_note'), invoiceScopeOr(scope, scopeInfo)).order('id'))
      const totalRefunded = all.reduce((s, cn) => s + Math.abs(cn.total || 0), 0)
      const now = new Date()
      const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
      const thisMonthCNs = all.filter(cn => cn.issue_date >= monthStart)
      setStats({
        totalRefunded,
        count: all.length,
        thisMonth: thisMonthCNs.reduce((s, cn) => s + Math.abs(cn.total || 0), 0),
        thisMonthCount: thisMonthCNs.length,
      })
    } catch (e) {
      debugError('CreditNotesTab', 'load', e)
      setError(e)
    } finally {
      setLoading(false)
    }
  }

  async function handleView(inv) {
    try {
      const fullInv = await loadInvoiceData(inv.id)
      const html = generateInvoiceHtml({
        ...fullInv,
        customer: invoiceCustomer(fullInv),
        items: fullInv.items || [],
      })
      setViewHtml(html)
      setViewInvoice(inv)
    } catch (e) {
      tell(`Dobropis se nepodařilo zobrazit. ${staffErr(e, 'Zkuste to znovu.')}`, { danger: true })
    }
  }

  async function handlePrint(inv) {
    try {
      const fullInv = await loadInvoiceData(inv.id)
      const html = generateInvoiceHtml({ ...fullInv, customer: invoiceCustomer(fullInv), items: fullInv.items || [] })
      printInvoiceHtml(html)
    } catch (e) {
      tell(`Dobropis se nepodařilo vytisknout. ${staffErr(e, 'Zkuste to znovu.')}`, { danger: true })
    }
  }

  const fmt = (n) => (n || 0).toLocaleString('cs-CZ') + ' Kč'
  const totalPages = Math.ceil(total / PER_PAGE)

  const ids = [...selectedIds]
  const bulkActions = [
    { label: 'Hromadný tisk', icon: '🖨', onClick: async () => {
      for (const cn of creditNotes.filter(c => selectedIds.has(c.id))) await handlePrint(cn)
    } },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('dobropisy', [
      { key: 'number', label: 'Číslo' },
      { key: 'profiles', label: 'Zákazník', format: (_, r) => r.profiles?.full_name || '' },
      { key: 'total', label: 'Částka', format: v => Math.abs(v || 0) },
      { key: 'issue_date', label: 'Datum' }, { key: 'status', label: 'Stav', format: v => invoiceStatus(v).label },
    ], creditNotes.filter(c => selectedIds.has(c.id))) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => runBulk({ question: `Trvale smazat ${ids.length} dobropisů?`, danger: true, confirmLabel: 'Smazat', run: () => bulkDelete('invoices', ids, 'credit_notes_bulk_deleted'), done: () => { setSelectedIds(new Set()); load() } }) },
  ]

  return (
    <div>
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
        <StatCard label="Celkem dobropisů" value={error ? '—' : stats.count} color="#dc2626" />
        <StatCard label="Celkem vráceno" value={error ? '—' : fmt(stats.totalRefunded)} color="#dc2626" />
        <StatCard label="Tento měsíc" value={error ? '—' : stats.thisMonthCount} color="#b45309" />
        <StatCard label="Tento měsíc vráceno" value={error ? '—' : fmt(stats.thisMonth)} color="#b45309" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SearchInput value={search} onChange={v => { setPage(1); setSearch(v) }} placeholder="Hledat číslo dobropisu…" />
        <DocScopeSelect value={scope} info={scopeInfo} onChange={v => { setPage(1); setScope(v) }} />
        <select value={sort} onChange={e => { setPage(1); setSort(e.target.value) }}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none"
          style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="date_desc">Datum ↓ nejnovější</option>
          <option value="date_asc">Datum ↑ nejstarší</option>
          <option value="amount_desc">Částka ↓ nejvyšší</option>
          <option value="amount_asc">Částka ↑ nejnižší</option>
        </select>
      </div>

      {error && <LoadError error={error} what="dobropisy" onRetry={load} />}

      {loading ? <Loading /> : error ? null : (
        <>
          {/* Credit Notes Table */}
          <Card className={`mb-5 ${STACK_CARD_TAB}`}>
            <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#dc2626' }}>Dobropisy (DB)</h3>
            {creditNotes.length === 0 ? (
              <p style={{ color: '#1a2e22', fontSize: 13 }}>Žádné dobropisy</p>
            ) : (
              <>
              <BulkActionsBar count={selectedIds.size} onClear={() => setSelectedIds(new Set())} actions={bulkActions} />
              <Table stack="tablet">
                <thead>
                  <TRow header>
                    <TH><SelectAllCheckbox items={creditNotes} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TH>
                    <TH>Číslo</TH><TH>Zákazník</TH><TH>Rezervace</TH><TH>Částka</TH><TH>Datum</TH><TH>Stav</TH><TH>Akce</TH>
                  </TRow>
                </thead>
                <tbody>
                  {creditNotes.map(cn => (
                    <tr key={cn.id} className={`cursor-pointer hover:bg-[#fef2f2] transition-colors ${TAB_ROW}`}
                      style={{ borderBottom: '1px solid #fecaca', background: selectedIds.has(cn.id) ? '#fef9c3' : undefined }} onClick={() => handleView(cn)}>
                      <TD><RowCheckbox id={cn.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TD>
                      <TD mono bold style={{ color: '#dc2626' }}>{cn.number || '—'}</TD>
                      <TD>{cn.profiles?.full_name || '—'}</TD>
                      <TD>
                        {cn.bookings ? (
                          <span className="text-sm">
                            {cn.bookings.motorcycles?.model || '—'} ({cn.bookings.start_date ? new Date(cn.bookings.start_date).toLocaleDateString('cs-CZ') : '—'})
                          </span>
                        ) : '—'}
                      </TD>
                      <TD bold style={{ color: '#dc2626' }}>−{fmt(Math.abs(cn.total))}</TD>
                      <TD>{cn.issue_date ? new Date(cn.issue_date).toLocaleDateString('cs-CZ') : '—'}</TD>
                      <TD><Badge label="Dobropis" color="#dc2626" bg="#fee2e2" /></TD>
                      <TD>
                        <div className="flex gap-1 max-lg:justify-end" onClick={e => e.stopPropagation()}>
                          <SmallBtn onClick={() => handleView(cn)}>Náhled</SmallBtn>
                          <SmallBtn onClick={() => handlePrint(cn)}>PDF</SmallBtn>
                        </div>
                      </TD>
                    </tr>
                  ))}
                </tbody>
              </Table>
              </>
            )}
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </Card>

          {/* Refund Accounting Entries */}
          <Card className={STACK_CARD}>
            <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#dc2626' }}>Vrácené platby (účetní záznamy)</h3>
            {refundEntries.length === 0 ? (
              <p style={{ color: '#1a2e22', fontSize: 13 }}>Žádné vrácené platby</p>
            ) : (
              <Table stack className={ROWS_WHITE}>
                <thead>
                  <TRow header>
                    <TH>Datum</TH><TH>Popis</TH><TH>Částka</TH><TH>Rezervace</TH>
                  </TRow>
                </thead>
                <tbody>
                  {refundEntries.map(e => (
                    <TRow key={e.id}>
                      <TD>{e.date ? new Date(e.date).toLocaleDateString('cs-CZ') : '—'}</TD>
                      <TD>{e.description || '—'}</TD>
                      <TD bold style={{ color: '#dc2626' }}>−{fmt(Math.abs(e.amount))}</TD>
                      <TD mono>{e.booking_id ? e.booking_id.slice(-8).toUpperCase() : '—'}</TD>
                    </TRow>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}

      {viewInvoice && viewHtml && (
        <Modal open title={`Dobropis ${viewInvoice.number || ''}`} onClose={() => { setViewInvoice(null); setViewHtml(null) }} wide>
          <div className="border rounded-lg overflow-auto" style={{ maxHeight: 550, background: '#fff', borderColor: '#fca5a5' }}>
            <iframe sandbox="" srcDoc={viewHtml} style={{ width: '100%', height: 500, border: 'none' }} title="Náhled dobropisu" />
          </div>
          <div className="flex justify-end gap-3 mt-4">
            <Button onClick={() => openPrintWindow(viewHtml)}>Tisk / PDF</Button>
            <Button onClick={() => { setViewInvoice(null); setViewHtml(null) }}>Zavřít</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function StatCard({ label, value, color }) {
  return (
    <div className="p-4 rounded-card" style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
      <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#991b1b' }}>{label}</div>
      <div className="text-xl font-extrabold" style={{ color }}>{value}</div>
    </div>
  )
}

function SmallBtn({ children, onClick }) {
  return (
    <button onClick={onClick} className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[36px] max-lg:min-w-[60px]"
      style={{ padding: '3px 8px', background: '#fef2f2', color: '#dc2626', border: '1px solid #fca5a5' }}>
      {children}
    </button>
  )
}
