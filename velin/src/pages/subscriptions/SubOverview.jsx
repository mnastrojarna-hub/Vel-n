import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import { listPayments, listDebts, listRefunds } from './subscriptionApi'
import { LoadError } from '../../components/ui/States'
import { statusOf, loadErrText, fmtKc, fmtDate, monthlyValue, daysTo } from './subscriptionFormat'
import { Pill } from '../accounting/crypto/cryptoUi'

// Přehled: počty podle stavu, měsíční pravidelný příjem, končící do 30 dnů, po splatnosti, tržby z předplatného
// (zvlášť od výpůjček — výpůjčky za 0 Kč do tržeb nevstupují), otevřené pohledávky a vratky.
function Tile({ label, value, sub, tone, onClick }) {
  return (
    <button type="button" onClick={onClick} className="text-left rounded-card cursor-pointer"
      style={{ padding: 14, background: tone === 'bad' ? '#fee2e2' : tone === 'warn' ? '#fef3c7' : '#fff', border: '1px solid #d4e8e0', minWidth: 0 }}>
      <div className="text-xs font-extrabold uppercase tracking-wide" style={{ color: '#6b8c7a' }}>{label}</div>
      <div className="font-black" style={{ fontSize: 22, color: '#0f1a14' }}>{value}</div>
      {sub && <div className="text-xs" style={{ color: '#475569' }}>{sub}</div>}
    </button>
  )
}

export default function SubOverview({ rows, onOpen, onTab, tick }) {
  // null = nenačteno → dlaždice ukáže „—“, ne nulu
  const [rev, setRev] = useState(null)
  const [debt, setDebt] = useState(null)
  const [refunds, setRefunds] = useState(null)
  const [failed, setFailed] = useState({})
  const [again, setAgain] = useState(0)

  useEffect(() => {
    const note = (what, r) => setFailed(f => ({ ...f, [what]: r.ok ? null : loadErrText(r) }))
    const now = new Date()
    const y0 = new Date(now.getFullYear(), 0, 1)
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1)
    listPayments(y0.toISOString()).then(r => {
      note('tržby', r)
      if (!r.ok) return
      let month = 0, year = 0
      for (const p of r.data || []) { year += Number(p.amount || 0); if (Date.parse(p.paid_at) >= m0.getTime()) month += Number(p.amount || 0) }
      setRev({ month, year })
    })
    listDebts().then(r => { note('pohledávky', r); if (r.ok) { const open = (r.data || []).filter(d => d.status === 'open'); setDebt({ count: open.length, sum: open.reduce((a, d) => a + Number(d.amount || 0), 0) }) } })
    listRefunds().then(r => { note('vratky', r); if (r.ok) setRefunds((r.data || []).filter(x => x.status === 'pending' || x.status === 'failed').length) })
  }, [tick, again])
  const bad = Object.keys(failed).filter(k => failed[k])

  const by = (st) => rows.filter(s => s.status === st)
  const active = by('active')
  const mrr = [...active, ...by('suspended')].reduce((a, s) => a + monthlyValue(s), 0)
  const ending = active.filter(s => { const d = daysTo(s.ends_at); return d != null && d >= 0 && d <= 30 })
  const overdue = rows.filter(s => s.overdue_since && ['active', 'suspended'].includes(s.status))
  const plans = {}
  for (const s of active) plans[s.plan_name] = (plans[s.plan_name] || 0) + 1

  return (
    <div className="space-y-5">
      <LoadError error={bad.length ? failed[bad[0]] : null} onRetry={() => setAgain(x => x + 1)} what={bad.join(', ')} />
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
        <Tile label="Aktivní" value={active.length} sub={Object.entries(plans).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'} onClick={() => onTab('Předplatitelé')} />
        <Tile label="Čeká na platbu" value={by('pending').length} onClick={() => onTab('Předplatitelé')} />
        <Tile label="Po splatnosti" value={overdue.length} tone={overdue.length ? 'warn' : null} onClick={() => onTab('Předplatitelé')} />
        <Tile label="Pozastavená" value={by('suspended').length} tone={by('suspended').length ? 'bad' : null} onClick={() => onTab('Předplatitelé')} />
        <Tile label="Zesplatněná" value={by('defaulted').length} tone={by('defaulted').length ? 'bad' : null} onClick={() => onTab('Pohledávky')} />
        <Tile label="Měsíční pravidelný příjem" value={fmtKc(mrr)} sub="aktivní + pozastavená (roční / 12)" />
        <Tile label="Tržby z předplatného" value={fmtKc(rev?.month)} sub={`tento měsíc · letos ${fmtKc(rev?.year)}`} />
        <Tile label="Otevřené pohledávky" value={debt?.count ?? '—'} sub={fmtKc(debt?.sum)} tone={debt?.count ? 'bad' : null} onClick={() => onTab('Pohledávky')} />
        <Tile label="Vratky k vyřízení" value={refunds ?? '—'} tone={refunds ? 'bad' : null} onClick={() => onTab('Vratky')} />
      </div>
      <Card>
        <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Končí do 30 dnů ({ending.length})</h3>
        {ending.length === 0 ? <div className="text-sm" style={{ color: '#6b8c7a' }}>V příštích 30 dnech nekončí žádné předplatné.</div> : (
          <div className="space-y-1.5">
            {ending.sort((a, b) => String(a.ends_at).localeCompare(String(b.ends_at))).map(s => (
              <button key={s.id} onClick={() => onOpen(s.id)} className="w-full flex flex-wrap items-center gap-2 text-left rounded-btn cursor-pointer"
                style={{ padding: '6px 10px', background: '#f1faf7', border: 'none', fontSize: 13, color: '#1a2e22' }}>
                <strong>{s.profiles?.full_name || '—'}</strong>
                <span className="font-mono">{s.number}</span>
                <Pill s={statusOf(s.status)} />
                <span>{s.plan_name}</span>
                <span style={{ color: '#6b8c7a' }}>končí {fmtDate(s.ends_at)}</span>
                <span className="font-bold" style={{ color: s.auto_renew ? '#15803d' : '#b45309' }}>{s.auto_renew ? (s.renewal_paid_at ? 'obnovení zaplaceno' : 'obnoví se') : 'neobnoví se'}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
