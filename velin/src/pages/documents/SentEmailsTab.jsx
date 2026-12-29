import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { useDebugMode } from '../../hooks/useDebugMode'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import SearchInput from '../../components/ui/SearchInput'
import Pagination from '../../components/ui/Pagination'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { sanitizeHtml } from '../../lib/sanitize'
import { DocCheckAll, DocCheckRow } from './DocStackChecks'
import { Loading, LoadError } from '../../components/ui/States'
import { Note } from '../finance/financeUi'
import { ask } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'

const PER_PAGE = 25

const STATUS_MAP = {
  sent: { label: 'Odesláno', color: '#1a8a18', bg: '#dcfce7' },
  delivered: { label: 'Doručeno', color: '#1a8a18', bg: '#dcfce7' },
  queued: { label: 'Ve frontě', color: '#b45309', bg: '#fef3c7' },
  failed: { label: 'Selhalo', color: '#dc2626', bg: '#fee2e2' },
  bounced: { label: 'Nedoručeno', color: '#dc2626', bg: '#fee2e2' },
}

const STATUS_OPTIONS = [
  { value: 'sent', label: 'Odesláno' },
  { value: 'delivered', label: 'Doručeno' },
  { value: 'queued', label: 'Ve frontě' },
  { value: 'failed', label: 'Selhalo' },
  { value: 'bounced', label: 'Nedoručeno' },
]

// „Object not found“ apod. = soubor v úložišti už není; jiná chyba projde společným překladem.
const fileErr = (e, text) => (/not.?found|nenalezen|chybí/i.test(e?.message || '') ? `${text} Soubor v úložišti už není.` : `${text} ${staffErr(e, 'Zkuste to znovu.')}`)

export default function SentEmailsTab() {
  const debugMode = useDebugMode()
  const [emails, setEmails] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null) // načtení seznamu
  const [msg, setMsg] = useState(null) // mazání, přílohy
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const defaultFilters = { search: '', statuses: [], sort: 'date_desc' }
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('velin_sentemails_filters')
      if (saved) return { ...defaultFilters, ...JSON.parse(saved) }
    } catch {}
    return defaultFilters
  })
  useEffect(() => { try { localStorage.setItem('velin_sentemails_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])
  const [preview, setPreview] = useState(null)
  const [attErr, setAttErr] = useState(null) // chyba přílohy — ukazuje se v okně náhledu (nad seznamem by byla schovaná pod ním)
  const [selected, setSelected] = useState(() => new Set())
  const [deleting, setDeleting] = useState(false)
  // Historické e-maily neukládaly attachments_meta → přílohu dohledáme podle rezervace.
  const [derivedAtt, setDerivedAtt] = useState(null) // null = neřešeno, [] = nic nenalezeno

  useEffect(() => { load() }, [page, filters])

  async function load() {
    setLoading(true); setError(null)
    try {
      debugLog('SentEmailsTab', 'load', { page, filters })
      let query = supabase
        .from('sent_emails')
        .select('*', { count: 'exact' })
      if (filters.search) query = query.or(`recipient_email.ilike.%${filters.search}%,subject.ilike.%${filters.search}%,template_slug.ilike.%${filters.search}%`)
      if (filters.statuses?.length > 0) query = query.in('status', filters.statuses)
      query = query.order('created_at', { ascending: filters.sort === 'date_asc' })
        .range((page - 1) * PER_PAGE, page * PER_PAGE - 1)
      const { data, count, error: err } = await debugAction('sent_emails.list', 'SentEmailsTab', () => query)
      if (err) throw err
      setEmails(data || [])
      setTotal(count || 0)
      setSelected(new Set())
    } catch (e) {
      debugError('SentEmailsTab', 'load', e)
      setError(e)
    } finally { setLoading(false) }
  }

  function toggleOne(id) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }
  function toggleAll() {
    setSelected(prev => prev.size === emails.length && emails.length > 0 ? new Set() : new Set(emails.map(e => e.id)))
  }
  async function deleteSelected() {
    if (selected.size === 0) return
    if (!(await ask(`Smazat vybrané zaslané e-maily (${selected.size})? Smaže se jen záznam ve Velínu, vrátit to nejde.`, { danger: true, confirmLabel: 'Smazat' }))) return
    setDeleting(true); setMsg(null)
    try {
      const ids = [...selected]
      const { error: err } = await debugAction('sent_emails.delete', 'SentEmailsTab', () => supabase.from('sent_emails').delete().in('id', ids))
      if (err) throw err
      setSelected(new Set())
      if (emails.length === ids.length && page > 1) setPage(p => p - 1)
      else load()
    } catch (e) {
      debugError('SentEmailsTab', 'deleteSelected', e)
      setMsg(staffErr(e, 'E-maily se nepodařilo smazat. Zkuste to znovu.'))
    } finally { setDeleting(false) }
  }

  // Smlouva / VOP / protokol se při úpravě rezervace přegenerují pod novým
  // `generated/<uuid>.pdf` a stará verze se z úložiště smaže (generate-document,
  // 2026-06-08). Uložený `storage_path` v sent_emails pak míří na neexistující
  // soubor → „Object not found". Dohledáme aktuální platný soubor přes booking_id
  // ze stejných tabulek, ze kterých čte i detail zákazníka (kde přílohy fungují).
  // Dohledá přílohy historického e-mailu (bez attachments_meta) podle rezervace
  // + šablony. Protokoly z `documents` (file_path), faktury z `invoices.pdf_path`.
  // Vrací [{filename, storage_path}] — stejný tvar jako attachments_meta.
  async function deriveAttachments(email) {
    const bookingId = email?.booking_id
    if (!bookingId) return []
    const slug = (email?.template_slug || '').toLowerCase()
    const subj = (email?.subject || '').toLowerCase()
    try {
      // Předávací / škodní protokol
      if (slug.includes('protocol') || slug.includes('protokol')) {
        const isDamage = slug.includes('damage') || slug.includes('poskoz')
        const types = isDamage ? ['damage_protocol', 'protocol_damage'] : ['handover_protocol', 'protocol']
        const { data } = await supabase.from('documents')
          .select('file_path, file_name, name, type, created_at')
          .eq('booking_id', bookingId).in('type', types)
          .not('file_path', 'is', null).order('created_at', { ascending: false })
        return (data || []).map(d => ({ filename: d.file_name || d.name || 'protokol.pdf', storage_path: d.file_path }))
      }
      // Storno rezervace — dobropis (credit_note; historicky payment_receipt se
      // source='cancellation'). Edge fn přikládá vždy NEJNOVĚJŠÍ → limit 1.
      // Refund 0 % (storno <48 h) dobropis nemá → prázdný seznam je v pořádku.
      if (slug.includes('cancel') || slug.includes('storno')) {
        const { data } = await supabase.from('invoices')
          .select('number, type, pdf_path, created_at')
          .eq('booking_id', bookingId)
          .or('type.eq.credit_note,and(type.eq.payment_receipt,source.eq.cancellation)')
          .neq('status', 'cancelled')
          .not('pdf_path', 'is', null)
          .order('created_at', { ascending: false })
          .limit(1)
        return (data || []).map(r => ({
          filename: `Dobropis-${r.number || 'DB'}.${/\.pdf$/i.test(r.pdf_path) ? 'pdf' : 'html'}`,
          storage_path: r.pdf_path,
        }))
      }
      // Faktury / daňové doklady
      if (slug.includes('invoice') || slug.includes('faktur')) {
        let types = null
        if (slug.includes('final')) types = ['final', 'shop_final']
        else if (slug.includes('advance') || slug.includes('proforma')) types = ['advance', 'proforma', 'shop_proforma']
        else if (slug.includes('receipt') || slug.includes('payment')) types = ['payment_receipt']
        let q = supabase.from('invoices')
          .select('number, type, pdf_path, created_at')
          .eq('booking_id', bookingId)
          .not('pdf_path', 'is', null).order('created_at', { ascending: false })
        if (types) q = q.in('type', types)
        const { data } = await q
        const rows = data || []
        // Přednostně doklad, jehož číslo je v předmětu e-mailu.
        const matched = rows.filter(r => r.number && subj.includes(String(r.number).toLowerCase()))
        const use = matched.length ? matched : rows
        return use.map(r => ({ filename: `Faktura-${r.number}.pdf`, storage_path: r.pdf_path }))
      }
    } catch (e) {
      debugError('SentEmailsTab', 'deriveAttachments', e)
    }
    return []
  }

  // Při otevření náhledu bez attachments_meta zkus přílohu dohledat podle rezervace.
  useEffect(() => {
    setDerivedAtt(null); setAttErr(null)
    if (!preview) return
    const logged = Array.isArray(preview.attachments_meta) ? preview.attachments_meta : []
    if (logged.length > 0) return // máme uložené přílohy, dohledávat netřeba
    let cancelled = false
    deriveAttachments(preview).then(att => { if (!cancelled) setDerivedAtt(att) })
    return () => { cancelled = true }
  }, [preview])

  async function resolveLivePath(filename, stalePath) {
    const bookingId = preview?.booking_id
    if (!bookingId || !stalePath) return null
    const fn = (filename || '').toLowerCase()
    if (stalePath.startsWith('generated/')) {
      let docType = null
      if (fn.includes('smlouva') || fn.includes('contract')) docType = 'contract'
      else if (fn.includes('vop')) docType = 'vop'
      else if (fn.includes('protokol') || fn.includes('protocol')) docType = 'protocol'
      if (!docType) return null
      const { data } = await supabase.from('documents')
        .select('file_path').eq('booking_id', bookingId).eq('type', docType)
        .not('file_path', 'is', null).order('created_at', { ascending: false }).limit(1)
      return data?.[0]?.file_path || null
    }
    if (stalePath.startsWith('invoices/')) {
      let types = null
      if (fn.includes('doklad-platby')) types = ['payment_receipt']
      else if (fn.includes('zalohova-faktura')) types = ['advance', 'proforma']
      else if (fn.includes('konecna-faktura')) types = ['final']
      else if (fn.includes('dobropis')) types = ['credit_note']
      if (!types) return null
      const { data } = await supabase.from('invoices')
        .select('number, pdf_path').eq('booking_id', bookingId).in('type', types)
        .not('pdf_path', 'is', null).order('created_at', { ascending: false })
      if (!data?.length) return null
      // Mezi více doklady téhož typu vyber ten, jehož číslo je v názvu přílohy.
      const exact = data.find(r => r.number && fn.includes(String(r.number).toLowerCase()))
      return (exact || data[0]).pdf_path
    }
    return null
  }

  async function openAttachment(path, filename) {
    setAttErr(null)
    try {
      let { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 60)
      if (error || !data?.signedUrl) {
        const live = await resolveLivePath(filename, path)
        if (live) ({ data, error } = await supabase.storage.from('documents').createSignedUrl(live, 60))
      }
      if (error || !data?.signedUrl) throw error || new Error('soubor v úložišti nenalezen')
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
    } catch (e) {
      debugError('SentEmailsTab', 'openAttachment', e)
      setAttErr(fileErr(e, 'Přílohu se nepodařilo otevřít.'))
    }
  }

  async function downloadAttachment(path, filename) {
    setAttErr(null)
    try {
      let { data, error } = await supabase.storage.from('documents').download(path)
      if (error || !data) {
        const live = await resolveLivePath(filename, path)
        if (live) ({ data, error } = await supabase.storage.from('documents').download(live))
      }
      if (error || !data) throw error || new Error('soubor chybí')
      const url = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = url
      a.download = filename || path.split('/').pop() || 'priloha'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      debugError('SentEmailsTab', 'downloadAttachment', e)
      setAttErr(fileErr(e, 'Přílohu se nepodařilo stáhnout.'))
    }
  }

  const totalPages = Math.ceil(total / PER_PAGE)

  // Seznam příloh pro náhled: uložené (attachments_meta) mají přednost, jinak dohledané.
  const loggedAtt = preview && Array.isArray(preview.attachments_meta) ? preview.attachments_meta : []
  const attList = loggedAtt.length ? loggedAtt : (derivedAtt || [])
  const attIsDerived = preview && !loggedAtt.length && (derivedAtt || []).length > 0
  const attDeriving = preview && !loggedAtt.length && derivedAtt === null

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SearchInput value={filters.search} onChange={v => { setPage(1); setFilters(f => ({ ...f, search: v })) }} placeholder="Hledat e-mail, předmět…" />
        <CheckboxFilterGroup label="Stav" values={filters.statuses || []}
          onChange={v => { setPage(1); setFilters(f => ({ ...f, statuses: v })) }}
          options={STATUS_OPTIONS} />
        <select value={filters.sort} onChange={e => { setPage(1); setFilters(f => ({ ...f, sort: e.target.value })) }}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none"
          style={{ padding: '8px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="date_desc">Datum ↓ nejnovější</option>
          <option value="date_asc">Datum ↑ nejstarší</option>
        </select>
        <button onClick={() => { setPage(1); setFilters({ ...defaultFilters }); localStorage.removeItem('velin_sentemails_filters') }}
          className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
          style={{ padding: '8px 14px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
          Zrušit filtry
        </button>
        {selected.size > 0 && (
          <button onClick={deleteSelected} disabled={deleting}
            className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
            style={{ padding: '8px 14px', background: '#dc2626', border: '1px solid #b91c1c', color: '#fff', opacity: deleting ? 0.6 : 1 }}>
            {deleting ? 'Mažu…' : `Smazat vybrané (${selected.size})`}
          </button>
        )}
      </div>

      {/* DIAGNOSTIKA */}
      {debugMode && (
      <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
        <strong>DIAGNOSTIKA SentEmailsTab</strong><br/>
        <div>emails: {emails.length} zobrazeno / {total} celkem (strana {page}/{totalPages || 1})</div>
        <div>filtry: statuses={filters.statuses?.length > 0 ? filters.statuses.join(',') : 'vše'}, sort={filters.sort}, search="{filters.search}"</div>
        {error && <div style={{ color: '#dc2626' }}>ERROR: {String(error?.message || error)}</div>}
      </div>
      )}

      {error && <LoadError error={error} what="zaslané maily" onRetry={load} />}
      {msg && <Note onClose={() => setMsg(null)}>{msg}</Note>}

      {loading ? <Loading /> : error ? null : (
        <>
          {/* < 1024 px: řádky jako karty (7 sloupců s dlouhým předmětem se nevejde) */}
          <Table stack="tablet">
            <thead>
              <TRow header>
                <TH><DocCheckAll><input type="checkbox" checked={emails.length > 0 && selected.size === emails.length} onChange={toggleAll} className="accent-[#1a8a18] cursor-pointer" style={{ width: 15, height: 15 }} /></DocCheckAll></TH>
                <TH>Příjemce</TH><TH>Předmět</TH><TH>Šablona</TH>
                <TH>Stav</TH><TH>Datum</TH><TH>Akce</TH>
              </TRow>
            </thead>
            <tbody>
              {emails.map(e => {
                const st = STATUS_MAP[e.status] || { label: e.status || '—', color: '#1a2e22', bg: '#f3f4f6' }
                return (
                  <TRow key={e.id}>
                    <TD label=""><DocCheckRow><input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleOne(e.id)} className="accent-[#1a8a18] cursor-pointer" style={{ width: 15, height: 15 }} /></DocCheckRow></TD>
                    <TD bold>{e.recipient_email || '—'}</TD>
                    <TD>{e.subject || '—'}</TD>
                    <TD>
                      <span className="text-sm font-bold" style={{ color: '#1a2e22' }}>
                        {e.template_slug || '—'}
                      </span>
                    </TD>
                    <TD><Badge label={st.label} color={st.color} bg={st.bg} /></TD>
                    <TD>{e.created_at ? new Date(e.created_at).toLocaleString('cs-CZ') : '—'}</TD>
                    <TD>
                      {e.body_html && (
                        <button onClick={() => setPreview(e)}
                          className="text-sm font-bold cursor-pointer max-lg:min-h-[40px]"
                          style={{ color: '#2563eb', background: 'none', border: 'none', padding: '4px 6px' }}>
                          Náhled
                        </button>
                      )}
                    </TD>
                  </TRow>
                )
              })}
              {emails.length === 0 && <TRow><TD colSpan={7}>{filters.search || filters.statuses?.length ? 'Filtrům neodpovídá žádný e-mail.' : 'Žádné zaslané maily'}</TD></TRow>}
            </tbody>
          </Table>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}

      {preview && (
        <Modal open title={`E-mail: ${preview.subject || '—'}`} onClose={() => setPreview(null)} wide>
          <div className="mb-3 text-sm" style={{ color: '#1a2e22' }}>
            <span className="font-bold">Příjemce:</span> {preview.recipient_email} | <span className="font-bold">Datum:</span> {preview.created_at ? new Date(preview.created_at).toLocaleString('cs-CZ') : '—'}
            {preview.template_slug && (
              <> | <span className="font-bold">Šablona:</span> {preview.template_slug}</>
            )}
          </div>
          {attErr && <Note onClose={() => setAttErr(null)}>{attErr}</Note>}
          {attDeriving && (
            <div className="mb-3 p-3 rounded-card text-sm" style={{ background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
              Dohledávám přílohy podle rezervace…
            </div>
          )}
          {attList.length > 0 && (
            <div className="mb-3 p-3 rounded-card" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
              <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
                Přílohy ({attList.length})
              </div>
              {attIsDerived && (
                <div className="text-xs mb-2" style={{ color: '#92400e', background: '#fef3c7', border: '1px solid #fbbf24', borderRadius: 8, padding: '6px 8px' }}>
                  ⓘ Tento e-mail neměl uložený seznam příloh — doklad byl dohledán podle rezervace. U starších faktur (před opravou) nemusela být příloha reálně přiložena; v případě pochybností fakturu zákazníkovi odešlete znovu.
                </div>
              )}
              <ul className="text-sm" style={{ color: '#1a2e22', listStyle: 'none', padding: 0, margin: 0 }}>
                {attList.map((a, i) => {
                  const filename = (typeof a === 'string' ? a : a?.filename) || `příloha-${i + 1}`
                  const storagePath = typeof a === 'object' ? a?.storage_path : null
                  return (
                    // telefon (< 640 px): tlačítka se zalomí pod název souboru (jinak by název zúžila na pár znaků);
                    // tablet má místa dost → řádek jako na PC, jen dlouhý název se smí zalomit kdekoli
                    <li key={i} className="flex items-center gap-2 py-1 max-sm:flex-wrap">
                      <span style={{ color: '#1a8a18', fontSize: 14 }}>📎</span>
                      <span className="flex-1 max-lg:min-w-0 max-sm:basis-[calc(100%-30px)] max-lg:[overflow-wrap:anywhere]" style={{ fontFamily: 'monospace', fontSize: 12 }}>{filename}</span>
                      {storagePath ? (
                        <>
                          <button onClick={() => openAttachment(storagePath, filename)}
                            className="text-sm font-bold cursor-pointer rounded-btn max-lg:min-h-[36px]"
                            style={{ padding: '4px 10px', background: '#e0e7ff', border: '1px solid #a5b4fc', color: '#3730a3' }}
                            title="Otevřít v novém okně">
                            Náhled
                          </button>
                          <button onClick={() => downloadAttachment(storagePath, filename)}
                            className="text-sm font-bold cursor-pointer rounded-btn max-lg:min-h-[36px]"
                            style={{ padding: '4px 10px', background: '#dcfce7', border: '1px solid #86efac', color: '#166534' }}
                            title="Stáhnout soubor">
                            Stáhnout
                          </button>
                        </>
                      ) : (
                        <span className="text-xs" style={{ color: '#9ca3af', fontStyle: 'italic' }} title="Soubor se k e-mailu neuložil">nedostupné</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          <div className="rounded-card" style={{ padding: 16, background: '#fff', border: '1px solid #d4e8e0', maxHeight: 500, overflow: 'auto' }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(preview.body_html) }} />
          <div className="flex justify-end mt-4">
            <Button onClick={() => setPreview(null)}>Zavřít</Button>
          </div>
        </Modal>
      )}
    </div>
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
