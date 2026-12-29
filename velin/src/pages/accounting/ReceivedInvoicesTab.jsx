import { useState, useEffect, Fragment } from 'react'
import BulkActionsBar from '../../components/ui/BulkActionsBar'
import { fetchAllRows } from '../../lib/branchFleet'
import { exportToCsv, bulkDelete } from '../../lib/bulkActions'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import SearchInput from '../../components/ui/SearchInput'
import DocScopeSelect from '../../components/ui/DocScopeSelect'
import { useDocScope, invoiceScopeOr, applyScope } from '../../lib/docScope'
import Pagination from '../../components/ui/Pagination'
import { useDebugMode } from '../../hooks/useDebugMode'
import AddReceivedModal from './AddReceivedModal'
import { STATUS_MAP, STATUS_OPTIONS, FLEXI_STATUS_MAP, CATEGORY_LABELS, PER_PAGE, LS_KEY, AIDetail, CheckboxFilterGroup } from './receivedInvoicesConstants'
import { TAB_ROW } from './FinanceAStack'
import { staffErr } from '../../lib/staffError'
import { Loading, LoadError } from '../../components/ui/States'
import { Note, noteKind, runBulk, must } from '../finance/financeUi'

const defaultFilters = { search: '', statuses: [], sort: 'date_desc' }

function loadFilters() {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return { ...defaultFilters, ...parsed }
    }
  } catch { /* ignore */ }
  return { ...defaultFilters }
}

export default function ReceivedInvoicesTab() {
  const debugMode = useDebugMode()
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [filters, setFilters] = useState(loadFilters)
  const [showAdd, setShowAdd] = useState(false)
  const [detail, setDetail] = useState(null)

  // Financial events map: invoiceId → financial_event
  const [feMap, setFeMap] = useState({})
  // Selected invoices for bulk action
  const [selected, setSelected] = useState(new Set())
  // Bulk push state
  const [bulkPushing, setBulkPushing] = useState(false)
  const [bulkResult, setBulkResult] = useState(null)
  // Per-row push state
  const [pushingId, setPushingId] = useState(null)
  // AI detail expand
  const [expandedAI, setExpandedAI] = useState(null)
  // Result message
  const [resultMsg, setResultMsg] = useState(null)
  // Confirm dialog for bulk
  const [showBulkConfirm, setShowBulkConfirm] = useState(false)
  // Scan + překlad dokladu
  const [docView, setDocView] = useState(null)

  useEffect(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(filters)) } catch { /* ignore */ }
  }, [filters])

  const [scope, setScope, scopeInfo] = useDocScope()
  useEffect(() => { if (scopeInfo !== undefined) load() }, [page, filters, scope, scopeInfo])

  async function load() {
    setLoading(true); setError(null)
    try {
      debugLog('ReceivedInvoicesTab', 'load', { page, filters })
      let query = supabase
        .from('invoices')
        .select('*, profiles:customer_id(full_name)', { count: 'exact' })
        .eq('type', 'received')
      query = applyScope(query, invoiceScopeOr(scope, scopeInfo), filters.search ? `number.ilike.%${filters.search}%,notes.ilike.%${filters.search}%` : null)
      if (filters.statuses?.length > 0) query = query.in('status', filters.statuses)
      query = query.order(filters.sort.startsWith('amount') ? 'total' : 'issue_date', { ascending: filters.sort.endsWith('_asc'), nullsFirst: false })
        .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
      const { data, count, error: err } = await debugAction('invoices.received.list', 'ReceivedInvoicesTab', () => query)
      if (err) throw err
      setInvoices(data || [])
      setTotal(count || 0)

      // Fetch financial_events for expense/ocr/manual to match with invoices
      await loadFinancialEvents(data || [])
    } catch (e) { debugError('ReceivedInvoicesTab', 'load', e); setError(e) }
    setLoading(false)
  }

  async function loadFinancialEvents(invs) {
    if (!invs.length) { setFeMap({}); return }
    try {
      const events = await fetchAllRows(() => supabase
        .from('financial_events')
        .select('id, status, flexi_id, metadata, confidence_score, linked_entity_id')
        .in('source', ['ocr', 'manual'])
        .eq('event_type', 'expense').order('id'))

      const map = {}
      for (const fe of (events || [])) {
        // Match by linked_entity_id
        if (fe.linked_entity_id) {
          map[fe.linked_entity_id] = fe
        }
        // Match by metadata.financial_event_id stored in invoice metadata
        // (reverse: invoice has fe id in its metadata)
      }
      // Also match invoices that have financial_event_id in their metadata
      for (const inv of invs) {
        if (inv.metadata?.financial_event_id && !map[inv.id]) {
          const fe = (events || []).find(e => e.id === inv.metadata.financial_event_id)
          if (fe) map[inv.id] = fe
        }
      }
      setFeMap(map)
    } catch (e) {
      debugError('ReceivedInvoicesTab', 'loadFinancialEvents', e)
      setFeMap({})
      setResultMsg(`Nepodařilo se načíst údaje ke schválení (sloupce Kategorie a Flexi). ${staffErr(e, 'Obnovte stránku.')}`)
    }
  }

  async function markPaid(inv) {
    try {
      const { error: err } = await supabase.from('invoices')
        .update({ status: 'paid', paid_date: new Date().toISOString().slice(0, 10) })
        .eq('id', inv.id)
      if (err) throw err
      load()
    } catch (e) { setResultMsg(`Nepodařilo se to uložit. ${staffErr(e, 'Zkuste to znovu.')}`) }
  }

  // ── Push single invoice to Flexi ──
  async function pushToFlexi(invoiceId) {
    const fe = feMap[invoiceId]
    if (!fe) return
    setPushingId(invoiceId); setResultMsg(null)
    try {
      const { data, error: err } = await supabase.functions.invoke('flexi-sync', {
        body: { action: 'pushExpense', id: fe.id },
      })
      if (err) throw err
      if (data?.ok) {
        setResultMsg(`Faktura odeslána do Flexi (ID: ${data.flexi_id})`)
      } else {
        setResultMsg(`Nepodařilo se odeslat do Flexi. ${staffErr(data, 'Zkuste to znovu.')}`)
      }
      await load()
    } catch (e) {
      setResultMsg(`Nepodařilo se to. ${staffErr(e, 'Zkuste to znovu.')}`)
    } finally { setPushingId(null) }
  }

  // ── Bulk push selected invoices to Flexi ──
  async function bulkPushToFlexi() {
    setShowBulkConfirm(false)
    setBulkPushing(true); setBulkResult(null); setResultMsg(null)
    let ok = 0, fail = 0
    const ids = [...selected]
    for (const invId of ids) {
      const fe = feMap[invId]
      if (!fe) { fail++; continue }
      try {
        const { data, error: err } = await supabase.functions.invoke('flexi-sync', {
          body: { action: 'pushExpense', id: fe.id },
        })
        if (err || !data?.ok) { fail++ } else { ok++ }
      } catch { fail++ }
    }
    setBulkResult({ ok, fail, total: ids.length })
    setResultMsg(fail ? `Nepodařilo se odeslat ${fail} z ${ids.length} faktur do Flexi (odesláno ${ok}).` : `Do Flexi odesláno: ${ok}.`)
    setSelected(new Set())
    setBulkPushing(false)
    await load()
  }

  // ── Accept AI classification ──
  async function acceptClassification(invoiceId) {
    const fe = feMap[invoiceId]
    if (!fe) return
    try {
      await must(supabase.from('financial_events').update({
        status: fe.status === 'enriched' ? 'validated' : fe.status,
      }).eq('id', fe.id))
      setResultMsg('AI klasifikace přijata')
      await load()
    } catch (e) { setResultMsg(`Nepodařilo se to uložit. ${staffErr(e, 'Zkuste to znovu.')}`) }
  }

  // ── Reject AI classification ──
  async function rejectClassification(invoiceId) {
    const fe = feMap[invoiceId]
    if (!fe) return
    try {
      const currentMeta = fe.metadata || {}
      await must(supabase.from('financial_events').update({
        metadata: { ...currentMeta, ai_classification: null, ai_rejected: true },
        status: 'pending',
      }).eq('id', fe.id))
      setResultMsg('AI klasifikace odmítnuta — vyžaduje ruční klasifikaci')
      await load()
    } catch (e) { setResultMsg(`Nepodařilo se to uložit. ${staffErr(e, 'Zkuste to znovu.')}`) }
  }

  // ── Select/deselect ──
  function toggleSelect(id) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }
  function toggleSelectAll() {
    const validatable = invoices.filter(inv => feMap[inv.id]?.status === 'validated')
    if (selected.size === validatable.length && validatable.length > 0) {
      setSelected(new Set())
    } else {
      setSelected(new Set(validatable.map(i => i.id)))
    }
  }

  function handleReset() {
    setPage(1)
    setFilters({ ...defaultFilters })
  }

  const totalPages = Math.ceil(total / PER_PAGE)
  const fmt = (n) => (n || 0).toLocaleString('cs-CZ') + ' Kč'
  const hasActiveFilters = filters.search || filters.statuses.length > 0 || filters.sort !== 'date_desc'
  const validatedCount = invoices.filter(inv => feMap[inv.id]?.status === 'validated').length
  const selectedValidated = [...selected].filter(id => feMap[id]?.status === 'validated').length

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SearchInput value={filters.search} onChange={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }} placeholder="Hledat číslo, dodavatele…" />
        <DocScopeSelect value={scope} info={scopeInfo} onChange={v => { setPage(1); setScope(v) }} />
        <select value={filters.sort} onChange={e => { setPage(1); setFilters(f => ({ ...f, sort: e.target.value })) }}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none"
          style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="date_desc">Datum ↓ nejnovější</option>
          <option value="date_asc">Datum ↑ nejstarší</option>
          <option value="amount_desc">Částka ↓ nejvyšší</option>
          <option value="amount_asc">Částka ↑ nejnižší</option>
        </select>
        {hasActiveFilters && (
          <button onClick={handleReset}
            className="text-sm font-bold cursor-pointer rounded-btn"
            style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
            Zrušit filtry
          </button>
        )}
        {/* Bulk action button */}
        {selectedValidated > 0 && (
          <Button green onClick={() => setShowBulkConfirm(true)} disabled={bulkPushing}>
            {bulkPushing ? 'Odesílám…' : `Schválit vybrané (${selectedValidated}) → Flexi`}
          </Button>
        )}
        <div className="ml-auto">
          <Button green onClick={() => setShowAdd(true)}>+ Nová přijatá faktura</Button>
        </div>
      </div>

      <CheckboxFilterGroup
        label="Stav"
        options={STATUS_OPTIONS}
        selected={filters.statuses}
        onChange={statuses => { setPage(1); setFilters(f => ({ ...f, statuses })) }}
      />

      <BulkActionsBar count={selected.size} onClear={() => setSelected(new Set())} actions={[
        { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('prijate-faktury', [
          { key: 'number', label: 'Číslo' }, { key: 'notes', label: 'Dodavatel', format: (_, r) => feMap[r.id]?.metadata?.supplier_name || r.notes?.split('\n')[0] || '' },
          { key: 'id', label: 'IČO dodavatele', format: (_, r) => feMap[r.id]?.metadata?.supplier_ico || '' }, { key: 'total', label: 'Celkem' },
          { key: 'tax_amount', label: 'DPH' }, { key: 'issue_date', label: 'Vystavení' },
          { key: 'due_date', label: 'Splatnost' }, { key: 'status', label: 'Stav', format: v => (STATUS_MAP[v] || STATUS_MAP.draft).label },
        ], invoices.filter(i => selected.has(i.id))) },
        { label: 'Smazat', icon: '🗑', danger: true, onClick: () => runBulk({ question: `Trvale smazat ${selected.size} přijatých faktur?`, danger: true, confirmLabel: 'Smazat', run: () => bulkDelete('invoices', [...selected], 'received_invoices_bulk_deleted'), done: () => { setSelected(new Set()); load() } }) },
      ]} />

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <details className="mb-4">
        <summary className="text-xs font-bold uppercase tracking-wide cursor-pointer" style={{ color: '#6b7280' }}>Diagnostika filtrů</summary>
        <div className="mt-1 p-3 rounded-card text-xs font-mono" style={{ background: '#f9fafb', border: '1px solid #e5e7eb', color: '#374151' }}>
          <div><strong>search:</strong> {JSON.stringify(filters.search)}</div>
          <div><strong>statuses:</strong> {JSON.stringify(filters.statuses)}</div>
          <div><strong>sort:</strong> {JSON.stringify(filters.sort)}</div>
          <div><strong>feMap keys:</strong> {Object.keys(feMap).length}</div>
          <div><strong>selected:</strong> {selected.size}</div>
        </div>
      </details>
      )}

      {error && <LoadError error={error} what="přijaté faktury" onRetry={load} />}
      {resultMsg && <Note kind={noteKind(resultMsg)} onClose={() => setResultMsg(null)}>{resultMsg}</Note>}

      {/* Bulk progress */}
      {bulkPushing && (
        <div className="mb-4 p-3 rounded-card flex items-center gap-3" style={{ background: '#dbeafe', color: '#2563eb', fontSize: 13 }}>
          <div className="animate-spin rounded-full h-4 w-4 border-t-2" style={{ borderColor: '#2563eb' }} />
          Odesílám faktury do Abra Flexi…
        </div>
      )}

      {loading ? <Loading /> : error ? null : (
        <>
          <Table stack="tablet">
            <thead>
              <TRow header>
                <TH>
                  <input type="checkbox" checked={selected.size > 0 && selected.size === validatedCount && validatedCount > 0}
                    onChange={toggleSelectAll} className="cursor-pointer" style={{ accentColor: '#1a8a18' }} />
                </TH>
                <TH>Číslo</TH><TH>Dodavatel</TH><TH>Popis</TH><TH>Kategorie</TH><TH>Částka</TH>
                <TH>Datum</TH><TH>Splatnost</TH><TH>Stav</TH><TH>Flexi</TH><TH>Akce</TH>
              </TRow>
            </thead>
            <tbody>
              {invoices.map(inv => {
                const st = STATUS_MAP[inv.status] || STATUS_MAP.draft
                const fe = feMap[inv.id]
                const aiClass = fe?.metadata?.ai_classification
                const flexiSt = fe ? (FLEXI_STATUS_MAP[fe.status] || null) : null
                const canPush = fe?.status === 'validated'
                const isExpanded = expandedAI === inv.id
                const isPushing = pushingId === inv.id
                const catLabel = aiClass?.category ? (CATEGORY_LABELS[aiClass.category] || aiClass.category) : null

                return (
                  <Fragment key={inv.id}>
                    <tr key={inv.id} className={TAB_ROW} style={{ borderBottom: '1px solid #d4e8e0' }}>
                      {/* Karta (mobil/tablet): prázdná buňka bez zaškrtávátka se skryje */}
                      <TD className={canPush ? undefined : 'max-lg:!hidden'}>
                        {canPush ? (
                          <input type="checkbox" checked={selected.has(inv.id)}
                            onChange={() => toggleSelect(inv.id)} className="cursor-pointer" style={{ accentColor: '#1a8a18' }} />
                        ) : <span style={{ width: 14, display: 'inline-block' }} />}
                      </TD>
                      <TD mono bold>{inv.number || '—'}</TD>
                      <TD>{inv.notes?.split('\n')[0] || inv.profiles?.full_name || '—'}</TD>
                      <TD>{inv.notes || '—'}</TD>
                      <TD>
                        {catLabel ? (
                          <span className="cursor-pointer" onClick={() => setExpandedAI(isExpanded ? null : inv.id)}
                            title={aiClass?.classification_note || ''}>
                            <Badge label={catLabel} color="#7c3aed" bg="#ede9fe" />
                          </span>
                        ) : fe ? (
                          <span className="text-sm" style={{ color: '#6b7280' }}>—</span>
                        ) : (
                          <span className="text-sm" style={{ color: '#d4d4d8' }}>—</span>
                        )}
                      </TD>
                      <TD bold>{fmt(inv.total)}</TD>
                      <TD>{inv.issue_date ? new Date(inv.issue_date).toLocaleDateString('cs-CZ') : '—'}</TD>
                      <TD>{inv.due_date ? new Date(inv.due_date).toLocaleDateString('cs-CZ') : '—'}</TD>
                      <TD><Badge label={st.label} color={st.color} bg={st.bg} /></TD>
                      <TD>
                        {flexiSt ? (
                          <Badge label={flexiSt.label} color={flexiSt.color} bg={flexiSt.bg} />
                        ) : (
                          <span className="text-sm" style={{ color: '#d4d4d8' }}>—</span>
                        )}
                      </TD>
                      <TD>
                        <div className="flex gap-1 flex-wrap max-lg:justify-end">
                          {inv.status !== 'paid' && (
                            <button onClick={() => markPaid(inv)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px]"
                              style={{ color: '#1a8a18', background: 'none', border: 'none', padding: '4px 6px' }}>Zaplatit</button>
                          )}
                          {canPush && (
                            <button onClick={() => pushToFlexi(inv.id)}
                              disabled={isPushing}
                              className="text-sm font-bold cursor-pointer max-lg:min-h-[36px]"
                              style={{ color: '#2563eb', background: 'none', border: 'none', padding: '4px 6px', opacity: isPushing ? 0.5 : 1 }}>
                              {isPushing ? '…' : '→ Flexi'}
                            </button>
                          )}
                          {fe && (
                            <button onClick={() => setDocView(fe)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px]"
                              style={{ color: '#7c3aed', background: 'none', border: 'none', padding: '4px 6px' }}>Doklad</button>
                          )}
                        </div>
                      </TD>
                    </tr>
                    {/* AI classification expanded row */}
                    {isExpanded && aiClass && (
                      <tr key={inv.id + '-ai'} style={{ background: '#faf5ff', borderBottom: '1px solid #d4e8e0' }}>
                        <td colSpan={11} style={{ padding: '12px 16px' }}>
                          <div className="flex flex-wrap items-start gap-6">
                            <AIDetail label="AI návrh kategorie" value={catLabel} />
                            <AIDetail label="Navrhovaný účet" value={aiClass.suggested_account} mono />
                            <AIDetail label="Opakující se" value={aiClass.is_recurring ? 'Ano' : 'Ne'} />
                            <AIDetail label="Poznámka" value={aiClass.classification_note} />
                            <div className="flex gap-2 ml-auto max-lg:flex-wrap">
                              <button onClick={() => { acceptClassification(inv.id); setExpandedAI(null) }}
                                className="text-sm font-bold cursor-pointer rounded-btn max-lg:min-h-[40px]"
                                style={{ padding: '6px 14px', background: '#dcfce7', border: '1px solid #86efac', color: '#1a8a18' }}>
                                Přijmout klasifikaci
                              </button>
                              <button onClick={() => { rejectClassification(inv.id); setExpandedAI(null) }}
                                className="text-sm font-bold cursor-pointer rounded-btn max-lg:min-h-[40px]"
                                style={{ padding: '6px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
                                Odmítnout a upravit
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
              {invoices.length === 0 && <tr style={{ borderBottom: '1px solid #d4e8e0' }}><TD label="" colSpan={11}>Žádné přijaté faktury</TD></tr>}
            </tbody>
          </Table>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {showAdd && <AddReceivedModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load() }} />}

      {docView && <DocViewerModal fe={docView} onClose={() => setDocView(null)} />}

      {/* Bulk confirm dialog */}
      {showBulkConfirm && (
        <Modal open title="Hromadný export do Flexi" onClose={() => setShowBulkConfirm(false)}>
          <p className="text-sm mb-4" style={{ color: '#1a2e22' }}>
            Odeslat <strong>{selectedValidated}</strong> faktur do Abra Flexi?
          </p>
          <div className="flex justify-end gap-3">
            <Button onClick={() => setShowBulkConfirm(false)}>Zrušit</Button>
            <Button green onClick={bulkPushToFlexi}>Odeslat do Flexi</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/* AIDetail and CheckboxFilterGroup jsou v ./receivedInvoicesConstants.jsx */

// Scan dokladu (private bucket → signed URL) + překlad položek/dodavatele.
async function resolveScanUrl(meta) {
  const tries = [['documents', meta.backup_path], ['invoices-received', meta.storage_path]].filter(([, p]) => p)
  for (const [bucket, path] of tries) {
    try {
      const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 600)
      if (data?.signedUrl) return data.signedUrl
    } catch { /* try next */ }
  }
  return null
}

function DocViewerModal({ fe, onClose }) {
  const meta = fe?.metadata || {}
  const lang = meta.source_language || 'cs'
  const items = Array.isArray(meta.line_items) ? meta.line_items : []
  const [url, setUrl] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => { let on = true; (async () => { const u = await resolveScanUrl(meta); if (on) { setUrl(u); setLoading(false) } })(); return () => { on = false } }, [])

  const fields = [
    ['Dodavatel', meta.supplier_name_cs || meta.supplier_name], ['Jazyk dokladu', lang],
    ['Měna', meta.currency], ['Kurz ČNB', (meta.currency && meta.currency !== 'CZK' && meta.fx_rate) ? `${meta.fx_rate} (${meta.fx_date || ''})` : null],
    ['Č. dokladu', meta.invoice_number], ['VS', meta.variable_symbol], ['Splatnost', meta.due_date],
    ['IČO', meta.supplier_ico], ['Č. účtu', meta.supplier_bank_account],
  ].filter(([, v]) => v)

  return (
    <Modal open title="Doklad — scan a překlad" onClose={onClose}>
      <div className="flex flex-col gap-3" style={{ maxHeight: '74vh', overflowY: 'auto' }}>
        <div className="text-sm flex flex-wrap gap-x-4 gap-y-1" style={{ color: '#1a2e22' }}>
          {fields.map(([k, v]) => <span key={k}><b>{k}:</b> {v}</span>)}
        </div>
        {lang !== 'cs' && meta.supplier_name && meta.supplier_name_cs && (
          <div className="text-xs" style={{ color: '#1a2e22', opacity: 0.7 }}>Dodavatel originál: „{meta.supplier_name}" → „{meta.supplier_name_cs}"</div>
        )}
        {items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="text-xs w-full" style={{ borderCollapse: 'collapse' }}>
              <thead><tr style={{ borderBottom: '1px solid #d4e8e0' }}>
                {['Originál', 'Překlad (CZ)', 'Ks', 'Cena'].map(h => <th key={h} className="text-left font-extrabold uppercase" style={{ padding: '4px 6px', color: '#1a2e22' }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i} style={{ borderTop: '1px solid #eef5f1' }}>
                    <td style={{ padding: '4px 6px', color: '#0f1a14' }}>{it.description || '—'}</td>
                    <td style={{ padding: '4px 6px', color: '#0f1a14' }}>{it.description_cs || (lang === 'cs' ? (it.description || '—') : '—')}</td>
                    <td style={{ padding: '4px 6px' }}>{it.quantity ?? '—'}</td>
                    <td style={{ padding: '4px 6px' }}>{it.amount ?? it.unit_price ?? '—'}{meta.currency && meta.currency !== 'CZK' ? ` ${meta.currency}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Scan dokladu</div>
          {loading ? <div className="py-6 text-center text-sm" style={{ opacity: 0.5 }}>Načítám scan…</div>
            : url ? <img src={url} alt="scan dokladu" style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid #d4e8e0' }} />
            : <div className="text-sm" style={{ color: '#dc2626' }}>Scan není k dispozici.</div>}
        </div>
      </div>
    </Modal>
  )
}
