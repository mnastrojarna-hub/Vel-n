// Je databázová část Marketingu nasazená? Jeden levný dotaz na tabulku mkt_settings (RLS: jen obsluha
// Marketingu), výsledek sdílený pro celé sezení. Chybí-li tabulka (SQL zatím nenasazené), položka „Marketing“
// se v menu neukáže a Velín se chová přesně jako dřív.
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

let state = { known: false, available: false }
let pending = null
const listeners = new Set()

async function probe() {
  try {
    // ne { head: true }: na chybějící tabulku klient u HEAD vrací 204 bez chyby a sekce by se ukázala předčasně
    const { error, status } = await supabase.from('mkt_settings').select('key').limit(1)
    state = { known: true, available: !error && status >= 200 && status < 300 }
  } catch {
    state = { known: true, available: false }
  }
  listeners.forEach(fn => fn(state))
  return state
}

export function probeMarketing(force = false) {
  if (force || !pending) pending = probe()
  return pending
}

/** Hook: { known, available } — re-render po zjištění. */
export function useMarketingState() {
  const [s, setS] = useState(state)
  useEffect(() => {
    listeners.add(setS)
    probeMarketing().then(setS)
    return () => { listeners.delete(setS) }
  }, [])
  return s
}
