import { ITEM_CATS } from './receiveLines'

const box = (padding = '5px 8px') => ({ padding, background: '#fff', border: '1px solid #d4e8e0', color: '#0f1a14' })

// Jeden řádek dokladu na počítači (na telefonu a tabletu je to karta — stock/StockLogistikaMobile)
export default function ReceiveLine({ line, def, types, sizes, sku, onChange, onRemove }) {
  return (
    <div className="flex items-center gap-2 flex-wrap rounded-btn" style={{ padding: '8px 10px', background: '#f9fdfb', border: '1px solid #e2eee8' }}>
      <input value={line.name} onChange={e => onChange({ name: e.target.value })} placeholder="Název položky" aria-label="Název položky" className="rounded-btn text-sm outline-none" style={{ ...box(), flex: '1 1 160px', minWidth: 120 }} />
      <select value={line.cat} onChange={e => onChange({ cat: e.target.value, type: '', size: '' })} aria-label="Kategorie" className="rounded-btn text-xs outline-none" style={{ ...box('5px 6px'), maxWidth: 230 }}>
        {ITEM_CATS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
      </select>
      {def.sized ? (
        <>
          <select value={line.type} onChange={e => onChange({ type: e.target.value, size: '' })} aria-label="Druh" className="rounded-btn text-xs outline-none" style={box('5px 6px')}>
            <option value="">druh</option>{types.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
          <select value={line.size} onChange={e => onChange({ size: e.target.value })} aria-label="Velikost" className="rounded-btn text-xs outline-none" style={box('5px 6px')}>
            <option value="">vel.</option>{sizes.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </>
      ) : def.asset ? null : (
        <input value={line.slug} onChange={e => onChange({ slug: e.target.value })} placeholder="název (kufr-givi-46l)" title="Název pro SKU" className="rounded-btn text-xs outline-none" style={{ ...box(), width: 150 }} />
      )}
      <input type="number" min={1} value={line.qty} onChange={e => onChange({ qty: e.target.value })} title="Počet" aria-label="Počet" className="rounded-btn text-sm outline-none w-16" style={box()} />
      <span className="text-xs" style={{ color: '#4a6357' }}>ks</span>
      <input type="number" min={0} value={line.unit_price} onChange={e => onChange({ unit_price: e.target.value })} title="Cena za kus (Kč)" aria-label="Cena za kus (Kč)" className="rounded-btn text-sm outline-none w-20" style={box()} />
      <span className="text-xs" style={{ color: '#4a6357' }}>Kč/ks</span>
      <input value={line.color || ''} onChange={e => onChange({ color: e.target.value })} placeholder="barva" title="Barva (zvlášť, nepatří do velikosti)" className="rounded-btn text-xs outline-none" style={{ ...box(), width: 72 }} />
      {def.asset
        ? <span className="text-xs font-mono" style={{ color: '#64748b', minWidth: 90 }} title="Dlouhodobý majetek se nenaskladňuje, eviduje se ve financích">jen finance</span>
        : <span className="text-xs font-mono" style={{ color: sku ? '#16a34a' : '#dc2626', minWidth: 90 }}>{sku || 'chybí SKU'}</span>}
      <button type="button" onClick={onRemove} aria-label="Odebrat řádek" className="text-xs font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: '#dc2626' }}>✕</button>
    </div>
  )
}
