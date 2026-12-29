import { useEffect, useState } from 'react'
import Button from '../ui/Button'
import { staffErr } from '../../lib/staffError'
import { DUE_STATE, fmtKm, dueText, tomorrowIso, fetchBigServiceChecks } from '../../lib/serviceBook'
import { TASK_BY_ID } from './serviceCatalog'
import { computeBundle, planServiceBundle } from '../../lib/serviceBundle'

/**
 * Doporučený SPOLEČNÝ servis motorky: vše po termínu + vše do 1 000 km (sdružení, ne po drobkách).
 * Jedno tlačítko založí jeden plánovaný servisní záznam na vybraný den (úkon lze odškrtnout). Je-li mezi úkony
 * velký servis, přidají se i body kontroly bez km intervalu (brzdová kapalina, baterie…).
 */
export default function ServiceBundleBox({ moto, due, onPlanned, unitLabel = 'km' }) {
  const bundle = computeBundle(due)
  const [excluded, setExcluded] = useState(new Set())
  const [date, setDate] = useState(tomorrowIso())
  const [checks, setChecks] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const chosen = (bundle?.items || []).filter(r => !excluded.has(r.schedule_id))
  const big = chosen.some(r => r.task_key === 'full_service')
  useEffect(() => {
    if (!big) return
    let on = true
    fetchBigServiceChecks(moto.id).then(c => { if (on) setChecks(c) }).catch(() => {})
    return () => { on = false }
  }, [big, moto.id])
  if (!bundle) return null
  const toggle = (id) => setExcluded(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const extra = checks.filter(c => !chosen.some(r => r.task_key && r.task_key === c.task_key)).map(c => TASK_BY_ID[c.task_key]?.label || c.description)

  async function plan() {
    if (chosen.length === 0) return
    setBusy(true); setErr(null)
    try { const r = await planServiceBundle(moto.id, chosen, { date }); if (r) onPlanned?.() } catch (e) { setErr(staffErr(e)) } finally { setBusy(false) }
  }

  return (
    <div className="rounded-lg mb-3" style={{ background: bundle.overdue ? '#fef2f2' : '#fffbeb', border: `2px solid ${bundle.overdue ? '#fca5a5' : '#fde68a'}`, padding: 12 }}>
      <div className="flex items-center gap-3 flex-wrap mb-2">
        <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: bundle.overdue ? '#dc2626' : '#b45309' }}>Příští servis — provést společně</span>
        <span className="text-sm" style={{ color: '#1a2e22' }}>{bundle.overdue ? 'po termínu, co nejdříve' : <>nejpozději při <b>{fmtKm(bundle.km, unitLabel)}</b></>}</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-1 mb-2">
        {bundle.items.map(r => {
          const st = DUE_STATE[r.state]
          const on = !excluded.has(r.schedule_id)
          return (
            <label key={r.schedule_id} className="flex items-center gap-2 cursor-pointer rounded text-sm px-1.5 py-[3px] max-lg:py-1.5 max-md:flex-wrap max-md:gap-y-0" style={{ background: on ? '#fff' : '#f3f4f6', border: `1px solid ${st.border}` }}>
              <input type="checkbox" checked={on} onChange={() => toggle(r.schedule_id)} style={{ accentColor: '#16a34a' }} />
              <span className="font-bold flex-1 max-md:basis-[calc(100%-36px)]" style={{ color: on ? '#0f1a14' : '#9ca3af' }}>{r.label}</span>
              <span className="text-xs max-md:pl-7" style={{ color: st.color }}>{dueText(r, unitLabel)}</span>
            </label>
          )
        })}
      </div>
      {big && extra.length > 0 && <div className="text-xs mb-2" style={{ color: '#1a2e22' }}><b>Při velkém servisu se navíc zkontroluje:</b> {extra.join(', ')}</div>}
      <div className="flex items-center gap-2 flex-wrap">
        <label className="flex items-center gap-2 text-xs font-bold" style={{ color: '#1a2e22' }}>Den servisu:
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="rounded text-sm outline-none" style={{ padding: '4px 8px', background: '#fff', border: '1px solid #d4e8e0' }} /></label>
        <Button small green onClick={plan} disabled={busy || !date || chosen.length === 0}>{busy ? 'Plánuji…' : `Naplánovat společný servis (${chosen.length})`}</Button>
        {err && <span className="text-xs" style={{ color: '#dc2626' }}>{err}</span>}
        <span className="text-xs ml-auto max-md:ml-0" style={{ color: '#6b7280' }}>Založí jeden servisní záznam. Od zvoleného dne je motorka v servisu a nejde půjčit.</span>
      </div>
    </div>
  )
}
