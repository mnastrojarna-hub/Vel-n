import { useState, useEffect, useCallback } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { ask } from '../../lib/ask'
import { czk, dateTimeText } from '../../lib/format'
import { ROWS_WHITE } from '../accounting/FinanceBStack'
import { Notice } from './ui'
import { ORDER_STATUS, isOpenOrder, kusu, loadOrderItems, orderNo, piecesOf, receiveOrder, setOpenOrders, supplierEmail } from './orders'

export default function OrderDetailModal({ order, onClose, onDone, onSendEmail }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try { setItems(await loadOrderItems([order.id])) } catch (e) { setError(e) } finally { setLoading(false) }
  }, [order.id])
  useEffect(() => { load() }, [load])

  async function receive() {
    const pieces = piecesOf(items)
    const q = pieces ? `Potvrdit přijetí? Na sklad se přičte ${kusu(pieces)}.` : 'Potvrdit přijetí? Objednávka nemá skladové položky — na sklad se nic nepřičte.'
    if (!(await ask(q, { title: 'Příjem na sklad', confirmLabel: 'Přijmout na sklad' }))) return
    setBusy(true); setMsg(null)
    const r = await receiveOrder(order)
    setBusy(false)
    if (r.already) onDone({ err: true, t: `Objednávku ${orderNo(order)} mezitím přijal nebo zrušil někdo jiný — na sklad se nic nepřičetlo.` })
    else if (r.error) setMsg({ err: true, t: r.error })
    else onDone({ err: r.failed.length > 0, t: [`Objednávka ${orderNo(order)} přijata, na sklad přičteno ${kusu(r.pieces)}.`, ...r.failed.map(f => `Nepřičteno ${f} — doplňte ručně ve Skladu.`)].join('\n') })
  }

  async function cancel() {
    if (!(await ask(`Zrušit objednávku ${orderNo(order)}?`, { danger: true, confirmLabel: 'Zrušit objednávku' }))) return
    setBusy(true); setMsg(null)
    const r = await setOpenOrders([order.id], { status: 'cancelled' }, 'purchase_order_cancelled')
    setBusy(false)
    if (r.error) setMsg({ err: true, t: 'Zrušení se nepodařilo: ' + r.error })
    else onDone(r.count ? { t: `Objednávka ${orderNo(order)} zrušena.` } : { err: true, t: 'Objednávka už je přijatá nebo zrušená.' })
  }

  const total = items.reduce((s, it) => s + (it.quantity || 0) * (it.unit_price || 0), 0)
  const facts = [['Dodavatel', order.suppliers?.name], ['E-mail', supplierEmail(order.suppliers)], ['Stav', ORDER_STATUS[order.status]?.label || order.status],
    ['Vytvořeno', dateTimeText(order.created_at)], order.sent_at && ['Odesláno', dateTimeText(order.sent_at)]].filter(Boolean)

  return (
    <Modal open title={`Objednávka ${orderNo(order)}`} onClose={onClose} wide>
      <div className="mb-3 text-sm grid grid-cols-1 sm:grid-cols-2 gap-2" style={{ color: '#1a2e22' }}>
        {facts.map(([k, v]) => <div key={k}>{k}: <strong>{v || '—'}</strong></div>)}
        {order.notes && <div className="sm:col-span-2">Poznámka: <strong>{order.notes}</strong></div>}
      </div>
      <Notice msg={msg} />
      <LoadError error={error} onRetry={load} what="položky objednávky" />
      {loading ? <Loading compact /> : error ? null : items.length === 0 ? <Empty compact>Objednávka nemá žádné položky.</Empty> : (
        <Table stack className={ROWS_WHITE}>
          <thead><TRow header><TH>Položka</TH><TH>SKU</TH><TH>Množství</TH><TH>Cena/ks</TH><TH>Celkem</TH></TRow></thead>
          <tbody>
            {items.map(it => (
              <TRow key={it.id}>
                <TD bold>{it.inventory?.name || '—'}</TD>
                <TD mono>{it.inventory?.sku || '—'}</TD>
                <TD>{it.quantity} ks</TD>
                <TD>{czk(it.unit_price)}</TD>
                <TD bold>{czk((it.quantity || 0) * (it.unit_price || 0))}</TD>
              </TRow>
            ))}
            {/* telefon (karta): jen „Celkem: částka“ — prázdné buňky skryté */}
            <TRow><TD className="mg-hide-phone" /><TD className="mg-hide-phone" /><TD className="mg-hide-phone" /><TD bold className="mg-hide-phone">Celkem:</TD><TD bold label="Celkem">{czk(total)}</TD></TRow>
          </tbody>
        </Table>
      )}
      <div className="flex justify-end gap-3 mt-5 flex-wrap">
        <Button onClick={onClose}>Zavřít</Button>
        {isOpenOrder(order) && <Button disabled={busy} onClick={cancel} style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5' }}>Zrušit objednávku</Button>}
        {order.status === 'draft' && <Button disabled={busy} onClick={() => onSendEmail(order)} style={{ background: '#dbeafe', color: '#2563eb', border: '1px solid #bfdbfe' }}>Odeslat e-mail</Button>}
        {isOpenOrder(order) && <Button green disabled={busy || loading || !!error} onClick={receive}>{busy ? 'Ukládám…' : 'Přijmout na sklad'}</Button>}
      </div>
    </Modal>
  )
}
