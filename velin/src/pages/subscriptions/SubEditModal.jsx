import { useState, useEffect } from 'react'
import Modal from '../../components/ui/Modal'
import Button from '../../components/ui/Button'
import { Notice, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { ask } from '../../lib/ask'
import { adminUpdate, listPlans } from './subscriptionApi'
import { errText } from './subscriptionFormat'
import { RULES, checkNumber } from './subscriptionRules'

// Úprava kopie parametrů předplatného obsluhou (admin_subscription_update): změna tarifu bez platby (zkopíruje
// parametry nového tarifu), jednotlivé parametry, prodloužení platnosti, „čerpat od“, automatické obnovení, poznámka.
// Posílají se jen změněné hodnoty; každá změna je v časové ose.
const NUM = [
  ['max_rental_days', 'Max. délka výpůjčky (dny)'], ['pause_days', 'Pauza mezi výpůjčkami (dny)'],
  ['max_future_bookings', 'Nadcházejících rezervací najednou (max.)'], ['delivery_km_rate', 'Doprava Kč/km'], ['delivery_base_fee', 'Základ dopravy Kč (prázdné = běžný)'],
]
const NUM_LABEL = Object.fromEntries(NUM.map(([k, l]) => [k, l.replace(/ \(.*$/, '')]))
const L = ({ children }) => <label className="block text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{children}</label>
const str = (v) => (v == null ? '' : String(v))

export default function SubEditModal({ s, onClose, onSaved }) {
  const [plans, setPlans] = useState([])
  // Výchozí hodnoty = stav při otevření (zmrazené): detail se pod dialogem obnovuje realtime a porovnání s čerstvým
  // řádkem by poslalo i pole, která obsluha neměnila (a přepsalo třeba právě vypnuté obnovení zákazníkem).
  const [init] = useState(() => ({
    plan_code: s.plan_code, staffed_branches: !!s.staffed_branches, ends_at: str(s.ends_at).slice(0, 10), usable_from: str(s.usable_from).slice(0, 10),
    auto_renew: !!s.auto_renew, ...Object.fromEntries(NUM.map(([k]) => [k, str(s[k])])),
  }))
  const [f, setF] = useState(init)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  useEffect(() => { listPlans().then(r => { if (r.ok) setPlans(r.data || []) }) }, [])
  // vlastní tarif předplatného v nabídce vždy (i když seznam tarifů nedorazil nebo tarif už není v ceníku)
  const planOpts = plans.some(p => p.code === init.plan_code) ? plans : [{ code: init.plan_code, name: s.plan_name || init.plan_code }, ...plans]

  async function save() {
    const fields = {}
    for (const k of Object.keys(f)) {
      if (f[k] === init[k]) continue
      if (k === 'plan_code' || k === 'ends_at' || k === 'usable_from') { if (f[k]) fields[k] = f[k]; continue }
      if (typeof f[k] === 'boolean') { fields[k] = f[k]; continue }
      if (k === 'delivery_base_fee' && f[k] === '') { fields[k] = null; continue }
      // stejné rozsahy jako u tarifu (subscriptionRules) + celá čísla — server hodnoty přetypuje bez kontroly
      const c = checkNumber(k, f[k], NUM_LABEL[k])
      if (c.error) { setError(c.error); return }
      fields[k] = c.value
    }
    if (saving) return
    if (!Object.keys(fields).length && !note.trim()) { onClose(); return }
    if (fields.plan_code && !(await ask('Změna tarifu bez platby přepíše parametry předplatného podle nového tarifu (cena se nemění). Pokračovat?', { title: 'Změna tarifu' }))) return
    setSaving(true); setError(null)
    const r = await adminUpdate(s.id, fields, note.trim() || null)
    setSaving(false)
    if (!r.ok) { setError(errText(r)); return }
    onSaved()
  }

  return (
    <Modal open title={`Upravit předplatné ${s.number}`} onClose={saving ? () => {} : onClose} wide>
      <div className="space-y-4">
        {error && <div data-sub-edit-error><Notice tone="bad">{error}</Notice></div>}
        <div className="text-sm" style={{ color: '#475569' }}>Mění se jen toto předplatné (ceník a ostatní zákazníci beze změny). Prodloužení = nové datum konce.</div>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
          <div><L>Tarif (bez platby)</L>
            <select value={f.plan_code} onChange={e => set('plan_code', e.target.value)} className={inputCls} style={inputStyle}>
              {planOpts.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select></div>
          <div><L>Platí do (prodloužit)</L><input type="date" value={f.ends_at} onChange={e => set('ends_at', e.target.value)} className={inputCls} style={inputStyle} /></div>
          <div><L>Čerpat lze od</L><input type="date" value={f.usable_from} onChange={e => set('usable_from', e.target.value)} className={inputCls} style={inputStyle} /></div>
          {NUM.map(([k, l]) => (
            <div key={k}><L>{l}</L><input type="number" min={RULES[k][0]} max={RULES[k][1]} step={RULES[k][2] ? 1 : 'any'} value={f[k]} onChange={e => set(k, e.target.value)} className={inputCls} style={inputStyle} disabled={f.plan_code !== init.plan_code} /></div>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
          <input type="checkbox" checked={f.staffed_branches} onChange={e => set('staffed_branches', e.target.checked)} disabled={f.plan_code !== init.plan_code} /> Smí i pobočky s obsluhou
        </label>
        <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
          <input type="checkbox" checked={f.auto_renew} onChange={e => set('auto_renew', e.target.checked)} /> Automatické obnovení
        </label>
        <div><L>Poznámka (důvod)</L><input value={note} onChange={e => setNote(e.target.value)} className={inputCls} style={inputStyle} /></div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={saving}>Zrušit</Button>
          <Button green onClick={save} disabled={saving}>{saving ? 'Ukládám…' : 'Uložit'}</Button>
        </div>
      </div>
    </Modal>
  )
}
