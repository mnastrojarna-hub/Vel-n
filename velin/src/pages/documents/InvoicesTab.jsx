import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { useDebugMode } from '../../hooks/useDebugMode'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import SearchInput from '../../components/ui/SearchInput'
import DocScopeSelect from '../../components/ui/DocScopeSelect'
import { useDocScope, invoiceScopeOr, applyScope, invoiceInScope } from '../../lib/docScope'
import Pagination from '../../components/ui/Pagination'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { summarizeInvoices } from '../../lib/revenueUtils'
import { invoiceSearchOrFilter } from '../../lib/invoiceSearch'
import { withBookingKind, kindCol } from './bookingKindQuery'
import { isGearBooking } from '../../lib/bookingKind'
import InvoiceCreateModal from '../accounting/InvoiceCreateModal'
import InvoicePreviewModal from './InvoicePreviewModal'

const PER_PAGE = 25

const TYPE_MAP = {
  proforma: { label: 'Zálohová (ZF)', color: '#2563eb', bg: '#dbeafe' },
  advance: { label: 'Zálohová (ZF)', color: '#2563eb', bg: '#dbeafe' },
  issued: { label: 'Vystavená', color: '#1a2e22', bg: '#f3f4f6' },
  received: { label: 'Přijatá', color: '#1a2e22', bg: '#f3f4f6' },
  final: { label: 'Konečná (KF)', color: '#1a8a18', bg: '#dcfce7' },
  payment_receipt: { label: 'Doklad k platbě (DP)', color: '#0891b2', bg: '#cffafe' },
  shop_proforma: { label: 'Shop zálohová', color: '#8b5cf6', bg: '#ede9fe' },
  shop_final: { label: 'Shop konečná', color: '#059669', bg: '#d1fae5' },
}

const STATUS_MAP = {
  draft: { label: 'Koncept', color: '#1a2e22', bg: '#f3f4f6' },
  issued: { label: 'Vystavena', color: '#b45309', bg: '#fef3c7' },
  paid: { label: 'Zaplacena', color: '#1a8a18', bg: '#dcfce7' },
  cancelled: { label: 'Stornována', color: '#dc2626', bg: '#fee2e2' },
  refunded: { label: 'Refundována', color: '#1a2e22', bg: '#f3f4f6' },
}

const TYPE_OPTIONS = [
  { value: 'advance', label: 'Zálohové (ZF)' },
  { value: 'payment_receipt', label: 'Doklady k platbě (DP)' },
  { value: 'final', label: 'Konečné (KF)' },
  { value: 'issued', label: 'Vystavené' },
  { value: 'shop_proforma', label: 'Shop zálohové' },
  { value: 'shop_final', label: 'Shop konečné' },
]

const STATUS_OPTIONS = [
  { value: 'issued', label: 'Vystavené' },
  { value: 'paid', label: 'Zaplacené' },
  { value: 'cancelled', label: 'Stornované' },
  { value: 'refunded', label: 'Refundované' },
]

export default function InvoicesTab() {
  const debugMode = useDebugMode()
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const defaultFilters = { search: '', types: [], statuses: [], sort: 'date_desc' }
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('velin_doc_invoices_filters')
      if (saved) return { ...defaultFilters, ...JSON.parse(saved) }
    } catch {}
    return defaultFilters
  })
  useEffect(() => { try { localStorage.setItem('velin_doc_invoices_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])
  const [summary, setSummary] = useState({ total: 0, paid: 0, unpaid: 0, cancelled: 0 })
  const [detail, setDetail] = useState(null)
  const [showCreate, setShowCreate] = useState(false)
  const [cancelConfirm, setCancelConfirm] = useState(null)

  const [scope, setScope, scopeInfo] = useDocScope()
  useEffect(() => { if (scopeInfo !== undefined) loadInvoices() }, [page, filters, scope, scopeInfo])
  useEffect(() => { if (scopeInfo !== undefined) loadSummary() }, [scope, scopeInfo])

  async function loadInvoices() {
    setLoading(true); setError(null)
    try {
      debugLog('DocInvoicesTab', 'loadInvoices', { page, filters })
      // Sdílené hledání: číslo dokladu, VS, jméno/e-mail/telefon (snapshot i profiles) — viz lib/invoiceSearch
      const orFilter = await invoiceSearchOrFilter(filters.search)
      // booking_kind (štítek „Jen výbava“) — bez migrace 20261023a se dotaz zopakuje bez něj (bookingKindQuery)
      const build = (withKind) => {
        let query = supabase
          .from('invoices')
          .select(`*, profiles:customer_id(full_name, email), bookings:booking_id(id, start_date, modification_history, sos_incident_id${kindCol(withKind)}, motorcycles:moto_id(model))`, { count: 'exact' })
          .order(filters.sort.startsWith('amount') ? 'total' : 'issue_date', { ascending: filters.sort.endsWith('_asc'), nullsFirst: false })

        if (filters.types?.length > 0) {
          const expandedTypes = filters.types.includes('advance') ? [...filters.types, 'proforma'] : filters.types
          query = query.in('type', expandedTypes)
        }
        if (filters.statuses?.length > 0) query = query.in('status', filters.statuses)
        query = applyScope(query, invoiceScopeOr(scope, scopeInfo), orFilter)
        return query.range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
      }

      const { data, count, error: err } = await debugAction('invoices.list', 'DocInvoicesTab', () => withBookingKind(build))
      if (err) throw err
      setInvoices(data || [])
      setTotal(count || 0)
    } catch (e) { debugError('DocInvoicesTab', 'loadInvoices', e); setError(e.message) }
    setLoading(false)
  }

  async function loadSummary() {
    try {
      const { data } = await debugAction('invoices.summary', 'DocInvoicesTab', () =>
        supabase
          .from('invoices')
          .select('status, total, type, issue_date, issuer_snapshot, booking_id, order_id, bookings:booking_id(is_test), profiles:customer_id(is_test_account)')
      )
      if (!data) return
      setSummary(summarizeInvoices(data.filter(r => invoiceInScope(r, scope, scopeInfo))))
    } catch (e) { debugError('DocInvoicesTab', 'loadSummary', e) }
  }

  async function handleCancel(invoice) {
    try {
      debugLog('DocInvoicesTab', 'handleCancel', { invoiceId: invoice.id })
      const { error: err } = await debugAction('invoices.cancel', 'DocInvoicesTab', () =>
        supabase.from('invoices').update({ status: 'cancelled' }).eq('id', invoice.id)
      )
      if (err) throw err
      const { data: { user } } = await supabase.auth.getUser()
      await supabase.from('admin_audit_log').insert({
        admin_id: user?.id, action: 'invoice_cancelled', new_data: { invoice_id: invoice.id, number: invoice.number },
      })
      setCancelConfirm(null)
      loadInvoices()
      loadSummary()
    } catch (e) { debugError('DocInvoicesTab', 'handleCancel', e); setError(e.message) }
  }

  async function handleDownload(invoice) {
    try {
      const { loadInvoiceData, invoiceCustomer } = await import('../../lib/invoiceUtils')
      const { generateInvoiceHtml } = await import('../../lib/invoiceTemplate')
      const { htmlToPdfBlob } = await import('../../lib/htmlToPdf')
      const fullInv = await loadInvoiceData(invoice.id)
      const html = generateInvoiceHtml({ ...fullInv, customer: invoiceCustomer(fullInv), items: fullInv.items || [] })
      // Serverový render (PDFShift) → stejný vzhled jako e-shop/maily; fallback uvnitř htmlToPdfBlob
      const blob = await htmlToPdfBlob(html, { filename: `faktura_${invoice.number || 'doc'}.pdf` })
      const ext = blob.type === 'application/pdf' ? 'pdf' : 'html'
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = `faktura_${invoice.number || 'doc'}.${ext}`; a.click(); URL.revokeObjectURL(url)
    } catch (e) { debugError('DocInvoicesTab', 'handleDownload', e); setError(`Stažení selhalo: ${e.message}`) }
  }

  function handleCreated() {
    setShowCreate(false)
    loadInvoices()
    loadSummary()
  }

  const totalPages = Math.ceil(total / PER_PAGE)
  const fmt = (n) => (n || 0).toLocaleString('cs-CZ') + ' Kč'

  return (
    <div>
      {/* Summary */}
      {/* telefon i tablet 2×2, desktop 4 vedle sebe */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <SummaryCard label="Celkem faktur" value={summary.total} color="#0f1a14" />
        <SummaryCard label="Zaplaceno" value={fmt(summary.paid)} color="#1a8a18" />
        <SummaryCard label="Nezaplaceno" value={fmt(summary.unpaid)} color="#b45309" />
        <SummaryCard label="Stornováno" value={summary.cancelled} color="#dc2626" />
      </div>

      {/* Filters + Create */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <SearchInput
          value={filters.search}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }}
          placeholder="Hledat číslo faktury…"
        />
        <CheckboxFilterGroup label="Typ" values={filters.types || []}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, types: v })) }}
          options={TYPE_OPTIONS} />
        <CheckboxFilterGroup label="Stav" values={filters.statuses || []}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, statuses: v })) }}
          options={STATUS_OPTIONS} />
        <DocScopeSelect value={scope} info={scopeInfo} onChange={v => { setPage(1); setScope(v) }} />
        <select value={filters.sort} onChange={e => { setPage(1); setFilters(f => ({ ...f, sort: e.target.value })) }}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none"
          style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="date_desc">Datum ↓ nejnovější</option>
          <option value="date_asc">Datum ↑ nejstarší</option>
          <option value="amount_desc">Částka ↓ nejvyšší</option>
          <option value="amount_asc">Částka ↑ nejnižší</option>
        </select>
        <button onClick={() => { setPage(1); setFilters({ ...defaultFilters }); localStorage.removeItem('velin_doc_invoices_filters') }}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
          style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
          Reset
        </button>
        <div className="ml-auto">
          <Button green onClick={() => setShowCreate(true)}>+ Nová faktura</Button>
        </div>
      </div>

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA DocInvoicesTab</strong><br/>
        <div>invoices: {invoices.length} zobrazeno / {total} celkem (strana {page}/{totalPages || 1})</div>
        <div>filtry: types={filters.types?.length > 0 ? filters.types.join(',') : 'vše'}, statuses={filters.statuses?.length > 0 ? filters.statuses.join(',') : 'vše'}, sort={filters.sort}, search="{filters.search}"</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {error}</div>}
      </div>
      )}

      {error && <div className="mb-4 p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{error}</div>}

      {loading ? (
        <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-gd" /></div>
      ) : (
        <>
          {/* < 1024 px: řádky jako karty (8 sloupců + akce se nevejde) */}
          <Table stack="tablet">
            <thead>
              <TRow header>
                <TH>Číslo</TH><TH>Typ</TH><TH>Zákazník</TH><TH>Motorka</TH>
                <TH>Částka</TH><TH>Stav</TH><TH>Datum</TH><TH>Akce</TH>
              </TRow>
            </thead>
            <tbody>
              {invoices.map(inv => {
                const tp = TYPE_MAP[inv.type] || { label: inv.type || 'Neznámý', color: '#1a2e22', bg: '#f3f4f6' }
                const st = STATUS_MAP[inv.status] || STATUS_MAP.draft
                const isSOS = inv.source === 'sos' || !!inv.bookings?.sos_incident_id
                const isModified = inv.bookings?.modification_history && Array.isArray(inv.bookings.modification_history) && inv.bookings.modification_history.length > 0
                return (
                  <TRow key={inv.id}>
                    <TD mono bold>
                      <div className="flex items-center gap-1 max-lg:justify-end">
                        {inv.number || '—'}
                        {isSOS && <span title="SOS faktura" style={{ color: '#dc2626', fontSize: 14, fontWeight: 800 }}>SOS</span>}
                        {isModified && <span title="Změna rezervace" style={{ color: '#b45309', fontSize: 14, fontWeight: 800 }}>MOD</span>}
                      </div>
                    </TD>
                    <TD><Badge label={tp.label} color={tp.color} bg={tp.bg} /></TD>
                    <TD>{inv.customer_snapshot?.name || inv.profiles?.full_name || '—'}</TD>
                    <TD>{inv.bookings?.motorcycles?.model || (isGearBooking(inv.bookings) ? 'Jen výbava' : '—')}</TD>
                    <TD>
                      <span className="font-bold" style={{ color: inv.status === 'paid' ? '#1a8a18' : '#0f1a14' }}>
                        {fmt(inv.total)}
                      </span>
                    </TD>
                    <TD><Badge label={st.label} color={st.color} bg={st.bg} /></TD>
                    <TD>{inv.issue_date ? new Date(inv.issue_date).toLocaleDateString('cs-CZ') : '—'}</TD>
                    <TD className="mg-stack-full">
                      <div className="flex gap-1 max-lg:justify-end max-lg:flex-wrap">
                        <ActionBtn color="#2563eb" onClick={() => setDetail(inv)}>Náhled</ActionBtn>
                        <ActionBtn color="#1a2e22" onClick={() => handleDownload(inv)}>Stáhnout</ActionBtn>
                        {inv.status !== 'cancelled' && inv.status !== 'refunded' && (
                          <ActionBtn color="#dc2626" onClick={() => setCancelConfirm(inv)}>Storno</ActionBtn>
                        )}
                      </div>
                    </TD>
                  </TRow>
                )
              })}
              {/* label="": v kartách bez popisku „Číslo“ */}
              {invoices.length === 0 && <TRow><TD colSpan={8} label="">Žádné faktury</TD></TRow>}
            </tbody>
          </Table>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showCreate && (
        <InvoiceCreateModal onClose={() => setShowCreate(false)} onSaved={handleCreated} />
      )}

      {detail && (
        <InvoicePreviewModal
          invoice={detail}
          onClose={() => setDetail(null)}
          onUpdated={() => { loadInvoices(); loadSummary() }}
        />
      )}

      {cancelConfirm && (
        <ConfirmDialog open title="Stornovat fakturu?"
          message={`Opravdu chcete stornovat fakturu ${cancelConfirm.number}?`}
          danger onConfirm={() => handleCancel(cancelConfirm)} onCancel={() => setCancelConfirm(null)} />
      )}
    </div>
  )
}

function SummaryCard({ label, value, color }) {
  return (
    <Card>
      <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>{label}</div>
      <div className="text-xl font-extrabold" style={{ color }}>{value}</div>
    </Card>
  )
}

function ActionBtn({ children, color, onClick }) {
  return (
    <button onClick={onClick} className="text-sm font-bold cursor-pointer max-lg:min-h-[40px]"
      style={{ color, background: 'none', border: 'none', padding: '4px 6px' }}>{children}</button>
  )
}

function CheckboxFilterGroup({ label, values, onChange, options }) {
  const toggle = val => {
    if (values.includes(val)) onChange(values.filter(v => v !== val))
    else onChange([...values, val])
  }
  return (
    // telefon: skupina se zalamuje do více řádků → menší zaoblení; < 1024 px vyšší klepací plocha voleb
    <div className="flex items-center gap-1 flex-wrap rounded-btn max-sm:rounded-2xl"
      style={{ padding: '4px 10px', background: values.length > 0 ? '#e8fde8' : '#f1faf7', border: '1px solid #d4e8e0' }}>
      <span className="text-sm font-extrabold uppercase tracking-wide mr-1" style={{ color: '#1a2e22' }}>{label}:</span>
      {options.map(o => (
        <label key={o.value} className="flex items-center gap-1 cursor-pointer max-lg:min-h-[34px]"
          style={{ padding: '3px 6px', borderRadius: 6, background: values.includes(o.value) ? '#74FB71' : 'transparent' }}>
          <input type="checkbox" checked={values.includes(o.value)} onChange={() => toggle(o.value)}
            className="accent-[#1a8a18]" style={{ width: 14, height: 14 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22', whiteSpace: 'nowrap' }}>{o.label}</span>
        </label>
      ))}
    </div>
  )
}
