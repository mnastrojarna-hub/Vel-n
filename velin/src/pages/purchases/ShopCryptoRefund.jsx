import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import Button from '../../components/ui/Button'
import { loadRefunds } from '../accounting/crypto/cryptoApi'
import CryptoRefundCard from '../booking/CryptoRefundCard'
import { refreshOpenRefunds } from '../booking/refundBadgeStore'
import { staffErr } from '../../lib/staffError'

// Detail objednávky e-shopu / poukazu placené kryptoměnou (K4 §4.6): „Založit krypto vratku“ (částka v Kč →
// process-refund → crypto_refund_open s order_id; dobropis se k objednávkám nevystavuje) + karty vratek.
// Bez nasazeného SQL (crypto_refunds chybí) nic nevykreslí.
export default function ShopCryptoRefund({ order }) {
  const [rows, setRows] = useState(null)
  const [amount, setAmount] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const isCrypto = order.payment_method === 'crypto'
  const load = useCallback(async () => {
    if (!isCrypto) return
    const r = await loadRefunds({ open: false, orderId: order.id })
    setRows(r.ok ? r.rows.filter(f => f.status !== 'cancelled') : null)
  }, [order.id, isCrypto])
  useEffect(() => { load() }, [load])

  if (rows === null || !isCrypto) return null

  async function create() {
    if (busy) return
    const n = Number(String(amount).replace(',', '.'))
    if (!(n > 0) || n > Number(order.total || 0) + 0.005) { setMsg({ bad: true, text: `Zadejte částku 1–${order.total} Kč.` }); return }
    setBusy(true); setMsg(null)
    let data = null
    try {
      const res = await debugAction('shopOrder.cryptoRefund', 'ShopOrderDetail',
        () => supabase.functions.invoke('process-refund', { body: { order_id: order.id, amount: n, reason: 'crypto_order_refund' } }), { order_id: order.id, amount: n })
      data = res?.data || null
      if (res?.error) { try { data = await res.error.context.json() } catch { data = null } }
    } catch { data = null }
    setBusy(false)
    if (data?.success) {
      // kryptem jde vrátit jen to, co kryptem přišlo — zbytek (uncovered_czk) musí obsluha poslat převodem
      const rest = data.capped === true ? Number(data.uncovered_czk) || 0 : 0
      setOpen(false); setAmount('')
      setMsg(rest > 0 ? { bad: true, text: `Krypto vratka založena jen na ${Number(data.crypto_amount_czk || 0).toLocaleString('cs-CZ')} Kč (víc kryptoměnou nepřišlo). Zbývajících ${rest.toLocaleString('cs-CZ')} Kč pošlete zákazníkovi převodem na účet.` }
        : { text: 'Krypto vratka založena — zákazník dostal e-mail s odkazem pro zadání adresy.' })
      load(); refreshOpenRefunds()
    }
    else setMsg({ bad: true, text: data?.code === 'no_stripe_payment' ? 'Krypto vratku k objednávce půjde založit po nasazení serverové části.' : staffErr(data, 'Vratku se nepodařilo založit.') })
  }

  return (
    <div className="mt-4">
      {rows.map(f => <CryptoRefundCard key={f.id} refund={f} onChanged={() => { load(); refreshOpenRefunds() }} />)}
      {order.payment_status === 'paid' && !open && <Button onClick={() => { setOpen(true); setAmount(String(order.total || '')) }}>Založit krypto vratku</Button>}
      {open && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-card" style={{ background: '#fff7f7', border: '1px solid #fca5a5', fontSize: 13 }}>
          Vrátit <input type="number" min={1} value={amount} onChange={e => setAmount(e.target.value)} className="rounded-btn outline-none" style={{ padding: '6px 10px', width: 120, background: '#f1faf7', border: '1px solid #d4e8e0' }} /> Kč
          <span style={{ color: '#4a6357' }}>(přepočet kurzem původní platby, ve stejné minci)</span>
          <Button green small onClick={create} disabled={busy}>{busy ? 'Zakládám…' : 'Založit'}</Button>
          <Button small onClick={() => setOpen(false)} disabled={busy}>Zpět</Button>
        </div>
      )}
      {msg && <div className="mt-2" style={{ fontSize: 13, fontWeight: 700, color: msg.bad ? '#dc2626' : '#1a8a18' }}>{msg.text}</div>}
    </div>
  )
}
