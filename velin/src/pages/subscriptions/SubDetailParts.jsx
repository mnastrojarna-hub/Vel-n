import { Link } from 'react-router-dom'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { PAY_KIND, PAY_STATUS, DEBT_KIND, DEBT_STATUS, REFUND_REASON, REFUND_STATUS, CHANNEL, CONFLICT, BILLING, eventLabel, ruleLabel, fmtDate, fmtDT, fmtKc } from './subscriptionFormat'
import { STATUS_LABELS } from '../booking/bookingConstants'
import { DebtActions, RefundActions } from './SubRowActions'
import SubCryptoRefund from './SubCryptoRefund'

// Tabulky detailu předplatitele.
export function Section({ title, children }) {
  return (
    <div>
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>{title}</h3>
      {children}
    </div>
  )
}

const empty = (cols, text) => <TRow><TD colSpan={cols}>{text}</TD></TRow>

export function PaymentsTable({ rows }) {
  return (
    <Table stack>
      <thead><TRow header><TH>Druh</TH><TH>Období</TH><TH>Částka</TH><TH>Stav</TH><TH>Splatnost</TH><TH>Zaplaceno</TH><TH>Způsob</TH></TRow></thead>
      <tbody>
        {rows.map(p => (
          <tr key={p.id} style={{ borderBottom: '1px solid #d4e8e0' }}>
            <TD>{PAY_KIND[p.kind] || p.kind}{p.seq ? ` ${p.seq}/12` : ''}</TD>
            <TD>{p.period_no ? `${p.period_no}. rok` : '—'}</TD>
            <TD bold color={p.status === 'refunded' ? '#b91c1c' : undefined}>{fmtKc(p.amount)}</TD>
            <TD>{PAY_STATUS[p.status] || p.status}</TD>
            <TD>{fmtDate(p.due_date)}</TD>
            <TD>{fmtDT(p.paid_at)}</TD>
            <TD>{CHANNEL[p.method] || (p.method === 'cash' ? 'Hotově' : p.method) || '—'}{p.order_id ? ' · objednávka' : ''}</TD>
          </tr>
        ))}
        {rows.length === 0 && empty(7, 'Zatím žádná platba')}
      </tbody>
    </Table>
  )
}

export function BookingsTable({ rows }) {
  return (
    <Table stack>
      <thead><TRow header><TH>Rezervace</TH><TH>Motorka</TH><TH>Termín</TH><TH>Stav</TH><TH>Běžná cena</TH><TH>Doplaceno</TH><TH>Pozn.</TH></TRow></thead>
      <tbody>
        {rows.map(b => (
          <tr key={b.id} style={{ borderBottom: '1px solid #d4e8e0' }}>
            <TD mono><Link to={`/rezervace/${b.id}`} style={{ color: '#2563eb', fontWeight: 800 }}>#{String(b.id).slice(-8).toUpperCase()}</Link></TD>
            <TD>{b.motorcycles?.model || '—'} {b.motorcycles?.spz || ''}</TD>
            <TD>{fmtDate(b.start_date)} – {fmtDate(b.end_date)}</TD>
            <TD>{STATUS_LABELS?.[b.status] || b.status}</TD>
            <TD>{fmtKc(b.subscription_list_price)}</TD>
            <TD>{Number(b.total_price) > 0 ? fmtKc(b.total_price) : '0 Kč'}{b.subscription_extra_days ? ` · ${b.subscription_extra_days} dní navíc` : ''}</TD>
            <TD>
              {b.subscription_conflict && <span className="font-bold" style={{ color: '#b91c1c' }}>{CONFLICT[b.subscription_conflict] || b.subscription_conflict}</span>}
              {b.subscription_pause_counts && <span style={{ color: '#b45309' }}> · pauza běží (pozdní změna)</span>}
            </TD>
          </tr>
        ))}
        {rows.length === 0 && empty(7, 'Žádné výpůjčky')}
      </tbody>
    </Table>
  )
}

export function DebtsTable({ rows, sub, onChanged }) {
  return (
    <Table stack>
      <thead><TRow header><TH>Druh</TH><TH>Částka</TH><TH>Splatnost</TH><TH>Stav</TH><TH>Akce</TH></TRow></thead>
      <tbody>
        {rows.map(d => (
          <tr key={d.id} style={{ borderBottom: '1px solid #d4e8e0' }}>
            <TD>{DEBT_KIND[d.kind] || d.kind}{d.note ? <div className="text-xs" style={{ color: '#6b8c7a' }}>{d.note}</div> : null}</TD>
            <TD bold>{fmtKc(d.amount)}</TD>
            <TD>{fmtDate(d.due_date)}</TD>
            <TD>{DEBT_STATUS[d.status] || d.status}{d.paid_at ? ` ${fmtDT(d.paid_at)}` : ''}</TD>
            <TD><DebtActions debt={d} sub={sub} onChanged={onChanged} /></TD>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}

export function RefundsTable({ rows, onChanged }) {
  return (
    <Table stack>
      <thead><TRow header><TH>Důvod</TH><TH>Částka</TH><TH>Kam</TH><TH>Stav</TH><TH>Vznik</TH><TH>Akce</TH></TRow></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id} style={{ borderBottom: '1px solid #d4e8e0' }}>
            <TD>{REFUND_REASON[r.reason] || r.reason}{r.note ? <div className="text-xs" style={{ color: '#6b8c7a' }}>{r.note}</div> : null}</TD>
            <TD bold>{fmtKc(r.amount)}</TD>
            <TD>{CHANNEL[r.method] || r.method}{r.bank_account ? ` · ${r.bank_account}` : ''}
              <SubCryptoRefund refund={r} />
              {r.method === 'bank' && !r.bank_account && <div className="text-xs font-bold" style={{ color: '#b45309' }}>číslo účtu chybí</div>}
            </TD>
            <TD>{REFUND_STATUS[r.status] || r.status}{r.sent_at ? ` ${fmtDT(r.sent_at)}` : ''}</TD>
            <TD>{fmtDT(r.created_at)}</TD>
            <TD><RefundActions refund={r} onChanged={onChanged} /></TD>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}

function eventDetail(e) {
  const d = e.data || {}
  const parts = []
  if (d.note) parts.push(d.note)
  if (d.amount != null) parts.push(fmtKc(d.amount))
  if (d.fields) parts.push(Object.entries(d.fields).map(([k, v]) => `${k}: ${v}`).join(', '))
  if (d.plan || d.plan_code) parts.push(String(d.plan || d.plan_code).toUpperCase())
  if (d.next_billing) parts.push(`další období: ${BILLING[d.next_billing] || d.next_billing}`)
  if (d.method) parts.push(CHANNEL[d.method] || (d.method === 'cash' ? 'hotově' : d.method))
  if (Array.isArray(d.overridden) && d.overridden.length) parts.push(`přebito: ${d.overridden.map(ruleLabel).join(' ')}`)
  if (d.revived) parts.push('předplatné obnoveno')
  return parts.join(' · ')
}

export function EventsList({ rows }) {
  if (!rows.length) return <div className="text-sm" style={{ color: '#6b8c7a' }}>Žádné události</div>
  return (
    <div className="space-y-1" style={{ maxHeight: 360, overflowY: 'auto' }}>
      {rows.map(e => (
        <div key={e.id} className="flex flex-wrap gap-x-2 text-sm" style={{ padding: '4px 8px', background: '#f8fafc', borderRadius: 8, color: '#1a2e22' }}>
          <span className="font-mono text-xs" style={{ color: '#6b8c7a', minWidth: 120 }}>{fmtDT(e.created_at)}</span>
          <strong>{eventLabel(e.type)}</strong>
          {e.booking_id && <Link to={`/rezervace/${e.booking_id}`} style={{ color: '#2563eb', fontWeight: 700 }}>#{String(e.booking_id).slice(-8).toUpperCase()}</Link>}
          <span style={{ color: '#475569' }}>{eventDetail(e)}</span>
          {e.notify && <span className="text-xs" style={{ color: e.processed_at ? '#15803d' : '#b45309' }}>{e.processed_at ? '✉ odesláno' : '✉ čeká'}</span>}
        </div>
      ))}
    </div>
  )
}
