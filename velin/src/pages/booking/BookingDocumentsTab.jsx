import { useState, useEffect } from 'react'
import { openPrintWindow } from '../../lib/sanitize'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { generateInvoiceHtml } from '../../lib/invoiceTemplate'
import { loadInvoiceData, printInvoiceHtml, storeInvoicePdf, generateAdvanceInvoice, generatePaymentReceipt, invoiceCustomer, renderAndStoreInvoicePdf } from '../../lib/invoiceUtils'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { getClientTemplate, buildDocVars, fillTemplate, rebuildFromFilledData } from './bookingDocTemplates'
import { BOOKING_BRANCH_EMBED } from '../../lib/bookingBranch'
import { DOC_ICONS, INV_TYPE_MAP } from './bookingDocConstants'
import BookingCustomerDocsStatus from './BookingCustomerDocsStatus'
import ElectronicProtocolModal from './ElectronicProtocolModal'
import { isGearBooking } from '../../lib/bookingKind'
import { gearMailVarsFor } from './protocolGearModal'
import { sendProtocolEmail } from './protocolEmail'
import { fetchBookingDocLang, generateBookingDoc } from '../../lib/docLanguage'
import { loadCompanyInfo } from '../../lib/company'
import { useDebugMode } from '../../hooks/useDebugMode'
import { ask } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { czk, dateText } from '../../lib/format'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { storedIfIssuedBeforeSwitch, downloadStored, STORED_MISSING_NOTE } from '../../lib/storedDocument'

export default function BookingDocumentsTab({ bookingId, userId }) {
  const [docs, setDocs] = useState([])
  const [generatedDocs, setGeneratedDocs] = useState([])
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(null)
  const [error, setError] = useState(null)
  const [viewDoc, setViewDoc] = useState(null)
  const [viewHtml, setViewHtml] = useState(null)
  const [viewPdfUrl, setViewPdfUrl] = useState(null) // uložené PDF dokumentu vystaveného před změnou provozovatele
  const [debug, setDebug] = useState(null)
  const debugMode = useDebugMode()
  const [loadError, setLoadError] = useState(null)
  const [dbTemplates, setDbTemplates] = useState({})
  const [protocolChoice, setProtocolChoice] = useState(null) // 'handover_protocol' | 'damage_protocol' — dialog tištěný/elektronický
  const [electronicProtocol, setElectronicProtocol] = useState(null) // typ otevřeného elektronického protokolu
  const [sendOffer, setSendOffer] = useState(null) // info uloženého el. protokolu → nabídka odeslání zákazníkovi
  const [sendingProtocol, setSendingProtocol] = useState(false)
  const [sendResult, setSendResult] = useState(null)
  const [sendingDocId, setSendingDocId] = useState(null) // id protokolu odesílaného ze seznamu
  const [protoSendMsg, setProtoSendMsg] = useState(null)

  useEffect(() => { loadAll(); loadDbTemplates(); loadCompanyInfo() }, [bookingId])

  function closeView() { if (viewPdfUrl) URL.revokeObjectURL(viewPdfUrl); setViewDoc(null); setViewHtml(null); setViewPdfUrl(null) }

  async function loadAll() {
    setLoading(true)
    const diag = { bookingId, docs: null, gen: null, inv: null, errors: [] }
    try {
      debugLog('BookingDocumentsTab', 'loadAll', { bookingId })
      const [docsRes, genRes, invRes] = await Promise.all([
        debugAction('documents.byBooking', 'BookingDocumentsTab', () => supabase.from('documents').select('*').eq('booking_id', bookingId).order('created_at', { ascending: false })),
        debugAction('generated_documents.byBooking', 'BookingDocumentsTab', () => supabase.from('generated_documents').select('*').eq('booking_id', bookingId).order('created_at', { ascending: false })),
        debugAction('invoices.byBooking', 'BookingDocumentsTab', () => supabase.from('invoices').select('*').eq('booking_id', bookingId).order('issue_date', { ascending: false, nullsFirst: false })),
      ])
      if (genRes.data?.length > 0) {
        const templateIds = [...new Set(genRes.data.map(d => d.template_id).filter(Boolean))]
        if (templateIds.length > 0) {
          const { data: templates } = await supabase.from('document_templates').select('id, name, type, content_html').in('id', templateIds)
          if (templates) { const tplMap = Object.fromEntries(templates.map(t => [t.id, t])); genRes.data.forEach(d => { d.document_templates = tplMap[d.template_id] || null }) }
        }
      }
      if (docsRes.error) diag.errors.push('documents: ' + docsRes.error.message)
      if (genRes.error) diag.errors.push('generated_documents: ' + genRes.error.message)
      if (invRes.error) diag.errors.push('invoices: ' + invRes.error.message)
      const SYNCED_TYPES = ['invoice_advance', 'payment_receipt', 'invoice_final', 'invoice_shop', 'rental_contract', 'contract', 'vop', 'handover_protocol', 'damage_protocol', 'protocol_damage', 'gdpr']
      const filteredDocs = (docsRes.data || []).filter(d => !SYNCED_TYPES.includes(d.type))
      diag.docs = filteredDocs.map(d => ({ type: d.type, file_path: d.file_path, file_name: d.file_name }))
      diag.docsRaw = (docsRes.data || []).length; diag.docsFiltered = filteredDocs.length
      diag.gen = (genRes.data || []).map(d => ({ tpl_id: d.template_id, tpl_type: d.document_templates?.type, tpl_name: d.document_templates?.name, has_filled: !!d.filled_data, has_pdf: !!d.pdf_path }))
      diag.inv = (invRes.data || []).map(i => ({ type: i.type, number: i.number, total: i.total, status: i.status, has_pdf: !!i.pdf_path }))
      setLoadError(docsRes.error || genRes.error || invRes.error || null)
      setDocs(filteredDocs); setGeneratedDocs(genRes.data || []); setInvoices(invRes.data || [])
    } catch (e) { debugError('BookingDocumentsTab', 'loadAll', e); setLoadError(e); diag.errors.push('EXCEPTION: ' + e.message) }
    setDebug(diag); setLoading(false)
  }

  async function loadDbTemplates() {
    try {
      const { data } = await supabase.from('document_templates').select('type, content_html').in('type', ['rental_contract', 'handover_protocol', 'vop', 'damage_protocol', 'gdpr'])
      if (data) { const map = {}; data.forEach(t => { map[t.type] = t.content_html }); setDbTemplates(map) }
    } catch {}
  }

  async function handleGenerate(templateSlug) {
    if (generating) return
    setGenerating(templateSlug); setError(null)
    try {
      // Jazyk zákazníka (rezervace → profil → cs) — bez něj by edge vyrobila českou verzi a zákaznickou smazala
      const language = await fetchBookingDocLang(bookingId)
      const { error: err } = await debugAction('functions.generate-document', 'BookingDocumentsTab', () => generateBookingDoc(templateSlug, bookingId, language), { templateSlug, language })
      if (err) throw err; await loadAll()
    } catch {
      try { await generateClientSide(templateSlug); await loadAll() }
      catch (e2) { setError(`Generování selhalo: ${staffErr(e2)}`) }
    }
    setGenerating(null)
  }

  async function generateClientSide(templateSlug) {
    const { data: booking, error: bErr } = await supabase.from('bookings').select(`*, ${BOOKING_BRANCH_EMBED}, motorcycles!moto_id(model, spz, vin, year, license_required, branches(type, address, zip, city))`).eq('id', bookingId).single()
    if (bErr || !booking) throw new Error('Rezervace nenalezena: ' + (bErr?.message || 'no data'))
    let customer = {}
    if (booking.user_id) { const { data: prof } = await supabase.from('profiles').select('id, full_name, email, phone, street, city, zip, country, ico, dic, license_number, license_expiry').eq('id', booking.user_id).single(); if (prof) customer = prof }
    await loadCompanyInfo()
    const vars = buildDocVars(booking, customer, bookingId)
    let html = getClientTemplate(templateSlug, dbTemplates)
    if (!html) throw new Error(`Šablona „${templateSlug}“ nebyla nalezena`)
    html = fillTemplate(html, vars)
    const docId = crypto.randomUUID()
    const { error: gErr } = await supabase.from('generated_documents').insert({ id: docId, template_id: null, booking_id: bookingId, customer_id: customer.id || booking.user_id, filled_data: vars, pdf_path: null })
    if (gErr) throw gErr
    openPrintWindow(html, { autoPrint: false })
  }

  async function handleDownload(doc) {
    try {
      if (doc.number && doc.type) { const html = await generateInvoiceHtmlForDoc(doc); if (html) { downloadBlob(html, `faktura_${doc.number}.html`); return } }
      // Dokument vystavený před změnou provozovatele: stáhni ULOŽENÝ soubor, neskládej ho znovu.
      if (doc.filled_data && downloadStored(await storedIfIssuedBeforeSwitch(doc), doc.document_templates?.name || doc.filled_data?._doc_name || 'dokument')) return
      if (doc.filled_data) { const html = rebuildFromFilledData(doc); if (html) { downloadBlob(html, doc.document_templates?.name || 'dokument.html'); return } }
      const path = doc.pdf_path || doc.file_path
      if (path) { const { data, error: err } = await supabase.storage.from('documents').download(path); if (!err && data) { const url = URL.createObjectURL(data); const a = document.createElement('a'); a.href = url; a.download = doc.file_name || 'dokument.html'; a.click(); URL.revokeObjectURL(url); return } }
      setError('Soubor není dostupný')
    } catch (e) { setError(`Stažení selhalo: ${staffErr(e)}`) }
  }

  function downloadBlob(html, filename) { const b = new Blob([html], { type: 'text/html' }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = filename; a.click(); URL.revokeObjectURL(u) }

  async function generateInvoiceHtmlForDoc(inv) { try { const f = await loadInvoiceData(inv.id); return generateInvoiceHtml({ ...f, customer: invoiceCustomer(f), items: f.items || [] }) } catch { return null } }

  async function handleViewGeneratedDoc(doc) {
    // Dokument vystavený před změnou provozovatele (company_info.valid_from) se NESKLÁDÁ z dnešní
    // šablony (nese už nového provozovatele) — otevře se uložený soubor / podepsané HTML.
    const stored = await storedIfIssuedBeforeSwitch(doc)
    if (stored?.kind === 'html') { setViewPdfUrl(null); setViewHtml(stored.html); setViewDoc(doc); return }
    if (stored?.kind === 'pdf') { setViewHtml(null); setViewPdfUrl(stored.url); setViewDoc(doc); return }
    if (stored?.kind === 'missing') setError(STORED_MISSING_NOTE)
    if ((doc.document_templates?.content_html || doc.document_templates?.html_content) && doc.filled_data) {
      let html = doc.document_templates.content_html || doc.document_templates.html_content
      html = fillTemplate(html, doc.filled_data); setViewHtml(html); setViewDoc(doc); return
    }
    if (doc.filled_data) {
      const docType = doc.document_templates?.type || ''
      const KNOWN_SLUGS = ['rental_contract', 'handover_protocol', 'vop', 'damage_protocol', 'gdpr']
      const slug = KNOWN_SLUGS.includes(docType) ? docType : null
      if (slug) { let html = getClientTemplate(slug, dbTemplates); if (html) { html = fillTemplate(html, doc.filled_data); setViewHtml(html); setViewDoc(doc); return } }
      const html = rebuildFromFilledData(doc); if (html) { setViewHtml(html); setViewDoc(doc); return }
    }
    try {
      const { data: booking } = await supabase.from('bookings').select(`*, ${BOOKING_BRANCH_EMBED}, motorcycles!moto_id(model, spz, vin, year, license_required, branches(type, address, zip, city))`).eq('id', bookingId).single()
      if (booking) {
        let customer = {}
        if (booking.user_id) { const { data: prof } = await supabase.from('profiles').select('id, full_name, email, phone, street, city, zip, country, ico, dic, license_number, license_expiry').eq('id', booking.user_id).single(); if (prof) customer = prof }
        const vars = buildDocVars(booking, customer, bookingId)
        const docType = doc.document_templates?.type || ''
        const slug = ['handover_protocol', 'vop', 'damage_protocol', 'gdpr'].includes(docType) ? docType : 'rental_contract'
        let html = getClientTemplate(slug, dbTemplates)
        if (html) { html = fillTemplate(html, vars); setViewHtml(html); setViewDoc(doc); return }
      }
    } catch {}
    const path = doc.pdf_path || doc.file_path
    if (path) { try { const { data, error: err } = await supabase.storage.from('documents').download(path); if (!err) { setViewHtml(await data.text()); setViewDoc(doc); return } } catch {} }
    setError('Dokument nemá obsah — zkuste ho znovu vygenerovat')
  }

  async function handleViewDoc(doc) {
    const INVOICE_DOC_TYPES = ['invoice', 'invoice_advance', 'payment_receipt', 'invoice_final', 'invoice_shop']
    if (INVOICE_DOC_TYPES.includes(doc.type) && doc.booking_id) { const inv = invoices.find(i => i.booking_id === doc.booking_id); if (inv) { handleViewInvoice(inv); return } }
    if (doc.type === 'rental_contract' || doc.type === 'contract') { handleViewGeneratedDoc({ ...doc, document_templates: { type: 'rental_contract' } }); return }
    if (doc.type === 'handover_protocol' || doc.type === 'protocol') { handleViewGeneratedDoc({ ...doc, document_templates: { type: 'handover_protocol' } }); return }
    if (doc.type === 'damage_protocol' || doc.type === 'protocol_damage') { handleViewGeneratedDoc({ ...doc, document_templates: { type: 'damage_protocol' } }); return }
    if (doc.type === 'gdpr') { handleViewGeneratedDoc({ ...doc, document_templates: { type: 'gdpr' } }); return }
    const path = doc.pdf_path || doc.file_path
    if (!path) { setError('Dokument nemá uložený soubor'); return }
    try { const { data, error: err } = await supabase.storage.from('documents').download(path); if (err) throw err; setViewHtml(await data.text()); setViewDoc(doc) }
    catch { const label = doc.file_name || doc.type || 'Dokument'; setViewHtml(`<html><body style="font-family:sans-serif;padding:40px;text-align:center;color:#666"><h2>${label}</h2><p>Soubor není uložený v online úložišti.</p></body></html>`); setViewDoc(doc) }
  }

  async function handleViewInvoice(inv) {
    try { const fullInv = await loadInvoiceData(inv.id); const html = generateInvoiceHtml({ ...fullInv, customer: invoiceCustomer(fullInv), items: fullInv.items || [] }); setViewHtml(html); setViewDoc(inv) }
    catch (e) { setError(`Náhled faktury selhal: ${staffErr(e)}`) }
  }

  async function handlePrintInvoice(inv) {
    try { const fullInv = await loadInvoiceData(inv.id); const html = generateInvoiceHtml({ ...fullInv, customer: invoiceCustomer(fullInv), items: fullInv.items || [] }); printInvoiceHtml(html) }
    catch (e) { setError(`Tisk faktury selhal: ${staffErr(e)}`) }
  }

  async function handleDeleteInvoice(inv) {
    if (generating || !(await ask(`Opravdu smazat ${inv.number || 'fakturu'}? Tato akce je nevratná.`, { title: 'Smazat fakturu', danger: true, confirmLabel: 'Smazat' }))) return
    setGenerating(`del-${inv.id}`)
    try {
      const { data: syncedDocs } = await supabase.from('documents').select('id, file_name').eq('booking_id', inv.booking_id)
      const toDelete = (syncedDocs || []).filter(d => d.file_name?.includes(inv.number))
      if (toDelete.length > 0) await supabase.from('documents').delete().in('id', toDelete.map(d => d.id))
      await supabase.from('invoice_items').delete().eq('invoice_id', inv.id)
      if (inv.pdf_path) { try { await supabase.storage.from('documents').remove([inv.pdf_path]) } catch {} }
      const { error: err } = await supabase.from('invoices').delete().eq('id', inv.id); if (err) throw err; await loadAll()
    } catch (e) { setError(`Smazání faktury selhalo: ${staffErr(e)}`) }
    setGenerating(null)
  }

  async function handleStoreInvoice(inv) {
    try { const f = await loadInvoiceData(inv.id); const h = generateInvoiceHtml({ ...f, customer: invoiceCustomer(f), items: f.items || [] }); try { await storeInvoicePdf(inv.id, h) } catch {}; await loadAll() }
    catch (e) { setError(`Uložení: ${staffErr(e)}`) }
  }

  // Přegeneruje doklad — aktualizuje POUZE odběratele/vzhled a znovu vyrenderuje
  // PDF. Číslo, datum vystavení, položky i částky VŽDY zůstávají (server bere
  // položky z uloženého řádku; po vystavení KF je doklad zamčený úplně — server
  // vrátí locked:true a jen přerenderuje PDF beze změny údajů).
  // ZF/DP → generate-invoice regenerate:true; KF (final) → render_existing
  // (KF vystavuje DB trigger s číslem KF-…, regenerate by vyrobil jiný doklad FV).
  async function handleRegenerateInvoice(inv) {
    if (generating) return
    setGenerating(`regen-${inv.id}`); setError(null)
    try {
      // Rozdílové doklady z úprav (source='edit') a dobropisy NEJDOU přes serverový
      // regenerate — ten cílí na hlavní doklad rezervace (source='booking') a edit
      // DP/dobropis by nechal být. Přerenderuj PDF z ULOŽENÝCH položek řádku
      // (číslo i položky zůstávají, aktualizuje se jen odběratel/vzhled).
      if (inv.source === 'edit' || inv.type === 'credit_note') {
        await renderAndStoreInvoicePdf(inv.id)
        await loadAll()
      } else {
        let body
        if (inv.type === 'final' || inv.type === 'issued') body = { render_existing: true, booking_id: bookingId, type: 'final' }
        else if (inv.type === 'payment_receipt') body = { regenerate: true, booking_id: bookingId, type: 'payment_receipt', send_email: false }
        else body = { regenerate: true, booking_id: bookingId, type: 'advance', send_email: false } // advance/proforma → ZF
        const { data: regenData, error: err } = await debugAction('functions.generate-invoice.regen', 'BookingDocumentsTab', () => supabase.functions.invoke('generate-invoice', { body }), { invoice_id: inv.id, type: inv.type })
        if (err) throw err
        if (regenData?.locked) setError('Konečná faktura už je vystavená — doklad byl pouze znovu vyrenderován z uložených dat. Údaje vystaveného dokladu se po KF nemění; oprava jde jen přes storno / opravný doklad.')
        await loadAll()
      }
    } catch (e) { setError(`Přegenerování selhalo: ${staffErr(e)}`) }
    setGenerating(null)
  }

  // El. protokol se zákazníkovi odesílá AUTOMATICKY už při uložení
  // (ElectronicProtocolModal → protocolEmail.js). Tady zůstává jen ruční
  // „Odeslat znovu" pro případ, že automatické odeslání selhalo.
  async function resendProtocolEmail(info) {
    setSendingProtocol(true); setSendResult(null)
    const r = await sendProtocolEmail(info)
    setSendResult(r.sent ? `✓ Protokol odeslán zákazníkovi na ${info.customerEmail}.` : `Odeslání selhalo: ${r.error}`)
    setSendingProtocol(false)
  }

  function protocolDocType(d) {
    const t = d.document_templates?.type || d.filled_data?._doc_type || ''
    if (t === 'handover_protocol') return 'handover_protocol'
    if (t === 'damage_protocol' || t === 'protocol_damage') return 'damage_protocol'
    return null
  }

  // Odeslání (i opakované) uloženého protokolu zákazníkovi přímo ze seznamu
  // vygenerovaných dokumentů — funguje pro elektronické (podepsané HTML ve
  // filled_data) i tištěné protokoly (HTML se doskládá ze šablony).
  async function resendSavedProtocol(d) {
    const type = protocolDocType(d)
    if (!type) return
    setSendingDocId(d.id); setProtoSendMsg(null)
    try {
      const { data: booking } = await supabase.from('bookings').select(`*, ${BOOKING_BRANCH_EMBED}, motorcycles!moto_id(model, spz, vin, year, license_required, branches(type, address, zip, city))`).eq('id', bookingId).single()
      let customer = {}
      if (booking?.user_id) { const { data: prof } = await supabase.from('profiles').select('id, full_name, email, phone, street, city, zip, country, ico, dic, license_number, license_expiry').eq('id', booking.user_id).single(); if (prof) customer = prof }
      await loadCompanyInfo()
      const vars = (d.filled_data && d.filled_data.customer_name) ? d.filled_data : buildDocVars(booking || {}, customer, bookingId)
      let html = d.filled_data?._signed_html || null
      // tištěný protokol vystavený před změnou provozovatele: uložené HTML, ne dnešní šablona (příloha = uložený soubor)
      if (!html) { const stored = await storedIfIssuedBeforeSwitch(d); if (stored?.kind === 'html') html = stored.html; else if (stored?.kind === 'pdf') URL.revokeObjectURL(stored.url) }
      if (!html) {
        const tpl = d.document_templates?.content_html || getClientTemplate(type, dbTemplates)
        if (tpl) html = fillTemplate(tpl, vars)
      }
      const docName = d.filled_data?._doc_name || d.document_templates?.name || (type === 'damage_protocol' ? 'Protokol o poškození' : 'Předávací protokol')
      const moto = `${vars.moto_model || booking?.motorcycles?.model || ''}${vars.moto_spz ? ` (${vars.moto_spz})` : ''}`
      // výpůjčka jen výbavy → šablona handover_protocol_gear_sent + proměnné výbavy (protocolEmail.js)
      const gearOnly = type === 'handover_protocol' && (isGearBooking(booking) || d.filled_data?._gear_only === true)
      const info = {
        gearOnly, gearVars: gearOnly && booking ? await gearMailVarsFor(booking) : null,
        html, type, docId: d.id, pdfPath: d.pdf_path || null, docName, bookingId,
        customerId: booking?.user_id || d.customer_id || null,
        customerEmail: customer.email || vars.customer_email || '',
        customerName: customer.full_name || vars.customer_name || '',
        moto: gearOnly ? 'Výpůjčka výbavy' : moto, rentalPeriod: vars.rental_period || '', bookingNumber: vars.booking_number || (bookingId || '').slice(-8).toUpperCase(),
      }
      const r = await sendProtocolEmail(info)
      setProtoSendMsg(r.sent ? `✓ ${docName} odeslán zákazníkovi na ${info.customerEmail}.` : `Odeslání selhalo: ${r.error}`)
    } catch (e) { setProtoSendMsg(`Odeslání selhalo: ${staffErr(e)}`) }
    setSendingDocId(null)
  }

  if (loading) return <Loading />

  return (
    <div className="space-y-5">
      {error && <div className="p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{error}</div>}
      <LoadError error={loadError} onRetry={loadAll} what="dokumenty rezervace" />
      {debugMode && debug && <div className="p-3 rounded-card mb-3" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}><strong>DIAG ...{bookingId?.slice(-8)}</strong>{debug.errors.length > 0 && <span style={{ color: '#dc2626' }}> ERR: {debug.errors.join('|')}</span>} docs:{debug.docsFiltered||0} gen:{debug.gen?.length||0} inv:{debug.inv?.length||0}</div>}
      {userId && <BookingCustomerDocsStatus userId={userId} bookingId={bookingId} />}
      <div className="flex gap-3 flex-wrap">
        <Button green onClick={() => handleGenerate('rental_contract')} disabled={generating === 'rental_contract'}>{generating === 'rental_contract' ? 'Generuji…' : '+ Vygenerovat smlouvu'}</Button>
        <Button green onClick={() => setProtocolChoice('handover_protocol')} disabled={generating === 'handover_protocol'}>{generating === 'handover_protocol' ? 'Generuji…' : '+ Vygenerovat předávací protokol'}</Button>
        <Button green onClick={() => setProtocolChoice('damage_protocol')} disabled={generating === 'damage_protocol'}>{generating === 'damage_protocol' ? 'Generuji…' : '+ Vygenerovat protokol o poškození'}</Button>
        <Button green onClick={() => handleGenerate('vop')} disabled={generating === 'vop'}>{generating === 'vop' ? 'Generuji…' : '+ Vygenerovat VOP'}</Button>
        <Button green onClick={() => handleGenerate('gdpr')} disabled={generating === 'gdpr'}>{generating === 'gdpr' ? 'Generuji…' : '+ Vygenerovat GDPR'}</Button>
        {dbTemplates.vop && <Button onClick={() => { setViewHtml(dbTemplates.vop); setViewDoc({ file_name: 'Obchodní podmínky (VOP)' }) }}>Zobrazit VOP</Button>}
      </div>
      <Card>
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Faktury a daňové doklady</h3>
        {loadError && !invoices.length ? null : invoices.length === 0 ? (
          <div><p style={{ color: '#1a2e22', fontSize: 13, marginBottom: 8 }}>Žádné faktury k této rezervaci</p>
            <Button green onClick={async () => {
              if (generating) return
              setGenerating('invoices'); setError(null)
              try {
                // Check if booking has actual paid amount > 0 before generating ZF + DP
                const { data: bk } = await supabase.from('bookings').select('total_price, payment_status').eq('id', bookingId).single()
                if (!bk || Number(bk.total_price || 0) <= 0) {
                  setError('ZF + DP nelze vygenerovat — rezervace má nulovou částku. Pouze smlouva a VOP jsou relevantní.')
                  setGenerating(null)
                  return
                }
                await generateAdvanceInvoice(bookingId, 'booking')
                await generatePaymentReceipt(bookingId, 'booking')
                await loadAll()
              } catch (e) { setError(`Generování faktur selhalo: ${staffErr(e)}`) }
              setGenerating(null)
            }} disabled={generating === 'invoices'}>{generating === 'invoices' ? 'Generuji…' : 'Vygenerovat ZF + DP'}</Button></div>
        ) : invoices.map(inv => { const tp = INV_TYPE_MAP[inv.type] || { label: inv.type || 'Faktura', color: '#1a2e22', bg: '#f3f4f6' }; const isCN = inv.type === 'credit_note'; return (
          <div key={inv.id} className="flex items-center gap-4 p-3 rounded-lg mb-2 cursor-pointer hover:shadow-sm transition-shadow max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-1" style={{ background: isCN ? '#fef2f2' : '#f1faf7', border: isCN ? '1px solid #fca5a5' : 'none' }} onClick={() => handleViewInvoice(inv)}>
            <span style={{ fontSize: 16 }}>{isCN ? '\u274c' : '\ud83e\uddfe'}</span><span className="text-sm font-bold font-mono" style={isCN ? { color: '#dc2626' } : {}}>{inv.number || '\u2014'}</span><Badge label={tp.label} color={tp.color} bg={tp.bg} /><span className="text-sm font-bold" style={{ color: isCN ? '#dc2626' : '#0f1a14' }}>{isCN ? '\u2212' : ''}{czk(Math.abs(inv.total || 0))}</span><span className="text-sm" style={{ color: '#1a2e22' }}>{dateText(inv.issue_date)}</span>
            <div className="flex gap-2 ml-auto max-lg:flex-wrap max-sm:w-full max-sm:justify-end" onClick={e => e.stopPropagation()}><button onClick={() => handleViewInvoice(inv)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#2563eb', background: 'none', border: 'none' }}>Náhled</button><button onClick={() => handlePrintInvoice(inv)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#1a2e22', background: 'none', border: 'none' }}>Tisk</button><button onClick={() => handleDownload(inv)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#1a2e22', background: 'none', border: 'none' }}>Stáhnout</button><button onClick={() => handleRegenerateInvoice(inv)} disabled={generating === `regen-${inv.id}`} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#7c3aed', background: 'none', border: 'none' }}>{generating === `regen-${inv.id}` ? 'Generuji…' : 'Přegenerovat'}</button><button onClick={() => handleDeleteInvoice(inv)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#dc2626', background: 'none', border: 'none' }}>Smazat</button></div>
          </div>
        ) })}
      </Card>
      <Card>
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Vygenerované dokumenty</h3>
        {protoSendMsg && <div className="p-3 rounded-card mb-3" style={{ background: protoSendMsg.startsWith('\u2713') ? '#dcfce7' : '#fee2e2', color: protoSendMsg.startsWith('\u2713') ? '#166534' : '#dc2626', fontSize: 13 }}>{protoSendMsg}</div>}
        {loadError && !generatedDocs.length ? null : generatedDocs.length === 0 ? <Empty compact>Žádné vygenerované dokumenty</Empty> : generatedDocs.map(d => { const docType = d.document_templates?.type || d.filled_data?._doc_type || 'contract'; return (
          <div key={d.id} className="flex items-center gap-4 p-3 rounded-lg mb-2 cursor-pointer hover:shadow-sm transition-shadow max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-1" style={{ background: '#f1faf7' }} onClick={() => handleViewGeneratedDoc(d)}>
            <span style={{ fontSize: 16 }}>{DOC_ICONS[docType] || '\ud83d\udcc4'}</span><div className="flex-1 max-lg:min-w-0"><span className="text-sm font-bold">{d.document_templates?.name || d.filled_data?._doc_name || 'Dokument'}</span>{d.filled_data?._electronic && <span className="text-xs ml-2 px-2 py-0.5 rounded-full" style={{ background: '#dcfce7', color: '#166534', fontWeight: 700 }}>el. podepsáno</span>}<span className="text-sm ml-3" style={{ color: '#1a2e22' }}>{dateText(d.created_at)}</span></div>
            <div className="flex gap-2 max-lg:flex-wrap max-sm:w-full max-sm:justify-end" onClick={e => e.stopPropagation()}>{protocolDocType(d) && <button onClick={() => resendSavedProtocol(d)} disabled={sendingDocId === d.id} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#15803d', background: 'none', border: 'none' }}>{sendingDocId === d.id ? 'Odes\u00edl\u00e1m\u2026' : '\ud83d\udce7 Poslat z\u00e1kazn\u00edkovi'}</button>}<button onClick={() => handleViewGeneratedDoc(d)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#2563eb', background: 'none', border: 'none' }}>Zobrazit</button><button onClick={() => handleDownload(d)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#1a2e22', background: 'none', border: 'none' }}>Stáhnout</button></div>
          </div>
        ) })}
      </Card>
      <Card>
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Nahrané doklady</h3>
        {loadError && !docs.length ? null : docs.length === 0 ? <Empty compact>Žádné nahrané doklady</Empty> : docs.map(d => (
          <div key={d.id} className="flex items-center gap-4 p-3 rounded-lg mb-2 cursor-pointer hover:shadow-sm transition-shadow max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-1" style={{ background: '#f1faf7' }} onClick={() => (d.file_path || d.pdf_path) ? handleViewDoc(d) : null}>
            <span style={{ fontSize: 16 }}>{DOC_ICONS[d.type] || '\ud83d\udcc4'}</span><div className="flex-1 max-lg:min-w-0"><span className="text-sm font-bold">{d.file_name || d.type || 'Dokument'}</span><span className="text-sm ml-3" style={{ color: '#1a2e22' }}>{dateText(d.created_at)}</span></div>
            <div className="flex gap-2 max-lg:flex-wrap max-sm:w-full max-sm:justify-end" onClick={e => e.stopPropagation()}>{(d.file_path || d.pdf_path) && (<><button onClick={() => handleViewDoc(d)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#2563eb', background: 'none', border: 'none' }}>Zobrazit</button><button onClick={() => handleDownload(d)} className="text-sm font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-1" style={{ color: '#1a2e22', background: 'none', border: 'none' }}>Stáhnout</button></>)}</div>
          </div>
        ))}
      </Card>
      {viewDoc && (
        <Modal open title={viewDoc.number ? `Faktura ${viewDoc.number}` : (viewDoc.document_templates?.name || viewDoc.file_name || 'Dokument')} onClose={closeView} wide>
          {viewPdfUrl ? <div className="border rounded-lg overflow-auto" style={{ maxHeight: 600, background: '#fff' }}><iframe src={viewPdfUrl} style={{ width: '100%', height: 550, border: 'none' }} title="Náhled dokumentu" /></div> : viewHtml ? <div className="border rounded-lg overflow-auto" style={{ maxHeight: 600, background: '#fff' }}><iframe sandbox="" srcDoc={viewHtml} style={{ width: '100%', height: 550, border: 'none' }} title="Náhled dokumentu" /></div> : <div className="py-8 text-center" style={{ color: '#1a2e22', fontSize: 13 }}>Dokument nemá náhled.</div>}
          <div className="flex justify-end gap-3 mt-4 max-lg:flex-wrap">
            {viewPdfUrl && <Button onClick={() => window.open(viewPdfUrl, '_blank')}>Tisk / PDF</Button>}
            {viewHtml && <Button onClick={() => openPrintWindow(viewHtml)}>Tisk / PDF</Button>}
            {(viewDoc.pdf_path || viewDoc.file_path) && <Button onClick={() => handleDownload(viewDoc)}>Stáhnout</Button>}
            <Button onClick={closeView}>Zavřít</Button>
          </div>
        </Modal>
      )}
      {protocolChoice && (
        <Modal open title={protocolChoice === 'damage_protocol' ? 'Protokol o poškození' : 'Předávací protokol'} onClose={() => setProtocolChoice(null)}>
          <p style={{ fontSize: 13, color: '#1a2e22', marginBottom: 16 }}>Zvolte formu protokolu:</p>
          <div className="flex flex-col gap-3">
            <Button onClick={() => { const t = protocolChoice; setProtocolChoice(null); handleGenerate(t) }}>🖨️ Tištěný (stávající verze)</Button>
            <Button green onClick={() => { const t = protocolChoice; setProtocolChoice(null); setElectronicProtocol(t) }}>✍️ Elektronický — vyplnit a podepsat na tabletu</Button>
          </div>
        </Modal>
      )}
      {electronicProtocol && (
        <ElectronicProtocolModal
          open
          type={electronicProtocol}
          bookingId={bookingId}
          onClose={() => setElectronicProtocol(null)}
          onSaved={(info) => {
            setElectronicProtocol(null)
            loadAll()
            // Odeslání proběhlo automaticky v modalu — tady jen zobrazíme výsledek.
            setSendResult(info?.emailSent
              ? `✓ Protokol odeslán zákazníkovi na ${info.customerEmail}.`
              : (info?.customerEmail ? `Odeslání selhalo: ${info?.emailError || 'neznámá chyba'}` : null))
            setSendOffer(info || null)
          }}
        />
      )}
      {sendOffer && (
        <Modal open title="Protokol uložen" onClose={() => setSendOffer(null)}>
          <p style={{ fontSize: 14, color: '#1a2e22', marginBottom: 12 }}>
            <strong>{sendOffer.docName || 'Protokol'}</strong> byl uložen a elektronicky podepsán.
          </p>
          {!sendOffer.customerEmail && (
            <p style={{ fontSize: 13, color: '#b45309', marginBottom: 16 }}>Zákazník nemá uložený e-mail — protokol nelze odeslat, má ho k dispozici v aplikaci.</p>
          )}
          {sendOffer.customerEmail && !sendResult?.startsWith('✓') && (
            <p style={{ fontSize: 13, color: '#1a2e22', marginBottom: 16 }}>Automatické odeslání na <strong>{sendOffer.customerEmail}</strong> selhalo — můžete ho zkusit odeslat znovu.</p>
          )}
          {sendResult && <div className="p-3 rounded-card mb-3" style={{ background: sendResult.startsWith('✓') ? '#dcfce7' : '#fee2e2', color: sendResult.startsWith('✓') ? '#166534' : '#dc2626', fontSize: 13 }}>{sendResult}</div>}
          <div className="flex justify-end gap-3 max-lg:flex-wrap">
            <Button onClick={() => { if (sendOffer.html) { setViewHtml(sendOffer.html); setViewDoc({ document_templates: { name: sendOffer.docName || 'Protokol' } }) } setSendOffer(null) }}>Náhled</Button>
            <Button onClick={() => setSendOffer(null)}>Zavřít</Button>
            {sendOffer.customerEmail && !sendResult?.startsWith('✓') && <Button green disabled={sendingProtocol} onClick={() => resendProtocolEmail(sendOffer)}>{sendingProtocol ? 'Odesílám…' : 'Odeslat znovu'}</Button>}
          </div>
        </Modal>
      )}
    </div>
  )
}
