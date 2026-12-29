import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import Button from '../../components/ui/Button'
import { ask } from '../../lib/ask'
import { sendCreditNote } from './creditNoteMail'
import { staffErr } from '../../lib/staffError'
import { czk } from '../../lib/format'

// Vrácení peněz za objednávku placenou kartou → edge process-refund (order-refund.ts): peníze jdou na kartu zákazníka, server
// vystaví dobropis a po vrácení všeho přepne platbu na „Peníze vráceny“. `returned` = kolik už se vrátilo (dobropisy).
// Platba převodem / kryptem sem nepatří: převod vrací obsluha z banky, krypto má vlastní blok (ShopCryptoRefund).
const NO_CARD = ['crypto', 'bank_transfer', 'free']

export default function ShopCardRefund({ order, returned, activeVouchers, onDone }) {
  const left = Math.max(0, Math.round((Number(order.total || 0) - returned) * 100) / 100)
  const email = (order.customer_email || '').trim()
  const [amount, setAmount] = useState('')
  const [notify, setNotify] = useState(true)   // e-mail s dobropisem zákazníkovi
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const status = msg && <div role="status" className="mt-2 text-sm font-bold" style={{ color: msg.bad ? '#dc2626' : '#1a8a18' }}>{msg.text}</div>
  if (order.payment_status !== 'paid') return status || null   // po vrácení všeho zůstane jen potvrzení
  if (order.payment_method === 'bank_transfer') return <p className="mt-4 text-sm" style={{ color: '#4a6357' }}>Zaplaceno převodem — peníze se vracejí také převodem, z banky na účet zákazníka.</p>
  if (NO_CARD.includes(order.payment_method) || order.subscription_id || !(order.stripe_payment_intent_id || order.stripe_session_id)) return null

  async function refund() {
    const n = Number(String(amount).replace(',', '.'))
    if (!(n > 0) || n > left + 0.005) { setMsg({ bad: true, text: `Zadejte částku od 1 do ${czk(left)}.` }); return }
    const all = n >= left - 0.005
    const warn = activeVouchers ? '\nPoukaz z této objednávky zůstane platný — zrušte ho v sekci Slevy a poukazy.' : ''
    if (!(await ask(`Vrátit zákazníkovi na kartu ${czk(n)}?\nPeníze odejdou hned a vrácení už nejde vzít zpět. K vrácení se vystaví dobropis${email && notify ? ` a pošle se na ${email}` : ''}.${warn}`,
      { title: 'Vrátit peníze na kartu', danger: true, confirmLabel: `Ano, vrátit ${czk(n)}` }))) return
    setBusy(true); setMsg(null)
    let data = null, error = null
    try {
      const res = await debugAction('shopOrder.cardRefund', 'ShopOrderDetail', () => supabase.functions.invoke('process-refund',
        { body: { order_id: order.id, reason: 'shop_order_refund', ...(all ? {} : { amount: n }) } }), { order_id: order.id, amount: n })
      data = res?.data || null; error = res?.error || null
      if (error?.context?.json) data = await error.context.json().catch(() => null)
    } catch (e) { error = e }
    let mail = ''
    if (data?.success && data.credit_note_id) {
      if (!email || !notify) mail = ' Zákazníkovi e-mail neodešel.'
      else try { await sendCreditNote(data.credit_note_id, email); mail = ` E-mail s dobropisem odešel na ${email}.` }
      catch { mail = ' E-mail zákazníkovi se nepodařilo odeslat — pošlete ho v Dokladech tlačítkem „Poslat zákazníkovi“.' }
    }
    setBusy(false)
    if (!data?.success) { setMsg({ bad: true, text: staffErr(data || error, 'Peníze se nepodařilo vrátit.') }); return }
    setOpen(false)
    const doc = data.credit_note_number ? ` Dobropis ${data.credit_note_number}.` : ' Dobropis se nevystavil — přišel vám o tom e-mail.'
    if (data.code === 'earlier_refund_found') setMsg({ text: `Část peněz už někdo vrátil dřív přímo ve Stripe — doplnil se k ní dobropis (zákazníkovi ho pošlete v Dokladech) a žádné další peníze neodešly. Zbývá ${czk(data.remaining)}; pokud se mají vrátit také, dejte vrácení znovu.` })
    else if (data.code === 'already_refunded') setMsg({ text: 'Všechny peníze už byly vrácené dřív — jen se to tu zapsalo.' })
    else setMsg({ bad: !data.credit_note_number, text: `Na kartu se vrátilo ${czk(data.refund_amount)}, zákazník je uvidí do 5–10 pracovních dnů.${doc}${mail}` })
    onDone(data.remaining === 0 ? { payment_status: 'refunded' } : null)
  }

  return (
    <div className="mt-4">
      {!open && left > 0 && <Button onClick={() => { setOpen(true); setMsg(null); setAmount(String(left)) }}>Vrátit peníze na kartu</Button>}
      {open && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-card text-sm" style={{ background: '#fff7f7', border: '1px solid #fca5a5' }}>
          <label className="flex items-center gap-2">Vrátit na kartu
            <input type="number" min={1} max={left} value={amount} onChange={e => setAmount(e.target.value)} className="rounded-btn outline-none" style={{ padding: '6px 10px', width: 120, background: '#f1faf7', border: '1px solid #d4e8e0' }} /> Kč</label>
          <span style={{ color: '#4a6357' }}>{returned > 0 ? `vráceno už ${czk(returned)}, zbývá ${czk(left)}` : `zaplaceno ${czk(order.total)}`}</span>
          <label className="flex items-center gap-2 w-full" style={{ color: email ? '#1a2e22' : '#92400e' }}>
            <input type="checkbox" checked={!!email && notify} disabled={!email || busy} onChange={e => setNotify(e.target.checked)} className="accent-[#1a8a18]" style={{ width: 18, height: 18 }} />
            {email ? `Poslat zákazníkovi e-mail s dobropisem (${email})` : 'E-mail nejde poslat — u objednávky chybí adresa. Doplňte ji nahoře přes „Upravit“.'}</label>
          <Button green small onClick={refund} disabled={busy}>{busy ? 'Vracím…' : 'Vrátit'}</Button>
          <Button small onClick={() => setOpen(false)} disabled={busy}>Zpět</Button>
        </div>
      )}
      {status}
    </div>
  )
}
