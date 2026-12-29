import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { debugAction } from '../../lib/debugLog'
import { staffErr } from '../../lib/staffError'
import { Label, inputStyle } from './ui'
import { supplierEmail } from './orders'

// Klíče výdajových kategorií (stejné jako u finančních událostí — neměnit)
const CATEGORIES = {
  phm: 'PHM', 'pojištění': 'Pojištění', servis_opravy: 'Servis a opravy', 'nájem': 'Nájem', energie: 'Energie',
  telekomunikace: 'Telekomunikace', marketing: 'Marketing', kancelar: 'Kancelář', ostatni_naklady: 'Ostatní',
}
export const categoryLabel = (k) => CATEGORIES[k] || k

const FIELDS = ['name', 'ico', 'dic', 'address', 'contact_person', 'phone', 'bank_account', 'default_category', 'default_account', 'notes']

export default function SupplierModal({ supplier, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({ ...Object.fromEntries(FIELDS.map(k => [k, supplier?.[k] || ''])), contact_email: supplierEmail(supplier) }))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  // Kategorie, kterou číselník nezná (starší záznam), se uložením neztratí
  const cats = form.default_category && !CATEGORIES[form.default_category] ? { ...CATEGORIES, [form.default_category]: form.default_category } : CATEGORIES

  async function save() {
    if (!form.name.trim()) { setErr('Vyplňte název dodavatele.'); return }
    setSaving(true); setErr(null)
    // E-mail se drží v obou sloupcích (objednávky čtou contact_email, starší místa email)
    const payload = { ...form, email: form.contact_email, normalized_name: form.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim() }
    const { error } = await debugAction(supplier ? 'supplier.update' : 'supplier.create', 'SupplierModal', () =>
      supplier ? supabase.from('suppliers').update(payload).eq('id', supplier.id) : supabase.from('suppliers').insert(payload), payload)
    setSaving(false)
    if (error) setErr('Dodavatele se nepodařilo uložit: ' + staffErr(error)); else onSaved()
  }

  const field = (label, key, { type = 'text', wide = false } = {}) => (
    <label className={`block ${wide ? 'sm:col-span-2' : ''}`}><Label>{label}</Label>
      <input type={type} value={form[key]} onChange={e => set(key, e.target.value)} className="w-full rounded-btn text-sm outline-none" style={inputStyle} />
    </label>
  )

  return (
    <Modal open title={supplier ? 'Upravit dodavatele' : 'Nový dodavatel'} onClose={onClose}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {field('Název *', 'name', { wide: true })}
        {field('IČO', 'ico')}{field('DIČ', 'dic')}
        {field('Adresa', 'address', { wide: true })}
        {field('Kontaktní osoba', 'contact_person')}{field('Telefon', 'phone', { type: 'tel' })}
        {field('E-mail (sem chodí objednávky)', 'contact_email', { type: 'email', wide: true })}
        {field('Bankovní účet', 'bank_account', { wide: true })}
        <label className="block"><Label>Výchozí kategorie</Label>
          <select value={form.default_category} onChange={e => set('default_category', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={inputStyle}>
            <option value="">— neurčeno —</option>
            {Object.entries(cats).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {field('Výchozí účet', 'default_account')}
        <label className="block sm:col-span-2"><Label>Poznámka</Label>
          <textarea value={form.notes} onChange={e => set('notes', e.target.value)} className="w-full rounded-btn text-sm outline-none" style={{ ...inputStyle, minHeight: 60, borderRadius: 14 }} />
        </label>
      </div>
      {err && <p className="mt-3 text-sm font-semibold" style={{ color: '#dc2626' }}>{err}</p>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
      </div>
    </Modal>
  )
}
