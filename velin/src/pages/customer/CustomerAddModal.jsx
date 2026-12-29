import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { staffErr } from '../../lib/staffError'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'

// profiles.id má FK na auth.users → zákazník se zakládá přes RPC admin_create_customer,
// která vytvoří skutečný auth účet (přímý insert s náhodným UUID padal na profiles_id_fkey)
const RPC_ERRORS = {
  forbidden: 'Nemáte oprávnění přidávat zákazníky.',
  missing_name: 'Vyplňte jméno zákazníka.',
  email_exists: 'Zákazník s tímto e-mailem už existuje.',
}
const FIELDS = [['full_name', 'Jméno'], ['email', 'E-mail'], ['phone', 'Telefon'], ['street', 'Ulice'], ['city', 'Město'], ['zip', 'PSČ'], ['country', 'Země']]

export default function CustomerAddModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', street: '', city: '', zip: '', country: 'CZ' })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  async function handleSave() {
    if (saving) return
    setSaving(true)
    setErr(null)
    try {
      const result = await debugAction('customers.create', 'AddCustomerModal', () =>
        supabase.rpc('admin_create_customer', {
          p_full_name: form.full_name,
          p_email: form.email || null,
          p_phone: form.phone || null,
          p_street: form.street || null,
          p_city: form.city || null,
          p_zip: form.zip || null,
          p_country: form.country || 'CZ',
        })
      , form)
      if (result?.error) throw result.error
      if (result?.data && result.data.success === false) throw new Error(staffErr(result.data, '', RPC_ERRORS))
      onSaved()
    } catch (e) {
      setErr(staffErr(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open title="Nový zákazník" onClose={onClose}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {FIELDS.map(([k, label]) => (
          <div key={k}>
            <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</label>
            <input value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className="w-full rounded-btn text-sm outline-none"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#0f1a14' }} />
          </div>
        ))}
      </div>
      {err && <p className="mt-3 text-sm" style={{ color: '#dc2626' }}>{err}</p>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={handleSave} disabled={saving || !form.full_name}>{saving ? 'Ukládám…' : 'Vytvořit'}</Button>
      </div>
    </Modal>
  )
}
