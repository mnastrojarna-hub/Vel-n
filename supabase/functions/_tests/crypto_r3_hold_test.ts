// ===== _tests/crypto_r3_hold_test.ts =====
// R3-4 / R3-5 (2026-12-17): skutečné držení kurzu pro nový požadavek (crypto-payment/hold.ts = pravidlo SQL H5),
// `pending_crypto` v údajích požadavku i při založení, adresa obsluhy krypto mailů z company_info se zálohou.
import { holdEndMs, holdOf, bookingHold } from '../crypto-payment/hold.ts'
import { requestDetails } from '../_shared/crypto/request.ts'
import { opsEmail } from '../_shared/crypto/ops.ts'
import { FakeDb } from './fake-supabase.ts'

const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }
const NOW = Date.parse('2026-12-17T10:00:00Z'), MIN = 60_000

Deno.test('krypto držení: první požadavek celá lhůta, další jen do konce lhůty prvního, appka 30 min, nejméně 10 min', () => {
  eq(holdEndMs(NOW, 180, null, false) - NOW, 180 * MIN, 'první web')
  eq(holdEndMs(NOW, 180, NOW - 100 * MIN, false) - NOW, 80 * MIN, 'druhý web po 100 min')
  eq(holdEndMs(NOW, 180, NOW - 179 * MIN, false) - NOW, 10 * MIN, 'těsně před koncem → 10 min')
  eq(holdEndMs(NOW, 180, null, true) - NOW, 30 * MIN, 'první appka')
  eq(holdEndMs(NOW, 180, NOW - 25 * MIN, true) - NOW, 10 * MIN, 'druhý appka')
  eq(holdOf(NOW + 80 * MIN, NOW, 180), { hold_until: '2026-12-17T11:20:00.000Z', hold_minutes: 80, hold_shortened: true })
  eq(holdOf(NOW + 180 * MIN, NOW, 180).hold_shortened, false)
})

Deno.test('krypto držení: z rezervace a jejího prvního požadavku; bez tabulky / rezervace null (klient použije nabídku)', async () => {
  const B = '11111111-2222-4333-8444-555555555555'
  const d = new FakeDb({ bookings: [{ id: B, booking_source: 'web', restored_by_source: null }],
    crypto_payment_requests: [{ id: 'r2', booking_id: B, kind: 'booking', created_at: new Date(NOW - 20 * MIN).toISOString() },
      { id: 'r1', booking_id: B, kind: 'booking', created_at: new Date(NOW - 150 * MIN).toISOString() },
      { id: 'r0', booking_id: B, kind: 'surcharge', created_at: new Date(NOW - 170 * MIN).toISOString() }] })
  eq((await bookingHold(d, B, 180, NOW))?.hold_minutes, 30, 'zbývá 30 min')
  eq(await bookingHold(d, '99999999-2222-4333-8444-555555555555', 180, NOW), null)
  eq((await bookingHold(new FakeDb({ bookings: [{ id: B, booking_source: 'app' }], crypto_payment_requests: [] }), B, 180, NOW))?.hold_minutes, 30, 'appka')
})

Deno.test('krypto údaje požadavku: pending_crypto je vždy přítomné (i v odpovědi na založení bez sloupce)', () => {
  const base = { id: 'r', asset: 'btc', status: 'pending', address: 'bc1qtest', amount_crypto: '0.001', amount_czk: 1000, expires_at: new Date(Date.now() + 3600_000).toISOString() }
  eq(requestDetails(base).pending_crypto, '0.000000')
  eq(requestDetails({ ...base, pending_crypto: '0.0005' }).pending_crypto, '0.000500')
})

Deno.test('krypto maily obsluze: adresa z company_info, při chybě / bez nastavení dosavadní pevná', async () => {
  const prev = globalThis.fetch
  try {
    globalThis.fetch = (() => Promise.resolve(new Response('[]', { status: 200 }))) as typeof fetch
    eq(await opsEmail({ url: 'http://a.test', key: 'k' }), 'info@motogo24.cz', 'bez nastavení')
  } finally { globalThis.fetch = prev }
})
