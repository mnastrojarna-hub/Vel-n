import { useState, useEffect } from 'react'
import BulkActionsBar, { SelectAllCheckbox, RowCheckbox } from '../../components/ui/BulkActionsBar'
import { fetchAllRows } from '../../lib/branchFleet'
import { exportToCsv, bulkDelete } from '../../lib/bulkActions'
import { supabase } from '../../lib/supabase'
import DocScopeSelect from '../../components/ui/DocScopeSelect'
import { useDocScope, invoiceScopeOr, dateScopeOr, applyScope } from '../../lib/docScope'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import Pagination from '../../components/ui/Pagination'
import { findBestMatch, StatCard, MiniField, DeliveryNoteDetailModal, MatchModal } from './DeliveryNotesHelpers'
import { TAB_ROW } from './FinanceAStack'
import { Loading, LoadError } from '../../components/ui/States'
import { Note, noteKind, runBulk, must } from '../finance/financeUi'
import { staffErr } from '../../lib/staffError'

const PER_PAGE = 25

const MATCH_STATUS = {
  matched: { label: 'Napárováno', color: '#1a8a18', bg: '#dcfce7' },
  unmatched: { label: 'Čeká na fakturu', color: '#b45309', bg: '#fef3c7' },
  missing_dl: { label: 'Chybí dodací list', color: '#dc2626', bg: '#fee2e2' },
  manual: { label: 'Ručně', color: '#6b7280', bg: '#f3f4f6' },
}

export default function DeliveryNotesTab() {
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [stats, setStats] = useState({ total: 0, matched: 0, unmatched: 0, missingDl: 0 })
  const [filter, setFilter] = useState('all') // all | unmatched | matched | missing_dl
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState(null)
  const [resultMsg, setResultMsg] = useState(null)
  const [matchModal, setMatchModal] = useState(null)
  const [invoices, setInvoices] = useState([])
  const [matchSearch, setMatchSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState(new Set())

  const [scope, setScope, scopeInfo] = useDocScope()
  useEffect(() => { if (scopeInfo !== undefined) load() }, [page, filter, search, scope, scopeInfo])

  async function load() {
    setLoading(true); setError(null)
    try {
      // Load stats
      const dlScope = dateScopeOr(scope, scopeInfo, 'delivery_date')
      const allDl = await fetchAllRows(() => applyScope(supabase.from('delivery_notes').select('id, matched_invoice_id'), dlScope).order('id'))
      const matched = (allDl || []).filter(d => d.matched_invoice_id).length
      const unmatched = (allDl || []).filter(d => !d.matched_invoice_id).length

      // Count received invoices without DL
      const invoicesNoDl = await fetchAllRows(() => applyScope(supabase.from('invoices')
        .select('id')
        .eq('type', 'received')
        .is('matched_delivery_note_id', null), invoiceScopeOr(scope, scopeInfo)).order('id'))
      const missingDl = (invoicesNoDl || []).length

      setStats({ total: (allDl || []).length, matched, unmatched, missingDl })

      // Build query
      let query = supabase.from('delivery_notes')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)

      if (filter === 'matched') query = query.not('matched_invoice_id', 'is', null)
      if (filter === 'unmatched') query = query.is('matched_invoice_id', null)
      query = applyScope(query, dlScope, search ? `supplier_name.ilike.%${search}%,dl_number.ilike.%${search}%,notes.ilike.%${search}%` : null)

      const { data, count, error: err } = await query
      if (err) throw err

      // If filter is missing_dl, load invoices without DL instead
      if (filter === 'missing_dl') {
        let invQuery = supabase.from('invoices')
          .select('*', { count: 'exact' })
          .eq('type', 'received')
          .is('matched_delivery_note_id', null)
          .order('issue_date', { ascending: false })
          .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
        invQuery = applyScope(invQuery, invoiceScopeOr(scope, scopeInfo), search ? `number.ilike.%${search}%,notes.ilike.%${search}%` : null)
        const { data: invData, count: invCount, error: invErr } = await invQuery
        if (invErr) throw invErr
        // Map invoices to DL-like structure for display
        setNotes((invData || []).map(inv => ({
          id: inv.id,
          _isInvoice: true,
          dl_number: inv.number,
          supplier_name: inv.notes?.split('\n')[0] || '—',
          total_amount: inv.total,
          issue_date: inv.issue_date,
          matched_invoice_id: null,
          items: inv.items,
          notes: inv.notes,
        })))
        setTotal(invCount || 0)
      } else {
        setNotes(data || [])
        setTotal(count || 0)
      }
    } catch (e) { setError(e) }
    setLoading(false)
  }

  async function openMatchModal(dl) {
    setMatchModal(dl)
    setMatchSearch('')
    // Load unmatched received invoices
    const { data, error: invErr } = await supabase.from('invoices')
      .select('*')
      .eq('type', 'received')
      .is('matched_delivery_note_id', null)
      .order('issue_date', { ascending: false })
      .limit(50)
    if (invErr) { setMatchModal(null); setResultMsg(`Nepodařilo se načíst přijaté faktury. ${staffErr(invErr, 'Zkuste to znovu.')}`); return }
    setInvoices(data || [])
  }

  async function matchDlToInvoice(dl, invoiceId) {
    setResultMsg(null)
    try {
      // Update DL
      await must(supabase.from('delivery_notes')
        .update({ matched_invoice_id: invoiceId, match_method: 'manual', matched_at: new Date().toISOString() })
        .eq('id', dl.id))
      // Update Invoice
      await must(supabase.from('invoices')
        .update({ matched_delivery_note_id: dl.id })
        .eq('id', invoiceId))
      setResultMsg('Dodací list napárován k faktuře')
      setMatchModal(null)
      await load()
    } catch (e) { setResultMsg(`Nepodařilo se to. ${staffErr(e, 'Zkuste to znovu.')}`) }
  }

  async function unmatchDl(dl) {
    try {
      if (dl.matched_invoice_id) {
        await must(supabase.from('invoices')
          .update({ matched_delivery_note_id: null })
          .eq('id', dl.matched_invoice_id))
      }
      await must(supabase.from('delivery_notes')
        .update({ matched_invoice_id: null, match_method: null, matched_at: null })
        .eq('id', dl.id))
      setResultMsg('Párování zrušeno')
      await load()
    } catch (e) { setResultMsg(`Nepodařilo se to. ${staffErr(e, 'Zkuste to znovu.')}`) }
  }

  async function runAiMatching() {
    setResultMsg(null); setLoading(true)
    try {
      // Get all unmatched DLs
      const unmatchedDls = await fetchAllRows(() => supabase.from('delivery_notes')
        .select('*')
        .is('matched_invoice_id', null).order('id'))

      // Get all unmatched received invoices
      const unmatchedInvs = await fetchAllRows(() => supabase.from('invoices')
        .select('*')
        .eq('type', 'received')
        .is('matched_delivery_note_id', null).order('id'))

      let matchCount = 0
      for (const dl of (unmatchedDls || [])) {
        const match = findBestMatch(dl, unmatchedInvs || [])
        if (match) {
          await must(supabase.from('delivery_notes')
            .update({ matched_invoice_id: match.id, match_method: 'ai', match_confidence: match.confidence, matched_at: new Date().toISOString() })
            .eq('id', dl.id))
          await must(supabase.from('invoices')
            .update({ matched_delivery_note_id: dl.id })
            .eq('id', match.id))
          // Remove matched invoice from pool
          const idx = unmatchedInvs.indexOf(match)
          if (idx >= 0) unmatchedInvs.splice(idx, 1)
          matchCount++
        }
      }
      setResultMsg(`AI párování: ${matchCount} dodacích listů napárováno`)
      await load()
    } catch (e) { setResultMsg(`Nepodařilo se to. ${staffErr(e, 'Zkuste to znovu.')}`) }
    setLoading(false)
  }

  const totalPages = Math.ceil(total / PER_PAGE)
  const fmt = n => (n || 0).toLocaleString('cs-CZ') + ' Kč'

  return (
    <div>
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <StatCard label="Dodacích listů" value={error ? '—' : stats.total} color="#1a2e22" />
        <StatCard label="Napárováno" value={error ? '—' : stats.matched} color="#1a8a18" />
        <StatCard label="Čeká na fakturu" value={error ? '—' : stats.unmatched} color="#b45309" />
        <StatCard label="Faktur bez dodacího listu" value={error ? '—' : stats.missingDl} color="#dc2626" />
      </div>

      {/* AI matching button */}
      {(stats.unmatched > 0 || stats.missingDl > 0) && (
        <div className="mb-4">
          <Button green onClick={runAiMatching}>
            Spárovat automaticky ({stats.unmatched} dodacích listů, {stats.missingDl} faktur)
          </Button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        {[
          { value: 'all', label: 'Vše' },
          { value: 'unmatched', label: 'Čeká na fakturu' },
          { value: 'matched', label: 'Napárováno' },
          { value: 'missing_dl', label: 'Faktury bez dodacího listu' },
        ].map(f => (
          <button key={f.value} onClick={() => { setPage(1); setFilter(f.value) }}
            className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[36px]"
            style={{
              padding: '6px 14px',
              background: filter === f.value ? '#1a2e22' : '#f1faf7',
              color: filter === f.value ? '#74FB71' : '#1a2e22',
              border: 'none',
              boxShadow: filter === f.value ? '0 2px 8px rgba(26,46,34,.25)' : 'none',
            }}>
            {f.label}
          </button>
        ))}
        <DocScopeSelect value={scope} info={scopeInfo} onChange={v => { setPage(1); setScope(v) }} />
        <input type="text" value={search} onChange={e => { setPage(1); setSearch(e.target.value) }}
          placeholder="Hledat dodavatel, číslo…"
          className="rounded-btn text-sm outline-none"
          style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22', minWidth: 180 }} />
      </div>

      {error && <LoadError error={error} what="dodací listy" onRetry={load} />}
      {resultMsg && <Note kind={noteKind(resultMsg)} onClose={() => setResultMsg(null)}>{resultMsg}</Note>}

      {loading ? <Loading /> : error ? null : (
        <>
          <BulkActionsBar count={selectedIds.size} onClear={() => setSelectedIds(new Set())} actions={[
            { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('dodaci-listy', [
              { key: 'dl_number', label: 'Číslo' }, { key: 'supplier_name', label: 'Dodavatel' },
              { key: 'total_amount', label: 'Částka' }, { key: 'delivery_date', label: 'Datum' },
              { key: 'matched_invoice_id', label: 'Spárováno', format: v => v ? 'ANO' : 'NE' },
            ], notes.filter(n => selectedIds.has(n.id) && !n._isInvoice)) },
            { label: 'Smazat', icon: '🗑', danger: true, onClick: () => runBulk({ question: `Trvale smazat ${selectedIds.size} dodacích listů?`, danger: true, confirmLabel: 'Smazat', run: () => bulkDelete('delivery_notes', [...selectedIds], 'delivery_notes_bulk_deleted'), done: () => { setSelectedIds(new Set()); load() } }) },
          ]} />
          <Table stack="tablet">
            <thead>
              <TRow header>
                <TH><SelectAllCheckbox items={notes.filter(n => !n._isInvoice)} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TH>
                <TH>{filter === 'missing_dl' ? 'Č. faktury' : 'Číslo'}</TH>
                <TH>Dodavatel</TH>
                <TH>Částka</TH>
                <TH>Datum</TH>
                <TH>Položky</TH>
                <TH>Stav</TH>
                <TH>Akce</TH>
              </TRow>
            </thead>
            <tbody>
              {notes.map(dl => {
                const isInvoice = dl._isInvoice
                const status = isInvoice ? 'missing_dl'
                  : dl.matched_invoice_id ? 'matched' : 'unmatched'
                const st = MATCH_STATUS[status]
                const itemCount = Array.isArray(dl.items) ? dl.items.length : 0

                return (
                  <tr key={dl.id} className={TAB_ROW} style={{ borderBottom: '1px solid #d4e8e0' }}>
                    {/* Karta (mobil/tablet): faktura bez DL nemá zaškrtávátko → prázdnou buňku skrýt */}
                    <TD className={dl._isInvoice ? 'max-lg:!hidden' : undefined}>{!dl._isInvoice && <RowCheckbox id={dl.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />}</TD>
                    <TD mono bold>{dl.dl_number || '—'}</TD>
                    <TD><span className="text-sm font-bold" style={{ color: '#1a2e22' }}>{dl.supplier_name || '—'}</span></TD>
                    <TD bold>{fmt(dl.total_amount)}</TD>
                    <TD>{(dl.issue_date || dl.delivery_date) ? new Date(dl.issue_date || dl.delivery_date).toLocaleDateString('cs-CZ') : '—'}</TD>
                    <TD>{itemCount > 0 ? `${itemCount} pol.` : '—'}</TD>
                    <TD>
                      <Badge label={st.label} color={st.color} bg={st.bg} />
                      {dl.match_method === 'ai' && (
                        <span className="ml-1 text-[11px] lg:text-[9px] font-bold" style={{ color: '#7c3aed' }}>
                          AI {dl.match_confidence ? `${(dl.match_confidence * 100).toFixed(0)}%` : ''}
                        </span>
                      )}
                    </TD>
                    <TD>
                      <div className="flex gap-1 flex-wrap max-lg:justify-end">
                        <button onClick={() => setDetail(dl)}
                          className="text-sm font-bold cursor-pointer rounded max-lg:min-h-[36px]"
                          style={{ color: '#2563eb', background: '#dbeafe', border: 'none', padding: '4px 10px' }}>
                          Detail
                        </button>
                        {!isInvoice && !dl.matched_invoice_id && (
                          <button onClick={() => openMatchModal(dl)}
                            className="text-sm font-bold cursor-pointer rounded max-lg:min-h-[36px]"
                            style={{ color: '#fff', background: '#1a8a18', border: 'none', padding: '4px 10px' }}>
                            Párovat
                          </button>
                        )}
                        {!isInvoice && dl.matched_invoice_id && (
                          <button onClick={() => unmatchDl(dl)}
                            className="text-sm font-bold cursor-pointer rounded max-lg:min-h-[36px]"
                            style={{ color: '#dc2626', background: '#fee2e2', border: '1px solid #fca5a5', padding: '4px 10px' }}>
                            Zrušit
                          </button>
                        )}
                      </div>
                    </TD>
                  </tr>
                )
              })}
              {notes.length === 0 && <tr style={{ borderBottom: '1px solid #d4e8e0' }}><TD label="" colSpan={8}>{filter === 'missing_dl' ? 'Žádné faktury bez dodacího listu' : 'Žádné dodací listy'}</TD></tr>}
            </tbody>
          </Table>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      <DeliveryNoteDetailModal detail={detail} setDetail={setDetail} fmt={fmt} />

      <MatchModal matchModal={matchModal} setMatchModal={setMatchModal} matchSearch={matchSearch} setMatchSearch={setMatchSearch} invoices={invoices} matchDlToInvoice={matchDlToInvoice} fmt={fmt} />
    </div>
  )
}
