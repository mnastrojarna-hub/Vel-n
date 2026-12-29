import { fmtAlertTime } from '../../hooks/useKioskAlerts'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { SmallBtn } from '../BranchHelpers'
import { branchState } from './branchState'

export const alertLine = a => `${a.title} · ${fmtAlertTime(a.created_at)}${a.closed_at ? ' (dveře znovu zavřené)' : ' (dveře stále otevřené)'}`

/** Seznam poboček na počítači (telefon a tablet: BranchesListMobile). Klik na řádek otevře stránku pobočky. */
export default function BranchesTable({ list, filtered, alertsByBranch, onOpen, onEdit }) {
  const { stats, bookingStats, closureOf, errors, toggleOpen, toggleActive, remove } = list
  return (
    <Table>
      <thead>
        <TRow header>
          <TH>Provoz</TH><TH>Kód</TH><TH>Název</TH><TH>Město</TH><TH>Adresa</TH><TH>Telefon</TH><TH>Motorky</TH><TH>Rezervace</TH><TH>Akce</TH>
        </TRow>
      </thead>
      <tbody>
        {filtered.map(b => {
          const alerts = alertsByBranch[b.id] || []
          const state = branchState(b, closureOf[b.id])
          const st = stats[b.id] || {}
          return (
            <tr key={b.id} onClick={() => onOpen(b)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
              style={{ borderBottom: '1px solid #d4e8e0', opacity: b.active === false ? 0.5 : 1, background: alerts.length > 0 ? '#fee2e2' : undefined }}>
              <TD>
                <button onClick={e => { e.stopPropagation(); toggleOpen(b) }} title={`${state.sentence} Kliknutím pobočku ${b.is_open ? 'zavřete' : 'otevřete'}.`}
                  className="inline-block rounded-btn text-[11px] font-extrabold tracking-wide cursor-pointer border-none text-left"
                  style={{ padding: '3px 8px', background: state.bg, color: state.color }}>{state.label}</button>
              </TD>
              <TD mono bold>{b.branch_code || '—'}</TD>
              <TD bold>
                <span className="mr-2">{b.name}</span>
                {alerts.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-btn text-[11px] font-extrabold uppercase" style={{ padding: '2px 7px', background: '#dc2626', color: '#fff' }}
                    title={alerts.map(alertLine).join('\n') + '\nOtevřete pobočku a poplach potvrďte.'}>
                    🚨 dveře bez kódu {alerts.length > 1 ? `×${alerts.length}` : ''}
                  </span>
                )}
              </TD>
              <TD>{b.city || '—'}</TD>
              <TD>{b.address || '—'}</TD>
              <TD mono>{b.phone || '—'}</TD>
              <TD>
                {errors.motos ? '—' : <><span className="font-bold" style={{ color: '#1a8a18' }}>{st.active || 0}</span><span style={{ color: '#1a2e22' }}> / {st.total || 0}</span></>}
                {st.maintenance > 0 && <span className="text-[11px] ml-1" style={{ color: '#b45309' }}>({st.maintenance} v servisu)</span>}
              </TD>
              <TD><span className="font-bold" style={{ color: bookingStats[b.id] > 0 ? '#8b5cf6' : '#1a2e22' }}>{errors.bookings ? '—' : bookingStats[b.id] || 0}</span></TD>
              <TD>
                <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                  <SmallBtn color="#2563eb" onClick={() => onEdit(b)}>Upravit</SmallBtn>
                  <SmallBtn color={b.active === false ? '#1a8a18' : '#b45309'} onClick={() => toggleActive(b)}>{b.active === false ? 'Aktivovat' : 'Deaktivovat'}</SmallBtn>
                  <SmallBtn color="#dc2626" onClick={() => remove(b)}>Smazat</SmallBtn>
                </div>
              </TD>
            </tr>
          )
        })}
        {filtered.length === 0 && <TRow><TD>Žádné pobočky neodpovídají filtru</TD></TRow>}
      </tbody>
    </Table>
  )
}
