import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction } from '../../lib/debugLog'
import { staffErr } from '../../lib/staffError'
import Button from '../../components/ui/Button'
import { Notice } from '../logistika/ui'
import { BILLING_FIELDS, Heading, TextField, pickBilling } from './ShopOrderParts'

// Úprava zákazníka a fakturačních údajů objednávky. Okno objednávky zůstává otevřené — doklad jde hned přegenerovat.
export default function ShopOrderBilling({ order, onSaved, onClose }) {
  const [form, setForm] = useState(() => pickBilling(order))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const f = (k, label, extra) => <TextField label={label} value={form[k]} onChange={v => setForm(b => ({ ...b, [k]: v }))} {...extra} />

  async function save() {
    setSaving(true); setErr(null)
    try {
      const payload = Object.fromEntries(BILLING_FIELDS.map(k => [k, form[k]?.trim() || null]))
      const result = await debugAction('shopOrder.updateBilling', 'ShopOrderDetail', () => supabase.from('shop_orders').update(payload).eq('id', order.id), payload)
      if (result?.error) throw result.error
      onSaved(payload)
    } catch (e) { setErr(staffErr(e, 'Údaje se nepodařilo uložit.')) }
    setSaving(false)
  }

  return (
    <div className="mb-4 p-3 rounded-[14px]" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
      <Heading>Úprava údajů zákazníka</Heading>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {f('customer_name', 'Jméno')}{f('customer_company', 'Firma')}
        {f('customer_ico', 'IČO')}{f('customer_dic', 'DIČ')}
        {f('customer_email', 'E-mail')}{f('customer_phone', 'Telefon')}
        {f('billing_address', 'Fakturační adresa', { area: true, minHeight: 44 })}{f('shipping_address', 'Doručovací adresa', { area: true, minHeight: 44 })}
      </div>
      {err && <div className="mt-3"><Notice msg={{ err: true, t: err }} /></div>}
      <div className="flex justify-end gap-2 mt-3">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit údaje'}</Button>
      </div>
    </div>
  )
}
