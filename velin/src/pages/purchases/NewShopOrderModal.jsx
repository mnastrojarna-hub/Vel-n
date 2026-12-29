import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { czk } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Notice } from '../logistika/ui'
import { TextField, inputStyle } from './ShopOrderParts'

const EMPTY = { customer_name: '', customer_email: '', customer_phone: '', customer_company: '', customer_ico: '', customer_dic: '', shipping_address: '', billing_address: '', payment_method: '', notes: '' }
const NEW_ITEM = { product_name: '', product_sku: '', quantity: 1, unit_price: '' }
const lineTotal = (it) => (Number(it.quantity) || 0) * (Number(it.unit_price) || 0)

// Objednávka e-shopu zadaná obsluhou (telefon, osobně) — vznikne nová a nezaplacená.
export default function NewShopOrderModal({ onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY)
  const [items, setItems] = useState([{ ...NEW_ITEM }])
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }))
  const setItem = (idx, patch) => setItems(list => list.map((it, j) => j === idx ? { ...it, ...patch } : it))
  const subtotal = items.reduce((s, it) => s + lineTotal(it), 0)

  async function handleSave() {
    setSaving(true); setErr(null)
    try {
      const payload = { ...form, customer_company: form.customer_company || null, customer_ico: form.customer_ico || null, customer_dic: form.customer_dic || null, subtotal, total: subtotal, status: 'new', payment_status: 'pending' }
      const result = await debugAction('shopOrder.create', 'NewShopOrderModal', () => supabase.from('shop_orders').insert(payload).select().single(), payload)
      if (result?.error) throw result.error
      const lines = items.filter(it => it.product_name).map(it => ({ order_id: result.data.id, product_name: it.product_name, product_sku: it.product_sku, quantity: Number(it.quantity), unit_price: Number(it.unit_price), total_price: lineTotal(it) }))
      if (lines.length) {
        const r = await debugAction('shopOrder.createItems', 'NewShopOrderModal', () => supabase.from('shop_order_items').insert(lines), lines)
        if (r?.error) throw new Error(`Objednávka ${result.data.order_number || ''} vznikla, ale bez položek. ${staffErr(r.error)}`)
      }
      onSaved()
    } catch (e) { setErr(staffErr(e, 'Objednávku se nepodařilo založit.')) }
    setSaving(false)
  }

  return (
    <Modal open title="Nová objednávka zákazníka" onClose={onClose} wide>
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField label="Jméno zákazníka" value={form.customer_name} onChange={set('customer_name')} />
          <TextField label="E-mail" value={form.customer_email} onChange={set('customer_email')} />
          <TextField label="Telefon" value={form.customer_phone} onChange={set('customer_phone')} />
          <TextField label="Způsob platby" value={form.payment_method} onChange={set('payment_method')} placeholder="Kartou / Převodem / Dobírka" />
          <TextField label="Firma" value={form.customer_company} onChange={set('customer_company')} />
          <TextField label="IČO" value={form.customer_ico} onChange={set('customer_ico')} />
          <TextField label="DIČ" value={form.customer_dic} onChange={set('customer_dic')} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField area label="Doručovací adresa" value={form.shipping_address} onChange={set('shipping_address')} />
          <TextField area label="Fakturační adresa" value={form.billing_address} onChange={set('billing_address')} />
        </div>
        <div>
          <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Položky</span>
          {items.map((it, idx) => (
            // telefon: název přes celý řádek, SKU / ks / cena / ✕ pod ním
            <div key={idx} className="flex items-center gap-2 mb-2 max-sm:flex-wrap">
              <input value={it.product_name} onChange={e => setItem(idx, { product_name: e.target.value })} placeholder="Název produktu" className="flex-1 rounded-btn text-sm outline-none max-sm:basis-full" style={inputStyle} />
              <input value={it.product_sku} onChange={e => setItem(idx, { product_sku: e.target.value })} placeholder="SKU" className="rounded-btn text-sm outline-none max-sm:flex-1 max-sm:min-w-0" style={{ ...inputStyle, width: 90 }} />
              <input type="number" min={1} value={it.quantity} onChange={e => setItem(idx, { quantity: e.target.value })} aria-label="Počet kusů" placeholder="ks" className="rounded-btn text-sm outline-none" style={{ ...inputStyle, width: 64 }} />
              <input type="number" min={0} value={it.unit_price} onChange={e => setItem(idx, { unit_price: e.target.value })} aria-label="Cena za kus" placeholder="Kč/ks" className="rounded-btn text-sm outline-none" style={{ ...inputStyle, width: 100 }} />
              <button type="button" onClick={() => setItems(list => list.filter((_, j) => j !== idx))} aria-label="Odebrat položku" className="text-sm cursor-pointer bg-transparent border-none max-lg:min-w-[36px] max-lg:min-h-[36px]" style={{ color: '#dc2626' }}>✕</button>
            </div>
          ))}
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setItems(list => [...list, { ...NEW_ITEM }])} className="text-sm font-bold cursor-pointer bg-transparent border-none max-lg:min-h-[36px]" style={{ color: '#1a8a18' }}>+ Přidat položku</button>
            {subtotal > 0 && <span className="text-sm font-bold ml-auto" style={{ color: '#1a2e22' }}>Celkem: {czk(subtotal)}</span>}
          </div>
        </div>
        <TextField area label="Poznámky" value={form.notes} onChange={set('notes')} />
      </div>
      {err && <div className="mt-3"><Notice msg={{ err: true, t: err }} /></div>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={handleSave} disabled={saving || !form.customer_name}>{saving ? 'Ukládám…' : 'Vytvořit'}</Button>
      </div>
    </Modal>
  )
}
