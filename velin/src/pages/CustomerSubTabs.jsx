import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Card from '../components/ui/Card'
import StatusBadge, { displayBookingStatus } from '../components/ui/StatusBadge'
import { Loading, LoadError, Empty } from '../components/ui/States'
import { bookingItemLabel, isGearBooking } from '../lib/bookingKind'
import { czk, dateText } from '../lib/format'

// Řádky jednoho dotazu; výpadek = chyba s „Zkusit znovu“, ne prázdný seznam
function useRows(makeQuery, userId) {
  const [state, setState] = useState({ rows: [], loading: true, error: null })
  const load = () => {
    setState(s => ({ ...s, loading: true, error: null }))
    makeQuery().then(({ data, error }) => setState({ rows: data || [], loading: false, error }), error => setState({ rows: [], loading: false, error }))
  }
  useEffect(load, [userId])   // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, load }
}

export function CustomerBookings({ userId }) {
  const navigate = useNavigate()
  const { rows: bookings, loading, error, load } = useRows(() =>
    supabase.from('bookings').select('*, motorcycles!moto_id(id, model, spz)').eq('user_id', userId).order('start_date', { ascending: false }), userId)

  if (loading) return <Loading />
  if (error) return <LoadError error={error} onRetry={load} what="rezervace zákazníka" />

  return (
    <Card>
      {bookings.length === 0 ? <Empty compact>Žádné rezervace</Empty> : (
        <div className="space-y-3">
          {bookings.map(b => (
            // Telefon (< 768 px): popis rezervace na celý řádek, stav / cena / odkaz na motorku pod ním
            <div key={b.id} className="flex items-center gap-4 p-3 rounded-lg cursor-pointer hover:bg-[#e8f5e9] max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-2"
              style={{ background: '#f1faf7' }} onClick={() => navigate(`/rezervace/${b.id}`)}>
              <div className="flex-1 max-md:basis-full max-md:min-w-0 max-md:break-words">
                <span className="font-bold text-sm">{isGearBooking(b) ? bookingItemLabel(b) : b.motorcycles?.model || '\u2014'}</span>
                <span className="text-sm font-mono ml-2" style={{ color: '#1a2e22' }}>{b.motorcycles?.spz}</span>
                <span className="text-sm ml-3" style={{ color: '#1a2e22' }}>{dateText(b.start_date)} {'\u2192'} {dateText(b.end_date)}</span>
              </div>
              <StatusBadge status={displayBookingStatus(b)} />
              <span className="text-sm font-bold">{czk(b.total_price)}</span>
              {b.motorcycles?.id && (
                <button onClick={e => { e.stopPropagation(); navigate(`/flotila/${b.motorcycles.id}`) }}
                  className="text-sm font-bold cursor-pointer max-md:ml-auto max-lg:py-2" style={{ color: '#2563eb', background: 'none', border: 'none' }}>
                  {'\u2192'} Motorka
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

export function CustomerReviews({ userId }) {
  const { rows: reviews, loading, error, load } = useRows(() =>
    supabase.from('reviews').select('*').eq('user_id', userId).order('created_at', { ascending: false }), userId)

  if (loading) return <Loading />
  if (error) return <LoadError error={error} onRetry={load} what="hodnocení zákazníka" />

  return (
    <Card>
      {reviews.length === 0 ? <Empty compact>Žádná hodnocení</Empty> : (
        <div className="space-y-3">
          {reviews.map(r => (
            <div key={r.id} className="p-3 rounded-lg" style={{ background: '#f1faf7' }}>
              <div className="flex items-center gap-2 mb-1">
                <span className="font-bold text-sm">{'\u2605'.repeat(r.rating || 0)}{'\u2606'.repeat(5 - (r.rating || 0))}</span>
                <span className="text-sm" style={{ color: '#1a2e22' }}>{dateText(r.created_at)}</span>
              </div>
              <p className="text-sm" style={{ color: '#1a2e22' }}>{r.comment || '\u2014'}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
