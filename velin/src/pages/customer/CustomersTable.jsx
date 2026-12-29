// Tabulka zákazníků na desktopu (telefon a tablet = karty, CustomerListMobile.jsx).
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import Badge from '../../components/ui/Badge'
import DocsStatusPills from '../../components/DocsStatusPills'
import AppInstallBadge from '../../components/AppInstallBadge'
import { dateText } from '../../lib/format'
import { STATS_HINT } from './customersQuery'
import { statText, BookingCount, SourceTag } from './customerListParts'

const box = { width: 16, height: 16 }
const Hint = ({ children }) => <span title={STATS_HINT} style={{ cursor: 'help' }}>{children}</span>

export default function CustomersTable({ customers, selected, appInstalls, docsProps, stats, onOpen, onToggle, onToggleAll }) {
  return (
    <Table className="[&_th]:!px-[9px] [&_td]:!px-[9px]">
      <thead>
        <TRow header>
          <TH>
            <input type="checkbox" className="accent-[#1a8a18] cursor-pointer" style={box}
              checked={customers.length > 0 && customers.every(c => selected.has(c.id))} onChange={e => onToggleAll(e.target.checked)} />
          </TH>
          <TH>Jméno</TH><TH>E-mail</TH><TH>Telefon</TH>
          <TH>Skupiny</TH><TH>Doklady</TH><TH>Město</TH><TH>Země</TH><TH>Zdroj</TH><TH>Registrace</TH><TH><Hint>Rezervací</Hint></TH>
          <TH><Hint>Ø částka</Hint></TH><TH><Hint>Ø délka</Hint></TH><TH>Top motorka</TH><TH>Top pobočka</TH>
        </TRow>
      </thead>
      <tbody>
        {customers.map(c => {
          const s = statText(stats, c.id)
          return (
            <tr key={c.id} onClick={() => onOpen(c.id)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
              style={{ borderBottom: '1px solid #d4e8e0', background: selected.has(c.id) ? '#fef9c3' : undefined }}>
              <TD>
                <input type="checkbox" className="accent-[#1a8a18] cursor-pointer" style={box} checked={selected.has(c.id)}
                  onClick={e => e.stopPropagation()} onChange={e => onToggle(c, e.target.checked)} />
              </TD>
              <TD bold>{c.full_name || '—'}<AppInstallBadge install={appInstalls[c.id]} /></TD>
              <TD>{c.email || '—'}</TD>
              <TD mono>{c.phone || '—'}</TD>
              <TD>{c.license_group?.length > 0 ? c.license_group.map(g => <Badge key={g} label={g} color="#1a8a18" bg="#dcfce7" />) : '—'}</TD>
              <TD><DocsStatusPills {...docsProps(c)} /></TD>
              <TD>{c.city || '—'}</TD>
              <TD>{c.country || '—'}</TD>
              <TD><SourceTag source={c.registration_source} empty="—" /></TD>
              <TD>{dateText(c.created_at)}</TD>
              <TD bold><BookingCount stats={stats} id={c.id} /></TD>
              <TD>{s.avgPrice}</TD>
              <TD>{s.avgDays}</TD>
              <TD>{s.topMoto}</TD>
              <TD>{s.topBranch}</TD>
            </tr>
          )
        })}
        {customers.length === 0 && <TRow><TD colSpan={15}>Žádní zákazníci</TD></TRow>}
      </tbody>
    </Table>
  )
}
