import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { tell } from '../../lib/ask'
import { staffErr } from '../../lib/staffError'

const inputStyle = { padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }
function Label({ children }) { return <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label> }

export default function QuickOrderModal({ onClose, onSaved }) {
  const [suppliers, setSuppliers] = useState([])
  const [inventory, setInventory] = useState([])
  const [form, setForm] = useState({ supplier_id: '', email_override: '', notes: '' })
  const [items, setItems] = useState([{ item_id: '', quantity: 1, unit_price: '' }])
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const [sendEmail, setSendEmail] = useState(true)

  useEffect(() => {
    supabase.from('suppliers').select('id, name, contact_email').order('name').then(({ data, error }) => { setSuppliers(data || []); if (error) setErr(`Dodavatele se nepodařilo načíst. ${staffErr(error)}`) })
    supabase.from('inventory').select('id, name, sku, unit_price').order('name').then(({ data, error }) => { setInventory(data || []); if (error) setErr(`Skladové položky se nepodařilo načíst. ${staffErr(error)}`) })
  }, [])

  const selectedSupplier = suppliers.find(s => s.id === form.supplier_id)

  function addItem() { setItems(i => [...i, { item_id: '', quantity: 1, unit_price: '' }]) }
  function updateItem(idx, key, val) { setItems(i => i.map((it, j) => j === idx ? { ...it, [key]: val } : it)) }
  function removeItem(idx) { setItems(i => i.filter((_, j) => j !== idx)) }

  function selectItem(idx, itemId) {
    const inv = inventory.find(i => i.id === itemId)
    setItems(i => i.map((it, j) => j === idx ? { ...it, item_id: itemId, unit_price: inv?.unit_price || it.unit_price } : it))
  }

  async function handleSave() {
    setSaving(true); setErr(null)
    try {
      const total = items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0)
      const orderPayload = { supplier_id: form.supplier_id, notes: form.notes, status: 'draft', total_amount: total }
      const { data: order, error: oErr } = await supabase.from('purchase_orders').insert(orderPayload).select().single()
      if (oErr) throw oErr
      const orderItems = items.filter(it => it.item_id).map(it => ({ order_id: order.id, inventory_id: it.item_id, quantity: Number(it.quantity), unit_price: Number(it.unit_price) }))
      if (orderItems.length > 0) { const { error: iErr } = await supabase.from('purchase_order_items').insert(orderItems); if (iErr) throw iErr }
      if (sendEmail) {
        const email = form.email_override || selectedSupplier?.contact_email
        if (!email) throw new Error('Dodavatel nemá e-mail a žádný jiný jste nezadali.')
        const emailItems = items.filter(it => it.item_id).map(it => { const inv = inventory.find(i => i.id === it.item_id); return { name: inv?.name || '', sku: inv?.sku || '', quantity: Number(it.quantity), unit_price: Number(it.unit_price) } })
        // objednávka už je uložená — neodeslaný e-mail se jen ohlásí (znovu se pošle tlačítkem „Odeslat e-mail“ u objednávky)
        const { error: mailErr } = await supabase.functions.invoke('send-order-email', { body: { supplier_email: email, supplier_name: selectedSupplier?.name || '', items: emailItems, notes: form.notes, order_id: order.id } })
        if (mailErr) await tell(`Objednávka je uložená, ale e-mail dodavateli se nepodařilo odeslat. ${staffErr(mailErr, 'Pošlete ho znovu ze seznamu objednávek.')}`, { danger: true })
      }
      onSaved()
    } catch (e) { setErr(staffErr(e, 'Uložení se nepodařilo. Zkuste to znovu.')) } finally { setSaving(false) }
  }

  return (
    <Modal open title="Nová objednávka" onClose={onClose} wide>
      <div className="space-y-3">
        <div><Label>Dodavatel</Label>
          <select value={form.supplier_id} onChange={e => setForm(f => ({ ...f, supplier_id: e.target.value }))} className="w-full rounded-btn text-sm outline-none" style={inputStyle}>
            <option value="">— Vyberte —</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name} {s.contact_email ? `(${s.contact_email})` : ''}</option>)}
          </select>
        </div>
        <div><Label>Jiný e-mail dodavatele</Label>
          <input value={form.email_override} onChange={e => setForm(f => ({ ...f, email_override: e.target.value }))} placeholder={selectedSupplier?.contact_email || 'email@dodavatel.cz'} className="w-full rounded-btn text-sm outline-none" style={inputStyle} />
          <p style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>Nechte prázdné — použije se e-mail dodavatele.</p>
        </div>
        <div><Label>Položky</Label>
          {items.map((it, idx) => (
            // telefon: položka na celý řádek, pod ní ks + cena + odebrat
            <div key={idx} className="flex items-center gap-2 mb-2 max-md:flex-wrap max-md:pb-2 max-md:border-b max-md:border-[#e3efe9]">
              <select value={it.item_id} onChange={e => selectItem(idx, e.target.value)} className="flex-1 rounded-btn text-sm outline-none max-md:basis-full max-md:min-w-0" style={inputStyle}>
                <option value="">— Položka —</option>
                {inventory.map(i => <option key={i.id} value={i.id}>{i.name} ({i.sku})</option>)}
              </select>
              <input type="number" value={it.quantity} onChange={e => updateItem(idx, 'quantity', e.target.value)} placeholder="Ks" className="rounded-btn text-sm outline-none max-md:flex-1 max-md:min-w-0" style={{ ...inputStyle, width: 70 }} />
              <input type="number" value={it.unit_price} onChange={e => updateItem(idx, 'unit_price', e.target.value)} placeholder="Cena/ks" className="rounded-btn text-sm outline-none max-md:flex-1 max-md:min-w-0" style={{ ...inputStyle, width: 100 }} />
              <button onClick={() => removeItem(idx)} className="text-sm cursor-pointer bg-transparent border-none max-lg:min-w-[36px] max-lg:min-h-[36px]" style={{ color: '#dc2626' }}>{'\u2715'}</button>
            </div>
          ))}
          <button onClick={addItem} className="text-sm font-bold cursor-pointer bg-transparent border-none max-lg:min-h-[36px]" style={{ color: '#1a8a18' }}>+ Přidat položku</button>
        </div>
        <div><Label>Poznámky</Label>
          <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className="w-full rounded-btn text-sm outline-none" style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }} />
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} className="accent-[#1a8a18]" style={{ width: 16, height: 16 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22' }}>Hned odeslat objednávku e-mailem</span>
        </label>
      </div>
      {err && <p className="mt-3 text-sm" style={{ color: '#dc2626' }}>{err}</p>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={handleSave} disabled={saving || !form.supplier_id || !items.some(i => i.item_id)}>{saving ? 'Odesílám…' : sendEmail ? 'Vytvořit a odeslat' : 'Vytvořit'}</Button>
      </div>
    </Modal>
  )
}
