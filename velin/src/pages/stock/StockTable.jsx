import { SelectAllCheckbox, RowCheckbox } from '../../components/ui/BulkActionsBar'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import SkuTag from '../../components/ui/SkuTag'
import { czk } from '../../lib/format'
import { categoryLabel, isLow } from './stockItems'

// Sklad na počítači (telefon a tablet: StockInventoryCards)
export default function StockTable({ items, selectedIds, setSelectedIds, onOpen, onIssue }) {
  return (
    <Table>
      <thead>
        <TRow header>
          <TH><SelectAllCheckbox items={items} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TH>
          <TH>SKU</TH><TH>Název</TH><TH>Kategorie</TH><TH>Na skladě</TH>
          <TH>Minimum</TH><TH>Stav</TH><TH>Cena/ks</TH><TH>Dodavatel</TH><TH></TH>
        </TRow>
      </thead>
      <tbody>
        {items.map(item => {
          const low = isLow(item)
          return (
            <tr key={item.id} onClick={() => onOpen(item)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
              style={{ borderBottom: '1px solid #d4e8e0', background: selectedIds.has(item.id) ? '#fef9c3' : low ? '#fff5f5' : 'transparent' }}>
              <TD><RowCheckbox id={item.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} /></TD>
              <TD onClick={e => e.stopPropagation()}><SkuTag sku={item.sku} /></TD>
              <TD bold>{item.name}</TD>
              <TD>{categoryLabel(item.category)}</TD>
              <TD bold color={low ? '#dc2626' : '#0f1a14'}>{item.stock ?? 0}</TD>
              <TD>{item.min_stock || '—'}</TD>
              <TD><StockBadge item={item} /></TD>
              <TD className="whitespace-nowrap">{item.unit_price ? czk(item.unit_price) : '—'}</TD>
              <TD>{item.suppliers?.name || '—'}</TD>
              <TD>
                {item.category === 'prislusenstvi' && item.stock > 0 && (
                  <button type="button" onClick={e => { e.stopPropagation(); onIssue(item) }} title="Vydat ze skladu na pobočku"
                    className="rounded-btn text-xs font-bold cursor-pointer border-none whitespace-nowrap"
                    style={{ padding: '4px 10px', background: '#1a2e22', color: '#74FB71' }}>→ Pobočka</button>
                )}
              </TD>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}

export function StockBadge({ item }) {
  const low = isLow(item)
  return (
    <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase shrink-0 whitespace-nowrap"
      style={{ padding: '4px 10px', background: low ? '#fee2e2' : '#dcfce7', color: low ? '#dc2626' : '#1a8a18' }}>
      {low ? 'Pod minimem' : 'OK'}
    </span>
  )
}
