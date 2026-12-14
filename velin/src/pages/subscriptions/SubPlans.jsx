import { useState, useEffect, useCallback } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Notice, Spinner, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { listPlans, savePlan } from './subscriptionApi'
import { errText, fmtKc } from './subscriptionFormat'

// Tarify (subscription_plans) — admin_subscription_save_plan. Změna ceníku platí jen pro NOVÁ a obnovená předplatná
// (každé předplatné má vlastní kopii parametrů). Ceny bez DPH (firma není plátce).
const FIELDS = [
  ['name', 'Název', 'text'], ['monthly_price', 'Cena / měsíc (Kč)', 'number'], ['max_rental_days', 'Max. délka výpůjčky (dny)', 'number'],
  ['pause_days', 'Pauza mezi výpůjčkami (dny)', 'number'], ['max_future_bookings', 'Max. budoucích výpůjček', 'number'],
  ['max_active_count', 'Strop počtu předplatných (prázdné = bez)', 'number'], ['delivery_km_rate', 'Doprava Kč/km', 'number'],
  ['delivery_base_fee', 'Základ dopravy Kč (prázdné = běžný)', 'number'], ['sort_order', 'Pořadí', 'number'],
]
const NULLABLE = ['max_active_count', 'delivery_base_fee']
// Stejná omezení jako v databázi (subscription_plans CHECK) — ověřují se PŘED uložením, ať obsluha nikdy neuvidí
// syrovou chybu databáze (R2 nález 13). [min, max, celé číslo]
const RULES = {
  monthly_price: [0.01, 1000000, false], max_rental_days: [1, 60, true], pause_days: [0, 120, true], max_future_bookings: [1, 20, true],
  max_active_count: [0, 100000, true], delivery_km_rate: [0, 100000, false], delivery_base_fee: [0, 1000000, false], sort_order: [-100000, 100000, true],
}
const LABEL = Object.fromEntries(FIELDS.map(([k, l]) => [k, l.replace(/ \(.*$/, '')]))

/** Ověření formuláře tarifu → { fields } nebo { error } (česká věta s názvem pole). */
export function validatePlan(f) {
  const fields = { staffed_branches: !!f.staffed_branches, is_active: !!f.is_active }
  for (const [k, , type] of FIELDS) {
    const v = String(f[k] ?? '').trim()
    if (v === '') {
      if (NULLABLE.includes(k)) { fields[k] = null; continue }
      return { error: `Vyplňte pole „${LABEL[k]}“ — je povinné.` }
    }
    if (type !== 'number') { if (v.length > 60) return { error: `Pole „${LABEL[k]}“ je příliš dlouhé (nejvýš 60 znaků).` }; fields[k] = v; continue }
    const n = Number(v.replace(',', '.'))
    const [min, max, int] = RULES[k]
    if (!Number.isFinite(n)) return { error: `Pole „${LABEL[k]}“ musí být číslo.` }
    if (int && !Number.isInteger(n)) return { error: `Pole „${LABEL[k]}“ musí být celé číslo.` }
    if (n < min || n > max) return { error: k === 'monthly_price' ? 'Cena za měsíc musí být větší než 0.' : `Pole „${LABEL[k]}“ musí být v rozmezí ${min}–${max}.` }
    fields[k] = n
  }
  let tr
  try { tr = JSON.parse(f.translations || '{}') } catch { return { error: 'Překlady nejsou platný JSON.' } }
  if (!tr || typeof tr !== 'object' || Array.isArray(tr)) return { error: 'Překlady musí být objekt JSON ({ … }).' }
  fields.translations = tr
  return { fields }
}

function PlanCard({ plan, isNew, onSaved, annualPct }) {
  const toForm = (p) => ({
    code: p.code || '', ...Object.fromEntries(FIELDS.map(([k]) => [k, p[k] == null ? '' : String(p[k])])),
    staffed_branches: !!p.staffed_branches, is_active: p.is_active !== false, translations: JSON.stringify(p.translations || {}, null, 2),
  })
  const [f, setF] = useState(toForm(plan))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))

  async function save() {
    if (busy) return
    const code = f.code.trim().toLowerCase()
    if (!/^[a-z0-9_]{2,30}$/.test(code)) { setMsg({ bad: true, t: 'Kód: 2–30 znaků a–z, 0–9, _.' }); return }
    const v = validatePlan(f)
    if (v.error) { setMsg({ bad: true, t: v.error }); return }
    const fields = v.fields
    setBusy(true); setMsg(null)
    const r = await savePlan(code, fields)
    setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return }
    setMsg({ t: 'Uloženo — platí pro nová a obnovená předplatná.' }); onSaved()
  }

  const price = Number(f.monthly_price) || 0
  return (
    <Card>
      <div className="flex items-center gap-2 mb-3">
        <h3 className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>{isNew ? 'Nový tarif' : f.name || plan.code}</h3>
        {!isNew && <span className="font-mono text-xs" style={{ color: '#6b8c7a' }}>{plan.code}</span>}
        {price > 0 && <span className="text-xs" style={{ color: '#475569' }}>ročně {fmtKc(price * 12 * (1 - (Number(annualPct) || 0) / 100))} (−{annualPct ?? 0} %)</span>}
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {isNew && <div><label className="block text-xs font-extrabold mb-1">Kód</label><input value={f.code} onChange={e => set('code', e.target.value)} className={inputCls} style={inputStyle} /></div>}
        {FIELDS.map(([k, l, t]) => (
          <div key={k}><label className="block text-xs font-extrabold mb-1" style={{ color: '#1a2e22' }}>{l}</label>
            <input type={t} value={f[k]} onChange={e => set(k, e.target.value)} className={inputCls} style={inputStyle} /></div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 mt-3 text-sm font-bold">
        <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={f.staffed_branches} onChange={e => set('staffed_branches', e.target.checked)} /> Smí i pobočky s obsluhou</label>
        <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={f.is_active} onChange={e => set('is_active', e.target.checked)} /> V prodeji</label>
      </div>
      <details className="mt-3">
        <summary className="text-xs font-extrabold uppercase cursor-pointer" style={{ color: '#1a2e22' }}>Texty a překlady (JSON)</summary>
        <textarea value={f.translations} onChange={e => set('translations', e.target.value)} rows={6} className={`${inputCls} font-mono`} style={{ ...inputStyle, marginTop: 6 }} />
      </details>
      <div className="flex items-center gap-3 mt-3">
        <Button green small onClick={save} disabled={busy}>{busy ? 'Ukládám…' : 'Uložit tarif'}</Button>
        {msg && <span className="text-sm font-bold" style={{ color: msg.bad ? '#b91c1c' : '#15803d' }}>{msg.t}</span>}
      </div>
    </Card>
  )
}

export default function SubPlans({ annualPct }) {
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState(null)
  const [adding, setAdding] = useState(false)
  const load = useCallback(async () => { const r = await listPlans(); if (r.ok) { setPlans(r.data || []); setError(null) } else setError(errText(r)) }, [])
  useEffect(() => { load() }, [load])
  // chyba obnovy po uložení nesmí schovat karty (a rozepsané hodnoty) — jen upozornění s „Zkusit znovu“
  const errBox = error && <Notice tone="bad">Načtení tarifů se nezdařilo — {error} <button onClick={load} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>
  if (!plans) return errBox || <Spinner />
  return (
    <div className="space-y-4">
      {errBox}
      <Notice>Změna tarifu platí jen pro <strong>nová a obnovená</strong> předplatná — stávající mají svou kopii parametrů (upravíte ji v detailu předplatitele). Ceny bez DPH.</Notice>
      {plans.map(p => <PlanCard key={p.code} plan={p} onSaved={load} annualPct={annualPct} />)}
      {adding ? <PlanCard plan={{ is_active: false, max_future_bookings: 3 }} isNew annualPct={annualPct} onSaved={() => { setAdding(false); load() }} />
        : <Button small onClick={() => setAdding(true)}>+ Přidat tarif</Button>}
    </div>
  )
}
