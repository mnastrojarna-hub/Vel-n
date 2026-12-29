import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { generateAdvanceInvoice, generatePaymentReceipt, generateFinalInvoice, loadInvoiceData, printInvoiceHtml, invoiceCustomer } from '../../lib/invoiceUtils'
import { generateInvoiceHtml } from '../../lib/invoiceTemplate'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import Modal from '../../components/ui/Modal'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { czk, dateText } from '../../lib/format'
import { staffErr } from '../../lib/staffError'

const TYPE_MAP = {
  proforma: { label: 'Zálohová (ZF)', color: '#2563eb', bg: '#dbeafe' },
  advance: { label: 'Zálohová (ZF)', color: '#2563eb', bg: '#dbeafe' },
  issued: { label: 'Vystavená', color: '#1a2e22', bg: '#f3f4f6' },
  received: { label: 'Přijatá', color: '#1a2e22', bg: '#f3f4f6' },
  final: { label: 'Konečná (KF)', color: '#1a8a18', bg: '#dcfce7' },
  payment_receipt: { label: 'Doklad k platbě (DP)', color: '#0891b2', bg: '#cffafe' },
  shop_proforma: { label: 'Zálohová (e-shop)', color: '#8b5cf6', bg: '#ede9fe' },
  shop_final: { label: 'Konečná (e-shop)', color: '#059669', bg: '#d1fae5' },
  credit_note: { label: 'Dobropis (DB)', color: '#dc2626', bg: '#fee2e2' },
}

const STATUS_MAP = {
  draft: { label: 'Koncept', color: '#1a2e22', bg: '#f3f4f6' },
  issued: { label: 'Vystavena', color: '#b45309', bg: '#fef3c7' },
  paid: { label: 'Zaplacena', color: '#1a8a18', bg: '#dcfce7' },
  cancelled: { label: 'Stornována', color: '#dc2626', bg: '#fee2e2' },
  refunded: { label: 'Vrácena', color: '#1a2e22', bg: '#f3f4f6' },
}

export default function BookingPaymentsTab({ bookingId }) {
  const [invoices, setInvoices] = useState([])
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(null)
  const [error, setError] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [viewInvoice, setViewInvoice] = useState(null)

  useEffect(() => { loadAll() }, [bookingId])

  async function loadAll() {
    setLoading(true)
    try {
      debugLog('BookingPaymentsTab', 'loadAll', { bookingId })
      const invRes = await debugAction('invoices.byBooking', 'BookingPaymentsTab', () =>
        supabase.from('invoices').select('*').eq('booking_id', bookingId).order('issue_date', { ascending: false, nullsFirst: false }))
      if (invRes.error) throw invRes.error
      // Jen záznamy této rezervace — dřív se bralo prvních 1 000 ze všech a u starších rezervací platby chyběly
      const entRes = await debugAction('accounting_entries.byBooking', 'BookingPaymentsTab', () =>
        supabase.from('accounting_entries').select('*').or(`booking_id.eq.${bookingId},reference_id.eq.${bookingId}`).order('created_at', { ascending: false }))
      if (entRes.error) throw entRes.error
      setInvoices(invRes.data || []); setEntries(entRes.data || []); setLoadError(null)
    } catch (e) { debugError('BookingPaymentsTab', 'loadAll', e); setLoadError(e) }
    setLoading(false)
  }

  async function handleGenerateInvoice(type) {
    if (generating) return
    setGenerating(type); setError(null)
    try {
      debugLog('BookingPaymentsTab', 'handleGenerateInvoice', { type, bookingId })
      let result
      if (type === 'proforma' || type === 'advance') {
        result = await generateAdvanceInvoice(bookingId, 'booking')
      } else if (type === 'payment_receipt') {
        result = await generatePaymentReceipt(bookingId, 'booking')
      } else if (type === 'final') {
        result = await generateFinalInvoice(bookingId)
      }
      if (result) {
        console.log('[Invoice] Created:', result.number, result.id)
      }
      await loadAll()
    } catch (e) {
      debugError('BookingPaymentsTab', 'handleGenerateInvoice', e)
      setError(`Vystavení faktury selhalo: ${staffErr(e)}`)
    }
    setGenerating(null)
  }

  if (loading && !invoices.length && !entries.length) return <Loading />
  if (loadError) return <LoadError error={loadError} onRetry={loadAll} what="faktury a platby" />

  return (
    <div className="space-y-5">
      {error && <div className="p-3 rounded-card" style={{ background: '#fee2e2', color: '#dc2626', fontSize: 13 }}>{error}</div>}

      {/* Generate buttons */}
      <div className="flex gap-3 max-lg:flex-wrap">
        <Button green onClick={() => handleGenerateInvoice('proforma')} disabled={generating === 'proforma'}>
          {generating === 'proforma' ? 'Vystavuji…' : 'Vystavit zálohovou fakturu'}
        </Button>
        <Button green onClick={() => handleGenerateInvoice('payment_receipt')} disabled={generating === 'payment_receipt'}>
          {generating === 'payment_receipt' ? 'Vystavuji…' : 'Vystavit doklad k platbě'}
        </Button>
        <Button green onClick={() => handleGenerateInvoice('final')} disabled={generating === 'final'}>
          {generating === 'final' ? 'Vystavuji…' : 'Vystavit konečnou fakturu'}
        </Button>
      </div>

      {/* Invoices */}
      <Card>
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Faktury</h3>
        {invoices.length === 0 ? (
          <Empty compact>Žádné faktury</Empty>
        ) : (
          invoices.map(inv => {
            const tp = TYPE_MAP[inv.type] || { label: inv.type || 'Neznámý', color: '#1a2e22', bg: '#f3f4f6' }
            const st = STATUS_MAP[inv.status] || STATUS_MAP.draft
            const isCreditNote = inv.type === 'credit_note'
            return (
              <div key={inv.id} className="flex items-center gap-4 p-3 rounded-lg mb-2 max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-1" style={{ background: isCreditNote ? '#fef2f2' : '#f1faf7', border: isCreditNote ? '1px solid #fca5a5' : 'none' }}>
                <span className="text-sm font-bold font-mono" style={isCreditNote ? { color: '#dc2626' } : {}}>{inv.number || '—'}</span>
                <Badge label={tp.label} color={tp.color} bg={tp.bg} />
                <span className="text-sm font-bold" style={{ color: isCreditNote ? '#dc2626' : inv.status === 'paid' ? '#1a8a18' : '#0f1a14' }}>
                  {isCreditNote ? '−' : ''}{czk(Math.abs(inv.total || 0))}
                </span>
                <Badge label={st.label} color={st.color} bg={st.bg} />
                <span className="text-sm" style={{ color: '#1a2e22' }}>{dateText(inv.issue_date)}</span>
                <button onClick={() => setViewInvoice(inv)} className="text-sm font-bold cursor-pointer ml-auto max-lg:min-h-[36px] max-lg:px-1"
                  style={{ color: '#2563eb', background: 'none', border: 'none' }}>Zobrazit</button>
              </div>
            )
          })
        )}
      </Card>

      {/* Accounting entries */}
      <Card>
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Platby</h3>
        {entries.length === 0 ? (
          <Empty compact>Žádné platby</Empty>
        ) : (
          entries.map(e => (
            <div key={e.id} className="flex items-center gap-4 p-3 rounded-lg mb-2" style={{ background: '#f1faf7' }}>
              <div className="flex-1 max-lg:min-w-0">
                <span className="text-sm font-bold">{e.description || 'Platba'}</span>
                <span className="text-sm ml-3" style={{ color: '#1a2e22' }}>{dateText(e.date || e.created_at)}</span>
              </div>
              <span className="text-sm font-bold" style={{ color: e.amount >= 0 ? '#1a8a18' : '#dc2626' }}>
                {czk(e.amount)}
              </span>
            </div>
          ))
        )}
      </Card>

      {viewInvoice && (
        <InvoiceViewModal invoice={viewInvoice} onClose={() => setViewInvoice(null)} />
      )}
    </div>
  )
}

function InvoiceViewModal({ invoice, onClose }) {
  const [html, setHtml] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadHtml()
  }, [invoice.id])

  async function loadHtml() {
    setLoading(true)
    try {
      // Always generate from template (storage bucket may not exist)
      const fullInv = await loadInvoiceData(invoice.id)
      const generated = generateInvoiceHtml({
        ...fullInv,
        customer: invoiceCustomer(fullInv),
        items: fullInv.items || [],
      })
      setHtml(generated)
    } catch {
      setHtml(null)
    }
    setLoading(false)
  }

  return (
    <Modal open title={`Faktura ${invoice.number}`} onClose={onClose} wide>
      {loading ? (
        <Loading />
      ) : html ? (
        <div className="border rounded-lg overflow-auto" style={{ maxHeight: 550, background: '#fff' }}>
          <iframe sandbox="" srcDoc={html} style={{ width: '100%', height: 500, border: 'none' }} title="Náhled faktury" />
        </div>
      ) : (
        <div className="py-8 text-center" style={{ color: '#1a2e22', fontSize: 13 }}>
          Náhled faktury není dostupný. Částka: {czk(invoice.total || 0)}
        </div>
      )}
      <div className="flex justify-end gap-3 mt-4 max-lg:flex-wrap">
        {html && (
          <Button onClick={() => printInvoiceHtml(html)}>Tisk / PDF</Button>
        )}
        <Button onClick={onClose}>Zavřít</Button>
      </div>
    </Modal>
  )
}
