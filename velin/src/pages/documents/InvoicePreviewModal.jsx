import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { loadInvoiceData, printInvoiceHtml, storeInvoicePdf } from '../../lib/invoiceUtils'
import { staffErr } from '../../lib/staffError'
import { czk } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { Loading, LoadError } from '../../components/ui/States'
import { Note, must } from '../finance/financeUi'
import { invoiceType, invoiceStatus } from '../finance/invoiceLabels'
import { invoiceHtml, sendInvoice } from '../finance/invoiceActions'
import InvoicePreviewHtml from './InvoicePreviewHtml'

/** Náhled dokladu (Finance → Faktury): tisk, uložení PDF, odeslání, označení zaplacené a úprava položek. */
export default function InvoicePreviewModal({ invoice, onClose, onUpdated }) {
  const [loadErr, setLoadErr] = useState(null)
  const [html, setHtml] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [storing, setStoring] = useState(false)
  const [msg, setMsg] = useState(null)
  const [paid, setPaid] = useState(false)
  const [editItems, setEditItems] = useState(false)
  const [items, setItems] = useState(invoice.items || [])
  const [notes, setNotes] = useState(invoice.notes || '')

  useEffect(() => {
    loadFull()
  }, [invoice.id])

  async function loadFull() {
    setLoading(true); setLoadErr(null)
    try {
      const data = await loadInvoiceData(invoice.id)
      setItems(data.items || [])
      setNotes(data.notes || '')
      setHtml(await invoiceHtml(data))
    } catch (e) { setLoadErr(e) }
    setLoading(false)
  }

  function handlePrint() {
    printInvoiceHtml(html)
  }

  async function handleStore() {
    setStoring(true); setMsg(null)
    try {
      await storeInvoicePdf(invoice.id, html)
      setMsg({ type: 'ok', text: 'Doklad je uložený do úložiště.' })
      onUpdated?.()
    } catch (e) { setMsg({ type: 'error', text: `PDF se nepodařilo uložit. ${staffErr(e, '')} Doklad sám je v pořádku, náhled se tvoří z databáze.` }) }
    setStoring(false)
  }

  async function handleSendEmail() {
    setSending(true); setMsg(null)
    try {
      await sendInvoice(invoice)
      setMsg({ type: 'ok', text: 'Doklad odeslán zákazníkovi.' })
    } catch (e) { setMsg({ type: 'error', text: `E-mail se nepodařilo odeslat. ${staffErr(e, 'Zkuste to znovu.')}` }) }
    setSending(false)
  }

  async function handleSaveItems() {
    try {
      const subtotal = items.reduce((s, it) => s + (it.unit_price || 0) * (it.qty || 1), 0)
      await must(supabase.from('invoices').update({ items, notes, subtotal, tax_amount: 0, total: subtotal }).eq('id', invoice.id))
      setEditItems(false)
      setMsg({ type: 'ok', text: 'Doklad je upravený.' })
      onUpdated?.()
      loadFull()
    } catch (e) { setMsg({ type: 'error', text: `Úprava se neuložila. ${staffErr(e, 'Zkuste to znovu.')}` }) }
  }

  async function handleMarkPaid() {
    try {
      await must(supabase.from('invoices').update({ status: 'paid', paid_date: new Date().toISOString().slice(0, 10) }).eq('id', invoice.id))
      setPaid(true)
      setMsg({ type: 'ok', text: 'Doklad je označený jako zaplacený.' })
      onUpdated?.()
    } catch (e) { setMsg({ type: 'error', text: `Změna se neuložila. ${staffErr(e, 'Zkuste to znovu.')}` }) }
  }

  const status = paid ? 'paid' : invoice.status
  const tp = invoiceType(invoice.type), st = invoiceStatus(status)

  return (
    <Modal open title={`Doklad ${invoice.number || '(nový)'}`} onClose={onClose} wide noBackdropClose>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Badge label={tp.label} color={tp.color} bg={tp.bg} />
        <Badge label={st.label} color={st.color} bg={st.bg} />
        {invoice.booking_id && <Link to={`/rezervace/${invoice.booking_id}`} className="text-sm font-bold" style={{ color: '#2563eb' }}>Otevřít rezervaci</Link>}
        <span className="text-sm font-bold ml-auto">{czk(invoice.total)}</span>
      </div>

      {msg && <Note kind={msg.type} onClose={() => setMsg(null)}>{msg.text}</Note>}

      {loading ? <Loading label="Připravuji náhled…" /> : loadErr ? <LoadError error={loadErr} what="doklad" onRetry={loadFull} /> : editItems ? (
        <div>
          <p className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>Upravit položky</p>
          {items.map((it, i) => (
            // telefon (< 640 px): popis na celý řádek, množství a cena pod ním (vedle sebe přečnívají z modálu)
            <div key={i} className="flex gap-2 mb-2 max-sm:flex-wrap">
              <input value={it.description} onChange={e => { const n = [...items]; n[i] = { ...n[i], description: e.target.value }; setItems(n) }}
                className="flex-1 max-sm:basis-full max-sm:min-w-0 text-sm rounded-btn outline-none" style={{ padding: '6px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }}
                placeholder="Popis" />
              <input type="number" value={it.qty} onChange={e => { const n = [...items]; n[i] = { ...n[i], qty: Number(e.target.value) }; setItems(n) }}
                className="w-16 max-sm:flex-1 max-sm:min-w-0 text-sm rounded-btn outline-none text-center" style={{ padding: '6px 4px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
              <input type="number" value={it.unit_price} onChange={e => { const n = [...items]; n[i] = { ...n[i], unit_price: Number(e.target.value) }; setItems(n) }}
                className="w-24 max-sm:flex-1 max-sm:min-w-0 text-sm rounded-btn outline-none text-right" style={{ padding: '6px 8px', background: '#f1faf7', border: '1px solid #d4e8e0' }} />
            </div>
          ))}
          <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Poznámka…"
            className="w-full text-sm rounded-btn outline-none mt-2" style={{ padding: '6px 8px', background: '#f1faf7', border: '1px solid #d4e8e0', minHeight: 50 }} />
          <div className="flex justify-end gap-2 mt-3">
            <Button onClick={() => setEditItems(false)}>Zrušit</Button>
            <Button green onClick={handleSaveItems}>Uložit změny</Button>
          </div>
        </div>
      ) : (
        <>
          {/* Invoice HTML preview (< 1024 px: na telefonu se 2sloupcové bloky skládají pod sebe) */}
          <InvoicePreviewHtml html={html} />

          {/* Actions */}
          {/* < 1024 px: tlačítka uvnitř skupin se zalamují (jinak přečnívají z modálu) */}
          <div className="flex flex-wrap justify-between gap-3 mt-4">
            <div className="flex flex-wrap lg:flex-nowrap gap-2">
              <Button onClick={handlePrint}>Tisk / PDF</Button>
              <Button onClick={handleStore} disabled={storing}>{storing ? 'Ukládám…' : 'Uložit do dokumentů'}</Button>
              <Button onClick={handleSendEmail} disabled={sending}>
                {sending ? 'Odesílám…' : 'Odeslat zákazníkovi'}
              </Button>
            </div>
            <div className="flex flex-wrap lg:flex-nowrap gap-2">
              {status === 'issued' && (
                <Button green onClick={handleMarkPaid}>Označit jako zaplacené</Button>
              )}
              <Button onClick={() => setEditItems(true)}>Upravit</Button>
              <Button onClick={onClose}>Zavřít</Button>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
