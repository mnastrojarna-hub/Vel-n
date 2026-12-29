import { SelectAllCheckbox, RowCheckbox } from '../components/ui/BulkActionsBar'
import { Table, TRow, TH, TD } from '../components/ui/Table'
import { ActionBtn, CodeLink, StatusPill, discountText, isExpired, isUsedUp, period, promoState } from './DiscountCodesParts'

// Slevové kódy na počítači (telefon a tablet: DiscountCodesCardsMobile)
export default function PromoCodesTable({ codes, owners, selectedIds, setSelectedIds, onDetail, onOwner, onToggle, onEdit, onDelete }) {
  return (
    <Table>
      <thead><TRow header>
        <TH><SelectAllCheckbox items={codes} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TH>
        <TH>Kód</TH><TH>Zákazník</TH><TH>Sleva</TH><TH>Platnost</TH><TH>Použití / limit</TH><TH>Stav</TH><TH>Akce</TH>
      </TRow></thead>
      <tbody>
        {codes.map(c => {
          const owner = owners[c.code], usedUp = isUsedUp(c)
          return (
            <tr key={c.id} style={{ borderBottom: '1px solid #d4e8e0', background: selectedIds.has(c.id) ? '#fef9c3' : undefined }}>
              <TD><RowCheckbox id={c.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TD>
              <TD><CodeLink code={c.code} onClick={() => onDetail(c)} /></TD>
              <TD>{owner ? <button type="button" onClick={() => onOwner(owner)} title="Detail zákazníka" className="text-sm font-bold cursor-pointer text-left" style={{ color: '#2563eb', background: 'none', border: 'none', padding: 0 }}>{owner.name || 'Zákazník'}</button> : '—'}</TD>
              <TD bold className="whitespace-nowrap">{discountText(c)}</TD>
              <TD color={isExpired(c) ? '#dc2626' : undefined}>{period(c.valid_from, c.valid_to)}</TD>
              <TD bold={usedUp} color={usedUp ? '#dc2626' : undefined}>{c.used_count ?? 0} / {c.max_uses ?? 'bez limitu'}{usedUp && ' (vyčerpáno)'}</TD>
              <TD><StatusPill state={promoState(c)} onClick={() => onToggle(c)} title={c.active ? 'Klepnutím kód vypnout' : 'Klepnutím kód zapnout'} /></TD>
              <TD>
                <div className="flex gap-1">
                  <ActionBtn color="#2563eb" onClick={() => onEdit(c)}>Upravit</ActionBtn>
                  <ActionBtn color="#b45309" onClick={() => onToggle(c)}>{c.active ? 'Deaktivovat' : 'Aktivovat'}</ActionBtn>
                  <ActionBtn color="#dc2626" onClick={() => onDelete(c)}>Smazat</ActionBtn>
                </div>
              </TD>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}
