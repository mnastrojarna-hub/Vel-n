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

/**
 * Část ručního dobropisu, kterou krypto vratky NEkryjí (Kč) — posílá se převodem na účet. Kryptem jde vrátit jen to,
 * co kryptem přišlo (zpevnění serveru, H6): zbytek server vede dál jako „vrátit na účet“ (admin_open_refunds,
 * manual_bank se zbytkem). `cryptoRefunds` = živé (nezrušené) vratky rezervace. Rozdíl do 1 Kč = zaokrouhlení kurzu.
 */
export function bankRemainderOfCreditNote(cn, cryptoRefunds) {
  if (!cn) return 0
  const live = (cryptoRefunds || []).filter(f => f.credit_note_id === cn.id)
  if (!live.length) return Math.abs(Number(cn.total) || 0)
  const rest = Math.abs(Number(cn.total) || 0) - live.reduce((s, f) => s + (Number(f.amount_czk) || 0), 0)
  return rest > 1 ? Math.round(rest * 100) / 100 : 0
}

/** Ruční dobropis, který vyřizuje krypto vratka (vrací se kryptem, ne převodem na účet) — jinak null. */
export function cryptoRefundOfCreditNote(cn, cryptoRefunds) {
  if (!cn) return null
  return (cryptoRefunds || []).find(f => f.credit_note_id === cn.id) || null
}
