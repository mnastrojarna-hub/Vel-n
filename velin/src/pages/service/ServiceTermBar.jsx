import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { staffErr } from '../../lib/staffError'
import { fmtDate, todayIso, tomorrowIso } from '../../lib/serviceBook'
import { isPlanOnly, confirmTerm, releaseTerm } from '../../lib/serviceTerm'

const inputStyle = { padding: '6px 10px', background: '#fff', border: '1px solid #d4e8e0' }

const daysBetween = (a, b) => Math.max(0, Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000))
const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE') }

/** Pruh s termínem u naplánovaného servisu: potvrdit / upravit termín (s kontrolou rezervací), nebo dny zase uvolnit. */
export default function ServiceTermBar({ log, onChanged }) {
  const plan = isPlanOnly(log)
  const day = (log.service_date || '').slice(0, 10)
  const last = (log.scheduled_date || '').slice(0, 10) || day
  // uplynulý plán nabídne zítřek a zachová délku servisu
  const firstFrom = day < todayIso() ? tomorrowIso() : day
  const firstTo = day < todayIso() ? addDays(firstFrom, daysBetween(day, last)) : last
  const [from, setFrom] = useState(firstFrom)
  const [to, setTo] = useState(firstTo)
  const [edit, setEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => { setFrom(firstFrom); setTo(firstTo); setRes(null); setErr(null); setEdit(false) }, [log.id, firstFrom, firstTo])

  if (!('term_confirmed_at' in log) || log.status !== 'pending' || log.completed_date) return null

  const changeFrom = (v) => { setFrom(v); if (!to || to < v) setTo(v); setRes(null) }
  async function run(fn) {
    setBusy(true); setErr(null)
    try { await fn() } catch (e) { setErr(staffErr(e)) } finally { setBusy(false) }
  }
  const confirm = () => run(async () => {
    const r = await confirmTerm(log, from, to)
    if (r.ok) { setRes(null); onChanged?.() } else setRes(r)
  })
  const release = () => run(async () => { await releaseTerm(log); onChanged?.() })

  const past = plan && day < todayIso()
  const c = plan ? (past ? { bg: '#fef2f2', br: '#fca5a5', fg: '#b91c1c' } : { bg: '#fffbeb', br: '#fde68a', fg: '#b45309' }) : { bg: '#f0fdf4', br: '#86efac', fg: '#15803d' }
  const range = day === last ? fmtDate(day) : `${fmtDate(day)} – ${fmtDate(last)}`

  return (
    <div className="p-3 rounded-lg mb-2" style={{ background: c.bg, border: `1px solid ${c.br}` }}>
      <div className="flex items-center gap-2 flex-wrap">
        <div className="text-sm flex-1 min-w-[220px]" style={{ color: '#1a2e22' }}>
          <span className="font-extrabold" style={{ color: c.fg }}>
            {plan ? (past ? `Plánovaný termín ${range} uplynul.` : `Plán na ${range}.`) : `${log.is_urgent ? 'Urgentní servis' : 'Termín potvrzen'}: ${range}.`}
          </span>{' '}
          {plan ? 'Motorka se dál půjčuje, dokud termín nepotvrdíte.' : 'V tyto dny si motorku nikdo nepůjčí a první den se přepne do servisu.'}
        </div>
        {!plan && !edit && <Button small onClick={() => setEdit(true)} disabled={busy}>Změnit termín</Button>}
        {!plan && !log.is_urgent && !edit && <Button small onClick={release} disabled={busy}>{busy ? 'Ukládám…' : 'Uvolnit pro půjčování'}</Button>}
      </div>
      {(plan || edit) && (
        <div className="flex items-end gap-2 flex-wrap mt-2">
          <label className="text-xs font-bold" style={{ color: '#1a2e22' }}>Servis od<br />
            <input type="date" value={from} min={todayIso()} onChange={e => changeFrom(e.target.value)} className="rounded-btn text-sm outline-none" style={inputStyle} /></label>
          <label className="text-xs font-bold" style={{ color: '#1a2e22' }}>do<br />
            <input type="date" value={to} min={from || todayIso()} onChange={e => { setTo(e.target.value); setRes(null) }} className="rounded-btn text-sm outline-none" style={inputStyle} /></label>
          <Button small green onClick={confirm} disabled={busy || !from || from < todayIso()}>{busy ? 'Kontroluji rezervace…' : from === todayIso() ? 'Potvrdit a zahájit dnes' : 'Potvrdit termín'}</Button>
          {edit && <Button small onClick={() => { setEdit(false); setFrom(firstFrom); setTo(firstTo); setRes(null) }} disabled={busy}>Zpět</Button>}
        </div>
      )}
      {res && (
        <div className="mt-2 p-2 rounded text-sm" style={{ background: '#fff', border: '1px solid #fca5a5', color: '#1a2e22' }}>
          <div className="font-bold" style={{ color: '#b91c1c' }}>{res.message}</div>
          {(res.conflicts || []).map(b => <div key={b.booking_id}>{b.customer || 'Zákazník'}: {fmtDate(b.from)} – {fmtDate(b.to)}</div>)}
          {res.next_from && (
            <div className="flex items-center gap-2 flex-wrap mt-1">
              <span>Nejbližší volný termín: <b>{res.next_from === res.next_to ? fmtDate(res.next_from) : `${fmtDate(res.next_from)} – ${fmtDate(res.next_to)}`}</b></span>
              <Button small onClick={() => { setFrom(res.next_from); setTo(res.next_to); setRes(null) }}>Použít tento termín</Button>
            </div>
          )}
        </div>
      )}
      {err && <div className="text-sm mt-2" style={{ color: '#dc2626' }}>{err}</div>}
    </div>
  )
}
