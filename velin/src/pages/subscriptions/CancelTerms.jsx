import { useState, useEffect } from 'react'
import { cancelTerms } from './subscriptionApi'
import { subscriptionState, probeSubscriptions } from './subscriptionProbe'

// Storno podmínky rezervace ze serveru (P13 A1 / B2, RPC get_booking_cancel_terms) — jediný zdroj procenta vratky pro
// náhled storna a zkrácení: předplatitel má u NEaktivní rezervace vždy 100 %, ostatní podle storno pásem.
// Chybí-li RPC nebo SQL předplatného, hook vrací null a obrazovky se chovají přesně jako dřív.

/** { pct, free, reason, amount } | null. `enabled` = dotazovat se (modal otevřený, rezervace zaplacená…). */
export function useCancelTerms(bookingId, enabled = true) {
  const [terms, setTerms] = useState(null)
  useEffect(() => {
    setTerms(null)
    if (!bookingId || !enabled) return undefined
    let on = true
    ;(async () => {
      if (!subscriptionState().known) await probeSubscriptions()
      if (!on || !subscriptionState().available) return
      const r = await cancelTerms(bookingId)
      const d = r.ok ? r.data : null
      if (!on || !d || d.refund_pct == null) return
      setTerms({ pct: Number(d.refund_pct), free: d.free_cancel === true, reason: d.reason || (d.free_cancel ? 'subscriber' : 'bands'), amount: d.refund_amount == null ? null : Number(d.refund_amount) })
    })()
    return () => { on = false }
  }, [bookingId, enabled])
  return terms
}

/** „předplatitel — storno 100 %“ / „storno 50 %“ — krátký popisek do závorky u částky vratky. */
export const cancelTermsLabel = (t) => (t ? (t.free ? 'předplatitel — storno 100 %' : `storno ${t.pct} %`) : '')

const kc = (n) => `${Math.round(Number(n)).toLocaleString('cs-CZ')} Kč`

/** Řádek s nárokem zákazníka podle serveru; `onUse(pct)` = tlačítko „Použít“ (předvyplní výši vratky). */
export function CancelTermsNote({ terms, onUse = null, className = 'mb-3' }) {
  if (!terms) return null
  const amount = terms.amount != null ? ` (${kc(terms.amount)})` : ''
  return (
    <div className={`${className} rounded-btn text-sm`} data-cancel-terms={terms.reason}
      style={{ padding: '8px 12px', background: terms.free ? '#f5f3ff' : '#f1faf7', border: `1px solid ${terms.free ? '#a78bfa' : '#d4e8e0'}`, color: '#1a2e22' }}>
      {terms.free
        ? <><strong style={{ color: '#5b21b6' }}>Předplatitel — storno 100 %.</strong> Zákazník má placené předplatné: dokud rezervace není aktivní, vrací se mu celá zaplacená částka{amount}; storno pásma se na něj nevztahují.</>
        : <>Podle storno podmínek má zákazník teď nárok na vrácení <strong>{terms.pct} %</strong>{amount}.</>}
      {onUse && terms.pct > 0 && (
        <button type="button" onClick={() => onUse(terms.pct)} className="ml-2 underline font-extrabold cursor-pointer" style={{ background: 'none', border: 'none', color: '#2563eb', padding: 0 }}>Použít</button>
      )}
    </div>
  )
}
