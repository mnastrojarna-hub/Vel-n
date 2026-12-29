import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { ROWS_WHITE } from './FinanceBStack'
import { Loading, LoadError } from '../../components/ui/States'
import { must } from '../finance/financeUi'
import { tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'

const STATUS_LABELS = { draft: 'Koncept', pending_approval: 'Ke schválení', approved: 'Schváleno', ordered: 'Odesláno', received: 'Přijato', cancelled: 'Zrušeno' }

export default function OrderDetailModal({ order, onClose, onUpdated, onSendEmail }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('purchase_order_items').select('*, inventory(name, sku)').eq('order_id', order.id)
      .then(({ data, error }) => { setLoadErr(error); setItems(data || []); setLoading(false) })
  }, [order.id])

  // Naskladnění jde položku po položce; chybu ukáže a okno nechá otevřené
  async function run(fn) {
    setBusy(true)
    try { await fn(); onUpdated() } catch (e) { await tell(`Nepodařilo se to uložit celé. ${staffErr(e, 'Zkontrolujte objednávku a stav skladu.')}`, { danger: true }) }
    setBusy(false)
  }
  const markReceived = () => run(async () => {
    await must(supabase.from('purchase_orders').update({ status: 'received' }).eq('id', order.id))
    for (const item of items) {
      if (item.inventory_id && item.quantity) {
        const inv = await must(supabase.from('inventory').select('stock').eq('id', item.inventory_id).maybeSingle())
        if (inv) await must(supabase.from('inventory').update({ stock: (inv.stock || 0) + item.quantity }).eq('id', item.inventory_id))
      }
    }
  })

  const markCancelled = () => run(() => must(supabase.from('purchase_orders').update({ status: 'cancelled' }).eq('id', order.id)))

  const fmt = n => n ? `${Number(n).toLocaleString('cs-CZ')} Kč` : '\u2014'
  const total = items.reduce((s, it) => s + (it.quantity || 0) * (it.unit_price || 0), 0)

  return (
    <Modal open title={`Objednávka ${order.order_number || `#${order.id?.slice(0, 8)}`}`} onClose={onClose} wide>
      <div className="mb-3 text-sm grid grid-cols-1 sm:grid-cols-2 gap-2" style={{ color: '#1a2e22' }}>
        <div>Dodavatel: <strong>{order.suppliers?.name || '\u2014'}</strong></div>
        <div>E-mail: <strong>{order.suppliers?.contact_email || '\u2014'}</strong></div>
        <div>Stav: <strong>{STATUS_LABELS[order.status] || order.status}</strong></div>
        <div>Vytvořeno: <strong>{order.created_at ? new Date(order.created_at).toLocaleString('cs-CZ') : '\u2014'}</strong></div>
        {order.sent_at && <div>Odesláno: <strong>{new Date(order.sent_at).toLocaleString('cs-CZ')}</strong></div>}
        {order.notes && <div className="sm:col-span-2">Poznámky: <strong>{order.notes}</strong></div>}
      </div>
      {loading ? <Loading /> : loadErr ? <LoadError error={loadErr} what="položky objednávky" /> : (
        <Table stack className={ROWS_WHITE}>
          <thead><TRow header><TH>Položka</TH><TH>SKU</TH><TH>Množství</TH><TH>Cena/ks</TH><TH>Celkem</TH></TRow></thead>
          <tbody>
            {items.map(it => (
              <TRow key={it.id}>
                <TD bold>{it.inventory?.name || '\u2014'}</TD>
                <TD mono>{it.inventory?.sku || '\u2014'}</TD>
                <TD>{it.quantity}</TD>
                <TD>{fmt(it.unit_price)}</TD>
                <TD bold>{fmt((it.quantity || 0) * (it.unit_price || 0))}</TD>
              </TRow>
            ))}
            {/* telefon (karta): jen „Celkem: částka“ — prázdné buňky skryté */}
            <TRow><TD className="mg-hide-phone" /><TD className="mg-hide-phone" /><TD className="mg-hide-phone" /><TD bold className="mg-hide-phone">Celkem:</TD><TD bold label="Celkem">{fmt(total)}</TD></TRow>
          </tbody>
        </Table>
      )}
      <div className="flex justify-end gap-3 mt-5 max-lg:flex-wrap">
        {order.status === 'draft' && (
          <button onClick={() => { onClose(); onSendEmail(order) }} className="rounded-btn text-sm font-bold cursor-pointer" style={{ padding: '8px 16px', background: '#dbeafe', color: '#2563eb', border: 'none' }}>Odeslat e-mail</button>
        )}
        {order.status !== 'cancelled' && order.status !== 'received' && (
          <button onClick={markCancelled} disabled={busy} className="rounded-btn text-sm font-bold cursor-pointer" style={{ padding: '8px 16px', background: '#fee2e2', color: '#dc2626', border: 'none' }}>Zrušit</button>
        )}
        {order.status !== 'received' && order.status !== 'cancelled' && <Button green onClick={markReceived} disabled={busy || loading || !!loadErr}>Potvrdit přijetí</Button>}
        <Button onClick={onClose}>Zavřít</Button>
      </div>
    </Modal>
  )
}
