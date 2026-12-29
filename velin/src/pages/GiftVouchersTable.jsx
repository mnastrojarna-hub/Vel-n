import { SelectAllCheckbox, RowCheckbox } from '../components/ui/BulkActionsBar'
import { Table, TRow, TH, TD } from '../components/ui/Table'
import { ActionBtn, CodeLink, StatusPill, VOUCHER_STATUS, categoryLabel, period, sourceLabel, voucherAmount } from './DiscountCodesParts'

// Dárkové poukazy na počítači (telefon a tablet: DiscountCodesCardsMobile)
export default function GiftVouchersTable({ vouchers, selectedIds, setSelectedIds, onDetail, onRedeem, onEdit, onCancel }) {
  return (
    <Table>
      <thead><TRow header>
        <TH><SelectAllCheckbox items={vouchers} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TH>
        <TH>Kód</TH><TH>Hodnota</TH><TH>Kupující</TH><TH>Platnost</TH><TH>Kategorie</TH><TH>Zdroj</TH><TH>Stav</TH><TH>Akce</TH>
      </TRow></thead>
      <tbody>
        {vouchers.map(v => (
          <tr key={v.id} style={{ borderBottom: '1px solid #d4e8e0', background: selectedIds.has(v.id) ? '#fef9c3' : undefined }}>
            <TD><RowCheckbox id={v.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TD>
            <TD><CodeLink code={v.code} onClick={() => onDetail(v)} /></TD>
            <TD bold className="whitespace-nowrap">{voucherAmount(v)}</TD>
            <TD>{v.buyer_name || v.buyer_email || '—'}</TD>
            <TD>{period(v.valid_from, v.valid_until)}</TD>
            <TD>{categoryLabel(v)}</TD>
            <TD>{sourceLabel(v)}</TD>
            <TD><StatusPill state={VOUCHER_STATUS[v.status] || VOUCHER_STATUS.cancelled} /></TD>
            <TD>
              <div className="flex gap-1">
                {v.status === 'active' && <ActionBtn color="#1a8a18" onClick={() => onRedeem(v)}>Uplatnit</ActionBtn>}
                <ActionBtn color="#2563eb" onClick={() => onEdit(v)}>Upravit</ActionBtn>
                {v.status === 'active' && <ActionBtn color="#dc2626" onClick={() => onCancel(v)}>Zrušit</ActionBtn>}
              </div>
            </TD>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}
