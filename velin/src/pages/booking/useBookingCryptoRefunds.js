import { useState, useEffect, useCallback } from 'react'
import { loadRefunds } from '../accounting/crypto/cryptoApi'

/**
 * Krypto vratky rezervace (crypto_refunds, bez zrušených) pro detail rezervace. Znovu se načtou s každým novým
 * načtením dobropisů (`dep`). Bez nasazeného SQL vždy [] → detail se chová přesně jako dřív.
 */
export function useBookingCryptoRefunds(bookingId, dep) {
  const [rows, setRows] = useState([])
  const load = useCallback(async () => {
    if (!bookingId) return
    const r = await loadRefunds({ open: false, bookingId })
    setRows(r.ok ? r.rows.filter(f => f.status !== 'cancelled') : [])
  }, [bookingId])
  useEffect(() => { load() }, [load, dep])
  return { rows, reload: load }
}

/** Ruční dobropis, který vyřizuje krypto vratka (vrací se kryptem, ne převodem na účet) — jinak null. */
export function cryptoRefundOfCreditNote(cn, cryptoRefunds) {
  if (!cn) return null
  return (cryptoRefunds || []).find(f => f.credit_note_id === cn.id) || null
}
