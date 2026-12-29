import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { logAdminAudit } from '../lib/bulkActions'
import { staffErr } from '../lib/staffError'
import { dateText, dateTimeText } from '../lib/format'
import { localIso } from '../lib/localDate'
import Modal from '../components/ui/Modal'
import Button from '../components/ui/Button'
import { Notice, inputStyle } from './logistika/ui'
import { TextField } from './purchases/ShopOrderParts'
import { DetailRow, StatusPill, VOUCHER_CATEGORIES, VOUCHER_SOURCES, VOUCHER_STATUS, categoryLabel, sourceLabel, voucherAmount } from './DiscountCodesParts'

const INPUT = 'w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return 'MG' + Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

// Upravit = hodnoty vybraného poukazu, nový = čistý formulář s vygenerovaným kódem a platností rok
function initForm(v) {
  if (v) return { code: v.code || '', amount: v.amount?.toString() || '', currency: v.currency || 'CZK', category: v.category || 'gift', source: v.source || '', buyer_name: v.buyer_name || '', buyer_email: v.buyer_email || '', valid_from: (v.valid_from || '').slice(0, 10), valid_until: (v.valid_until || '').slice(0, 10), description: v.description || '' }
  return { code: generateCode(), amount: '', currency: 'CZK', category: 'gift', source: '', buyer_name: '', buyer_email: '', valid_from: localIso(), valid_until: localIso(new Date(Date.now() + 365 * 86400000)), description: '' }
}

function Pick({ label, value, onChange, options }) {
  return (
    <label className="block">
      <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} className={INPUT} style={inputStyle}>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    </label>
  )
}

export function VoucherModal({ existing, onClose, onSaved }) {
  const isEdit = !!existing
  const [form, setForm] = useState(() => initForm(existing))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }))

  async function handleSave() {
    setSaving(true); setErr(null)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const payload = { code: form.code.trim().toUpperCase(), amount: Number(form.amount) || 0, currency: form.currency, category: form.category || null, source: form.source || null, buyer_name: form.buyer_name || null, buyer_email: form.buyer_email || null, valid_from: form.valid_from || null, valid_until: form.valid_until || null, description: form.description || null }
      const { error } = isEdit
        ? await debugAction('updateVoucher', 'VoucherModal', () => supabase.from('vouchers').update(payload).eq('id', existing.id), { voucherId: existing.id, payload })
        : await debugAction('createVoucher', 'VoucherModal', () => supabase.from('vouchers').insert({ ...payload, status: 'active', created_by: user?.id }), { payload })
      if (error) throw error
      await logAdminAudit(isEdit ? 'voucher_updated' : 'voucher_created', isEdit ? { code: payload.code } : { code: payload.code, amount: payload.amount })
      onSaved()
    } catch (e) { setErr(/duplicate key|23505/i.test(`${e.code} ${e.message}`) ? 'Poukaz s tímto kódem už existuje.' : staffErr(e, 'Poukaz se nepodařilo uložit.')) }
    setSaving(false)
  }

  return (
    <Modal open noBackdropClose title={isEdit ? `Upravit: ${existing.code}` : 'Nový dárkový poukaz'} onClose={onClose}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Kód poukazu</span>
          <div className="flex gap-2">
            <input aria-label="Kód poukazu" value={form.code} onChange={e => set('code')(e.target.value.toUpperCase())} className={`${INPUT} font-mono min-w-0`} style={inputStyle} placeholder="MGXXXXXX" disabled={isEdit} />
            {!isEdit && <button type="button" onClick={() => set('code')(generateCode())} className="rounded-btn text-sm font-bold cursor-pointer" style={{ ...inputStyle, color: '#1a2e22' }}>Vygenerovat</button>}
          </div>
          {isEdit && <span className="text-xs" style={{ color: '#4a6357' }}>Kód už po založení nejde změnit.</span>}
        </div>
        <TextField label="Hodnota" type="number" value={form.amount} onChange={set('amount')} placeholder="2000" />
        <Pick label="Měna" value={form.currency} onChange={set('currency')} options={[{ value: 'CZK', label: 'Kč' }, { value: 'EUR', label: 'EUR' }]} />
        <Pick label="Kategorie" value={form.category} onChange={set('category')} options={VOUCHER_CATEGORIES} />
        <Pick label="Zdroj" value={form.source} onChange={set('source')} options={[{ value: '', label: '— neurčeno —' }, ...VOUCHER_SOURCES]} />
        <TextField label="Jméno kupujícího" value={form.buyer_name} onChange={set('buyer_name')} placeholder="Jan Novák" />
        <TextField label="E-mail kupujícího" type="email" value={form.buyer_email} onChange={set('buyer_email')} placeholder="jan@email.cz" />
        <TextField label="Platnost od" type="date" value={form.valid_from} onChange={set('valid_from')} />
        <TextField label="Platnost do" type="date" value={form.valid_until} onChange={set('valid_until')} />
        <div className="sm:col-span-2"><TextField area minHeight={60} label="Popis / poznámka" value={form.description} onChange={set('description')} placeholder="Dárkový poukaz k narozeninám…" /></div>
      </div>
      {err && <div className="mt-3"><Notice msg={{ err: true, t: err }} /></div>}
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={handleSave} disabled={saving || !form.code || !form.amount}>{saving ? 'Ukládám…' : isEdit ? 'Uložit změny' : 'Vytvořit poukaz'}</Button>
      </div>
    </Modal>
  )
}

/** Ruční uplatnění poukazu; `onRedeem` vrací text chyby, nebo null. */
export function RedeemModal({ voucher, onClose, onRedeem }) {
  const [form, setForm] = useState({ redeemed_for: '', booking_id: '' })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }))

  async function submit() {
    const booking_id = form.booking_id.trim()
    if (booking_id && !UUID.test(booking_id)) { setErr('ID rezervace nemá správný tvar — zkopírujte ho z detailu rezervace, nebo pole nechte prázdné.'); return }
    setSaving(true); setErr(null)
    try { setErr(await onRedeem({ ...form, booking_id })) } catch (e) { setErr(staffErr(e, 'Poukaz se nepodařilo uplatnit.')) }
    setSaving(false)
  }

  return (
    <Modal open title={`Uplatnit poukaz: ${voucher.code}`} onClose={onClose}>
      <div className="mb-4 text-sm" style={{ color: '#1a2e22' }}>Hodnota <b>{voucherAmount(voucher)}</b>. Po uplatnění ho zákazník už nepoužije.</div>
      <div className="grid gap-3">
        <TextField label="Na co je uplatněn" value={form.redeemed_for} onChange={set('redeemed_for')} placeholder="Pronájem Honda CB500F, 3 dny…" />
        <TextField label="ID rezervace (nepovinné)" value={form.booking_id} onChange={set('booking_id')} placeholder="z detailu rezervace" />
        {err && <Notice msg={{ err: true, t: err }} />}
      </div>
      <div className="flex justify-end gap-3 mt-5">
        <Button onClick={onClose}>Zrušit</Button>
        <Button green onClick={submit} disabled={saving}>{saving ? 'Uplatňuji…' : 'Potvrdit uplatnění'}</Button>
      </div>
    </Modal>
  )
}

export function VoucherDetailModal({ voucher: v, onClose, onEdit, onRedeem }) {
  return (
    <Modal open title={`Poukaz: ${v.code}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-4">
        <DetailRow label="Kód" value={v.code} mono />
        <DetailRow label="Stav" value={<StatusPill state={VOUCHER_STATUS[v.status] || VOUCHER_STATUS.cancelled} />} />
        <DetailRow label="Hodnota" value={voucherAmount(v)} />
        <DetailRow label="Kategorie" value={categoryLabel(v)} />
        <DetailRow label="Zdroj" value={sourceLabel(v)} />
        <DetailRow label="Kupující" value={v.buyer_name || '—'} />
        <DetailRow label="E-mail kupujícího" value={v.buyer_email || '—'} />
        <DetailRow label="Platnost od" value={dateText(v.valid_from)} />
        <DetailRow label="Platnost do" value={dateText(v.valid_until)} />
        {v.redeemed_at && <DetailRow label="Uplatněn" value={dateTimeText(v.redeemed_at)} />}
        {v.redeemed_at && <DetailRow label="Uplatněn na" value={v.redeemed_for || '—'} />}
        {v.description && <div className="col-span-2"><DetailRow label="Popis" value={v.description} /></div>}
      </div>
      <div className="flex justify-end gap-3 mt-5 max-sm:flex-wrap">
        <Button onClick={onClose}>Zavřít</Button>
        <Button onClick={onEdit}>Upravit</Button>
        {v.status === 'active' && <Button green onClick={onRedeem}>Uplatnit</Button>}
      </div>
    </Modal>
  )
}
