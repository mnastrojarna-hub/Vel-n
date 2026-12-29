import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { debugLog, debugError } from '../../lib/debugLog'
import { useDebugMode } from '../../hooks/useDebugMode'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import SearchInput from '../../components/ui/SearchInput'
import DocScopeSelect from '../../components/ui/DocScopeSelect'
import { useDocScope, dateScopeOr } from '../../lib/docScope'
import Pagination from '../../components/ui/Pagination'
import BulkActionsBar, { SelectAllCheckbox, RowCheckbox } from '../../components/ui/BulkActionsBar'
import { bulkDelete, exportToCsv } from '../../lib/bulkActions'
import { sanitizeHtml } from '../../lib/sanitize'
import { DocCheckAll, DocCheckRow } from './DocStackChecks'
import GenerateDocModal from './GenerateDocModal'
import { PER_PAGE, TYPE_OPTIONS, resolveDocType, resolveDocLabel, loadGeneratedPage } from './generatedDocs'
import { GEAR_PILL, isGearBooking } from '../../lib/bookingKind'
import { storedIfIssuedBeforeSwitch, STORED_MISSING_NOTE } from '../../lib/storedDocument'
import { fillDocVars } from '../../lib/htmlEscape'
import { Loading, LoadError } from '../../components/ui/States'
import { Note, runBulk, must } from '../finance/financeUi'
import { staffErr } from '../../lib/staffError'

const STORAGE_KEY = 'velin_generated_filters'
const defaultFilters = { search: '', types: [], sort: 'date_desc' }

function loadFilters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return { ...defaultFilters, ...parsed }
    }
  } catch { /* ignore */ }
  return { ...defaultFilters }
}

export default function GeneratedTab() {
  const debugMode = useDebugMode()
  const [docs, setDocs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null) // načtení seznamu
  const [msg, setMsg] = useState(null) // stažení dokumentu
  const seq = useRef(0)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [filters, setFilters] = useState(loadFilters)
  const [preview, setPreview] = useState(null)
  const [previewHtml, setPreviewHtml] = useState('')
  const [previewPdfUrl, setPreviewPdfUrl] = useState(null) // uložené PDF dokumentu vystaveného před změnou provozovatele
  const [showGenerate, setShowGenerate] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())

  // Persist filters to localStorage
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(filters)) } catch { /* ignore */ }
  }, [filters])

  const [scope, setScope, scopeInfo] = useDocScope()
  useEffect(() => { if (scopeInfo !== undefined) load() }, [page, filters, scope, scopeInfo])

  async function load() {
    const my = ++seq.current
    setLoading(true); setError(null)
    try {
      debugLog('GeneratedTab', 'load', { page, filters })
      const r = await loadGeneratedPage({ page, search: filters.search || '', types: filters.types || [], sort: filters.sort, scopeOr: dateScopeOr(scope, scopeInfo, null) })
      if (my !== seq.current) return
      setDocs(r.docs); setTotal(r.total)
    } catch (e) {
      debugError('GeneratedTab', 'load', e)
      if (my === seq.current) setError(e)
    } finally { if (my === seq.current) setLoading(false) }
  }

  function generateFilledHtml(doc) {
    // Elektronické protokoly nesou hotové podepsané HTML přímo v filled_data
    // (template_id je null, není co plnit ze šablony).
    if (doc.filled_data?._signed_html) return doc.filled_data._signed_html
    const template = doc._template?.content_html
    const data = doc.filled_data
    if (!template || !data) return null
    return fillDocVars(template, data)
  }

  async function download(doc) {
    try {
      if (doc.pdf_path) {
        const { data, error } = await supabase.storage.from('documents').download(doc.pdf_path)
        if (!error && data) {
          const url = URL.createObjectURL(data)
          const a = document.createElement('a'); a.href = url
          a.download = (doc._template?.name || 'document') + (doc.pdf_path.endsWith('.html') ? '.html' : '.pdf')
          a.click(); URL.revokeObjectURL(url); return
        }
      }
      const html = generateFilledHtml(doc)
      if (html) {
        const blob = new Blob([html], { type: 'text/html' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url
        a.download = (doc._template?.name || 'document') + '.html'; a.click(); URL.revokeObjectURL(url)
      } else { setMsg('Dokument nemá obsah ke stažení.') }
    } catch (e) { setMsg(staffErr(e, 'Dokument se nepodařilo stáhnout. Zkuste to znovu.')) }
  }

  async function showPreviewModal(doc) {
    // Dokument vystavený před změnou provozovatele (company_info.valid_from) se NESKLÁDÁ z dnešní
    // šablony (nese už nového provozovatele) — ukáže se uložený soubor / podepsané HTML.
    const stored = await storedIfIssuedBeforeSwitch(doc)
    if (stored?.kind === 'pdf') { setPreviewHtml(''); setPreviewPdfUrl(stored.url); setPreview(doc); return }
    const html = stored?.kind === 'html' ? stored.html : generateFilledHtml(doc)
    const note = stored?.kind === 'missing' && html ? `<p style="color:#b45309;font-size:12px;margin:0 0 12px">${STORED_MISSING_NOTE}</p>` : ''
    setPreviewPdfUrl(null)
    setPreviewHtml(html ? note + html : '<p style="color:#1a2e22;text-align:center;padding:40px;">Obsah dokumentu není dostupný.</p>')
    setPreview(doc)
  }

  function closePreview() { if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl); setPreviewPdfUrl(null); setPreview(null) }

  const totalPages = Math.ceil(total / PER_PAGE)
  const hasActiveFilters = filters.search || filters.types.length > 0 || filters.sort !== 'date_desc'

  async function bulkDownload() {
    const selected = docs.filter(d => selectedIds.has(d.id))
    for (const d of selected) {
      // sequenční stahování — paralelní by browser bloknul jako pop-up spam
      // eslint-disable-next-line no-await-in-loop
      await download(d)
    }
  }

  const ids = [...selectedIds]
  const bulkActions = [
    { label: 'Stáhnout', icon: '⬇', onClick: bulkDownload },
    { label: 'Export CSV', icon: '⬇', onClick: () => exportToCsv('generated_documents', [
      { key: 'id', label: 'ID' },
      { key: '_typeLabel', label: 'Typ' },
      { key: '_customerName', label: 'Zákazník' },
      { key: '_motoModel', label: 'Motorka' },
      { key: '_bookingShort', label: 'Rezervace' },
      { key: 'created_at', label: 'Vytvořeno', format: v => v ? new Date(v).toLocaleString('cs-CZ') : '' },
      { key: 'pdf_path', label: 'Soubor' },
    ], docs.filter(d => selectedIds.has(d.id)).map(d => ({
      ...d,
      _typeLabel: resolveDocLabel(d) === '—' ? '' : resolveDocLabel(d),
      _customerName: d.profiles?.full_name || '',
      _motoModel: d.bookings?.motorcycles?.model || '',
      _bookingShort: d.bookings?.id ? d.bookings.id.slice(-8).toUpperCase() : '',
    }))) },
    { label: 'Smazat', icon: '🗑', danger: true, onClick: () => runBulk({
      question: `Trvale smazat vybrané dokumenty (${ids.length})? Smaže se záznam i uložený soubor.`, danger: true, confirmLabel: 'Smazat',
      run: async () => {
        // cesty z databáze — výběr může být i z jiné stránky; soubory až po smazání záznamů (jinak by po chybě zůstal záznam bez souboru)
        const rows = await must(supabase.from('generated_documents').select('pdf_path').in('id', ids))
        const res = await bulkDelete('generated_documents', ids, 'generated_documents_bulk_deleted')
        const paths = (rows || []).map(d => d.pdf_path).filter(Boolean)
        if (!res.error && paths.length) await supabase.storage.from('documents').remove(paths).catch(() => {})
        return res
      },
      done: () => { setSelectedIds(new Set()); load() },
    }) },
  ]

  return (
    <div>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <SearchInput value={filters.search} onChange={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }} placeholder="Hledat dokument, zákazníka…" />
        <DocScopeSelect value={scope} info={scopeInfo} onChange={v => { setPage(1); setScope(v) }} />
        <select value={filters.sort} onChange={e => { setPage(1); setFilters(f => ({ ...f, sort: e.target.value })) }}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none"
          style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="date_desc">Datum ↓ nejnovější</option>
          <option value="date_asc">Datum ↑ nejstarší</option>
        </select>
        <CheckboxFilterGroup
          label="Typ dokumentu"
          options={TYPE_OPTIONS}
          selected={filters.types}
          onChange={types => { setPage(1); setFilters(f => ({ ...f, types })) }}
        />
        {hasActiveFilters && (
          <button
            onClick={() => { setPage(1); setFilters({ ...defaultFilters }) }}
            className="text-sm font-bold cursor-pointer rounded-btn"
            style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
            Resetovat filtry
          </button>
        )}
        <div className="ml-auto">
          <Button green onClick={() => setShowGenerate(true)}>+ Vygenerovat dokument</Button>
        </div>
      </div>

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <details className="mb-4">
        <summary className="text-xs font-bold cursor-pointer" style={{ color: '#6b7280' }}>DIAGNOSTIKA</summary>
        <pre className="text-xs mt-1 p-2 rounded-card overflow-auto" style={{ background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22', maxHeight: 150 }}>
{JSON.stringify({ filters, page, total, docsCount: docs.length, hasActiveFilters }, null, 2)}
        </pre>
      </details>
      )}

      {error && <LoadError error={error} what="vygenerované dokumenty" onRetry={load} />}
      {msg && <Note onClose={() => setMsg(null)}>{msg}</Note>}

      {loading ? <Loading /> : error ? null : (
        <>
          <BulkActionsBar count={selectedIds.size} onClear={() => setSelectedIds(new Set())} actions={bulkActions} />
          {/* < 1024 px: řádky jako karty (7 sloupců se na telefon ani tablet nevejde) */}
          <Table stack="tablet">
            <thead>
              <TRow header>
                <TH><DocCheckAll><SelectAllCheckbox items={docs} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></DocCheckAll></TH>
                <TH>Typ</TH><TH>Zákazník</TH><TH>Motorka</TH>
                <TH>Rezervace</TH><TH>Datum</TH><TH>Akce</TH>
              </TRow>
            </thead>
            <tbody>
              {docs.map(d => {
                const typeName = resolveDocLabel(d)
                const docType = resolveDocType(d)
                return (
                  <tr key={d.id} style={{ borderBottom: '1px solid #d4e8e0', background: selectedIds.has(d.id) ? '#fef9c3' : undefined }}>
                    <TD label=""><DocCheckRow><RowCheckbox id={d.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></DocCheckRow></TD>
                    <TD>
                      <Badge label={typeName}
                        color={docType === 'rental_contract' ? '#2563eb' : docType === 'gear_rental_contract' ? GEAR_PILL.color : docType === 'vop' ? '#059669' : '#b45309'}
                        bg={docType === 'rental_contract' ? '#dbeafe' : docType === 'gear_rental_contract' ? GEAR_PILL.bg : docType === 'vop' ? '#d1fae5' : '#fef3c7'} />
                    </TD>
                    <TD>{d.profiles?.full_name || '—'}</TD>
                    <TD>{d.bookings?.motorcycles?.model || (isGearBooking(d.bookings) ? 'Jen výbava' : '—')}</TD>
                    <TD mono>{d.bookings?.id ? d.bookings.id.slice(-8).toUpperCase() : '—'}</TD>
                    <TD>{d.created_at ? new Date(d.created_at).toLocaleDateString('cs-CZ') : '—'}</TD>
                    <TD>
                      <div className="flex gap-1 max-lg:justify-end">
                        <button onClick={() => showPreviewModal(d)}
                          className="text-sm font-bold cursor-pointer max-lg:min-h-[40px]"
                          style={{ color: '#2563eb', background: 'none', border: 'none', padding: '4px 6px' }}>Náhled</button>
                        <button onClick={() => download(d)}
                          className="text-sm font-bold cursor-pointer max-lg:min-h-[40px]"
                          style={{ color: '#1a2e22', background: 'none', border: 'none', padding: '4px 6px' }}>Stáhnout</button>
                      </div>
                    </TD>
                  </tr>
                )
              })}
              {docs.length === 0 && <TRow><TD colSpan={7}>{hasActiveFilters ? 'Filtrům neodpovídá žádný dokument.' : 'Žádné vygenerované dokumenty'}</TD></TRow>}
            </tbody>
          </Table>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {preview && (
        <Modal open title={`Náhled: ${resolveDocLabel(preview) === '—' ? 'Dokument' : resolveDocLabel(preview)}`} onClose={closePreview} wide>
          {preview.filled_data && (
            <div className="mb-3 p-3 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
              <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>Vyplněná data</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm">
                {Object.entries(preview.filled_data).filter(([k]) => !k.startsWith('_')).map(([k, v]) => (
                  <div key={k}>
                    <span style={{ color: '#1a2e22' }}>{k}: </span>
                    <span className="font-bold" style={{ color: '#0f1a14' }}>{v || '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {previewPdfUrl ? (
            <div className="rounded-card" style={{ background: '#fff', border: '1px solid #d4e8e0', overflow: 'hidden' }}>
              <iframe src={previewPdfUrl} style={{ width: '100%', height: 500, border: 'none' }} title="Náhled dokumentu" />
            </div>
          ) : (
            <div className="rounded-card" style={{ padding: 16, background: '#fff', border: '1px solid #d4e8e0', maxHeight: 500, overflow: 'auto' }}
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(previewHtml) }} />
          )}
          <div className="flex justify-end gap-3 mt-4">
            <Button onClick={() => download(preview)}>Stáhnout</Button>
            <Button onClick={closePreview}>Zavřít</Button>
          </div>
        </Modal>
      )}

      {showGenerate && (
        <GenerateDocModal onClose={() => setShowGenerate(false)} onGenerated={() => { setShowGenerate(false); load() }} />
      )}
    </div>
  )
}

function CheckboxFilterGroup({ label, options, selected, onChange }) {
  function toggle(value) {
    if (selected.includes(value)) {
      onChange(selected.filter(v => v !== value))
    } else {
      onChange([...selected, value])
    }
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{label}:</span>
      {options.map(opt => (
        <label key={opt.value} className="flex items-center gap-1 cursor-pointer text-sm max-lg:min-h-[34px]" style={{ color: '#1a2e22' }}>
          <input
            type="checkbox"
            checked={selected.includes(opt.value)}
            onChange={() => toggle(opt.value)}
            className="cursor-pointer"
            style={{ accentColor: '#1a8a18' }}
          />
          <span className={selected.includes(opt.value) ? 'font-bold' : ''}>{opt.label}</span>
        </label>
      ))}
    </div>
  )
}
