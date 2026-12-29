import { useState, useMemo } from 'react'
import Button from '../../components/ui/Button'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { Pill, inputCls, inputStyle } from '../accounting/crypto/cryptoUi'
import { STATUS, statusOf, BILLING, CHANNEL, lbl, needsCard, NEEDS_CARD_TEXT, fmtDate, fmtKc } from './subscriptionFormat'
import SubCreateModal from './SubCreateModal'

// Předplatitelé: tabulka s filtry (stav, tarif, platba, hledání) → detail (?id=). Ruční založení přes admin RPC.
export default function SubList({ rows, onOpen, onChanged }) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [plan, setPlan] = useState('')
  const [channel, setChannel] = useState('')
  const [onlyOverdue, setOnlyOverdue] = useState(false)
  const [create, setCreate] = useState(false)

  const plans = useMemo(() => [...new Set(rows.map(r => r.plan_name).filter(Boolean))], [rows])
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(s => (!status || s.status === status) && (!plan || s.plan_name === plan)
      && (!channel || s.pay_channel === channel) && (!onlyOverdue || !!s.overdue_since)
      && (!t || [s.number, s.profiles?.full_name, s.profiles?.email, s.profiles?.phone].some(v => String(v || '').toLowerCase().includes(t))))
  }, [rows, q, status, plan, channel, onlyOverdue])

  const sel = (v, set, opts, all) => (
    <select value={v} onChange={e => set(e.target.value)} className={inputCls} style={{ ...inputStyle, width: 'auto' }}>
      <option value="">{all}</option>
      {opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Hledat: číslo, jméno, e-mail, telefon" className={inputCls} style={{ ...inputStyle, maxWidth: 320 }} />
        {sel(status, setStatus, Object.entries(STATUS).map(([k, v]) => [k, v.label]), 'Všechny stavy')}
        {sel(plan, setPlan, plans.map(p => [p, p]), 'Všechny tarify')}
        {sel(channel, setChannel, Object.entries(CHANNEL), 'Všechny platby')}
        <label className="flex items-center gap-1.5 text-sm font-bold cursor-pointer" style={{ color: '#1a2e22' }}>
          <input type="checkbox" checked={onlyOverdue} onChange={e => setOnlyOverdue(e.target.checked)} /> Jen po splatnosti
        </label>
        <div className="ml-auto"><Button green onClick={() => setCreate(true)}>+ Založit ručně</Button></div>
      </div>
      <Table stack="tablet">
        <thead>
          <TRow header><TH>Číslo</TH><TH>Zákazník</TH><TH>Tarif</TH><TH>Stav</TH><TH>Platba</TH><TH>Období</TH><TH>Zaplaceno do</TH><TH>Cena</TH><TH>Obnovení</TH></TRow>
        </thead>
        <tbody>
          {list.map(s => (
            <tr key={s.id} onClick={() => onOpen(s.id)} className="cursor-pointer hover:bg-[#f1faf7]" style={{ borderBottom: '1px solid #d4e8e0' }}>
              <TD mono>{s.number}</TD>
              <TD bold>{s.profiles?.full_name || '—'}<div className="text-xs font-normal" style={{ color: '#6b8c7a' }}>{s.profiles?.email || ''}</div></TD>
              <TD>{s.plan_name}</TD>
              <TD><Pill s={statusOf(s.status)} />{s.overdue_since && <div className="text-xs font-bold" style={{ color: '#b91c1c' }}>po splatnosti od {fmtDate(s.overdue_since)}</div>}
                {needsCard(s) && <div className="text-xs font-bold" data-sub-needs-card style={{ color: '#b91c1c' }}>{NEEDS_CARD_TEXT.toLowerCase()}</div>}</TD>
              <TD>{lbl(BILLING, s.billing)} · {lbl(CHANNEL, s.pay_channel)}</TD>
              <TD>{s.starts_at ? `${fmtDate(s.starts_at)} – ${fmtDate(s.ends_at)}` : '—'}{s.period_no > 1 ? ` (${s.period_no}. rok)` : ''}</TD>
              <TD>{fmtDate(s.paid_until)}</TD>
              <TD>{fmtKc(s.monthly_price)}/měs.</TD>
              <TD>{s.auto_renew ? 'zapnuto' : 'vypnuto'}{s.next_plan_code ? ` → ${String(s.next_plan_code).toUpperCase()}` : ''}</TD>
            </tr>
          ))}
          {list.length === 0 && <TRow><TD colSpan={9}>{rows.length ? 'Filtru neodpovídá žádné předplatné.' : 'Zatím žádné předplatné.'}</TD></TRow>}
        </tbody>
      </Table>
      {create && <SubCreateModal onClose={() => setCreate(false)} onDone={(id) => { setCreate(false); onChanged(); if (id) onOpen(id) }} />}
    </div>
  )
}
