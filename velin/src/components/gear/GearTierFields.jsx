import { INPUT } from './gearShared'
import { czk } from '../../lib/format'
import { tierTotal } from '../../lib/gearPricing'

// Tři částky stupňovaného ceníku (kusy, komplety i doplňky): 1. den / každý 2.–7. den / každý den od 8.
// Formulář drží text v `price`, `priceNext`, `priceLong`. `tiers` = false → jen cena za den (starší databáze).

/** Text → Kč zaokrouhlené na haléře; prázdné nebo nečíselné = null. */
export function parsePrice(text) {
  const s = String(text ?? '').trim().replace(',', '.')
  const n = Number(s)
  return s === '' || !Number.isFinite(n) ? null : Math.round(n * 100) / 100
}

/** Chyba zadání, nebo null. `required` = druhá a třetí částka nesmí být prázdná (doplňky). */
export function tierError(form, tiers, required = false) {
  const bad = (text, empty) => (String(text ?? '').trim() === '' ? !empty : !(parsePrice(text) >= 0 && parsePrice(text) <= 100000))
  if (bad(form.price, false)) return `${tiers ? 'Cena za 1. den' : 'Cena za den'} musí být 0–100 000 Kč.`
  if (tiers && bad(form.priceNext, !required)) return 'Cena za 2.–7. den musí být 0–100 000 Kč.'
  if (tiers && bad(form.priceLong, !required)) return 'Cena od 8. dne musí být 0–100 000 Kč.'
  return null
}

function Field({ label, value, onChange, placeholder }) {
  return (
    <label className="block">
      <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</span>
      <input type="number" min="0" max="100000" step="1" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}
        className="w-full max-lg:min-h-[40px]" style={INPUT} />
    </label>
  )
}

export default function TierFields({ form, set, tiers = true }) {
  if (!tiers) return <div className="grid grid-cols-2 gap-3"><Field label="Cena Kč / den" value={form.price} onChange={price => set({ price })} /></div>
  const first = parsePrice(form.price), next = parsePrice(form.priceNext), long = parsePrice(form.priceLong)
  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="1. den (Kč)" value={form.price} onChange={price => set({ price })} />
        <Field label="2.–7. den, každý" value={form.priceNext} placeholder="jako 1. den" onChange={priceNext => set({ priceNext })} />
        <Field label="Od 8. dne, každý" value={form.priceLong} placeholder="jako 2.–7. den" onChange={priceLong => set({ priceLong })} />
      </div>
      {first != null && (
        <p className="text-xs mt-1" style={{ color: '#4a5a52' }}>
          1 den {czk(tierTotal(first, next, long, 1))} · 3 dny {czk(tierTotal(first, next, long, 3))} · 7 dní {czk(tierTotal(first, next, long, 7))} · 14 dní {czk(tierTotal(first, next, long, 14))}
        </p>
      )}
    </div>
  )
}
