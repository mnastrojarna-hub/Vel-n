// Je databázová část Marketingu nasazená? Jeden levný dotaz na tabulku mkt_settings (RLS: jen obsluha
// Marketingu), výsledek sdílený pro celé sezení. Chybí-li tabulka (SQL zatím nenasazené), položka „Marketing“
// se v menu neukáže a Velín se chová přesně jako dřív.
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

// failed = dotaz neprošel z jiného důvodu než „tabulka chybí / nemá přístup“ (výpadek) — sekce to napíše a nabídne zkusit znovu
const DENIED = [401, 403, 404]
let state = { known: false, available: false, failed: null }
let pending = null
const listeners = new Set()

async function probe() {
  try {
    // ne { head: true }: na chybějící tabulku klient u HEAD vrací 204 bez chyby a sekce by se ukázala předčasně
    const { error, status } = await supabase.from('mkt_settings').select('key').limit(1)
    const available = !error && status >= 200 && status < 300
    state = { known: true, available, failed: available || DENIED.includes(status) ? null : error?.message || 'výpadek' }
  } catch (e) {
    state = { known: true, available: false, failed: e?.message || 'výpadek' }
  }
  listeners.forEach(fn => fn(state))
  return state
}

export function probeMarketing(force = false) {
  if (force || !pending) pending = probe()
  return pending
}

/** Hook: { known, available, failed } — re-render po zjištění. */
export function useMarketingState() {
  const [s, setS] = useState(state)
  useEffect(() => {
    listeners.add(setS)
    probeMarketing().then(setS)
    return () => { listeners.delete(setS) }
  }, [])
  return s
}
