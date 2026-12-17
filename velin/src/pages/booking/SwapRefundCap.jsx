import { useEffect, useState } from 'react'
import { loadChainRefundCap, chainRefundMax } from './swapRefundCap'
import { cancelRefundedSoFarCzk } from './manualRefundState'
import { supabase } from '../../lib/supabase'

const short = (id) => `#${String(id || '').slice(-8).toUpperCase()}`

/**
 * Strop vratky pro dialogy storna / potvrzení vrácení. Mimo výměnu motorky vrací { max: total, cap: null }
 * (dialog se chová jako dřív). `withDone` = k stropu se přičte, co se k tomuto stornu už vrátilo (dialog
 * „Potvrdit vrácení“ zadává CELKOVOU vratku storna).
 */
export function useChainRefundCap(bookingId, total, enabled, withDone = false) {
  const [state, setState] = useState({ cap: null, done: 0 })
  useEffect(() => {
    let on = true
    setState({ cap: null, done: 0 })
    if (!enabled || !bookingId) return undefined
    ;(async () => {
      const cap = await loadChainRefundCap(bookingId)
      if (!cap || !cap.limited) return
      const done = withDone ? await cancelRefundedSoFarCzk(supabase, bookingId) : 0
      if (on) setState({ cap, done: done || 0 })
    })()
    return () => { on = false }
  }, [bookingId, enabled, withDone])
  return { cap: state.cap, max: chainRefundMax(total, state.cap, state.done) }
}

/** Krátké vysvětlení, proč je nejvyšší vratka nižší než zaplacená částka (jen u výměny motorky). */
export function ChainCapNote({ cap, max, total, className = '' }) {
  if (!cap || !cap.limited || !(max < total)) return null
  const parts = cap.parts.map(p => short(p.id)).join(', ')
  return (
    <p className={`text-sm ${className}`} data-chain-cap={max} style={{ color: '#0f766e', background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 10, padding: '8px 10px', lineHeight: 1.5 }}>
      <b>Výměna motorky:</b> platby celého pronájmu jsou vedené u této části a {cap.held.toLocaleString('cs-CZ')} Kč z nich kryje navazující část{parts ? ` (${parts})` : ''}.
      {' '}Z této části lze proto vrátit nejvýš <b>{max.toLocaleString('cs-CZ')} Kč</b>. Má-li zákazník dostat víc, stornujte nebo upravte i navazující část.
    </p>
  )
}
