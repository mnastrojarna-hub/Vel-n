import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { staffErr } from '../../lib/staffError'
import { czk } from '../../lib/format'
import { localIso } from '../../lib/localDate'
import { ask } from '../../lib/ask'
import { sendCreditNote } from './creditNoteMail'
import Button from '../../components/ui/Button'
import { Heading } from './ShopOrderParts'

const DOCS = [
  { type: 'shop_proforma', name: 'ZF (zálohová)', button: 'Přegenerovat ZF (zálohovou)', done: 'Zálohová faktura (ZF) přegenerována' },
  { type: 'payment_receipt', name: 'DP (doklad k přijaté platbě)', button: 'Přegenerovat DP (doklad k přijaté platbě)', done: 'Doklad k přijaté platbě (DP) přegenerován' },
  { type: 'shop_final', name: 'Faktura', button: 'Přegenerovat fakturu', done: 'Faktura přegenerována' },
]

// Doklady objednávky: otevření a přegenerování s upravenými údaji (číslo dokladu zůstává).
export default function ShopOrderDocs({ order, invoices, onChanged }) {
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const [date, setDate] = useState(localIso) // datum vystavení i splatnosti přegenerovaného dokladu

  async function regenerate({ type, done }) {
    setBusy(type); setMsg(null)
    try {
      const { data, error } = await supabase.functions.invoke('generate-invoice', {
        body: { type, order_id: order.id, regenerate: true, send_email: false, invoice_date: date || undefined },
      })
      if (error) throw error
      if (data?.error) throw new Error(staffErr(data))
      setMsg({ ok: true, text: data?.existing
        ? `Server vrátil původní doklad ${data?.number || ''} beze změny — zkontrolujte údaje níže.`
        : `${done}: ${data?.number || ''}. Otevřete doklad níže a zkontrolujte údaje.` })
      await onChanged()
    } catch (e) { setMsg({ ok: false, text: `Přegenerování se nepodařilo. ${staffErr(e)}` }) }
    setBusy(null)
  }

  async function open(inv) {
    setMsg(null)
    try {
      const { data, error } = await supabase.storage.from('documents').download(inv.pdf_path || `invoices/${inv.id}.pdf`)
      if (error || !data) throw error || new Error('Soubor dokladu chybí.')
      const url = URL.createObjectURL(data)
      window.open(url, '_blank')
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) { setMsg({ ok: false, text: `Doklad nejde otevřít. ${staffErr(e)}` }) }
  }

  const email = (order.customer_email || '').trim()
  async function send(inv) {
    if (!(await ask(`Poslat dobropis ${inv.number} zákazníkovi na ${email}?`, { title: 'Dobropis zákazníkovi', confirmLabel: 'Poslat' }))) return
    setBusy(inv.id); setMsg(null)
    try {
      const dup = await sendCreditNote(inv.id, email)
      setMsg({ ok: true, text: dup ? `Dobropis ${inv.number} už před chvílí na ${email} odešel, znovu se neposlal.` : `Dobropis ${inv.number} odešel na ${email}.` })
      await onChanged()
    } catch (e) { setMsg({ ok: false, text: `Dobropis se nepodařilo poslat. ${staffErr(e)}` }) }
    setBusy(null)
  }

  return (
    <div className="mb-4 p-3 rounded-[14px]" style={{ background: '#eff6ff', border: '1px solid #bfdbfe' }}>
      <Heading color="#1e40af">Doklady</Heading>
      <div className="text-xs mb-2" style={{ color: '#1e40af' }}>Přegenerování vytvoří doklad znovu s aktuálními údaji a <strong>přepíše původní</strong> (číslo dokladu zůstává).</div>
      <label className="flex items-center gap-2 mb-2 max-sm:flex-wrap text-sm font-bold" style={{ color: '#1e40af' }}>
        Datum dokladu (vystavení i splatnost):
        <input type="date" value={date} onChange={e => setDate(e.target.value)} className="rounded-btn text-sm outline-none" style={{ padding: '6px 10px', background: '#fff', border: '1px solid #bfdbfe' }} />
      </label>
      <div className="flex items-center gap-2 flex-wrap">
        {DOCS.map(d => <Button key={d.type} small onClick={() => regenerate(d)} disabled={busy !== null}>{busy === d.type ? 'Generuji…' : d.button}</Button>)}
      </div>
      {msg && <p role="status" className="mt-2 text-sm font-semibold" style={{ color: msg.ok ? '#15803d' : '#dc2626' }}>{msg.text}</p>}
      <div className="mt-3">
        {invoices.length === 0 ? <div className="text-xs" style={{ color: '#475569' }}>K této objednávce zatím žádný doklad není.</div> : invoices.map(inv => {
          const cancelled = inv.status === 'cancelled'
          return (
            <div key={inv.id} className="flex items-center gap-2 py-1 text-sm max-sm:flex-wrap" style={{ borderTop: '1px solid #dbeafe', opacity: cancelled ? 0.5 : 1 }}>
              <span className="font-bold" style={{ color: '#1e3a8a', minWidth: 140 }}>{inv.type === 'credit_note' ? 'Dobropis (vrácení peněz)' : DOCS.find(d => d.type === inv.type)?.name || inv.type}</span>
              <span className="font-mono" style={{ color: '#1e40af' }}>{inv.number}</span>
              {cancelled && <span className="text-xs" style={{ color: '#dc2626' }}>(zrušeno)</span>}
              <span className="ml-auto" style={{ color: '#475569' }}>{czk(inv.total)}</span>
              {inv.type === 'credit_note' && !cancelled && email && <button type="button" disabled={busy !== null} onClick={() => send(inv)} className="text-sm font-bold cursor-pointer bg-transparent border-none max-lg:min-h-[36px] max-lg:px-2" style={{ color: '#1e40af' }}>
                {busy === inv.id ? 'Posílám…' : inv.status === 'sent' ? 'Poslat znovu' : 'Poslat zákazníkovi'}</button>}
              <button type="button" onClick={() => open(inv)} className="text-sm font-bold cursor-pointer bg-transparent border-none max-lg:min-h-[36px] max-lg:px-2" style={{ color: '#1a8a18' }}>Otevřít</button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
