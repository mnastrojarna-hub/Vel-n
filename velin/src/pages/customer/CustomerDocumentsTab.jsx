import { useState, useEffect } from 'react'
import { openPrintWindow } from '../../lib/sanitize'
import { supabase } from '../../lib/supabase'
import { useDebugMode } from '../../hooks/useDebugMode'
import { generateInvoiceHtml } from '../../lib/invoiceTemplate'
import { loadInvoiceData, printInvoiceHtml, invoiceCustomer } from '../../lib/invoiceUtils'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import SearchInput from '../../components/ui/SearchInput'
import Pagination from '../../components/ui/Pagination'
import Modal from '../../components/ui/Modal'
import { Loading, LoadError } from '../../components/ui/States'
import CustomerVerificationSection from './CustomerVerificationSection'
import { isChildMotoRow, isMarkerPath } from '../../lib/docVerification'
import { isGearBooking } from '../../lib/bookingKind'
import { staffErr } from '../../lib/staffError'
import { plural } from '../../lib/format'
import { customerGateVerdict, docsVerdict, noLicenseNeeded, OPEN_BOOKING_STATUSES } from './docsResult'
import { storedIfIssuedBeforeSwitch, downloadStored, STORED_MISSING_NOTE } from '../../lib/storedDocument'
import { escOnce, fillDocVars } from '../../lib/htmlEscape'

const DOC_ICONS = {
  contract: '📋', rental_contract: '📋', protocol: '📝', handover_protocol: '📝',
  vop: '📜', terms: '📜', invoice: '🧾', invoice_advance: '🧾', invoice_final: '🧾',
  invoice_shop: '🧾', payment_receipt: '🧾', drivers_license: '🪪', id_card: '🪪', passport: '🪪',
}

const DOC_TYPE_LABELS = {
  contract: 'Smlouva', rental_contract: 'Nájemní smlouva', protocol: 'Předávací protokol',
  handover_protocol: 'Předávací protokol', vop: 'VOP', invoice_advance: 'Zálohová faktura',
  payment_receipt: 'Doklad k přijaté platbě', invoice_final: 'Konečná faktura', invoice_shop: 'Faktura e-shopu',
  drivers_license: 'Řidičský průkaz', id_card: 'Občanský průkaz', passport: 'Cestovní pas',
}

const INV_TYPE_MAP = {
  proforma: { label: 'Zálohová faktura (ZF)', color: '#2563eb', bg: '#dbeafe' },
  advance: { label: 'Zálohová faktura (ZF)', color: '#2563eb', bg: '#dbeafe' },
  payment_receipt: { label: 'Doklad k přijaté platbě (DP)', color: '#0891b2', bg: '#cffafe' },
  final: { label: 'Konečná faktura (KF)', color: '#1a8a18', bg: '#dcfce7' },
  shop_proforma: { label: 'E-shop zálohová', color: '#8b5cf6', bg: '#ede9fe' },
  shop_final: { label: 'E-shop konečná', color: '#059669', bg: '#d1fae5' },
}

// Synced dokumenty z tabulky `documents` jsou jen PDF kopie, které DB trigger
// `sync_generated_doc_to_documents` vytvoří z `generated_documents`. V seznamu by
// se tak smlouva/VOP/protokol zobrazovaly dvakrát (čistá HTML verze + syrový PDF
// „klikyhák"). Tyto typy normalizujeme a duplicitní PDF kopii skryjeme.
const SYNCED_DOC_TYPES = ['contract', 'vop', 'protocol']
function normDocType(t) {
  if (t === 'rental_contract' || t === 'contract') return 'contract'
  if (t === 'handover_protocol' || t === 'protocol' || t === 'damage_protocol' || t === 'protocol_damage') return 'protocol'
  if (t === 'vop' || t === 'terms') return 'vop'
  return t || ''
}

const DOC_FILTER_OPTIONS = [
  { value: 'all', label: 'Vše' },
  { value: 'invoices', label: 'Faktury' },
  { value: 'contracts', label: 'Smlouvy' },
  { value: 'verification', label: 'Ověřovací doklady' },
  { value: 'other', label: 'Ostatní' },
]

const PER_PAGE = 15

export default function CustomerDocumentsTab({ userId }) {
  const debugMode = useDebugMode()
  const [docs, setDocs] = useState([])
  const [invoices, setInvoices] = useState([])
  const [generatedDocs, setGeneratedDocs] = useState([])
  const [profile, setProfile] = useState(null)
  const [verificationDocs, setVerificationDocs] = useState([])
  const [upcomingBookings, setUpcomingBookings] = useState([])
  // Výsledek dokladů přes otevřené rezervace — vydává ho server (docsResult.js, get_docs_gate_checklist)
  const [gate, setGate] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [viewDoc, setViewDoc] = useState(null)
  const [viewHtml, setViewHtml] = useState(null)
  const [viewPdfUrl, setViewPdfUrl] = useState(null) // uložené PDF dokumentu vystaveného před změnou provozovatele
  const [viewImage, setViewImage] = useState(null) // { url, doc } — náhled fotky ověřovacího dokladu

  // Filters
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState('date_desc')
  const [page, setPage] = useState(1)

  useEffect(() => { loadAll(true) }, [userId])

  function closeView() { if (viewPdfUrl) URL.revokeObjectURL(viewPdfUrl); setViewDoc(null); setViewHtml(null); setViewPdfUrl(null) }

  // `initial` — celoplošný spinner jen při prvním načtení. Refresh po změně
  // (onChanged z CustomerVerificationSection → AdminDocUploadModal.onUploaded)
  // běží na pozadí, jinak by early-return spinner odmountoval otevřený modal
  // focení dokladů (po uložení líce se operátorovi „samo zavřelo okno").
  async function loadAll(initial = false) {
    if (initial) setLoading(true)
    setError(null); setLoadError(null)
    try {
      const [docsRes, invRes, genRes, profRes, bkRes] = await Promise.all([
        supabase.from('documents').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
        supabase.from('invoices').select('*').eq('customer_id', userId).order('issue_date', { ascending: false, nullsFirst: false }),
        supabase.from('generated_documents').select('*').eq('customer_id', userId).order('created_at', { ascending: false }),
        supabase.from('profiles').select('id, full_name, license_number, license_expiry, license_verified_until, license_group, date_of_birth, id_number, id_verified_at, license_verified_at, passport_verified_at').eq('id', userId).single(),
        supabase.from('bookings').select('id, status, booking_kind, start_date, end_date, motorcycles!moto_id(model, license_required, license_groups)').eq('user_id', userId).in('status', OPEN_BOOKING_STATUSES).order('start_date', { ascending: true }),
      ])
      // výpadek kterékoli části nesmí vypadat jako „žádné faktury“ / „doklady chybí“
      for (const r of [docsRes, invRes, genRes, profRes, bkRes]) if (r.error) throw r.error

      // Enrich generated docs with template info
      if (genRes.data?.length > 0) {
        const templateIds = [...new Set(genRes.data.map(d => d.template_id).filter(Boolean))]
        if (templateIds.length > 0) {
          const { data: templates } = await supabase.from('document_templates').select('id, name, type, content_html').in('id', templateIds)
          if (templates) {
            const tplMap = Object.fromEntries(templates.map(t => [t.id, t]))
            genRes.data.forEach(d => { d.document_templates = tplMap[d.template_id] || null })
          }
        }
      }

      const VERIFICATION_TYPES = ['drivers_license', 'id_card', 'passport', 'id_photo', 'license_photo']
      const INVOICE_SYNCED_TYPES = ['invoice_advance', 'payment_receipt', 'invoice_final', 'invoice_shop']
      const allDocs = docsRes.data || []
      setDocs(allDocs.filter(d => !VERIFICATION_TYPES.includes(d.type) && !INVOICE_SYNCED_TYPES.includes(d.type)))
      setInvoices(invRes.data || [])
      setGeneratedDocs(genRes.data || [])
      const vDocs = allDocs.filter(d => VERIFICATION_TYPES.includes(d.type))
      const bks = bkRes.data || []
      setVerificationDocs(vDocs)
      setProfile(profRes.data || null)
      setUpcomingBookings(bks)
      setGate(profRes.data ? await customerGateVerdict(vDocs, profRes.data, bks) : null)
    } catch (e) {
      setLoadError(e)
    }
    setLoading(false)
  }

  function getAllItems() {
    const items = []
    invoices.forEach(inv => {
      const tp = INV_TYPE_MAP[inv.type] || { label: inv.type || 'Faktura', color: '#1a2e22', bg: '#f3f4f6' }
      items.push({ id: inv.id, kind: 'invoice', icon: '🧾', name: inv.number || 'Faktura', typeBadge: tp, type: inv.type, date: inv.issue_date || inv.created_at?.slice(0, 10), amount: inv.total, raw: inv, category: 'invoices' })
    })
    generatedDocs.forEach(d => {
      const docType = d.document_templates?.type || 'contract'
      items.push({ id: d.id, kind: 'generated', icon: DOC_ICONS[docType] || '📄', name: d.document_templates?.name || DOC_TYPE_LABELS[docType] || 'Dokument', type: docType, date: d.created_at?.slice(0, 10), raw: d, category: 'contracts' })
    })
    // Klíče (booking + typ) dokumentů, které už máme jako vygenerovanou HTML verzi
    const generatedKeys = new Set(generatedDocs.map(d => `${d.booking_id || ''}:${normDocType(d.document_templates?.type || 'contract')}`))
    docs.forEach(d => {
      const nt = normDocType(d.type)
      // Skryj synced PDF kopii, pokud už existuje vygenerovaná verze stejné smlouvy/VOP/protokolu
      if (SYNCED_DOC_TYPES.includes(nt) && generatedKeys.has(`${d.booking_id || ''}:${nt}`)) return
      items.push({ id: d.id, kind: 'document', icon: DOC_ICONS[d.type] || '📄', name: d.file_name || d.name || DOC_TYPE_LABELS[d.type] || d.type || 'Dokument', type: d.type, date: d.created_at?.slice(0, 10), raw: d, category: d.type === 'contract' || d.type === 'vop' ? 'contracts' : 'other' })
    })
    // Ověřovací doklady (OP/ŘP/pas fotky) — i ty, co Mindee neověřil. Slouží jen
    // pro PŘEHLED admina, aby si je mohl ručně zkontrolovat; na uvolnění kódů ani
    // na to, zda se doklad počítá za nahraný, to nemá vliv (řeší docVerification).
    verificationDocs.forEach(d => {
      const st = d?.metadata?.mindee_status
      const side = d?.metadata?.side
      const sideLabel = side === 'front' ? ' — líc' : side === 'back' ? ' — rub' : ''
      const typeBadge = isMarkerPath(d?.file_path)
        ? { label: 'Ověřovací doklad · záznam bez fotky', color: '#b91c1c', bg: '#fee2e2' }
        : st === 'ok'
        ? { label: 'Ověřovací doklad · přečteno čtečkou', color: '#1a8a18', bg: '#dcfce7' }
        : st === 'failed'
          ? { label: 'Ověřovací doklad · čtečka nepřečetla — ke kontrole', color: '#b45309', bg: '#fef3c7' }
          : { label: 'Ověřovací doklad · foto', color: '#1a2e22', bg: '#f1faf7' }
      items.push({
        id: d.id, kind: 'verification',
        icon: st === 'ok' ? '✅' : st === 'failed' ? '⚠️' : '📷',
        name: (DOC_TYPE_LABELS[d.type] || d.type || 'Doklad') + sideLabel,
        typeBadge, type: d.type, date: d.created_at?.slice(0, 10), raw: d, category: 'verification',
      })
    })
    return items
  }

  function getFilteredItems() {
    let items = getAllItems()
    if (typeFilter !== 'all') items = items.filter(i => i.category === typeFilter)
    if (search) {
      const s = search.toLowerCase()
      items = items.filter(i => (i.name || '').toLowerCase().includes(s) || (i.type || '').toLowerCase().includes(s) || (i.date || '').includes(s))
    }
    items.sort((a, b) => {
      const da = a.date || '', db = b.date || ''
      return sortOrder === 'date_asc' ? da.localeCompare(db) : db.localeCompare(da)
    })
    return items
  }

  async function handleViewItem(item) {
    setError(null)
    if (item.kind === 'invoice') {
      try {
        const fullInv = await loadInvoiceData(item.raw.id)
        const html = generateInvoiceHtml({ ...fullInv, customer: invoiceCustomer(fullInv), items: fullInv.items || [] })
        setViewHtml(html); setViewDoc(item.raw)
      } catch (e) { setError(`Náhled faktury selhal: ${staffErr(e)}`) }
      return
    }
    if (item.kind === 'verification') { await handleViewVerification(item.raw); return }
    if (item.kind === 'generated') { await handleViewGeneratedDoc(item.raw); return }
    await handleViewDoc(item.raw)
  }

  async function handleViewVerification(doc) {
    setError(null)
    if (!doc.file_path) { setError('Tento doklad nemá uloženou fotku.'); return }
    if (isMarkerPath(doc.file_path)) { setError('Záznam bez fotky — doklad je potřeba nahrát znovu.'); return }
    try {
      const { data, error: err } = await supabase.storage.from('documents').createSignedUrl(doc.file_path, 60 * 5)
      if (err) throw err
      setViewImage({ url: data.signedUrl, doc })
    } catch (e) {
      setError(/not found/i.test(e?.message || '') ? 'Soubor v úložišti chybí — doklad je potřeba nahrát znovu' : `Náhled dokladu selhal: ${staffErr(e)}`)
    }
  }

  async function handleViewGeneratedDoc(doc) {
    // Dokument vystavený před změnou provozovatele (company_info.valid_from) se NESKLÁDÁ z dnešní
    // šablony (nese už nového provozovatele) — otevře se uložený soubor / podepsané HTML.
    const stored = await storedIfIssuedBeforeSwitch(doc)
    if (stored?.kind === 'html') { setViewPdfUrl(null); setViewHtml(stored.html); setViewDoc(doc); return }
    if (stored?.kind === 'pdf') { setViewHtml(null); setViewPdfUrl(stored.url); setViewDoc(doc); return }
    if (stored?.kind === 'missing') setError(STORED_MISSING_NOTE)
    if (doc.document_templates?.content_html && doc.filled_data) {
      let html = doc.document_templates.content_html
      html = fillDocVars(html, doc.filled_data)
      setViewHtml(html); setViewDoc(doc); return
    }
    if (doc.filled_data) {
      const v = Object.fromEntries(Object.entries(doc.filled_data).map(([k, x]) => [k, escOnce(x)]))
      setViewHtml(`<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><title>Dokument</title></head><body style="margin:0;padding:0;font-family:'Segoe UI',sans-serif;color:#1a1a1a"><div style="max-width:780px;margin:0 auto;padding:32px"><h2>${v.company_name || 'MotoGo24'}</h2><p>Zákazník: ${v.customer_name || '—'}</p><p>Motocykl: ${v.moto_model || '—'} (${v.moto_spz || ''})</p><p>Období: ${v.start_date || '—'} — ${v.end_date || '—'} (${v.days || '—'} dní)</p><p>Cena: ${v.total_price || '—'} Kč</p></div></body></html>`)
      setViewDoc(doc); return
    }
    const path = doc.pdf_path || doc.file_path
    if (path) {
      try {
        const { data, error: err } = await supabase.storage.from('documents').download(path)
        if (!err) { setViewHtml(await data.text()); setViewDoc(doc); return }
      } catch {}
    }
    setError('Dokument nemá obsah — zkuste jej znovu vygenerovat')
  }

  async function handleViewDoc(doc) {
    const path = doc.pdf_path || doc.file_path
    if (!path) { setError('Dokument nemá cestu k souboru'); return }
    try {
      const { data, error: err } = await supabase.storage.from('documents').download(path)
      if (err) throw err
      setViewHtml(await data.text()); setViewDoc(doc)
    } catch {
      const label = doc.file_name || doc.type || 'Dokument'
      setViewHtml(`<html><body style="font-family:sans-serif;padding:40px;text-align:center;color:#666"><h2>${escOnce(label)}</h2><p>Soubor není uložen v online úložišti.</p></body></html>`)
      setViewDoc(doc)
    }
  }

  async function handleDownload(item) {
    try {
      if (item.kind === 'invoice') {
        const fullInv = await loadInvoiceData(item.raw.id)
        const html = generateInvoiceHtml({ ...fullInv, customer: invoiceCustomer(fullInv), items: fullInv.items || [] })
        downloadBlob(html, `faktura_${item.raw.number || item.raw.id}.html`); return
      }
      const doc = item.raw || item
      // Dokument vystavený před změnou provozovatele: stáhni ULOŽENÝ soubor, neskládej ho znovu.
      if (doc.filled_data && downloadStored(await storedIfIssuedBeforeSwitch(doc), doc.document_templates?.name || doc.filled_data._doc_name || 'dokument')) return
      if (doc.filled_data) {
        const v = doc.filled_data
        downloadBlob(`<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><title>Dokument</title></head><body style="margin:0;padding:0;font-family:'Segoe UI',sans-serif;color:#1a1a1a"><div style="max-width:780px;margin:0 auto;padding:32px"><h2>${v.company_name || 'MotoGo24'}</h2><p>Zákazník: ${v.customer_name || '—'}</p><p>Motocykl: ${v.moto_model || '—'} (${v.moto_spz || ''})</p></div></body></html>`, doc.document_templates?.name || 'dokument.html')
        return
      }
      const path = doc.pdf_path || doc.file_path
      if (path) {
        const { data, error: err } = await supabase.storage.from('documents').download(path)
        if (!err && data) {
          const url = URL.createObjectURL(data)
          const a = document.createElement('a'); a.href = url; a.download = doc.file_name || 'dokument.html'; a.click(); URL.revokeObjectURL(url); return
        }
      }
      setError('Soubor není dostupný ke stažení')
    } catch (e) { setError(`Stažení selhalo: ${staffErr(e)}`) }
  }

  function downloadBlob(html, filename) {
    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url)
  }

  async function handlePrint(item) {
    try {
      if (item.kind === 'invoice') {
        const fullInv = await loadInvoiceData(item.raw.id)
        const html = generateInvoiceHtml({ ...fullInv, customer: invoiceCustomer(fullInv), items: fullInv.items || [] })
        printInvoiceHtml(html); return
      }
      if (viewHtml) printInvoiceHtml(viewHtml)
    } catch (e) { setError(`Tisk selhal: ${staffErr(e)}`) }
  }

  if (loading) return <Loading />
  if (loadError && !profile) return <LoadError error={loadError} onRetry={() => loadAll(true)} what="dokumenty zákazníka" />

  const filteredItems = getFilteredItems()
  const totalPages = Math.ceil(filteredItems.length / PER_PAGE)
  const pagedItems = filteredItems.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  // Kontext nadcházejících rezervací — určuje, jestli vůbec potřebujeme ŘP
  const hasAdultBooking = upcomingBookings.some(b => !isGearBooking(b) && !isChildMotoRow(b.motorcycles))
  const allChildOnly = upcomingBookings.length > 0 && upcomingBookings.every(b => !isGearBooking(b) && isChildMotoRow(b.motorcycles))
  const noUpcoming = upcomingBookings.length === 0
  // NEJHORŠÍ výsledek serveru přes otevřené rezervace, které doklady potřebují; bez rezervace = dnešek
  const vs = gate?.vs || docsVerdict(verificationDocs, profile)

  return (
    <div className="space-y-5">
      {error && <div className="p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{error}</div>}
      <LoadError error={loadError} onRetry={() => loadAll()} what="aktuální dokumenty" />

      <CustomerVerificationSection
        vs={vs}
        verdicts={allChildOnly ? [] : gate?.list || []}
        profile={profile}
        verificationDocs={verificationDocs}
        upcomingBookings={upcomingBookings}
        hasAdultBooking={hasAdultBooking}
        allChildOnly={allChildOnly}
        licenseNotNeeded={noLicenseNeeded(upcomingBookings)}
        noUpcoming={noUpcoming}
        onChanged={loadAll}
      />

      {/* Filtr + seznam dokumentů */}
      <Card>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <SearchInput value={search} onChange={v => { setSearch(v); setPage(1) }} placeholder="Hledat v dokumentech…" />
          <div className="flex gap-1 max-lg:flex-wrap">
            {DOC_FILTER_OPTIONS.map(opt => (
              <button key={opt.value} onClick={() => { setTypeFilter(opt.value); setPage(1) }}
                className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px]"
                style={{ padding: '6px 14px', background: typeFilter === opt.value ? '#74FB71' : '#f1faf7', color: '#1a2e22', border: 'none', boxShadow: typeFilter === opt.value ? '0 4px 16px rgba(116,251,113,.35)' : 'none' }}>
                {opt.label}
              </button>
            ))}
          </div>
          <select value={sortOrder} onChange={e => { setSortOrder(e.target.value); setPage(1) }}
            className="rounded-btn text-sm font-bold outline-none cursor-pointer max-lg:min-h-[40px]"
            style={{ padding: '6px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
            <option value="date_desc">Nejnovější</option>
            <option value="date_asc">Nejstarší</option>
          </select>
          <span className="text-sm" style={{ color: '#1a2e22' }}>
            {plural(filteredItems.length, 'dokument', 'dokumenty', 'dokumentů')}
          </span>
        </div>

        {pagedItems.length === 0 ? (
          <p style={{ color: '#1a2e22', fontSize: 13 }}>{search || typeFilter !== 'all' ? 'Žádné dokumenty odpovídající filtru' : 'Žádné dokumenty'}</p>
        ) : (
          <div className="space-y-2">
            {pagedItems.map(item => {
              const tp = item.typeBadge || (DOC_TYPE_LABELS[item.type] ? { label: DOC_TYPE_LABELS[item.type], color: '#1a2e22', bg: '#f1faf7' } : null)
              return (
                // Telefon (< 768 px): ikona + název na prvním řádku, částka / datum / akce pod ním
                <div key={`${item.kind}-${item.id}`} className="flex items-center gap-4 p-3 rounded-lg cursor-pointer hover:shadow-sm transition-shadow max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-1"
                  style={{ background: '#f1faf7' }} onClick={() => handleViewItem(item)}>
                  <span style={{ fontSize: 16 }}>{item.icon}</span>
                  <div className="flex-1 min-w-0 max-md:basis-[calc(100%-40px)] max-md:break-words">
                    <span className="text-sm font-bold">{item.name}</span>
                    {tp && <Badge label={tp.label} color={tp.color} bg={tp.bg} style={{ marginLeft: 8 }} />}
                  </div>
                  {item.amount != null && <span className="text-sm font-bold" style={{ color: '#0f1a14' }}>{item.amount.toLocaleString('cs-CZ')} Kč</span>}
                  <span className="text-sm" style={{ color: '#1a2e22' }}>{item.date || '—'}</span>
                  <div className="flex gap-2 max-md:ml-auto max-lg:gap-3" onClick={e => e.stopPropagation()}>
                    <button onClick={() => handleViewItem(item)} className="text-sm font-bold cursor-pointer max-lg:py-2" style={{ color: '#2563eb', background: 'none', border: 'none' }}>Náhled</button>
                    <button onClick={() => handlePrint(item)} className="text-sm font-bold cursor-pointer max-lg:py-2" style={{ color: '#1a2e22', background: 'none', border: 'none' }}>Tisk</button>
                    <button onClick={() => handleDownload(item)} className="text-sm font-bold cursor-pointer max-lg:py-2" style={{ color: '#1a2e22', background: 'none', border: 'none' }}>Stáhnout</button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
      </Card>

      {/* Náhled dokumentu */}
      {viewDoc && (
        <Modal open title={viewDoc.number ? `Faktura ${viewDoc.number}` : (viewDoc.document_templates?.name || viewDoc.file_name || viewDoc.name || 'Dokument')} onClose={closeView} wide>
          {viewPdfUrl ? (
            <div className="border rounded-lg overflow-auto" style={{ maxHeight: 600, background: '#fff' }}>
              <iframe src={viewPdfUrl} className="h-[550px] max-lg:h-[min(550px,calc(92dvh_-_180px))] max-sm:h-[min(550px,calc(92dvh_-_210px))]" style={{ width: '100%', border: 'none' }} title="Náhled dokumentu" />
            </div>
          ) : viewHtml ? (
            // < 1024 px: výška náhledu = výška modalu (92dvh) minus hlavička a patička (~176 px, pod 640 px
            // se tlačítka zalomí → ~206 px), ať se celý modal vejde a patička je vidět i na telefonu na šířku
            <div className="border rounded-lg overflow-auto" style={{ maxHeight: 600, background: '#fff' }}>
              <iframe sandbox="" srcDoc={viewHtml} className="h-[550px] max-lg:h-[min(550px,calc(92dvh_-_180px))] max-sm:h-[min(550px,calc(92dvh_-_210px))]" style={{ width: '100%', border: 'none' }} title="Náhled dokumentu" />
            </div>
          ) : (
            <div className="py-8 text-center" style={{ color: '#1a2e22', fontSize: 13 }}>Dokument nemá náhled.</div>
          )}
          <div className="flex justify-end gap-3 mt-4 max-sm:flex-wrap">
            {viewPdfUrl && <Button onClick={() => window.open(viewPdfUrl, '_blank')}>Tisk / PDF</Button>}
            {viewHtml && <Button onClick={() => openPrintWindow(viewHtml)}>Tisk / PDF</Button>}
            <Button onClick={() => handleDownload({ kind: viewDoc.number ? 'invoice' : 'document', raw: viewDoc })}>Stáhnout</Button>
            <Button onClick={closeView}>Zavřít</Button>
          </div>
        </Modal>
      )}

      {/* Náhled fotky ověřovacího dokladu (i Mindee-neověřené) — pro ruční kontrolu */}
      {viewImage && (
        <Modal open title={viewImage.doc?.name || viewImage.doc?.file_name || 'Foto dokladu'} onClose={() => setViewImage(null)} wide>
          {viewImage.doc?.metadata?.mindee_status === 'failed' && (
            <div className="p-2 mb-3 rounded-lg" style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontSize: 13 }}>
              ⚠️ Čtečka tento doklad nepřečetla — fotka je uložená pro ruční kontrolu. Údaje případně doplňte ručně do profilu zákazníka.
            </div>
          )}
          <div className="flex justify-center" style={{ background: '#0f1a14', padding: 12, borderRadius: 8 }}>
            <img src={viewImage.url} alt="doklad" className="max-h-[600px] max-lg:max-h-[60dvh]" style={{ maxWidth: '100%', borderRadius: 4 }} />
          </div>
          <div className="flex justify-end gap-3 mt-4">
            <Button onClick={() => handleDownload({ kind: 'verification', raw: viewImage.doc })}>Stáhnout</Button>
            <Button onClick={() => setViewImage(null)}>Zavřít</Button>
          </div>
        </Modal>
      )}

      {debugMode && (
        <div className="p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA CustomerDocuments</strong><br/>
          <div>invoices: {invoices.length}, generated: {generatedDocs.length}, docs: {docs.length}, verification: {verificationDocs.length}</div>
          <div>ŘP={String(vs.hasLicense)}, OP={String(vs.hasIdCard)}, pas={String(vs.hasPassport)}, valid={String(vs.licenseValid)}, groups={String(vs.licenseGroupFilled)}, allOk={String(vs.allOk)}</div>
          <div>upcomingBookings={upcomingBookings.length}, hasAdultBooking={String(hasAdultBooking)}, allChildOnly={String(allChildOnly)}, noUpcoming={String(noUpcoming)}, isChildMoto={String(vs.isChildMoto)}</div>
        </div>
      )}
    </div>
  )
}

