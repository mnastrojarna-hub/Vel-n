import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { accessorySku, validateSku } from '../../lib/sku'
import { staffErr } from '../../lib/staffError'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Label, Notice, inputStyle } from '../logistika/ui'
import { CATEGORIES } from './stockItems'

const INPUT = 'w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]'
const locked = (on) => ({ ...inputStyle, background: on ? '#f5f5f5' : '#f1faf7' })

function Num({ label, value, onChange }) {
  return <label className="block"><Label>{label}</Label><input type="number" min={0} value={value} onChange={e => onChange(e.target.value)} className={INPUT} style={inputStyle} /></label>
}

// Nová skladová položka. U výbavy se SKU i název skládají z druhu a velikosti (číselník accessory_types),
// aby seděly s pobočkami; vlastní SKU jde zadat po zaškrtnutí „Vlastní SKU a název“.
export default function AddItemModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', sku: '', category: 'material', stock: 0, min_stock: 0, unit_price: '' })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const [types, setTypes] = useState([])
  const [type, setType] = useState('')
  const [size, setSize] = useState('')
  const [manual, setManual] = useState(false)

  useEffect(() => {
    supabase.from('accessory_types').select('id, key, label, sizes, is_consumable, audience, sort_order')
      .eq('is_active', true).order('sort_order')
      .then(({ data, error }) => { setTypes(data || []); if (error) setErr(`Nepodařilo se načíst druhy výbavy. ${staffErr(error)}`) })
  }, [])

  const isAcc = form.category === 'prislusenstvi'
  const auto = isAcc && !manual
  const def = types.find(t => t.key === type)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const pick = (t, s) => {
    setType(t); setSize(s)
    if (t && s) setForm(f => ({ ...f, sku: accessorySku(t, s), name: `${types.find(x => x.key === t)?.label || t} ${s}` }))
  }
  const setCategory = (c) => {
    set('category', c)
    if (c !== 'prislusenstvi') { setType(''); setSize(''); setManual(false) }
  }
  const setOwn = (on) => { setManual(on); if (!on) pick(type, size) }

  async function handleSave() {
    setSaving(true); setErr(null)
    try {
      await debugAction('handleSave', 'AddItemModal', async () => {
        const { error } = await supabase.from('inventory').insert({
          ...form, stock: Number(form.stock) || 0, min_stock: Number(form.min_stock) || 0, unit_price: Number(form.unit_price) || 0,
        })
        if (error) throw error
        const { data: { user } } = await supabase.auth.getUser()
        await supabase.from('admin_audit_log').insert({ admin_id: user?.id, action: 'inventory_item_created', new_data: {} })
        onSaved()
      }, form)
    } catch (e) { setErr(staffErr(e, 'Položku se nepodařilo založit.')) }
    setSaving(false)
  }

  const canSave = !saving && form.name && form.sku && (!auto || (type && size))
  const check = form.sku ? validateSku(form.sku) : null

  return (
    <Modal open title="Nová skladová položka" onClose={onClose}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block"><Label>Kategorie</Label>
          <select value={form.category} onChange={e => setCategory(e.target.value)} className={`${INPUT} cursor-pointer`} style={inputStyle}>
            {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        <Num label="Cena/ks (Kč)" value={form.unit_price} onChange={v => set('unit_price', v)} />
        {isAcc && (
          <>
            <label className="block"><Label>Druh výbavy</Label>
              <select value={type} onChange={e => pick(e.target.value, '')} disabled={manual} className={`${INPUT} cursor-pointer`} style={locked(manual)}>
                <option value="">— vyberte druh —</option>
                {types.map(t => <option key={t.id} value={t.key}>{t.label}{t.is_consumable ? ' (spotřební)' : ''}</option>)}
              </select>
            </label>
            <label className="block"><Label>Velikost</Label>
              <select value={size} onChange={e => pick(type, e.target.value)} disabled={manual || !def} className={`${INPUT} cursor-pointer`} style={locked(manual || !def)}>
                <option value="">— vyberte velikost —</option>
                {(def?.sizes || []).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </>
        )}
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between flex-wrap gap-x-3">
            <Label>Název</Label>
            {isAcc && (
              <label className="text-xs font-bold cursor-pointer flex items-center gap-1 mb-1" style={{ color: '#1a2e22' }}>
                <input type="checkbox" checked={manual} onChange={e => setOwn(e.target.checked)} className="accent-[#1a8a18]" />Vlastní SKU a název
              </label>
            )}
          </div>
          <input type="text" aria-label="Název" value={form.name} onChange={e => set('name', e.target.value)} disabled={!!(auto && type && size)} className={INPUT} style={locked(auto && type && size)} />
        </div>
        <div className="sm:col-span-2">
          <Label>SKU</Label>
          <input type="text" aria-label="SKU" value={form.sku} onChange={e => set('sku', e.target.value)} disabled={auto} className={`${INPUT} font-mono`} style={locked(auto)} />
          <div className="text-xs mt-1" style={{ color: '#4a6357' }}>
            {auto ? <>Skládá se samo: <span className="font-mono">prislusenstvi-{type || '(druh)'}-{size || '(velikost)'}</span></> : (
              <>
                {check && <div style={{ color: check.ok ? (check.warning ? '#b45309' : '#1a8a18') : '#dc2626' }}>{check.warning || '✓ Odpovídá konvenci SKU'}</div>}
                Konvence: <span className="font-mono">kategorie-typ-varianta</span> (např. <span className="font-mono">dily-olej-10w40</span>, <span className="font-mono">zbozi-tricko-logo</span>).
              </>
            )}
          </div>
        </div>
        <Num label="Počáteční stav (ks)" value={form.stock} onChange={v => set('stock', v)} />
        <Num label="Minimum (ks)" value={form.min_stock} onChange={v => set('min_stock', v)} />
      </div>
      {err && <div className="mt-3"><Notice msg={{ err: true, t: err }} /></div>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={handleSave} disabled={!canSave}>{saving ? 'Ukládám…' : 'Vytvořit'}</Button>
      </div>
    </Modal>
  )
}
