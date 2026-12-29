import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import Card from '../../components/ui/Card'
import { Loading, LoadError } from '../../components/ui/States'
import { staffErr } from '../../lib/staffError'
import { computeScore } from './customerScore'
import { RatingControl, ScoreRow, PenaltyRow } from './CustomerScoreParts'

const clamp = (v) => Math.max(-10, Math.min(10, Number(v) || 0))

/** Záložka Skóre: rozpad se počítá živě (customerScore.js). Do profilu ho ukládá server (reliability_score.by = 'server');
 *  dokud ho server neumí, uloží ho při otevření tahle obrazovka jako dřív. Změna ručního hodnocení se ukládá vždy. */
export default function CustomerScoreWidget({ userId }) {
  const [raw, setRaw] = useState(null)
  const [adminRating, setAdminRating] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState(null)
  const rsRef = useRef({})      // existující reliability_score (kvůli zachování notes apod.)
  const loadedRef = useRef(false)
  const ratingChanged = useRef(false)
  const queueRef = useRef(Promise.resolve())   // rychlá klepnutí +/− se ukládají jedno po druhém

  useEffect(() => { if (userId) load() }, [userId])

  async function load() {
    setLoading(true); setError(null); setSaveErr(null)
    loadedRef.current = false; ratingChanged.current = false
    try {
      const [bRes, sRes, rRes, cRes, pRes] = await Promise.all([
        supabase.from('bookings').select('id, status, total_price, start_date, end_date, actual_return_date, returned_at, cancelled_by_source').eq('user_id', userId).not('is_test', 'is', true),
        supabase.from('sos_incidents').select('id, severity, is_customer_fault, user_id').eq('user_id', userId),
        supabase.from('reviews').select('id, rating').eq('user_id', userId),
        supabase.from('booking_complaints').select('id, status').eq('customer_id', userId),
        supabase.from('profiles').select('reliability_score').eq('id', userId).single(),
      ])
      // Bez úplných dat se nic nepočítá ani neukládá — výpadek jednoho dotazu by jinak přepsal poznámku a hodnocení v profilu
      const failed = [bRes, sRes, rRes, cRes, pRes].find(r => r.error)
      if (failed) throw failed.error
      rsRef.current = pRes.data?.reliability_score || {}
      setAdminRating(clamp(rsRef.current.admin_rating))
      setRaw({ bookings: bRes.data || [], sos: sRes.data || [], reviews: rRes.data || [], complaints: cRes.data || [] })
      loadedRef.current = true
    } catch (e) { setRaw(null); setError(e) }
    setLoading(false)
  }

  const score = useMemo(
    () => raw ? computeScore(raw.bookings, raw.sos, raw.reviews, raw.complaints, adminRating) : null,
    [raw, adminRating]
  )

  // Uložení skóre a ručního hodnocení do profilu (štítek v hlavičce); zachová notes a další pole
  useEffect(() => {
    if (!score || !userId || !loadedRef.current) return
    const cur = rsRef.current
    if (cur.by === 'server' && !ratingChanged.current) return   // skóre drží server — při otevření se nic nezapisuje
    const total = score.rated ? score.total : null, rankNow = score.rated ? score.rank.rank : null   // nehodnocený = bez skóre
    if ((cur.total ?? null) === total && (cur.rank ?? null) === rankNow && Number(cur.admin_rating || 0) === adminRating) return
    const next = { total, rank: rankNow, admin_rating: adminRating, computed_at: new Date().toISOString() }
    rsRef.current = { ...cur, ...next }
    if (ratingChanged.current) setSaving(true)
    queueRef.current = queueRef.current.then(async () => {
      // poznámku k zákazníkovi mohl mezitím změnit profil → doplnit do čerstvé hodnoty
      const { data, error: e } = await supabase.from('profiles').select('reliability_score').eq('id', userId).single()
      const res = e ? { error: e } : await supabase.from('profiles').update({ reliability_score: { ...(data?.reliability_score || {}), ...next } }).eq('id', userId)
      if (ratingChanged.current) setSaveErr(res.error ? staffErr(res.error) : null)
    }).catch(e => setSaveErr(staffErr(e))).then(() => setSaving(false))
  }, [score, adminRating, userId])

  function changeRating(v) {
    ratingChanged.current = true
    setAdminRating(clamp(v))
  }

  if (loading) return <Loading />
  if (error) return <LoadError error={error} onRetry={load} what="podklady pro skóre zákazníka" />
  if (!score) return null

  const { total, breakdown, adminRating: ar, penalties, totalPositive, totalNegative } = score
  // Hodnotí se až od druhé půjčky (customerScore.js) — do té doby není „rizikový“, jen o něm zatím moc nevíme
  const unrated = !score.rated
  const rank = unrated ? { rank: '–', color: '#6b7280', bg: '#f3f4f6',
    label: breakdown.bookings.value ? 'Zatím nehodnoceno — má za sebou jednu půjčku' : 'Zatím nehodnoceno — ještě si nepůjčil' } : score.rank

  return (
    <div className="space-y-3">
      {/* Hlavní skóre */}
      <Card>
        <div className="flex items-center gap-4">
          <div className="flex items-center justify-center rounded-full font-extrabold text-2xl" style={{ width: 64, height: 64, background: rank.bg, color: rank.color, border: `3px solid ${rank.color}` }}>
            {rank.rank}
          </div>
          <div>
            {!unrated && <div className="text-2xl font-extrabold" style={{ color: '#0f1a14' }}>{total} <span className="text-sm font-bold" style={{ color: '#1a2e22' }}>(−100 až 100)</span></div>}
            <div className="text-sm font-bold" style={{ color: rank.color }}>{unrated ? rank.label : `${rank.label} zákazník`}</div>
            {unrated && <div className="text-sm" style={{ color: '#6b7280' }}>Skóre se počítá od druhé půjčky. Dřív jen po SOS, pozdním vrácení, reklamaci nebo ručním hodnocení.</div>}
          </div>
          <div className="flex-1" />
          <div className="text-right">
            <div className="text-sm" style={{ color: '#1a8a18' }}>+{totalPositive}</div>
            {ar.value !== 0 && <div className="text-sm" style={{ color: ar.value > 0 ? '#1a8a18' : '#dc2626' }}>{ar.value > 0 ? '+' : ''}{ar.value} hodn.</div>}
            <div className="text-sm" style={{ color: '#dc2626' }}>-{totalNegative}</div>
          </div>
        </div>
        {/* Progress bar — centered at 0, range -100 to 100 */}
        {!unrated && <div className="mt-3 rounded-full overflow-hidden relative" style={{ height: 8, background: '#e5e7eb' }}>
          {total >= 0 ? (
            <div className="absolute rounded-r-full h-full transition-all" style={{ left: '50%', width: `${(total / 100) * 50}%`, background: rank.color }} />
          ) : (
            <div className="absolute rounded-l-full h-full transition-all" style={{ right: '50%', width: `${(Math.abs(total) / 100) * 50}%`, background: '#dc2626' }} />
          )}
          <div className="absolute h-full" style={{ left: '50%', width: 2, background: '#9ca3af' }} />
        </div>}
      </Card>

      {/* Pozitivní faktory */}
      <Card>
        <div className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a8a18' }}>Pozitivní faktory</div>
        <div className="space-y-2">
          <ScoreRow label="Celkový obrat" detail={`${Math.round(breakdown.revenue.value).toLocaleString('cs-CZ')} Kč`} score={breakdown.revenue.score} max={breakdown.revenue.max} color="#1a8a18" />
          <ScoreRow label="Dokončené rezervace" detail={`${breakdown.bookings.value}x`} score={breakdown.bookings.score} max={breakdown.bookings.max} color="#1a8a18" />
          <ScoreRow label="Průměrná délka půjčení" detail={`${breakdown.duration.value} dní`} score={breakdown.duration.score} max={breakdown.duration.max} color="#1a8a18" />
          <ScoreRow label="Průměrná cena/den" detail={`${breakdown.dailyPrice.value} Kč`} score={breakdown.dailyPrice.score} max={breakdown.dailyPrice.max} color="#1a8a18" />
          <ScoreRow label="Věrnost (opakovanost)" detail={breakdown.loyalty.value > 1 ? `${breakdown.loyalty.value} rezervací` : 'Jednorázový zákazník'} score={breakdown.loyalty.score} max={breakdown.loyalty.max} color="#1a8a18" />
        </div>
      </Card>

      {/* Hodnocení adminem */}
      <Card>
        <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#0f1a14' }}>Ruční hodnocení</div>
        <p className="text-sm mb-3" style={{ color: '#1a2e22' }}>
          Kladné = zákazník dává pozitivní recenze (Google, Heureka, Firmy.cz…), záporné = negativní.
          Čím víc platforem, tím vyšší hodnota. Rozsah −10 až +10.
          {ar.reviewCount > 0 && <span> · V appce: {ar.reviewCount} recenzí (průměr {ar.avgReviewRating}/5)</span>}
        </p>
        <RatingControl value={adminRating} onChange={changeRating} saving={saving} />
        {saveErr && <p className="text-sm mt-2" style={{ color: '#dc2626' }}>Hodnocení se neuložilo: {saveErr}</p>}
      </Card>

      {/* Negativní faktory */}
      <Card>
        <div className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#dc2626' }}>Srážky</div>
        <div className="space-y-2">
          <PenaltyRow label="SOS incidenty" count={penalties.sos.count} penalty={penalties.sos.penalty} max={penalties.sos.max} />
          <PenaltyRow label="Pozdní vrácení" penalty={penalties.late.penalty} max={penalties.late.max} />
          <PenaltyRow label="Storna zákazníkem" count={penalties.cancellations.count} penalty={penalties.cancellations.penalty} max={penalties.cancellations.max} />
          <PenaltyRow label="Reklamace" count={penalties.complaints.count} penalty={penalties.complaints.penalty} max={penalties.complaints.max} />
        </div>
        {totalNegative === 0 && <p className="text-sm mt-2" style={{ color: '#1a8a18' }}>Žádné srážky — čistý záznam</p>}
      </Card>
    </div>
  )
}
