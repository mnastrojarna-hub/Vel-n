import { Link } from 'react-router-dom'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { PAY_KIND, PAY_STATUS, DEBT_KIND, DEBT_STATUS, REFUND_REASON, REFUND_STATUS, METHOD, conflictLabel, eventLabel, eventDetail, extraDaysText, lbl, fmtDate, fmtDT, fmtKc } from './subscriptionFormat'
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
            <TD>{lbl(PAY_KIND, p.kind, 'Jiná platba')}{p.seq ? ` ${p.seq}/12` : ''}</TD>
            <TD>{p.period_no ? `${p.period_no}. rok` : '—'}</TD>
            <TD bold color={p.status === 'refunded' ? '#b91c1c' : undefined}>{fmtKc(p.amount)}</TD>
            <TD>{lbl(PAY_STATUS, p.status, 'Jiný stav')}</TD>
            <TD>{fmtDate(p.due_date)}</TD>
            <TD>{fmtDT(p.paid_at)}</TD>
            <TD>{lbl(METHOD, p.method, 'Jiný způsob')}{p.order_id ? ' · objednávka' : ''}</TD>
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
            <TD>{STATUS_LABELS?.[b.status] || 'Jiný stav'}</TD>
            <TD>{fmtKc(b.subscription_list_price)}</TD>
            <TD>{Number(b.total_price) > 0 ? fmtKc(b.total_price) : '0 Kč'}{b.subscription_extra_days ? ` · ${extraDaysText(b.subscription_extra_days, b.subscription_extra_waived)}` : ''}</TD>
            <TD>
              {b.subscription_conflict && <span className="font-bold" style={{ color: '#b91c1c' }}>{conflictLabel(b.subscription_conflict)}</span>}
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
            <TD>{lbl(DEBT_KIND, d.kind, 'Jiná pohledávka')}{d.note ? <div className="text-xs" style={{ color: '#6b8c7a' }}>{d.note}</div> : null}</TD>
            <TD bold>{fmtKc(d.amount)}</TD>
            <TD>{fmtDate(d.due_date)}</TD>
            <TD>{lbl(DEBT_STATUS, d.status, 'Jiný stav')}{d.paid_at ? ` ${fmtDT(d.paid_at)}` : ''}</TD>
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
            <TD>{lbl(REFUND_REASON, r.reason, 'Jiný důvod')}{r.note ? <div className="text-xs" style={{ color: '#6b8c7a' }}>{r.note}</div> : null}</TD>
            <TD bold>{fmtKc(r.amount)}</TD>
            <TD>{lbl(METHOD, r.method, 'Jiný způsob')}{r.bank_account ? ` · ${r.bank_account}` : ''}
              <SubCryptoRefund refund={r} />
              {r.method === 'bank' && !r.bank_account && <div className="text-xs font-bold" style={{ color: '#b45309' }}>číslo účtu chybí</div>}
            </TD>
            <TD>{lbl(REFUND_STATUS, r.status, 'Jiný stav')}{r.sent_at ? ` ${fmtDT(r.sent_at)}` : ''}</TD>
            <TD>{fmtDT(r.created_at)}</TD>
            <TD><RefundActions refund={r} onChanged={onChanged} /></TD>
          </tr>
        ))}
      </tbody>
    </Table>
  )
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
