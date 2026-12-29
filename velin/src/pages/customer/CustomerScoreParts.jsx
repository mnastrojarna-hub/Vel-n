import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { getRank } from './customerScore'

/** Ovládání admin hodnocení −10 až +10 */
export function RatingControl({ value, onChange, saving }) {
  const col = value > 0 ? '#1a8a18' : value < 0 ? '#dc2626' : '#1a2e22'
  return (
    <div>
      {/* Telefon (< 640 px): rychlé volby −10 … +10 na vlastním řádku */}
      <div className="flex items-center gap-3 max-sm:flex-wrap">
        <button
          type="button"
          onClick={() => onChange(value - 1)}
          disabled={value <= -10}
          className="rounded-btn font-extrabold text-lg flex items-center justify-center max-lg:shrink-0"
          style={{ width: 40, height: 40, background: '#fee2e2', color: '#dc2626', opacity: value <= -10 ? 0.4 : 1 }}
        >−</button>
        <div className="flex flex-col items-center max-lg:shrink-0" style={{ minWidth: 70 }}>
          <span className="text-2xl font-extrabold" style={{ color: col }}>{value > 0 ? `+${value}` : value}</span>
          <span className="text-xs" style={{ color: '#1a2e22' }}>{saving ? 'ukládá…' : 'bodů'}</span>
        </div>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          disabled={value >= 10}
          className="rounded-btn font-extrabold text-lg flex items-center justify-center max-lg:shrink-0"
          style={{ width: 40, height: 40, background: '#dcfce7', color: '#1a8a18', opacity: value >= 10 ? 0.4 : 1 }}
        >+</button>
        <div className="flex-1" />
        <div className="flex gap-1 flex-wrap justify-end max-sm:basis-full max-sm:justify-start">
          {[-10, -5, 0, 5, 10].map(v => (
            <button
              key={v}
              type="button"
              onClick={() => onChange(v)}
              className="rounded-btn text-sm font-bold max-lg:min-h-[40px] max-lg:min-w-[48px]"
              style={{
                padding: '6px 10px',
                background: value === v ? (v > 0 ? '#1a8a18' : v < 0 ? '#dc2626' : '#0f1a14') : '#f3f4f6',
                color: value === v ? '#fff' : '#0f1a14',
              }}
            >{v > 0 ? `+${v}` : v}</button>
          ))}
        </div>
      </div>
      {/* Stupnice −10 … 0 … +10 */}
      <div className="mt-3 rounded-full overflow-hidden relative" style={{ height: 6, background: '#e5e7eb' }}>
        {value >= 0 ? (
          <div className="absolute rounded-r-full h-full transition-all" style={{ left: '50%', width: `${(value / 10) * 50}%`, background: '#1a8a18' }} />
        ) : (
          <div className="absolute rounded-l-full h-full transition-all" style={{ right: '50%', width: `${(Math.abs(value) / 10) * 50}%`, background: '#dc2626' }} />
        )}
        <div className="absolute h-full" style={{ left: '50%', width: 2, background: '#9ca3af' }} />
      </div>
    </div>
  )
}

/** Kompaktní badge pro hlavičku */
export function ScoreBadge({ userId }) {
  const [data, setData] = useState(null)

  useEffect(() => {
    if (!userId) return
    supabase.from('profiles').select('reliability_score').eq('id', userId).single()
      .then(({ data: p }) => {
        const s = p?.reliability_score   // nehodnocený (méně než dvě půjčky) nemá `total`; 0 bez ručního hodnocení = bez historie
        if (s?.total != null && (Number(s.total) !== 0 || Number(s.admin_rating))) setData(s)
      })
  }, [userId])

  if (!data) return null
  const r = getRank(data.total)
  return (
    <span className="rounded-btn text-sm font-extrabold uppercase tracking-wide inline-flex items-center gap-1" style={{ padding: '4px 12px', background: r.bg, color: r.color }}>
      {r.rank} · {data.total}
    </span>
  )
}

export function ScoreRow({ label, detail, score, max, color }) {
  const pct = max > 0 ? (score / max) * 100 : 0
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="flex justify-between text-sm">
          <span style={{ color: '#0f1a14' }}>{label}</span>
          <span style={{ color: '#1a2e22' }}>{detail}</span>
        </div>
        <div className="rounded-full overflow-hidden mt-1" style={{ height: 4, background: '#e5e7eb' }}>
          <div className="rounded-full h-full" style={{ width: `${pct}%`, background: color }} />
        </div>
      </div>
      <span className="text-sm font-bold" style={{ color, minWidth: 50, textAlign: 'right' }}>{score}/{max}</span>
    </div>
  )
}

export function PenaltyRow({ label, count, penalty, max }) {
  const pct = max > 0 ? (penalty / max) * 100 : 0
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="flex justify-between text-sm">
          <span style={{ color: '#0f1a14' }}>{label}{count != null ? ` (${count}x)` : ''}</span>
        </div>
        <div className="rounded-full overflow-hidden mt-1" style={{ height: 4, background: '#e5e7eb' }}>
          <div className="rounded-full h-full" style={{ width: `${pct}%`, background: '#dc2626' }} />
        </div>
      </div>
      <span className="text-sm font-bold" style={{ color: penalty > 0 ? '#dc2626' : '#1a8a18', minWidth: 50, textAlign: 'right' }}>-{penalty}/{max}</span>
    </div>
  )
}
