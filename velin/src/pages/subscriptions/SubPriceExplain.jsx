import { extraDaysText, fmtKc } from './subscriptionFormat'
import { useState, useEffect } from 'react'
import { useSubBreakdown } from './subBreakdown'
import { subscriptionLabels } from './subscriptionApi'

// Výpůjčka z předplatného: rozpis „co je zdarma a proč, co se platí a proč“ — pro obsluhu vždy stejnými slovy.
// Čte jen sloupce rezervace (subscription_list_price, subscription_extra_*, delivery_fee, delivery_km_rate) a tarif.

/** „zdarma v rámci předplatného (tarif STANDARD)“ */
export const freeInSub = (planName) => `zdarma v rámci předplatného${planName ? ` (tarif ${planName})` : ''}`
/** Krátká poznámka k celkové ceně rezervace z předplatného (dlaždice „Celkem k úhradě“, náhled změny). */
export function subTotalNote(total, planName) {
  return Number(total) > 0 ? `jen přistavení / dny navíc — nájem a výbava ${freeInSub(planName)}` : freeInSub(planName)
}

const LINE = { rent: 'Nájem motorky', gear: 'Výbava a příslušenství', extra_days: 'Dny navíc nad limit tarifu', extra_days_waived: 'Dny navíc prominuté obsluhou', delivery: 'Přistavení / odvoz', rounding: 'Zaokrouhlení platby' }

/** Řádky rozpisu: [{ label, amount, why, tone }] */
export function subPriceLines(b, sub) {
  const plan = sub?.plan_name || b?._sub?.plan_name || ''
  const lines = [
    { label: 'Nájem motorky', amount: 0, why: `${freeInSub(plan)}${b.subscription_list_price != null ? ` — běžná cena ${fmtKc(b.subscription_list_price)} jen pro informaci` : ''}` },
    { label: 'Výbava', amount: 0, why: freeInSub(plan) },
  ]
  const extra = Number(b.subscription_extra_days) || 0
  if (extra > 0) {
    const waived = Math.min(extra, Math.max(0, Number(b.subscription_extra_waived) || 0))
    const max = sub?.max_rental_days
    lines.push({ label: 'Dny navíc nad limit tarifu', amount: Number(b.subscription_extra_paid) || 0,
      why: `${extraDaysText(extra, waived)}${max ? ` (tarif kryje nejvýš ${max} dní na výpůjčku)` : ''} — dny nad limit se doplácejí běžnou cenou${waived > 0 ? '; prominuté dny obsluha odpustila, platí se 0 Kč' : ''}` })
  }
  const fee = Number(b.delivery_fee) || 0
  if (fee > 0) {
    lines.push({ label: 'Přistavení / odvoz', amount: fee,
      why: `doprava se z předplatného nehradí — platí se${b.delivery_km_rate != null ? ` sazbou tarifu ${b.delivery_km_rate} Kč/km` : ' sazbou tarifu'}${b.delivery_base_fee != null && Number(b.delivery_base_fee) > 0 ? ` + základ ${fmtKc(b.delivery_base_fee)}` : ''}` })
  }
  return lines
}

/** Název tarifu výpůjčky: ze serverového rozpisu, jinak z načteného předplatného (i když RPC rozpisu chybí). */
export function useSubPlanName(booking) {
  const bd = useSubBreakdown(booking)
  const [name, setName] = useState('')
  const subId = booking?.subscription_id || null
  const have = bd?.planName || booking?._sub?.plan_name || ''
  useEffect(() => {
    setName('')
    if (!subId || have) return undefined
    let on = true
    planNameOf(subId).then(n => { if (on) setName(n) })
    return () => { on = false }
  }, [subId, have])
  return have || name
}
const planNames = new Map()
function planNameOf(subId) {
  if (!planNames.has(subId)) planNames.set(subId, subscriptionLabels([subId]).then(r => (r.ok && r.data?.[0]?.plan_name) || '').catch(() => ''))
  return planNames.get(subId)
}

export default function SubPriceExplain({ booking, sub }) {
  const bd = useSubBreakdown(booking)
  // server (b7a) = jediný zdroj: řádky s důvodem, součet = cena; bez RPC dosavadní odvození ze sloupců rezervace
  const lines = bd ? bd.lines.map(l => ({ label: l.text || LINE[l.code] || 'Další položka', amount: l.amount, why: '', code: l.code })) : subPriceLines(booking, sub)
  const total = bd ? bd.total : Number(booking.total_price) || 0
  const plan = bd?.planName || sub?.plan_name
  if (bd) return (
    <div className="mt-2 rounded-lg" data-sub-price-explain="server" style={{ background: '#fff', border: '1px solid #ddd6fe' }}>
      {lines.map((l, i) => (
        <div key={i} data-line={l.code} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-1.5" style={{ borderTop: i === 0 ? 'none' : '1px solid #ede9fe' }}>
          <span style={{ flex: '1 1 220px' }}>{l.label}</span>
          <strong style={{ color: l.amount !== 0 ? '#0f1a14' : '#5b21b6', whiteSpace: 'nowrap' }}>{fmtKc(l.amount)}</strong>
        </div>
      ))}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-1.5" style={{ borderTop: '1px solid #ddd6fe', background: '#faf5ff', borderRadius: '0 0 8px 8px' }}>
        <span style={{ flex: '1 1 220px' }}><strong>Zákazník platí</strong> <span style={{ color: '#475569' }}>— {bd.summary || (total > 0 ? 'jen položky uvedené s částkou' : `nic, vše je ${freeInSub(plan)}`)}{bd.limitDays ? ` Limit tarifu: ${bd.limitDays} dní na výpůjčku.` : ''}</span></span>
        <strong style={{ whiteSpace: 'nowrap' }}>{fmtKc(total)}</strong>
      </div>
    </div>
  )
  return (
    <div className="mt-2 rounded-lg" data-sub-price-explain="derived" style={{ background: '#fff', border: '1px solid #ddd6fe' }}>
      {lines.map((l, i) => (
        <div key={l.label} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-1.5" style={{ borderTop: i === 0 ? 'none' : '1px solid #ede9fe' }}>
          <span style={{ flex: '1 1 220px' }}><strong>{l.label}</strong> <span style={{ color: '#475569' }}>— {l.why}</span></span>
          <strong style={{ color: l.amount > 0 ? '#0f1a14' : '#5b21b6', whiteSpace: 'nowrap' }}>{fmtKc(l.amount)}</strong>
        </div>
      ))}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-1.5" style={{ borderTop: '1px solid #ddd6fe', background: '#faf5ff', borderRadius: '0 0 8px 8px' }}>
        <span><strong>Zákazník platí</strong> <span style={{ color: '#475569' }}>— {total > 0 ? 'jen položky mimo předplatné (viz výše)' : `nic, vše je ${freeInSub(sub?.plan_name)}`}</span></span>
        <strong style={{ whiteSpace: 'nowrap' }}>{fmtKc(total)}</strong>
      </div>
    </div>
  )
}

/** Proč se při zkrácení / stornu vrací právě tolik (suchý běh změny: `storno_reason`, `storno_free`, `storno_pct`). */
export function stornoWhy(q, planName) {
  const r = q?.storno_reason || (q?.storno_free || q?.free_cancel ? 'free_cancel_not_picked_up' : null)
  if (r === 'free_cancel_not_picked_up') return `vrací se 100 % — zákazník motorku ještě nepřevzal a jako předplatitel${planName ? ` (tarif ${planName})` : ''} má storno zdarma`
  if (r === 'storno_tier') return `vrací se ${q.storno_pct ?? '?'} % podle storno podmínek (čas do začátku výpůjčky) — výpůjčka už běží nebo předplatitelské storno zdarma neplatí`
  if (r === 'no_refund') return 'nic se nevrací — změna nezkracuje žádné zaplacené dny'
  return ''
}
