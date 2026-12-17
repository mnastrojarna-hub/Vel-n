// Výpůjčky z předplatného v přehledu rezervací (P3 §3 „Rezervace“): štítek PŘEDPLATNÉ {TARIF}, filtr „Jen předplatné“.
// Bez nasazeného SQL (sloupec bookings.subscription_id neexistuje) se nic nezobrazí a filtr se nenabízí.
import { KIND_OPTIONS } from '../../lib/bookingKind'
import { subscriptionLabels } from './subscriptionApi'
import { useSubscriptionState, subscriptionState } from './subscriptionProbe'

export const SUB_PILL = { color: '#fff', bg: '#7c3aed' }

/** Doplní řádkům s subscription_id `_sub` = { number, plan_name } (jeden dotaz na stránku seznamu). */
export async function attachSubscriptionLabels(rows) {
  const ids = [...new Set((rows || []).map(b => b.subscription_id).filter(Boolean))]
  if (!ids.length) return rows
  const r = await subscriptionLabels(ids)
  if (!r.ok) return rows
  const map = Object.fromEntries((r.data || []).map(s => [s.id, s]))
  for (const b of rows) if (b.subscription_id && map[b.subscription_id]) b._sub = map[b.subscription_id]
  return rows
}

/** Štítek „PŘEDPLATNÉ START“ (seznam, mobil, detail). */
export function SubscriptionTag({ b, className = 'ml-1 text-[9px] font-extrabold px-1.5 py-0.5 rounded-btn' }) {
  if (!b?.subscription_id) return null
  const plan = b._sub?.plan_name || ''
  return (
    <span className={className} title={`Výpůjčka z předplatného${b._sub?.number ? ` ${b._sub.number}` : ''}${b.subscription_list_price != null ? ` · běžná cena ${Math.round(b.subscription_list_price).toLocaleString('cs-CZ')} Kč` : ''}`}
      style={{ background: SUB_PILL.bg, color: SUB_PILL.color, whiteSpace: 'nowrap' }}>
      PŘEDPLATNÉ{plan ? ` ${plan}` : ''}
    </span>
  )
}

const SUB_OPTION = { value: 'sub', label: 'Jen předplatné' }

/** Volby filtru „Typ rezervace“ — „Jen předplatné“ jen po nasazení SQL. */
export function useKindOptions() {
  const { available } = useSubscriptionState()
  return available ? [...KIND_OPTIONS, SUB_OPTION] : KIND_OPTIONS
}

/** Filtr dotazu pro 'sub' (ostatní hodnoty řeší applyKindFilter). Bez SQL se ignoruje. */
export function applySubFilter(query, kind) {
  if (kind === 'sub' && subscriptionState().available) return query.not('subscription_id', 'is', null)
  return query
}
