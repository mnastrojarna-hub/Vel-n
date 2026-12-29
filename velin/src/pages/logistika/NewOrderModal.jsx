import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { fetchAllRows } from '../../lib/branchFleet'
import { czk } from '../../lib/format'
import { staffErr } from '../../lib/staffError'
import { Label, inputStyle } from './ui'
import { createOrder, orderNo, sendOrderEmail, supplierEmail } from './orders'

const EMPTY = { item_id: '', quantity: 1, unit_price: '' }
const cls = 'w-full rounded-btn text-sm outline-none'

// Nová objednávka dodavateli: uložit jako koncept, nebo rovnou odeslat e-mailem
export default function NewOrderModal({ onClose, onSaved }) {
  const [suppliers, setSuppliers] = useState([])
  const [inventory, setInventory] = useState([])
  const [loadErr, setLoadErr] = useState(null)
  const [form, setForm] = useState({ supplier_id: '', email_override: '', notes: '' })
  const [items, setItems] = useState([EMPTY])
  const [sendEmail, setSendEmail] = useState(true)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  const load = useCallback(async () => {
    setLoadErr(null)
    try {
      const [s, i] = await Promise.all([
        fetchAllRows(() => supabase.from('suppliers').select('id, name, contact_email, email').order('name').order('id')),
        fetchAllRows(() => supabase.from('inventory').select('id, name, sku, unit_price').order('name').order('id')),
      ])
      setSuppliers(s); setInventory(i)
    } catch (e) { setLoadErr(e) }
  }, [])
  useEffect(() => { load() }, [load])

  const supplier = suppliers.find(s => s.id === form.supplier_id)
  const email = form.email_override.trim() || supplierEmail(supplier)
  const filled = items.filter(it => it.item_id)
  const total = filled.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const updateItem = (idx, patch) => setItems(l => l.map((it, j) => j === idx ? { ...it, ...patch } : it))
  // Výběr položky předvyplní cenu ze skladu
  const selectItem = (idx, id) => updateItem(idx, { item_id: id, unit_price: inventory.find(i => i.id === id)?.unit_price || items[idx].unit_price })

  async function save() {
    setErr(null)
    if (filled.some(it => !(Number(it.quantity) > 0))) { setErr('U každé položky vyplňte počet větší než 0.'); return }
    // E-mail se kontroluje PŘED založením — jinak by po chybě vznikla při dalším pokusu druhá objednávka
    if (sendEmail && !email) { setErr('Dodavatel nemá e-mail — doplňte ho do pole níže, nebo zrušte zaškrtnutí „Ihned odeslat e-mailem“.'); return }
    setSaving(true)
    let order
    try {
      order = await createOrder({ supplier_id: form.supplier_id, notes: form.notes, items: filled.map(it => ({ inventory_id: it.item_id, quantity: it.quantity, unit_price: it.unit_price })) })
    } catch (e) { setErr('Objednávku se nepodařilo založit: ' + staffErr(e)); setSaving(false); return }
    if (!sendEmail) { onSaved({ t: `Objednávka ${orderNo(order)} založena jako koncept.` }); return }
    try {
      await sendOrderEmail({ ...order, suppliers: supplier }, email)
      onSaved({ t: `Objednávka ${orderNo(order)} založena a odeslána na ${email}.` })
    } catch (e) { onSaved({ err: true, t: `Objednávka ${orderNo(order)} je založená jako koncept, ale e-mail se nepodařilo odeslat: ${staffErr(e)}\nZkuste to znovu tlačítkem „Odeslat e-mail“ u objednávky.` }) }
  }

  return (
    <Modal open title="Nová objednávka dodavateli" onClose={onClose} wide>
      <LoadError error={loadErr} onRetry={load} what="dodavatele a sklad" />
      <div className="space-y-3">
        <label className="block"><Label>Dodavatel</Label>
          <select value={form.supplier_id} onChange={e => set('supplier_id', e.target.value)} className={cls} style={inputStyle}>
            <option value="">— vyberte —</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}{supplierEmail(s) ? ` (${supplierEmail(s)})` : ' — bez e-mailu'}</option>)}
          </select>
        </label>
        <div><Label>Položky</Label>
          {items.map((it, idx) => (
            // telefon: položka na celý řádek, pod ní počet, cena a odebrání
            <div key={idx} className="flex items-center gap-2 mb-2 max-md:flex-wrap max-md:pb-2 max-md:border-b max-md:border-[#e3efe9]">
              <select value={it.item_id} onChange={e => selectItem(idx, e.target.value)} aria-label="Položka" className="flex-1 rounded-btn text-sm outline-none max-md:basis-full min-w-0" style={inputStyle}>
                <option value="">— položka ze skladu —</option>
                {inventory.map(i => <option key={i.id} value={i.id}>{i.name} ({i.sku})</option>)}
              </select>
              <input type="number" min={1} value={it.quantity} onChange={e => updateItem(idx, { quantity: e.target.value })} aria-label="Počet" placeholder="ks" className="rounded-btn text-sm outline-none max-md:flex-1 max-md:min-w-0" style={{ ...inputStyle, width: 74 }} />
              <span className="text-xs" style={{ color: '#4a6357' }}>ks à</span>
              <input type="number" min={0} value={it.unit_price} onChange={e => updateItem(idx, { unit_price: e.target.value })} aria-label="Cena za kus" placeholder="Kč" className="rounded-btn text-sm outline-none max-md:flex-1 max-md:min-w-0" style={{ ...inputStyle, width: 100 }} />
              <span className="text-xs" style={{ color: '#4a6357' }}>Kč</span>
              <button type="button" onClick={() => setItems(l => l.filter((_, j) => j !== idx))} aria-label="Odebrat položku" className="text-sm cursor-pointer bg-transparent border-none max-lg:min-w-[36px] max-lg:min-h-[36px]" style={{ color: '#dc2626' }}>✕</button>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button type="button" onClick={() => setItems(l => [...l, EMPTY])} className="text-sm font-bold cursor-pointer bg-transparent border-none max-lg:min-h-[36px]" style={{ color: '#1a8a18' }}>+ Přidat položku</button>
            {filled.length > 0 && <span className="text-sm" style={{ color: '#1a2e22' }}>Celkem <b>{czk(total)}</b></span>}
          </div>
        </div>
        <label className="block"><Label>Poznámka pro dodavatele</Label>
          <textarea value={form.notes} onChange={e => set('notes', e.target.value)} className={cls} style={{ ...inputStyle, minHeight: 60, resize: 'vertical', borderRadius: 14 }} />
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} className="accent-[#1a8a18]" style={{ width: 16, height: 16 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22' }}>Ihned odeslat e-mailem</span>
        </label>
        {sendEmail && (
          <label className="block"><Label>Jiný e-mail (nepovinné)</Label>
            <input type="email" value={form.email_override} onChange={e => set('email_override', e.target.value)} placeholder={supplierEmail(supplier) || 'email@dodavatel.cz'} className={cls} style={inputStyle} />
            <span className="block text-xs mt-1" style={{ color: '#4a6357' }}>Prázdné = pošle se na e-mail dodavatele{supplierEmail(supplier) ? ` (${supplierEmail(supplier)})` : ''}.</span>
          </label>
        )}
      </div>
      {err && <p className="mt-3 text-sm font-semibold" style={{ color: '#dc2626' }}>{err}</p>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={saving || !form.supplier_id || (sendEmail && !filled.length)}>{saving ? 'Ukládám…' : sendEmail ? 'Vytvořit a odeslat' : 'Vytvořit koncept'}</Button>
      </div>
    </Modal>
  )
}
