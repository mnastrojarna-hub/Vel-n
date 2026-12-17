import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadSwapChains } from './swapChain'

const num = (id) => `#${String(id || '').slice(-8).toUpperCase()}`
const motoName = (b) => [b?.motorcycles?.model, b?.motorcycles?.spz].filter(Boolean).join(' · ')
const day = (d) => (d ? new Date(d).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' }) : '')

/** Štítek v seznamu rezervací: „VÝMĚNA 1/2“ = jeden pronájem rozdělený výměnou motorky. */
export function SwapTag({ b, className = '' }) {
  const s = b?._swap
  if (!s) return null
  const other = s.prev || s.next
  return (
    <span className={className} data-swap-tag={`${s.index}/${s.total}`} style={{ background: '#ccfbf1', color: '#0f766e' }}
      title={`Výměna motorky — jeden pronájem, část ${s.index} z ${s.total}${other ? ` (${s.prev ? 'navazuje na' : 'pokračuje rezervací'} ${num(other.id)})` : ''}`}>
      VÝMĚNA {s.index}/{s.total}
    </span>
  )
}

/** Detail rezervace: řádek „Výměna motorky“ s odkazy na ostatní části téhož pronájmu. Jen zobrazení. */
export function SwapChainLine({ booking }) {
  const [info, setInfo] = useState(null)
  const id = booking?.id
  const prevId = booking?.continues_booking_id || null
  useEffect(() => {
    let on = true
    setInfo(null)
    if (!id) return undefined
    loadSwapChains([{ id, continues_booking_id: prevId, status: booking.status, start_date: booking.start_date, end_date: booking.end_date, motorcycles: booking.motorcycles || null }])
      .then(m => { if (on) setInfo(m[id] || null) })
    return () => { on = false }
  }, [id, prevId]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return null
  const link = { color: '#0f766e', fontWeight: 800, textDecoration: 'underline' }
  const part = (b, word) => (
    <>
      <Link to={`/rezervace/${b.id}`} style={link} data-swap-link={b.id}>{num(b.id)}</Link>
      {motoName(b) ? ` (${word} ${motoName(b)}${b.start_date ? `, ${day(b.start_date)} – ${day(b.end_date)}` : ''})` : ''}
    </>
  )
  return (
    <div className="mb-5 rounded-card" data-swap-line={`${info.index}/${info.total}`}
      style={{ padding: '10px 14px', background: '#f0fdfa', border: '1px solid #99f6e4', color: '#134e4a', fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
      <b>Výměna motorky</b> — jeden pronájem, část {info.index} z {info.total}:
      {info.prev && <> tato rezervace navazuje na {part(info.prev, 'předchozí motorka')}</>}
      {info.prev && info.next && <> a</>}
      {info.next && <> {info.prev ? '' : 'tato rezervace '}pokračuje rezervací {part(info.next, 'nová motorka')}</>}
      .
    </div>
  )
}
