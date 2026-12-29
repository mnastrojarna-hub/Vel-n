import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { logAdminAudit } from '../lib/bulkActions'
import { staffErr } from '../lib/staffError'
import { czk, dateText, dateTimeText } from '../lib/format'
import Modal from '../components/ui/Modal'
import Button from '../components/ui/Button'
import { Loading, Empty, LoadError } from '../components/ui/States'
import { Notice, inputStyle } from './logistika/ui'
import { TextField } from './purchases/ShopOrderParts'
import { DetailRow, discountText, promoState } from './DiscountCodesParts'

const INPUT = 'w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]'
const DUPLICATE = /duplicate key|already exists|23505/i

function Pick({ label, value, onChange, options }) {
  return (
    <label className="block">
      <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} className={INPUT} style={inputStyle}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  )
}

export function PromoModal({ existing, onClose, onSaved }) {
  const isEdit = !!existing
  const [form, setForm] = useState({
    code: existing?.code || '', type: existing?.type || 'percent', value: existing?.value?.toString() || '',
    valid_from: existing?.valid_from || '', valid_to: existing?.valid_to || '', limit: existing?.max_uses?.toString() || '', active: existing ? !!existing.active : true,
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }))

  async function handleSave() {
    setSaving(true); setErr(null)
    try {
      const payload = { code: form.code.trim().toUpperCase(), type: form.type, value: Number(form.value) || 0, max_uses: form.limit ? Number(form.limit) : null, valid_from: form.valid_from || null, valid_to: form.valid_to || null, active: form.active }
      const { error } = isEdit
        ? await debugAction('handleSave:update', 'PromoCodes', () => supabase.from('promo_codes').update(payload).eq('id', existing.id), { id: existing.id, payload })
        : await debugAction('handleSave:insert', 'PromoCodes', () => supabase.from('promo_codes').insert({ ...payload, used_count: 0 }), { payload })
      if (error) throw error
      await logAdminAudit(isEdit ? 'promo_code_updated' : 'promo_code_created', { code: payload.code })
      onSaved()
    } catch (e) { setErr(DUPLICATE.test(`${e.code} ${e.message}`) ? 'Slevový kód s tímto názvem už existuje.' : staffErr(e, 'Kód se nepodařilo uložit.')) }
    setSaving(false)
  }

  return (
    <Modal open title={isEdit ? `Upravit: ${existing.code}` : 'Nový slevový kód'} onClose={onClose}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block sm:col-span-2">
          <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Kód</span>
          <input value={form.code} onChange={e => set('code')(e.target.value.toUpperCase())} className={`${INPUT} font-mono`} style={inputStyle} placeholder="LETO2026" disabled={isEdit} />
          {isEdit && <span className="text-xs" style={{ color: '#4a6357' }}>Kód už po založení nejde změnit.</span>}
        </label>
        <Pick label="Typ slevy" value={form.type} onChange={set('type')} options={[['percent', 'Procenta (%)'], ['fixed', 'Pevná částka (Kč)']]} />
        <TextField label={form.type === 'percent' ? 'Sleva (%)' : 'Sleva (Kč)'} type="number" value={form.value} onChange={set('value')} placeholder={form.type === 'percent' ? '10' : '500'} />
        <TextField label="Platnost od" type="date" value={form.valid_from} onChange={set('valid_from')} />
        <TextField label="Platnost do (včetně)" type="date" value={form.valid_to} onChange={set('valid_to')} />
        <TextField label="Limit použití" type="number" value={form.limit} onChange={set('limit')} placeholder="Bez limitu" />
        <Pick label="Stav" value={form.active ? '1' : '0'} onChange={v => set('active')(v === '1')} options={[['1', 'Aktivní'], ['0', 'Neaktivní']]} />
      </div>
      {existing?.used_count > 0 && <div className="mt-3 text-sm font-bold" style={{ color: '#1a2e22' }}>Kód byl použit {existing.used_count}× {existing.max_uses ? `z ${existing.max_uses} povolených` : '(bez limitu)'}.</div>}
      {err && <div className="mt-3"><Notice msg={{ err: true, t: err }} /></div>}
      <div className="flex justify-end gap-3 mt-5"><Button onClick={onClose}>Zrušit</Button><Button green onClick={handleSave} disabled={saving || !form.code || !form.value}>{saving ? 'Ukládám…' : isEdit ? 'Uložit změny' : 'Vytvořit'}</Button></div>
    </Modal>
  )
}

export function PromoDetailModal({ code, owner, onClose, onEdit }) {
  const [usage, setUsage] = useState(null)
  const [error, setError] = useState(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let live = true
    setError(null)
    supabase.from('promo_code_usage').select('*, profiles:customer_id(full_name, email)').eq('promo_code_id', code.id).order('used_at', { ascending: false }).limit(20)
      .then(({ data, error: err }) => { if (live) { if (err) setError(err); else setUsage(data || []) } })
    return () => { live = false }
  }, [code.id, retry])

  return (
    <Modal open title={`Slevový kód: ${code.code}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-4">
        <DetailRow label="Kód" value={code.code} mono />
        <DetailRow label="Stav" value={promoState(code).label} />
        <DetailRow label="Typ slevy" value={code.type === 'percent' ? 'Procenta' : 'Pevná částka'} />
        <DetailRow label="Sleva" value={discountText(code)} />
        <DetailRow label="Platnost od" value={code.valid_from ? dateText(code.valid_from) : 'Neuvedeno'} />
        <DetailRow label="Platnost do" value={code.valid_to ? dateText(code.valid_to) : 'Bez konce'} />
        <DetailRow label="Použito" value={`${code.used_count ?? 0}×`} />
        <DetailRow label="Limit" value={code.max_uses ?? 'Bez limitu'} />
        <DetailRow label="Vytvořeno" value={dateTimeText(code.created_at)} />
        {owner && <DetailRow label="Zákazník (z vrácení)" value={owner.name || owner.userId} />}
      </div>
      <h4 className="text-sm font-extrabold uppercase tracking-widest mt-5 mb-3" style={{ color: '#1a2e22' }}>Poslední použití</h4>
      {error ? <LoadError error={error} what="použití kódu" onRetry={() => setRetry(n => n + 1)} /> : !usage ? <Loading compact /> : usage.length === 0 ? <Empty compact>Zatím nepoužito.</Empty> : (
        <div className="space-y-2 max-h-48 overflow-auto">
          {usage.map(u => (
            <div key={u.id} className="flex items-center gap-x-3 gap-y-1 p-2 rounded-lg text-sm max-sm:flex-wrap" style={{ background: '#f1faf7', color: '#1a2e22' }}>
              <span className="font-bold min-w-0" style={{ overflowWrap: 'anywhere' }}>{u.profiles?.full_name || u.profiles?.email || 'Neznámý zákazník'}</span>
              <span>{u.used_at ? dateTimeText(u.used_at) : ''}</span>
              {u.subscription_id && <span className="font-bold" style={{ color: '#2563eb' }}>předplatné</span>}
              <span className="ml-auto font-bold whitespace-nowrap" style={{ color: '#1a8a18' }}>{u.discount_applied != null ? `−${czk(u.discount_applied)}` : ''}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-3 mt-5"><Button onClick={onClose}>Zavřít</Button><Button green onClick={onEdit}>Upravit</Button></div>
    </Modal>
  )
}
