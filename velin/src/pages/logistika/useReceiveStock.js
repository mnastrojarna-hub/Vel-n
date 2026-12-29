import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { dateText } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { rpcSafe } from './gear'
import { catDef, lineSku, mkLine, mkLineFromOcr } from './receiveLines'

const FIN_PLACE = 'Finance → Účetnictví → Finanční události'
const fail = (t) => tell(t, { danger: true })

// Naskladnění z dokladu: přečtení fotky, kontrola duplicity, zápis do financí a na sklad.
// Pořadí kroků při uložení je závazné (duplicita → finance → evidence dokladu → sklad → číselník).
export function useReceiveStock() {
  const [docType, setDocType] = useState('ocr')
  const [docs, setDocs] = useState([])
  const [docsError, setDocsError] = useState(null)
  const [docId, setDocId] = useState('')
  const [lines, setLines] = useState([])
  const [busy, setBusy] = useState(false)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrInfo, setOcrInfo] = useState(null)
  const [ocrDoc, setOcrDoc] = useState(null)       // data pro zápis do financí až po Uložit
  const [catalog, setCatalog] = useState([])
  const [pendingDl, setPendingDl] = useState([])   // faktury bez dohledaného dodacího listu
  const [pendingError, setPendingError] = useState(null)

  const loadCatalog = useCallback(() => {
    supabase.from('sku_catalog').select('sku,name,category,type,size,aliases').then(({ data }) => setCatalog(data || []))
  }, [])
  const loadPendingDl = useCallback(async () => {
    const { data, error } = await supabase.from('stock_receipts').select('id, doc_number, supplier_name, amount_czk, variable_symbol, created_at')
      .eq('needs_dl', true).is('matched_receipt_id', null).order('created_at', { ascending: false }).limit(50)
    setPendingError(error || null); if (!error) setPendingDl(data || [])
  }, [])
  useEffect(() => { loadCatalog(); loadPendingDl() }, [loadCatalog, loadPendingDl])

  const loadDocs = useCallback(async () => {
    setDocsError(null)
    if (docType === 'manual' || docType === 'ocr') { setDocs([]); return }
    const { data, error } = docType === 'dl'
      ? await supabase.from('delivery_notes').select('id, dl_number, supplier_name, items, delivery_date').order('created_at', { ascending: false }).limit(50)
      : await supabase.from('invoices').select('id, number, notes, items, issue_date').eq('type', 'received').order('issue_date', { ascending: false }).limit(50)
    setDocs(data || []); setDocsError(error || null)
  }, [docType])
  useEffect(() => { setDocId(''); setLines([]); setOcrInfo(null); setOcrDoc(null); loadDocs() }, [loadDocs])

  async function handleOcr(file) {
    if (!file) return
    setOcrBusy(true); setOcrInfo(null); setLines([])
    try {
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file) })
      // Jen přečíst (přeložit, kurz ČNB, SKU). Nic se zatím nezapisuje do financí ani skladu.
      const { data, error } = await supabase.functions.invoke('receive-invoice', { body: { mode: 'extract', image_base64: b64, file_name: file.name || 'foto.jpg', source: 'velin' } })
      if (error) { await fail('Čtení dokladu selhalo: ' + staffErr(error)); return }
      if (!data?.success) { await fail('Doklad se nepodařilo přečíst: ' + staffErr(data, 'neznámá chyba')); return }
      const items = Array.isArray(data.line_items) ? data.line_items : []
      const ex = data.extracted || {}
      setOcrDoc(data.doc || null)
      setOcrInfo({
        supplier: ex.supplier, number: ex.invoice_number,
        type: data.document_type, count: items.length, eventId: null,
        lang: data.source_language, needsReview: data.needs_review,
        currency: data.currency, fxDate: data.fx_date, fxFailed: data.fx_failed, isProforma: data.is_proforma,
        amount: data.amount_czk, ico: ex.supplier_ico, bank: ex.supplier_bank_account,
        vs: ex.variable_symbol, issue: ex.date, due: ex.due_date, pay: ex.payment_method,
      })
      setLines(items.length ? items.map(it => mkLineFromOcr(catalog, it)) : [mkLine('', 0, 1)])
      if (data.is_proforma) return
      // Duplicita dokladu (číslo + datum) a zda už je ve skladu / financích → dílčí doplnění
      const cs = await rpcSafe('check_document_status', {
        p_doc_type: data.document_type === 'delivery_note' ? 'delivery_note' : 'invoice', p_doc_number: ex.invoice_number || null, p_doc_date: ex.date || null,
        p_variable_symbol: ex.variable_symbol || null, p_supplier_ico: ex.supplier_ico || null,
        p_supplier_name: ex.supplier || null, p_amount: data.amount_czk || 0,
      })
      if (cs && cs.status && cs.status !== 'new') setOcrInfo(o => ({ ...o, dup: cs }))
      // Duplicita majetku (motorka podle VIN / SPZ, jinak podle názvu) → doplnit, ne založit podruhé
      const ac = ex.asset_classification || {}
      if (['dlouhodoby_majetek', 'kratkodoby_majetek'].includes(ac.type)) {
        const as = await rpcSafe('check_asset_status', {
          p_asset_type: ac.type, p_vin: ac.vin || null, p_spz: ac.license_plate || null,
          p_name: ac.asset_name || null, p_amount: data.amount_czk || 0,
        })
        if (as && as.status && as.status !== 'new') setOcrInfo(o => ({ ...o, assetDup: as }))
      }
    } catch (e) { await fail('Doklad se nepodařilo přečíst: ' + staffErr(e)) } finally { setOcrBusy(false) }
  }

  function pickDoc(id) {
    setDocId(id); const d = docs.find(x => x.id === id); const items = Array.isArray(d?.items) ? d.items : []
    setLines(items.length ? items.map(it => mkLine(it.description || it.name || '', it.amount ?? it.unit_price ?? 0, it.quantity || 1)) : [mkLine('', 0, 1)])
  }
  const updateLine = (i, patch) => setLines(ls => ls.map((l, j) => j === i ? { ...l, ...patch } : l))
  const removeLine = (i) => setLines(ls => ls.filter((_, j) => j !== i))
  const addLine = () => setLines(ls => [...ls, mkLine('', 0, 1)])
  const discard = () => { setLines([]); setOcrInfo(null); setOcrDoc(null); setDocId('') }

  // Naučí číselník z (opravených) položek → příště je zařadí samo
  async function learnFromLines() {
    for (const l of lines) {
      const sku = lineSku(l); if (!sku) continue
      const dd = catDef(l.cat)
      try { await supabase.rpc('learn_sku', { p_sku: sku, p_name: l.name || sku, p_category: dd.skuCat === 'majetek' ? 'zbozi' : dd.skuCat, p_type: dd.sized ? (l.type || '') : '', p_size: dd.sized ? (l.size || '') : '', p_alias: (l.name || '').trim() }) } catch { /* učení nesmí zastavit naskladnění */ }
    }
    loadCatalog()
  }

  async function stockAll() {
    if (busy) return
    setBusy(true)
    try {
      const d = docs.find(x => x.id === docId)
      const recDocType = docType === 'dl' ? 'delivery_note'
        : docType === 'invoice' ? 'invoice'
        : docType === 'ocr' ? (ocrInfo?.type === 'delivery_note' ? 'delivery_note' : 'invoice')
        : null   // ruční zadání se nepáruje ani nekontroluje na duplicitu
      const docNumber = ocrInfo?.number || d?.dl_number || d?.number || null
      const docDate = ocrInfo?.issue || d?.issue_date || d?.delivery_date || null
      const totalCzk = ocrInfo?.amount ?? lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0)
      const supName = ocrInfo?.supplier || d?.supplier_name || (d?.notes?.split('\n')[0]) || null
      const supIco = ocrInfo?.ico || null

      // 0) Duplicita (číslo dokladu + datum) a zda už je ve skladu / financích
      let dup = ocrInfo?.dup || null
      if (!dup && recDocType && !ocrInfo?.isProforma) {
        dup = await rpcSafe('check_document_status', {
          p_doc_type: recDocType, p_doc_number: docNumber, p_doc_date: docDate,
          p_variable_symbol: ocrInfo?.vs || d?.variable_symbol || null,
          p_supplier_ico: supIco, p_supplier_name: supName, p_amount: totalCzk,
        })
      }
      if (dup?.status === 'duplicate_full') {
        const ok = await ask(`⚠ Tento doklad už je zaevidovaný — ${recDocType === 'delivery_note' ? 'zboží je naskladněné' : 'je ve skladu i ve financích'}${dup.match?.created_at ? ` (${dateText(dup.match.created_at)})` : ''}.\n\nOpravdu uložit znovu? Vznikne duplicita.`, { danger: true, title: 'Doklad už tu je', confirmLabel: 'Uložit znovu' })
        if (!ok) return
      }
      const skipFinance = dup?.status === 'need_stock'      // už ve financích → doplnit jen sklad
      const skipStock = dup?.status === 'need_finance'      // zboží už naskladněno → doplnit jen finance

      // 1) Do financí až teď (Uložit): přečtený doklad → finanční událost
      let eventId = ocrInfo?.eventId || (skipFinance ? dup?.match?.financial_event_id : null) || null
      if (docType === 'ocr' && ocrDoc && !eventId && !skipFinance) {
        const { data: c, error: ce } = await supabase.functions.invoke('receive-invoice', { body: { mode: 'commit', source: 'velin', doc: ocrDoc } })
        if (ce || !c?.success) { await fail('Uložení do financí selhalo: ' + staffErr(ce || c, 'neznámá chyba')); return }
        eventId = c.financial_event_id
        setOcrInfo(o => ({ ...o, eventId }))
      }
      // 2) Zálohová faktura → jen do financí, nenaskladňuje se
      if (ocrInfo?.isProforma) { await tell(`Uloženo do ${FIN_PLACE} (zálohová faktura — nenaskladňuje se).`); discard(); return }

      // 3) Co se má naskladnit
      const payload = lines.map(l => ({ sku: lineSku(l), name: l.color ? `${l.name} ${l.color}` : l.name, qty: Number(l.qty) || 0, unit_price: Number(l.unit_price) || 0, category: catDef(l.cat).inv })).filter(l => l.sku && l.qty > 0)
      if (!skipStock && !payload.length) {
        if (docType === 'ocr') { await tell('Uloženo do financí. Žádná skladová položka (u položek, které chcete naskladnit, vyplňte druh a velikost nebo kategorii).'); discard() }
        else await fail('Žádná položka nemá vyplněné SKU a počet větší než 0.')
        return
      }

      // 3b) Evidence dokladu + spárování dodacího listu s fakturou (p_will_stock=false = jen doplnění financí)
      let rec = null
      if (recDocType) {
        rec = await rpcSafe('record_stock_receipt', {
          p_doc_type: recDocType, p_doc_number: docNumber, p_doc_date: docDate,
          p_variable_symbol: ocrInfo?.vs || d?.variable_symbol || null,
          p_supplier_ico: supIco, p_supplier_name: supName, p_amount: totalCzk,
          p_financial_event_id: eventId || null, p_will_stock: !skipStock,
        })
        loadPendingDl()
      }
      const toFin = docType === 'ocr' && !skipFinance ? ' do financí' : ''
      if (skipStock || rec?.duplicate) {
        await learnFromLines()
        await tell(`Doklad uložen${toFin}. Zboží už je naskladněno${rec?.duplicate ? ` z ${recDocType === 'invoice' ? 'dodacího listu' : 'faktury'} (spárováno)` : ' z dřívějška'} — nenaskladňuje se znovu.`)
        discard(); return
      }

      const note = docType === 'ocr' ? `Naskladnění z ${recDocType === 'delivery_note' ? 'DL' : 'faktury'} (OCR)${ocrInfo?.supplier ? ' ' + ocrInfo.supplier : ''}${ocrInfo?.number ? ' ' + ocrInfo.number : ''}${eventId ? ' [FE:' + eventId + ']' : ''}`.trim()
        : docType === 'manual' ? 'Ruční naskladnění'
        : `Naskladnění z ${docType === 'dl' ? 'DL ' + (d?.dl_number || '') : 'FA ' + (d?.number || '')}`.trim()
      const { data, error } = await supabase.rpc('receive_stock_from_document', { p_lines: payload, p_note: note })
      if (error) { await fail('Naskladnění selhalo: ' + staffErr(error)); return }
      if (!data?.success) { await fail('Naskladnění selhalo: ' + staffErr(data)); return }
      await learnFromLines()
      const dlMsg = rec?.needs_dl ? '\n⚠ Chybí dodací list — faktura je zatím bez něj.' : ''
      const partMsg = skipFinance ? ' (finance už byly zaevidované — doplněn jen sklad)' : ''
      await tell(`Uloženo${toFin}. Naskladněno položek: ${data.stocked}.${partMsg}${dlMsg}`); discard()
    } catch (e) { await fail('Uložení se nepodařilo dokončit: ' + staffErr(e)) } finally { setBusy(false) }
  }

  return { docType, setDocType, docs, docsError, loadDocs, docId, pickDoc, lines, updateLine, removeLine, addLine, discard,
    busy, ocrBusy, ocrInfo, handleOcr, stockAll, pendingDl, pendingError, loadPendingDl }
}
