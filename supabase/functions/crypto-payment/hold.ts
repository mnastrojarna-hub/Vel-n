// ===== crypto-payment/hold.ts =====
// Skutečný konec držení kurzu / termínu pro NOVÝ krypto požadavek rezervace — stejné pravidlo jako SQL
// create_crypto_payment_request (20261214d3, H5): termín drží nejdéle lhůta PRVNÍHO krypto požadavku rezervace
// (appka: 30 min od něj), nejméně 10 min na odeslání. Web / appka podle toho píšou „Kurz držíme …“ PŘED založením
// požadavku, aby text nesliboval víc, než server pak dá (po založení platí `expires_at` požadavku).
// Sjednocení plateb (SQL 20261219h): appka s vyžádaným oknem (`bookings.pay_hold_until`) drží do konce okna.
import type { Row, Sb } from './util.ts'

export type Hold = { hold_until: string; hold_minutes: number; hold_shortened: boolean }

/** Čistý výpočet (ms). `firstMs` = vznik prvního krypto požadavku rezervace (null = ještě žádný). */
export function holdEndMs(nowMs: number, quoteMin: number, firstMs: number | null, app: boolean, appWindowMs: number | null = null): number {
  const min = Math.max(10, Math.min(Math.round(quoteMin) || 0, 10080))
  const full = nowMs + min * 60_000
  const first = firstMs ?? nowMs
  const appCap = !app ? Infinity : appWindowMs != null && appWindowMs > first ? appWindowMs : first + 30 * 60_000
  const hold = Math.min(full, first + min * 60_000, appCap)
  return Math.min(full, Math.max(hold, nowMs + 10 * 60_000))
}

/** Údaje do odpovědi z hotového požadavku (`expires_at`) nebo z výpočtu. */
export function holdOf(endMs: number, nowMs: number, quoteMin: number): Hold {
  const minutes = Math.max(0, Math.floor((endMs - nowMs) / 60_000))
  return { hold_until: new Date(endMs).toISOString(), hold_minutes: minutes, hold_shortened: minutes + 1 < Math.round(quoteMin) }
}

/** Držení pro rezervaci PŘED založením požadavku; null = nelze určit (chybí SQL / rezervace) → klient použije nabídku. */
export async function bookingHold(sb: Sb, bookingId: string, quoteMin: number, nowMs = Date.now()): Promise<Hold | null> {
  try {
    const b = await sb.from('bookings').select('id, booking_source, restored_by_source').eq('id', bookingId).maybeSingle()
    if (b.error || !b.data) return null
    const r = await sb.from('crypto_payment_requests').select('created_at').eq('booking_id', bookingId).eq('kind', 'booking')
      .order('created_at', { ascending: true }).limit(1)
    if (r.error) return null
    const first = Date.parse(String(((r.data || []) as Row[])[0]?.created_at || ''))
    const app = b.data.booking_source === 'app' || b.data.restored_by_source === 'app'
    let win: number | null = null
    if (app) { // sloupec existuje až od SQL 20261219b — bez něj dnešních 30 min
      const w = await sb.from('bookings').select('pay_hold_until').eq('id', bookingId).maybeSingle()
      const t = Date.parse(String(w.error ? '' : w.data?.pay_hold_until || ''))
      if (Number.isFinite(t)) win = t
    }
    return holdOf(holdEndMs(nowMs, quoteMin, Number.isFinite(first) ? first : null, app, win), nowMs, quoteMin)
  } catch { return null }
}
