import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { LoadError } from '../../components/ui/States'
import { fetchAllRows } from '../../lib/branchFleet'
import { staffErr } from '../../lib/staffError'
import { Choice, Label, inputStyle } from './ui'
import { supplierEmail } from './orders'

export const TRIGGERS = { stock_low: 'Málo na skladě', interval: 'Pravidelně', manual: 'Jednorázově' }
const cls = 'w-full rounded-btn text-sm outline-none'

export default function RuleModal({ rule, onClose, onSaved }) {
  const [suppliers, setSuppliers] = useState([])
  const [inventory, setInventory] = useState([])
  const [loadErr, setLoadErr] = useState(null)
  const [form, setForm] = useState({
    supplier_id: rule?.supplier_id || '', inventory_item_id: rule?.inventory_item_id || '',
    trigger_type: rule?.trigger_type || 'stock_low', threshold_quantity: rule?.threshold_quantity ?? '',
    interval_days: rule?.interval_days ?? '', order_quantity: rule?.order_quantity ?? '',
    notes: rule?.notes || '', is_active: rule?.is_active ?? true, email_override: rule?.email_override || '',
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  const load = useCallback(async () => {
    setLoadErr(null)
    try {
      const [s, i] = await Promise.all([
        fetchAllRows(() => supabase.from('suppliers').select('id, name, contact_email, email').order('name').order('id')),
        fetchAllRows(() => supabase.from('inventory').select('id, name, sku, stock, min_stock').order('name').order('id')),
      ])
      setSuppliers(s); setInventory(i)
    } catch (e) { setLoadErr(e) }
  }, [])
  useEffect(() => { load() }, [load])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const item = inventory.find(i => i.id === form.inventory_item_id)
  const low = item && item.min_stock > 0 && item.stock <= item.min_stock

  async function save() {
    setSaving(true); setErr(null)
    const payload = {
      supplier_id: form.supplier_id, inventory_item_id: form.inventory_item_id || null,
      trigger_type: form.trigger_type,
      threshold_quantity: form.trigger_type === 'stock_low' ? (Number(form.threshold_quantity) || 0) : null,
      interval_days: form.trigger_type === 'interval' ? (Number(form.interval_days) || 7) : null,
      order_quantity: Number(form.order_quantity) || 0, notes: form.notes,
      is_active: form.is_active, email_override: form.email_override || null,
    }
    const { error } = rule ? await supabase.from('auto_order_rules').update(payload).eq('id', rule.id) : await supabase.from('auto_order_rules').insert(payload)
    setSaving(false)
    if (error) setErr('Pravidlo se nepodařilo uložit: ' + staffErr(error)); else onSaved()
  }

  const number = (label, key, placeholder, hint) => (
    <label className="block"><Label>{label}</Label>
      <input type="number" min={0} value={form[key]} onChange={e => set(key, e.target.value)} placeholder={placeholder} className={cls} style={inputStyle} />
      {hint && <span className="block text-xs mt-1" style={{ color: '#4a6357' }}>{hint}</span>}
    </label>
  )

  return (
    <Modal open title={rule ? 'Upravit pravidlo' : 'Nové pravidlo objednávání'} onClose={onClose} wide>
      <LoadError error={loadErr} onRetry={load} what="dodavatele a sklad" />
      <div className="space-y-3">
        <div><Label>Kdy objednat</Label><div className="flex gap-2 flex-wrap"><Choice options={Object.entries(TRIGGERS)} value={form.trigger_type} onChange={v => set('trigger_type', v)} /></div></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block min-w-0"><Label>Skladová položka</Label>
            <select value={form.inventory_item_id} onChange={e => set('inventory_item_id', e.target.value)} className={cls} style={inputStyle}>
              <option value="">— vyberte —</option>
              {inventory.map(i => <option key={i.id} value={i.id}>{i.name} ({i.sku}) — na skladě {i.stock ?? 0} ks</option>)}
            </select>
            {item && <span className="block text-xs mt-1" style={{ color: low ? '#dc2626' : '#4a6357' }}>Na skladě {item.stock ?? 0} ks{item.min_stock > 0 ? `, minimum ${item.min_stock} ks` : ', minimum není nastavené'}</span>}
          </label>
          <label className="block min-w-0"><Label>Dodavatel</Label>
            <select value={form.supplier_id} onChange={e => set('supplier_id', e.target.value)} className={cls} style={inputStyle}>
              <option value="">— vyberte —</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}{supplierEmail(s) ? ` (${supplierEmail(s)})` : ' — bez e-mailu'}</option>)}
            </select>
          </label>
        </div>
        {form.trigger_type === 'stock_low' && number('Objednat, když na skladě zbývá nejvýš (ks)', 'threshold_quantity', item?.min_stock != null ? String(item.min_stock) : '5')}
        {form.trigger_type === 'interval' && number('Jak často (dní)', 'interval_days', '7')}
        {number('Kolik objednat (ks)', 'order_quantity', '10', 'Prázdné nebo 0 = dopočítá se podle minima položky (dvojnásobek minima minus stav).')}
        <label className="block"><Label>Jiný e-mail (nepovinné)</Label><input type="email" value={form.email_override} onChange={e => set('email_override', e.target.value)} placeholder="Prázdné = e-mail dodavatele" className={cls} style={inputStyle} /></label>
        <label className="block"><Label>Poznámka pro dodavatele</Label><textarea value={form.notes} onChange={e => set('notes', e.target.value)} className={cls} style={{ ...inputStyle, minHeight: 50, resize: 'vertical', borderRadius: 14 }} /></label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} className="accent-[#1a8a18]" style={{ width: 16, height: 16 }} />
          <span className="text-sm font-bold" style={{ color: '#1a2e22' }}>Pravidlo zapnuté</span>
        </label>
      </div>
      {err && <p className="mt-3 text-sm font-semibold" style={{ color: '#dc2626' }}>{err}</p>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={saving || !form.supplier_id}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
      </div>
    </Modal>
  )
}
