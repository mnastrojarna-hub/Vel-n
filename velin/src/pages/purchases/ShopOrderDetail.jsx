import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { ask, tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'
import { czk, dateTimeText } from '../../lib/format'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { Loading, LoadError } from '../../components/ui/States'
import { Notice } from '../logistika/ui'
import { Heading, PaymentPill, STATUS_LABELS, StatusPill } from './ShopOrderParts'
import { cancelOrders, changeOrderPayment, changeOrderStatus, restockText } from './shopOrderStatus'
import ShopOrderBilling from './ShopOrderBilling'
import ShopOrderDocs from './ShopOrderDocs'
import ShopOrderTotalsMobile from './ShopOrderTotalsMobile'
import ShopCryptoRefund from './ShopCryptoRefund'
import ShopCardRefund from './ShopCardRefund'

const NEXT_STATUS = { new: 'confirmed', confirmed: 'processing', processing: 'shipped', shipped: 'delivered' }
const STAMPS = [['created_at', 'Vytvořeno'], ['confirmed_at', 'Potvrzeno'], ['shipped_at', 'Odesláno'], ['delivered_at', 'Doručeno']]
const loadInvoices = (id) => supabase.from('invoices').select('id, number, type, pdf_path, status, total, created_at').eq('order_id', id).order('created_at', { ascending: false })

export default function ShopOrderDetail({ order, onClose, onUpdated }) {
  const [ord, setOrd] = useState(order)   // místní kopie — ukáže uložené údaje bez zavření okna
  const [data, setData] = useState(null)  // { items, vouchers, invoices }
  const [error, setError] = useState(null)
  const [updating, setUpdating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    setError(null)
    const [it, vo, inv] = await Promise.all([
      supabase.from('shop_order_items').select('*').eq('order_id', order.id).order('created_at'),
      supabase.from('vouchers').select('code, amount, status').eq('order_id', order.id),
      loadInvoices(order.id),
    ])
    const err = it.error || vo.error || inv.error
    if (err) setError(err); else setData({ items: it.data || [], vouchers: vo.data || [], invoices: inv.data || [] })
  }, [order.id])
  useEffect(() => { setOrd(order); load() }, [order, load])

  async function reloadInvoices() {
    const { data: rows, error: err } = await loadInvoices(order.id)
    if (!err) setData(d => ({ ...d, invoices: rows || [] }))
  }

  async function run(fn) {
    setUpdating(true); setMsg(null)
    try { await fn(); onUpdated() } catch (e) { setMsg({ err: true, t: staffErr(e, 'Změnu se nepodařilo uložit.') }) }
    setUpdating(false)
  }
  const setStatus = (status) => run(() => changeOrderStatus(ord, status))
  const cancel = async () => {
    const notes = [paid && 'Objednávka je zaplacená — peníze se zrušením samy nevrátí. Vraťte je zvlášť.',
      vouchers.some(v => v.status === 'active') && 'Poukaz z objednávky zůstane platný — zrušte ho v sekci Slevy a poukazy.'].filter(Boolean)
    if (!(await ask([`Zrušit objednávku ${order.order_number}?`, ...notes].join('\n'), { title: 'Zrušit objednávku', danger: true, confirmLabel: 'Ano, zrušit', cancelLabel: 'Zpět' }))) return
    const restockShipped = order.status === 'shipped' && await ask('Objednávka už byla odeslaná. Je zboží zpátky u vás?',
      { title: 'Zboží na sklad', confirmLabel: 'Ano, vrátit na sklad', cancelLabel: 'Ne, nevracet' })
    run(async () => { await tell(`Objednávka ${order.order_number} je zrušená. ${restockText(await cancelOrders([order.id], { restockShipped }))}`) })
  }
  const setPaid = async () => {
    if (await ask(`Potvrdit, že objednávka ${order.order_number} (${czk(order.total)}) je zaplacená?`, { title: 'Zaplaceno', confirmLabel: 'Ano, je zaplaceno' })) run(() => changeOrderPayment(order, 'paid'))
  }

  const items = data?.items || [], vouchers = data?.vouchers || []
  const returned = (data?.invoices || []).filter(i => i.type === 'credit_note' && i.status !== 'cancelled').reduce((s, i) => s + Math.abs(Number(i.total) || 0), 0)
  const next = NEXT_STATUS[order.status]
  const paid = ord.payment_status === 'paid'
  const tag = (text, bg, color) => <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 8px', background: bg, color }}>{text}</span>

  return (
    <Modal open title={`Objednávka ${order.order_number}`} onClose={onClose} wide>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4 text-sm" style={{ color: '#1a2e22' }}>
        <div className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
          <div className="flex items-center gap-2"><Heading>Zákazník</Heading>
            <button type="button" onClick={() => setEditing(e => !e)} className="text-xs font-bold cursor-pointer bg-transparent border-none max-lg:min-h-[36px] max-lg:px-2 mb-1" style={{ color: '#1a8a18' }}>{editing ? 'Zrušit' : 'Upravit'}</button></div>
          <div className="font-bold" style={{ color: '#0f1a14' }}>{ord.customer_name || '—'}</div>
          {ord.customer_company && <div>{ord.customer_company}</div>}
          {(ord.customer_ico || ord.customer_dic) && <div>{[ord.customer_ico && `IČO: ${ord.customer_ico}`, ord.customer_dic && `DIČ: ${ord.customer_dic}`].filter(Boolean).join(' · ')}</div>}
          {ord.billing_address && <div>{ord.billing_address}</div>}
          <div>{ord.customer_email}</div>
          <div>{ord.customer_phone}</div>
        </div>
        <div>
          <Heading>Stav</Heading>
          <div className="flex items-center gap-2 flex-wrap">
            <StatusPill status={order.status} /><PaymentPill status={ord.payment_status} />
            {paid && vouchers.length > 0 && order.status === 'delivered' && tag('Vyřízeno automaticky', '#dbeafe', '#2563eb')}
            {paid && vouchers.length > 0 && order.status === 'confirmed' && tag('Poukaz odeslán — čeká na fyzické odeslání', '#fef3c7', '#b45309')}
          </div>
          <div className="mt-1">{STAMPS.filter(([k]) => order[k]).map(([k, l]) => `${l}: ${dateTimeText(order[k])}`).join(' · ')}</div>
        </div>
      </div>

      {editing && <ShopOrderBilling order={ord} onClose={() => setEditing(false)} onSaved={payload => {
        setOrd(o => ({ ...o, ...payload })); setEditing(false)
        setMsg({ t: 'Údaje jsou uložené. Aby se promítly do dokladu, přegenerujte ho.' })
      }} />}
      <Notice msg={msg} onClose={() => setMsg(null)} />

      {error ? <LoadError error={error} what="podrobnosti objednávky" onRetry={load} /> : !data ? <Loading compact /> : (<>
        <ShopOrderDocs order={ord} invoices={data.invoices} onChanged={reloadInvoices} />
        {ord.shipping_address && <div className="mb-3 text-sm" style={{ color: '#0f1a14' }}><Heading>Doručovací adresa</Heading>{ord.shipping_address}</div>}
        {order.tracking_number && <div className="mb-3 text-sm font-mono font-bold" style={{ color: '#0f1a14' }}><Heading>Sledovací číslo</Heading>{order.tracking_number}</div>}
        {vouchers.length > 0 && (
          <div className="mb-3 p-3 rounded-[14px]" style={{ background: '#dcfce7', border: '1px solid #86efac', color: '#166534' }}>
            <Heading color="#166534">Kódy poukazů</Heading>
            <div className="flex flex-wrap gap-2">{vouchers.map(v => <span key={v.code} className="inline-block rounded-btn font-mono text-sm font-bold" style={{ padding: '4px 10px', background: '#fff', border: '1px solid #86efac' }}>{v.code} ({czk(v.amount)})</span>)}</div>
            <div className="text-xs mt-1">Kódy vznikly samy a zákazník je dostal automaticky.</div>
          </div>
        )}
        {/* telefon: řádky součtů v tabulce se skryjí, nahradí je ShopOrderTotalsMobile */}
        <Table stack>
          <thead><TRow header><TH>Produkt</TH><TH>SKU</TH><TH>Množství</TH><TH>Cena/ks</TH><TH>Celkem</TH></TRow></thead>
          <tbody>
            {items.map(it => <TRow key={it.id}><TD bold>{it.product_name}{it.size ? ` (${it.size})` : ''}</TD><TD mono>{it.product_sku || '—'}</TD><TD>{it.quantity}</TD><TD>{czk(it.unit_price)}</TD><TD bold>{czk(it.total_price)}</TD></TRow>)}
            {items.length === 0 && <TRow><TD colSpan={5} label="">Žádné položky</TD></TRow>}
          </tbody>
          <tbody className="mg-hide-phone">
            <Total label="Mezisoučet:" value={czk(order.subtotal)} bold />
            {Number(order.shipping_cost) > 0 && <Total label="Doprava:" value={czk(order.shipping_cost)} />}
            {Number(order.discount) > 0 && <Total label="Sleva:" value={`−${czk(order.discount)}`} color="#dc2626" />}
            <Total label="Celkem:" value={czk(order.total)} bold size={14} />
          </tbody>
        </Table>
        <ShopOrderTotalsMobile order={order} fmt={czk} />
      </>)}

      {order.notes && <div className="mt-3 p-3 rounded-[14px] text-sm" style={{ background: '#f1faf7', color: '#1a2e22', overflowWrap: 'anywhere' }}><strong>Poznámky:</strong> {order.notes}</div>}
      <ShopCryptoRefund order={order} />
      {data && <ShopCardRefund order={ord} returned={returned} activeVouchers={vouchers.some(v => v.status === 'active')}
        onDone={patch => { if (patch) setOrd(o => ({ ...o, ...patch })); reloadInvoices() }} />}
      <div className="flex justify-end gap-2 mt-5 flex-wrap">
        {order.payment_status === 'pending' && <Button onClick={setPaid} disabled={updating}>Zaplaceno</Button>}
        {!['cancelled', 'delivered', 'refunded'].includes(order.status) && <Button onClick={cancel} disabled={updating || !data} style={{ color: '#dc2626' }}>Zrušit objednávku</Button>}
        {order.status === 'confirmed' && vouchers.length > 0
          ? <Button green onClick={() => setStatus('shipped')} disabled={updating || !data}>Odeslat fyzické zboží</Button>
          : next && <Button green onClick={() => setStatus(next)} disabled={updating || !data}>{STATUS_LABELS[next]}</Button>}
        <Button onClick={onClose}>Zavřít</Button>
      </div>
    </Modal>
  )
}

function Total({ label, value, bold = false, color, size }) {
  const style = { ...(size ? { fontSize: size } : {}), whiteSpace: 'nowrap' }
  return <TRow><TD /><TD /><TD /><TD bold={bold} style={style}>{label}</TD><TD bold={bold} style={{ ...style, color }}>{value}</TD></TRow>
}
