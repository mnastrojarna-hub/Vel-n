import { SelectAllCheckbox, RowCheckbox } from '../../components/ui/BulkActionsBar'
import { czk } from '../../lib/format'
import { ActiveButton, ProductPhoto, SizesBreakdown, stockColor, totalStock } from './products'

const ICON_BTN = { width: 40, height: 40, fontSize: 16 }

// E-shop → Produkty na telefonu a tabletu (< 1024 px): karty místo devítisloupcové tabulky, stejná data i akce.
export default function ProductCardsMobile({ products, selectedIds, setSelectedIds, onEdit, onToggle, onDelete }) {
  return (
    <div>
      <label className="inline-flex items-center gap-2 mb-3 rounded-btn bg-white cursor-pointer text-sm font-extrabold uppercase tracking-wide"
        style={{ padding: '8px 14px', minHeight: 40, color: '#1a2e22', boxShadow: '0 2px 8px rgba(15,26,20,.08)' }}>
        <SelectAllCheckbox items={products} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
        Vybrat vše
      </label>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {products.map(p => {
          const stock = totalStock(p)
          return (
            <div key={p.id} className="rounded-card shadow-card flex flex-col gap-2" style={{ padding: 12, background: selectedIds.has(p.id) ? '#fef9c3' : '#fff' }}>
              <div className="flex items-start gap-2">
                <label className="flex items-center justify-center cursor-pointer shrink-0" style={{ width: 32, height: 40 }}>
                  <RowCheckbox id={p.id} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
                </label>
                <button type="button" onClick={() => onEdit(p)} className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer" style={{ background: 'none', border: 'none', padding: 0 }}>
                  <ProductPhoto product={p} size={56} />
                  <div className="min-w-0" style={{ color: '#0f1a14' }}>
                    <div className="text-sm font-bold" style={{ overflowWrap: 'anywhere' }}>{p.name}</div>
                    <div className="text-xs font-mono" style={{ color: '#4a6357', overflowWrap: 'anywhere' }}>{p.sku || '—'}</div>
                    <div className="text-sm mt-1"><strong>{czk(p.price)}</strong><span style={{ color: '#8aab99' }}> · </span><strong style={{ color: stockColor(stock) }}>{stock} ks</strong></div>
                  </div>
                </button>
              </div>
              {p.sizes?.length > 0 && <div style={{ paddingLeft: 40 }}><SizesBreakdown product={p} /></div>}
              <div className="flex items-center gap-2" style={{ paddingLeft: 40 }}>
                <ActiveButton product={p} onClick={() => onToggle(p)} />
                <div className="ml-auto flex gap-1">
                  <button type="button" onClick={() => onEdit(p)} aria-label="Upravit" className="rounded-btn cursor-pointer" style={{ ...ICON_BTN, background: '#f1faf7', border: '1px solid #d4e8e0' }}>✏️</button>
                  <button type="button" onClick={() => onDelete(p)} aria-label="Smazat" className="rounded-btn cursor-pointer" style={{ ...ICON_BTN, background: '#fee2e2', border: '1px solid #fca5a5' }}>🗑️</button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
