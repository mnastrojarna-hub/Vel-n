// Výběr doplňkové výbavy (nepromoky, páteřák, tankvaky…) — výpůjčka jen výbavy i rezervace motorky (zdarma).
// Nabídka = get_gear_extras (jen volné kusy pobočky); RPC neexistuje / nic volného → sekce se neukáže.
// Doplňky, které už rezervace má, zůstávají v seznamu vždy (jinak by je uložení celého seznamu mlčky zrušilo).
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { czk, plural } from '../../lib/format'
import { EXTRA_LABELS, NO_SIZE, tierText, tierTotal } from '../../lib/gearPricing'

/** Nabídka doplňků: pole položek, nebo null (načítá se / backend doplňky nezná). */
export function useGearExtraOptions({ branchId = null, motoId = null, start, end, excludeId = null, enabled = true }) {
  const [items, setItems] = useState(null)
  useEffect(() => {
    setItems(null)
    if (!enabled || !(branchId || motoId) || !start || !end || end < start) return
    let alive = true
    supabase.rpc('get_gear_extras', { p_branch_id: branchId, p_start: start, p_end: end, p_moto_id: motoId, p_exclude_booking: excludeId })
      .then(({ data, error }) => { if (alive) setItems(!error && Array.isArray(data?.items) ? data.items : null) }, () => {})
    return () => { alive = false }
  }, [branchId, motoId, start, end, excludeId, enabled])
  return items
}

const btn = { width: 32, height: 32, borderRadius: 8, border: '1px solid #b6dccb', background: '#fff', fontSize: 18, fontWeight: 800, color: '#1a2e22', lineHeight: 1 }

function Stepper({ qty, max, disabled, onChange, label }) {
  return (
    <span className="inline-flex items-center gap-2 shrink-0">
      <button type="button" aria-label={`Ubrat ${label}`} disabled={disabled || qty <= 0} onClick={() => onChange(qty - 1)} className="cursor-pointer disabled:opacity-40 max-lg:min-h-[40px] max-lg:min-w-[40px]" style={btn}>−</button>
      <b className="text-sm text-center" style={{ minWidth: 16, color: '#0f1a14' }}>{qty}</b>
      <button type="button" aria-label={`Přidat ${label}`} disabled={disabled || qty >= max} onClick={() => onChange(qty + 1)} className="cursor-pointer disabled:opacity-40 max-lg:min-h-[40px] max-lg:min-w-[40px]" style={btn}>+</button>
    </span>
  )
}

/** value = [{key,size,qty}] (size 'UNI' = bez velikosti); `free` = zdarma k motorce; `days` = odhad ceny. */
export default function GearExtrasPicker({ options, value, onChange, days = 0, free = false, disabled = false }) {
  const list = value || []
  const offered = options || []
  const rows = [...offered, ...[...new Set(list.map(e => e.key))].filter(k => !offered.some(o => o.key === k))
    .map(k => ({ key: k, label: list.find(e => e.key === k)?.label || EXTRA_LABELS[k] || k, gone: true, sizes: [], max_qty: 0 }))]
  if (!rows.length) return null
  const qtyOf = (k, s) => list.find(e => e.key === k && e.size === s)?.qty || 0
  const set = (k, s, qty) => {
    const rest = list.filter(e => !(e.key === k && e.size === s))
    onChange(qty > 0 ? [...rest, { key: k, size: s, qty }] : rest)
  }
  return (
    <div className="space-y-2">
      {rows.map(o => {
        const mine = list.filter(e => e.key === o.key)
        const total = mine.reduce((n, e) => n + e.qty, 0)
        const known = o.sizes?.length ? o.sizes : o.gone ? [] : [{ size: NO_SIZE, free: o.max_qty }]
        const sizes = [...known, ...mine.filter(e => !known.some(s => s.size === e.size)).map(e => ({ size: e.size, free: 0 }))]
        return (
          <div key={o.key} className="flex items-center gap-x-3 gap-y-2 p-2 rounded-lg flex-wrap" style={{ background: total ? '#ecfeff' : '#f8faf9', border: `1px solid ${total ? '#67e8f9' : '#e5e7eb'}` }}>
            <div className="flex-1 min-w-[160px]">
              <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>{o.label}</div>
              <div className="text-xs" style={{ color: '#4a5a52' }}>
                {o.gone ? (options ? 'v termínu není na pobočce volné' : 'volné kusy se ověřují…') : free ? `zdarma · nejvýš ${o.max_qty} ks`
                  : `${tierText(o.price_first, o.price_next, o.price_long)}${days > 1 ? ` · ${plural(days, 'den', 'dny', 'dní')} ${czk(tierTotal(o.price_first, o.price_next, o.price_long, days))}` : ''} za kus`}
              </div>
            </div>
            {sizes.map(s => {
              const q = qtyOf(o.key, s.size)
              return (
                <span key={s.size} className="inline-flex items-center gap-2">
                  {s.size !== NO_SIZE && <span className="text-sm font-bold" style={{ color: '#1a2e22' }}>{s.size}</span>}
                  <Stepper qty={q} disabled={disabled} label={`${o.label}${s.size !== NO_SIZE ? ` ${s.size}` : ''}`}
                    max={Math.min(Number(s.free) || 0, q + Math.max(0, (Number(o.max_qty) || 0) - total))} onChange={n => set(o.key, s.size, n)} />
                </span>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
