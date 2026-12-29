import { useState, useMemo } from 'react'
import Card from '../../components/ui/Card'
import { localIso } from '../../lib/localDate'
import { dateText } from '../../lib/format'

// Jedno období pro Výsledky i tabulku kampaní — čísla v Marketingu jdou porovnat, protože jsou ze stejných dnů.
// Hodnota: { key: '30' | '90' | '365' | 'vlastni', from?, to? }; rangeOf ji převede na dny (oba včetně, místní čas).
export const PERIODS = [['30', '30 dní'], ['90', '3 měsíce'], ['365', 'Rok'], ['vlastni', 'Vlastní']]
export const DEFAULT_PERIOD = { key: '30' }
const back = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return localIso(d) }
const DAY = /^\d{4}-\d{2}-\d{2}$/
const span = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000) + 1

export function rangeOf(p) {
  let from, to
  if (p?.key === 'vlastni' && DAY.test(p.from || '') && DAY.test(p.to || '')) [from, to] = p.from <= p.to ? [p.from, p.to] : [p.to, p.from]
  else { const n = Number(p?.key) || 30; from = back(n - 1); to = localIso() }
  const days = span(from, to)
  // databáze umí nejvýš 800 dní najednou
  if (days > 800) { const d = new Date(`${to}T12:00:00`); d.setDate(d.getDate() - 799); from = localIso(d) }
  return { from, to, days: Math.min(days, 800), cut: days > 800 }
}
export const rangeText = (r) => `${dateText(r.from)} – ${dateText(r.to)}`

export function PeriodPicker({ value, onChange, className = '' }) {
  const r = rangeOf(value)
  const date = { padding: '6px 10px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22', minHeight: 36 }
  return (
    <div className={`flex items-center gap-2 flex-wrap ${className}`} role="group" aria-label="Období">
      {PERIODS.map(([k, label]) => {
        const on = value.key === k
        return (
          <button key={k} type="button" aria-pressed={on} onClick={() => onChange(k === 'vlastni' ? { key: k, from: r.from, to: r.to } : { key: k })}
            className="rounded-btn text-xs font-extrabold cursor-pointer px-3 py-1.5 max-lg:min-h-[40px]" style={{ border: 'none', background: on ? '#1a2e22' : '#f1faf7', color: on ? '#74FB71' : '#1a2e22' }}>{label}</button>
        )
      })}
      {value.key === 'vlastni' && (
        <span className="inline-flex items-center gap-1.5 text-sm flex-wrap">
          <input type="date" aria-label="Od" value={value.from || ''} max={localIso()} onChange={e => onChange({ ...value, from: e.target.value })} className="rounded-btn text-sm outline-none" style={date} />–
          <input type="date" aria-label="Do" value={value.to || ''} max={localIso()} onChange={e => onChange({ ...value, to: e.target.value })} className="rounded-btn text-sm outline-none" style={date} />
        </span>
      )}
      <span className="text-xs" style={{ color: '#6b7280' }}>{rangeText(r)}{r.cut && ' (nejvýš 800 dní najednou)'}</span>
    </div>
  )
}

/** Obrazovka použitá i mimo Marketing (Analýza): bez `range` si drží vlastní období. → [období, volič nebo null] */
export function useOwnPeriod(range) {
  const [p, setP] = useState(DEFAULT_PERIOD)
  const own = useMemo(() => rangeOf(p), [p])
  return [range || own, range ? null : <Card style={{ padding: '12px 16px' }}><PeriodPicker value={p} onChange={setP} /></Card>]
}
