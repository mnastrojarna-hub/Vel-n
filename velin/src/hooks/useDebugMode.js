import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

// Diagnostický režim Velínu (žluté bloky „DIAGNOSTIKA“ na stránkách). Zapíná ho:
//  - řádek `feature_flags.debug_mode` (pro všechny; naostro k 2026-12-29 neexistuje),
//  - nebo tento prohlížeč: adresa s ?debug=1 / tlačítko v panelu LOG (uloží se do prohlížeče).
// Vypnutí v prohlížeči: ?debug=0 nebo totéž tlačítko — dřív šel režim jen zapnout a zůstal napořád.
const KEY = 'debug_mode'
const EVENT = 'velin-debug-mode'
let cachedDebugMode = null

export const localDebugMode = () => localStorage.getItem(KEY) === '1'

/** Zapne / vypne diagnostiku v tomto prohlížeči; otevřené stránky se překreslí hned. */
export function setLocalDebugMode(on) {
  if (on) localStorage.setItem(KEY, '1')
  else localStorage.removeItem(KEY)
  cachedDebugMode = !!on
  window.dispatchEvent(new CustomEvent(EVENT, { detail: !!on }))
}

export function useDebugMode() {
  const [debug, setDebug] = useState(() => {
    const param = new URLSearchParams(window.location.search).get('debug')
    if (param === '0') {
      localStorage.removeItem(KEY)
      cachedDebugMode = false
      return false
    }
    if (cachedDebugMode !== null) return cachedDebugMode
    if (param === '1') {
      localStorage.setItem(KEY, '1')
      return true
    }
    return localDebugMode()
  })

  useEffect(() => {
    // Zkontrolovat feature flag z DB
    supabase
      .from('feature_flags')
      .select('enabled')
      .eq('key', KEY)
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]?.enabled) {
          cachedDebugMode = true
          setDebug(true)
        }
      })
      .catch(() => {})
    const onChange = (e) => setDebug(!!e.detail)
    window.addEventListener(EVENT, onChange)
    return () => window.removeEventListener(EVENT, onChange)
  }, [])

  useEffect(() => {
    cachedDebugMode = debug
  }, [debug])

  return debug
}
