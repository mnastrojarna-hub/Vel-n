// Je databázová část předplatného nasazená? Jeden levný dotaz na tabulku subscription_plans (RLS: admin),
// výsledek sdílený pro celé sezení: menu „Předplatné“, filtr a štítky v rezervacích, karta u zákazníka,
// volba v nové rezervaci, předvyplněný protokol. Chybí-li tabulka (SQL zatím nenasazené), vše zůstává skryté
// a Velín se chová přesně jako dřív. Nastavení app_settings.subscription (vypínač přistavení ze samoobsluhy, P9b)
// se načte stejnou cestou.
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

let state = { known: false, available: false, settings: {} }
let pending = null
const listeners = new Set()

async function probe() {
  try {
    const { error, status } = await supabase.from('subscription_plans').select('code', { head: true, count: 'exact' }).limit(1)
    const available = !error && (status >= 200 && status < 300)
    let settings = {}
    if (available) {
      const { data } = await supabase.from('app_settings').select('value').eq('key', 'subscription').maybeSingle()
      if (data?.value && typeof data.value === 'object') settings = data.value
    }
    state = { known: true, available, settings }
  } catch {
    state = { known: true, available: false, settings: {} }
  }
  listeners.forEach(fn => fn(state))
  return state
}

/** Promise stavu { known, available, settings } (jeden dotaz za sezení, `force` po uložení nastavení). */
export function probeSubscriptions(force = false) {
  if (force || !pending) pending = probe()
  return pending
}

export function subscriptionState() { return state }

/** Hook: { known, available, settings } — re-render po zjištění / změně nastavení. */
export function useSubscriptionState() {
  const [s, setS] = useState(state)
  useEffect(() => {
    listeners.add(setS)
    probeSubscriptions().then(setS)
    return () => { listeners.delete(setS) }
  }, [])
  return s
}

/** Přistavení ze samoobslužné pobočky (P9b) zapnuté? (app_settings.subscription.self_service_delivery) */
export function sdEnabled(s = state) {
  return !!(s.available && s.settings && s.settings.self_service_delivery === true)
}
