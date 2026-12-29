// Produkty e-shopu — kusy podle velikostí, fotka a přepínač viditelnosti (tabulka i karty).
export const parseSizes = (str) => (str || '').split(',').map(s => s.trim()).filter(Boolean)
const sizeStock = (p) => (p?.size_stock && typeof p.size_stock === 'object' ? p.size_stock : {})

export function totalStock(p) {
  if (p?.sizes?.length > 0 && p?.size_stock && typeof p.size_stock === 'object') return p.sizes.reduce((s, sz) => s + (Number(p.size_stock[sz]) || 0), 0)
  return Number(p?.stock_quantity) || 0
}

export const stockColor = (n, few = 10) => (n <= 0 ? '#dc2626' : n <= few ? '#b45309' : '#1a8a18')

export function SizesBreakdown({ product }) {
  const sizes = product?.sizes || []
  if (sizes.length === 0) return <span>—</span>
  return (
    <div className="flex flex-wrap gap-1">
      {sizes.map(sz => {
        const n = Number(sizeStock(product)[sz]) || 0
        return (
          <span key={sz} className="inline-flex items-center gap-1 rounded-btn text-xs font-bold" style={{ padding: '2px 6px', background: '#f1faf7', border: '1px solid #d4e8e0' }}>
            <span style={{ color: '#1a2e22' }}>{sz}:</span><span style={{ color: stockColor(n, 3) }}>{n}</span>
          </span>
        )
      })}
    </div>
  )
}

export function ProductPhoto({ product, size }) {
  const box = { width: size, height: size, borderRadius: 8, background: '#f1faf7' }
  return product.images?.[0]
    ? <img src={product.images[0]} alt={product.name} className="shrink-0" style={{ ...box, objectFit: 'cover' }} />
    : <div className="shrink-0 flex items-center justify-center" style={{ ...box, fontSize: 20 }}>📦</div>
}

export function ActiveButton({ product, onClick }) {
  const on = product.is_active
  return (
    <button type="button" onClick={onClick} title={on ? 'Klepnutím skrýt z e-shopu' : 'Klepnutím zapnout v e-shopu'}
      className="rounded-btn text-sm font-extrabold tracking-wide uppercase cursor-pointer whitespace-nowrap max-lg:min-h-[36px]"
      style={{ padding: '3px 10px', border: 'none', background: on ? '#dcfce7' : '#fee2e2', color: on ? '#1a8a18' : '#dc2626' }}>
      {on ? 'Aktivní' : 'Skrytý'}
    </button>
  )
}
