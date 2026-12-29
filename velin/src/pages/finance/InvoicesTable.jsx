import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import { SelectAllCheckbox, RowCheckbox } from '../../components/ui/BulkActionsBar'
import { TAB_ROW } from '../accounting/FinanceAStack'
import { isGearBooking } from '../../lib/bookingKind'
import { isTestInvoice, isVoidInvoice } from '../../lib/revenueUtils'
import { czk, dateText } from '../../lib/format'
import { invoiceType, invoiceStatus, invoiceCustomerName } from './invoiceLabels'

const Tag = ({ title, color, children }) => <span title={title} className="font-extrabold" style={{ color, fontSize: 12 }}>{children}</span>
const Act = ({ color = '#1a2e22', onClick, disabled, children }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="rounded-btn text-xs font-extrabold cursor-pointer whitespace-nowrap disabled:opacity-50 max-lg:min-h-[40px] max-lg:text-sm"
    style={{ color, background: '#f1faf7', border: 'none', padding: '4px 9px' }}>{children}</button>
)

/** Tabulka dokladů. `actions` = { open, print, download, send, cancel }; `busy` = id dokladu, kde akce právě běží. */
export default function InvoicesTable({ rows, selectedIds, setSelectedIds, actions, busy }) {
  return (
    <Table stack="tablet" className="lg:max-2xl:[&_td]:!px-2 lg:max-2xl:[&_th]:!px-2">
      <thead>
        <TRow header>
          <TH><SelectAllCheckbox items={rows} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TH>
          <TH>Číslo</TH><TH>Druh</TH><TH>Zákazník</TH><TH>Motorka</TH><TH>Částka</TH><TH>Vystavení</TH><TH>Splatnost</TH><TH>Stav</TH><TH>Akce</TH>
        </TRow>
      </thead>
      <tbody>
        {rows.map(inv => {
          const t = invoiceType(inv.type), st = invoiceStatus(inv.status), b = inv.bookings, note = inv.type === 'credit_note', off = busy === inv.id
          return (
            <tr key={inv.id} onClick={() => actions.open(inv)} className={`cursor-pointer hover:bg-[#f1faf7] transition-colors ${TAB_ROW}`}
              style={{ borderBottom: '1px solid #d4e8e0', background: selectedIds.has(inv.id) ? '#fef9c3' : undefined }}>
              <TD><RowCheckbox id={inv.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TD>
              <TD mono bold>
                <div className="flex items-center gap-1 whitespace-nowrap max-lg:justify-end">
                  {inv.number || '—'}
                  {(inv.source === 'sos' || !!b?.sos_incident_id) && <Tag title="Doklad k SOS" color="#dc2626">SOS</Tag>}
                  {Array.isArray(b?.modification_history) && b.modification_history.length > 0 && <Tag title="Rezervace byla upravená" color="#b45309">MOD</Tag>}
                  {isTestInvoice(inv) && <Tag title="Testovací rezervace nebo účet — do součtů se nepočítá" color="#6b7280">TEST</Tag>}
                </div>
              </TD>
              <TD><span title={t.label} className="whitespace-nowrap"><Badge label={t.short} color={t.color} bg={t.bg} /></span></TD>
              <TD>{invoiceCustomerName(inv)}</TD>
              <TD>{b?.motorcycles?.model || (isGearBooking(b) ? 'Jen výbava' : '—')}</TD>
              <TD bold color={note ? '#dc2626' : inv.status === 'paid' ? '#1a8a18' : undefined}>
                <span className="whitespace-nowrap">{czk(note ? -Math.abs(inv.total) : inv.total)}</span>
                {Number(inv.tax_amount) !== 0 && inv.tax_amount != null && <div className="text-xs font-semibold" style={{ color: '#6b7280' }}>z toho DPH {czk(inv.tax_amount)}</div>}
              </TD>
              <TD>{dateText(inv.issue_date)}</TD>
              <TD>{dateText(inv.due_date)}</TD>
              <TD><Badge label={st.label} color={st.color} bg={st.bg} /></TD>
              <TD className="mg-stack-full">
                <div className="flex gap-1 flex-wrap max-lg:justify-end lg:min-w-[172px]" onClick={e => e.stopPropagation()}>
                  <Act color="#2563eb" onClick={() => actions.open(inv)}>Náhled</Act>
                  <Act disabled={off} onClick={() => actions.print(inv)}>Tisk</Act>
                  <Act disabled={off} onClick={() => actions.download(inv)}>Stáhnout</Act>
                  <Act disabled={off} onClick={() => actions.send(inv)}>E-mail</Act>
                  {!isVoidInvoice(inv) && <Act color="#dc2626" disabled={off} onClick={() => actions.cancel(inv)}>Storno</Act>}
                </div>
              </TD>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}
