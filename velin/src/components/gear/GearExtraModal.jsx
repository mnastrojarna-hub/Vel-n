import { useState } from 'react'
import { purgeWebCache } from '../../lib/webCache'
import { staffErr } from '../../lib/staffError'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import GearTranslations, { cleanTranslations } from './GearTranslations'
import TierFields, { parsePrice, tierError } from './GearTierFields'
import { saveExtra } from './gearExtrasApi'
import { INPUT, parseSizes, audit } from './gearShared'

// Úprava jednoho doplňku (gear_extras). Klíč je pevný — odkazují na něj rezervace.

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>
        {label}{hint && <span className="normal-case font-semibold tracking-normal" style={{ color: '#6b7a72' }}> — {hint}</span>}
      </span>
      {children}
    </label>
  )
}
const cls = 'w-full max-lg:min-h-[40px]'

export default function GearExtraModal({ row, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    label: row.label || '', description: row.description || '',
    price: String(row.price_first ?? ''), priceNext: String(row.price_next ?? ''), priceLong: String(row.price_long ?? ''),
    sizesText: (row.sizes || []).join(', '), max_qty: String(row.max_qty ?? 1), max_moto: String(row.max_moto ?? 0),
    is_active: !!row.is_active, translations: row.translations || {},
  }))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = patch => setForm(f => ({ ...f, ...patch }))
  const sizesChanged = parseSizes(form.sizesText).join('|') !== (row.sizes || []).join('|')

  async function save() {
    const int = v => (/^\d+$/.test(String(v).trim()) ? Number(v) : NaN)
    const maxQty = int(form.max_qty), maxMoto = int(form.max_moto)
    const v = !form.label.trim() ? 'Vyplňte název.' : tierError(form, true, true)
      || (!(maxQty >= 1 && maxQty <= 20) ? 'Nejvíc kusů v jedné výpůjčce musí být 1–20.' : null)
      || (!(maxMoto >= 0 && maxMoto <= 20) ? 'Nejvíc kusů k motorce musí být 0–20.' : null)
    if (v) { setErr(v); return }
    setErr(null); setSaving(true)
    try {
      const payload = {
        label: form.label.trim(), description: form.description.trim() || null,
        price_first: parsePrice(form.price), price_next: parsePrice(form.priceNext), price_long: parsePrice(form.priceLong),
        sizes: parseSizes(form.sizesText), max_qty: maxQty, max_moto: maxMoto, is_active: form.is_active,
        translations: cleanTranslations(form.translations),
      }
      await saveExtra(row.key, payload)
      const { translations: _t, ...logged } = payload
      await audit('gear_extra_updated', 'gear_extras', null,
        { key: row.key, ...Object.fromEntries(Object.keys(logged).map(k => [k, row[k] ?? null])) }, { key: row.key, ...logged })
      purgeWebCache()
      onSaved()
    } catch (e) {
      setErr(staffErr(e, 'Doplněk se nepodařilo uložit.'))
    } finally { setSaving(false) }
  }

  return (
    <Modal open onClose={onClose} stickyHeader title={`Upravit doplněk: ${row.label}`}>
      <div className="space-y-3">
        <Field label="Název (česky)"><input value={form.label} onChange={e => set({ label: e.target.value })} className={cls} style={INPUT} /></Field>
        <Field label="Popis" hint="nepovinné"><input value={form.description} onChange={e => set({ description: e.target.value })} className={cls} style={INPUT} /></Field>
        <TierFields form={form} set={set} />
        <p className="text-xs" style={{ color: '#6b7a72' }}>Cena je za jeden kus při výpůjčce jen výbavy. K rezervaci motorky je doplněk vždy zdarma.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Nejvíc ks ve výpůjčce"><input type="number" min="1" max="20" value={form.max_qty} onChange={e => set({ max_qty: e.target.value })} className={cls} style={INPUT} /></Field>
          <Field label="Nejvíc ks k motorce" hint="0 = nenabízet"><input type="number" min="0" max="20" value={form.max_moto} onChange={e => set({ max_moto: e.target.value })} className={cls} style={INPUT} /></Field>
        </div>
        <Field label="Velikosti" hint="oddělené čárkou; prázdné = bez velikosti">
          <input value={form.sizesText} onChange={e => set({ sizesText: e.target.value })} className={cls} style={INPUT} placeholder="S, M, L, XL, 2XL" />
        </Field>
        {sizesChanged && <p className="text-sm font-bold" style={{ color: '#b45309' }}>Velikosti se mění — po uložení zadejte počty kusů pro nové velikosti, při zapnutém „Kontrolovat sklad“ se jinak doplněk zákazníkům neukáže.</p>}
        <label className="flex items-center gap-2 cursor-pointer text-sm font-bold max-lg:min-h-[40px]" style={{ color: '#1a2e22' }}>
          <input type="checkbox" checked={form.is_active} onChange={e => set({ is_active: e.target.checked })} className="accent-[#1a8a18]" style={{ width: 18, height: 18 }} />
          Aktivní (nabízí se zákazníkům, kde jsou zadané kusy)
        </label>
        <GearTranslations value={form.translations} onChange={translations => set({ translations })}
          showDesc={!!form.description.trim() || Object.values(form.translations || {}).some(t => t?.description)} />
        {err && <p role="alert" className="text-sm" style={{ color: '#dc2626' }}>{err}</p>}
        <div className="flex gap-3 justify-end max-sm:flex-col-reverse">
          <Button onClick={onClose}>Zrušit</Button>
          <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
        </div>
      </div>
    </Modal>
  )
}
