import Card from '../../components/ui/Card'
import { localIso } from '../../lib/localDate'
import { dateText } from '../../lib/format'

// Období návštěvnosti: jeden konkrétní den, týden, měsíc nebo rok a šipky na předchozí / další
// (majitel 2026-12-29: ne součet za posledních X dní, ale „daný den, týden a tak dále“).
// Hodnota: { unit, at } — at = kterýkoli den v období; { unit: 'vlastni', from, to }.
export const UNITS = [['den', 'Den'], ['tyden', 'Týden'], ['mesic', 'Měsíc'], ['rok', 'Rok'], ['vlastni', 'Vlastní']]
const at12 = iso => new Date(`${iso}T12:00:00`)
export const addDays = (iso, n) => { const d = at12(iso); d.setDate(d.getDate() + n); return localIso(d) }
export const daysIn = r => Math.round((at12(r.to) - at12(r.from)) / 86400000) + 1
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Období → { from, to } (oba dny včetně, místní čas). Databáze umí nejvýš 800 dní najednou. */
export function rangeOf(p) {
  if (p.unit === 'vlastni') {
    const ok = DAY.test(p.from || '') && DAY.test(p.to || ''), [from, to] = !ok ? [localIso(), localIso()] : p.from <= p.to ? [p.from, p.to] : [p.to, p.from]
    return daysIn({ from, to }) > 800 ? { from: addDays(to, -799), to } : { from, to }
  }
  const d = at12(p.at), y = d.getFullYear(), m = d.getMonth()
  if (p.unit === 'tyden') { const from = addDays(p.at, -((d.getDay() + 6) % 7)); return { from, to: addDays(from, 6) } }
  if (p.unit === 'mesic') return { from: localIso(new Date(y, m, 1)), to: localIso(new Date(y, m + 1, 0)) }
  if (p.unit === 'rok') return { from: `${y}-01-01`, to: `${y}-12-31` }
  return { from: p.at, to: p.at }
}

/** O jedno období zpět / dopředu. */
export function shift(p, n) {
  const d = at12(p.at)
  if (p.unit === 'mesic') return { ...p, at: localIso(new Date(d.getFullYear(), d.getMonth() + n, 1)) }
  if (p.unit === 'rok') return { ...p, at: `${d.getFullYear() + n}-01-01` }
  return { ...p, at: addDays(p.at, n * (p.unit === 'tyden' ? 7 : 1)) }
}

/** „dnes, úterý 29. 12. 2026“ · „tento týden, 28. 12. 2026 – 3. 1. 2027“ · „prosinec 2026“ · „2026“ */
export function titleOf(p) {
  const r = rangeOf(p), d = at12(r.from), now = localIso()
  if (p.unit === 'den') return `${{ [now]: 'dnes, ', [addDays(now, -1)]: 'včera, ' }[p.at] || ''}${d.toLocaleDateString('cs-CZ', { weekday: 'long' })} ${dateText(d)}`
  if (p.unit === 'mesic') return d.toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' })
  if (p.unit === 'rok') return String(d.getFullYear())
  return `${p.unit === 'tyden' && r.from <= now && now <= r.to ? 'tento týden, ' : ''}${dateText(d)} – ${dateText(at12(r.to))}`
}

const field = { padding: '6px 10px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22', minHeight: 36 }
const Btn = ({ on, dark, ...p }) => <button type="button" aria-pressed={on} className="rounded-btn text-xs font-extrabold cursor-pointer px-3 py-1.5 max-lg:min-h-[40px]" {...p}
  style={{ border: 'none', background: on ? '#1a2e22' : '#f1faf7', color: on ? '#74FB71' : '#1a2e22', opacity: p.disabled ? 0.35 : 1 }} />

export function VisitPeriodPicker({ value, onChange }) {
  const r = rangeOf(value), today = localIso(), own = value.unit === 'vlastni'
  const pick = unit => onChange(unit === 'vlastni' ? { unit, from: r.from, to: r.to < today ? r.to : today, at: value.at } : { unit, at: r.from <= today && today <= r.to ? today : r.from })
  return (
    <Card style={{ padding: '12px 16px' }}>
      <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Období">
        {UNITS.map(([k, label]) => <Btn key={k} on={value.unit === k} onClick={() => pick(k)}>{label}</Btn>)}
      </div>
      <div className="flex items-center gap-2 flex-wrap mt-3">
        {own ? <>
          <input type="date" aria-label="Od" value={value.from || ''} max={today} onChange={e => onChange({ ...value, from: e.target.value })} className="rounded-btn text-sm outline-none" style={field} />
          <span>–</span>
          <input type="date" aria-label="Do" value={value.to || ''} max={today} onChange={e => onChange({ ...value, to: e.target.value })} className="rounded-btn text-sm outline-none" style={field} />
        </> : <>
          <Btn aria-label="Předchozí" title="Předchozí" onClick={() => onChange(shift(value, -1))}>◀</Btn>
          <b className="text-base" style={{ color: '#0f1a14' }}>{titleOf(value)}</b>
          <Btn aria-label="Další" title="Další" disabled={r.to >= today} onClick={() => onChange(shift(value, 1))}>▶</Btn>
          {!(r.from <= today && today <= r.to) && <Btn onClick={() => onChange({ ...value, at: today })}>Dnes</Btn>}
        </>}
      </div>
    </Card>
  )
}
