// Slevy a poukazy — slovník a drobné prvky společné slevovým kódům i poukazům.
import Card from '../components/ui/Card'
import { czk, dateText, num } from '../lib/format'
import { localIso } from '../lib/localDate'

export const VOUCHER_CATEGORIES = [
  { value: 'rental', label: 'Pronájem' }, { value: 'gear', label: 'Výbava' },
  { value: 'experience', label: 'Zážitek' }, { value: 'gift', label: 'Dárek' },
]
export const VOUCHER_SOURCES = [
  { value: 'slevomat', label: 'Slevomat' }, { value: 'eshop', label: 'E-shop' }, { value: 'spoluprace', label: 'Spolupráce' },
  { value: 'vraceni', label: 'Vrácení' }, { value: 'ostatni', label: 'Ostatní' },
]
// Poukazy ze Slevomatu jsou vždy poukazy, nikdy slevové kódy — v kódech se zdroj nenabízí
export const PROMO_SOURCES = VOUCHER_SOURCES.filter(s => s.value !== 'slevomat')
const labelOf = (list, v) => list.find(o => o.value === v)?.label || v || '—'
export const categoryLabel = (v) => labelOf(VOUCHER_CATEGORIES, v.category)
export const sourceLabel = (v) => labelOf(VOUCHER_SOURCES, v.source)

export const VOUCHER_STATUS = {
  active: { label: 'Aktivní', many: 'Aktivní', bg: '#dcfce7', color: '#1a8a18' },
  redeemed: { label: 'Uplatněn', many: 'Uplatněné', bg: '#dbeafe', color: '#2563eb' },
  expired: { label: 'Prošlý', many: 'Prošlé', bg: '#fee2e2', color: '#dc2626' },
  cancelled: { label: 'Zrušen', many: 'Zrušené', bg: '#f3f4f6', color: '#1a2e22' },
}

// Kód platí i v den „platnost do“ (stejně jako na serveru)
export const isExpired = (c) => !!c.valid_to && c.valid_to < localIso()
export const promoState = (c) => (isExpired(c) ? { label: 'Prošlý', bg: '#fee2e2', color: '#dc2626' }
  : c.active ? { label: 'Aktivní', bg: '#dcfce7', color: '#1a8a18' } : { label: 'Neaktivní', bg: '#f3f4f6', color: '#4b5563' })
export const isUsedUp = (c) => !!c.max_uses && (c.used_count || 0) >= c.max_uses

export const discountText = (c) => (c.type === 'percent' ? `${num(c.value || 0, 2)} %` : czk(c.value || 0))
export const voucherAmount = (v) => (!v.currency || v.currency === 'CZK' ? czk(v.amount || 0) : `${num(v.amount || 0, 2)} ${v.currency}`)
export const period = (from, to) => `${from ? dateText(from) : '—'} → ${to ? dateText(to) : 'bez konce'}`

/** Filtr podle zdroje; „Ostatní“ = i kódy bez uvedeného zdroje. */
export function withSources(query, sources) {
  if (!sources?.length) return query
  const named = sources.filter(s => s !== 'ostatni')
  return query.or([named.length && `source.in.(${named.join(',')})`, sources.includes('ostatni') && 'source.is.null,source.eq.ostatni'].filter(Boolean).join(','))
}

export function StatusPill({ state, onClick, title }) {
  const props = { className: `inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase whitespace-nowrap${onClick ? ' cursor-pointer max-lg:min-h-[36px]' : ''}`, style: { padding: '4px 10px', border: 'none', background: state.bg, color: state.color } }
  return onClick ? <button type="button" onClick={onClick} title={title} {...props}>{state.label}</button> : <span {...props}>{state.label}</span>
}

/** Přehledové karty nad seznamem; „—“ = číslo se nepodařilo načíst. */
export function Summary({ items }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-5">
      {items.map(([label, value, color]) => (
        <Card key={label} className="max-md:!py-3 max-md:!px-4">
          <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>{label}</div>
          <div className="text-xl font-extrabold" style={{ color }}>{value ?? '—'}</div>
        </Card>
      ))}
    </div>
  )
}

export function DetailRow({ label, value, mono }) {
  return (
    <div>
      <div className="text-sm font-extrabold uppercase tracking-wide mb-0.5" style={{ color: '#1a2e22' }}>{label}</div>
      <div className={`text-sm font-semibold ${mono ? 'font-mono' : ''}`} style={{ color: '#0f1a14', overflowWrap: 'anywhere' }}>{value ?? '—'}</div>
    </div>
  )
}

export function ActionBtn({ children, color, onClick }) {
  return <button type="button" onClick={onClick} className="text-sm font-bold cursor-pointer whitespace-nowrap" style={{ color, background: 'none', border: 'none', padding: '4px 6px' }}>{children}</button>
}

/** Klikací kód v tabulce (otevře detail). */
export function CodeLink({ code, onClick }) {
  return <button type="button" onClick={onClick} className="font-mono font-bold text-sm cursor-pointer text-left" style={{ color: '#2563eb', background: 'none', border: 'none', padding: 0 }}>{code}</button>
}
