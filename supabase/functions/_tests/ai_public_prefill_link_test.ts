// Odkaz na předvyplněný formulář (ai-public-agent/prefill-link.ts, 2026-12-18): chat rezervace nezakládá.
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { buildPrefillLink, PREFILL_TOOL } from '../ai-public-agent/prefill-link.ts'
import { PUBLIC_TOOLS } from '../ai-public-agent/tools-defs.ts'

const MOTO = 'a0000001-0000-0000-0000-000000000006'
const BR = '11111111-1111-1111-1111-111111111111'

Deno.test('chat nemá nástroj na založení rezervace, jen odkaz na formulář', () => {
  const names = PUBLIC_TOOLS.map((t) => t.name)
  assert(!names.includes('create_booking_request'))
  assert(!names.some((n) => /^create_/.test(n)))
  assertEquals(names.filter((n) => n === 'redirect_to_booking').length, 1)
  assertEquals(PREFILL_TOOL.name, 'redirect_to_booking')
})

Deno.test('motorka: osobní údaje jen v prefill, ne v adrese', () => {
  const r = buildPrefillLink({
    moto_id: MOTO, start_date: '2027-06-10', end_date: '2027-06-12', pickup_time: '14:30', delivery_address: 'Masarykovo nám. 1, Jihlava',
    name: ' Jana Nováková ', email: 'Jana@Example.com', phone: '774 111 222', date_of_birth: '1971-03-05', promo_code: 'KOD1',
    passenger_gear: true, rider_sizes: { helmet: 'L', x: 'y' }, password: 'tajne1234', consent_vop: true,
  }, 'cs') as Record<string, any>
  const u = new URL(r.url)
  assertEquals(u.pathname, '/rezervace')
  assertEquals([u.searchParams.get('moto'), u.searchParams.get('start'), u.searchParams.get('end'), u.searchParams.get('delivery'), u.searchParams.get('ai')], [MOTO, '2027-06-10', '2027-06-12', '1', '1'])
  for (const pii of ['Jana', 'example', '774', '1971', 'Jihlava', 'KOD1']) assert(!r.url.includes(pii), pii)
  assertEquals(r.prefill.name, 'Jana Nováková')
  assertEquals(r.prefill.email, 'jana@example.com')
  assertEquals(r.prefill.dob, '1971-03-05')
  assertEquals(r.prefill.rider_sizes, { helmet: 'L' })
  assertEquals(r.prefill.delivery, 'Masarykovo nám. 1, Jihlava')
  // heslo ani souhlasy se nikdy nepředvyplňují
  assert(!JSON.stringify(r).includes('tajne1234'))
  assert(!('consent_vop' in r.prefill) && !('password' in r.prefill))
})

Deno.test('neplatné vstupy se zahodí, konec bez začátku neprojde', () => {
  const r = buildPrefillLink({ moto_id: 'x', start_date: '10.6.2027', end_date: '2027-06-12', pickup_time: '25:00', date_of_birth: 'včera' }, 'cs') as Record<string, any>
  const u = new URL(r.url)
  assertEquals([u.searchParams.get('moto'), u.searchParams.get('start'), u.searchParams.get('end')], [null, null, null])
  assertEquals(r.prefill, { kind: 'moto' })
  const e = buildPrefillLink({ moto_id: MOTO, start_date: '2027-06-10', end_date: '2027-06-01' }, 'cs') as Record<string, any>
  assertEquals(new URL(e.url).searchParams.get('end'), '2027-06-10')
})

Deno.test('výbava: stránka Půjčení oblečení, každý druh jednou, čas jen celá hodina', () => {
  const r = buildPrefillLink({
    kind: 'gear', branch_id: BR, start_date: '2027-06-10', end_date: '2027-06-11', pickup_time: '15:30',
    items: [{ key: 'helmet', size: 'L' }, { key: 'helmet', size: 'M' }, { key: 'moto', size: 'X' }, { key: 'boots' }], name: 'Jan',
  }, 'cs') as Record<string, any>
  const u = new URL(r.url)
  assertEquals(u.pathname, '/pujceni-obleceni')
  assertEquals([u.searchParams.get('pobocka'), u.searchParams.get('start'), u.searchParams.get('end'), u.searchParams.get('ai')], [BR, '2027-06-10', '2027-06-11', '1'])
  assertEquals(r.prefill.items, [{ key: 'helmet', size: 'L' }, { key: 'boots' }])
  assert(!('pickup_time' in r.prefill))
})

Deno.test('předplatné: tarif a úhrada v adrese, kontakt jen v prefill; bez tarifu chyba', () => {
  const r = buildPrefillLink({ kind: 'subscription', plan: 'STANDARD', billing: 'annual', name: 'Jan' }, 'cs') as Record<string, any>
  const u = new URL(r.url)
  assertEquals([u.pathname, u.searchParams.get('tarif'), u.searchParams.get('platba')], ['/predplatne/koupit', 'standard', 'annual'])
  assertEquals(r.prefill, { kind: 'subscription', name: 'Jan' })
  assertEquals(u.searchParams.get('ai'), '1')
  assert(!r.url.includes('Jan'))
  assert('error' in (buildPrefillLink({ kind: 'subscription' }, 'cs') as Record<string, unknown>))
})
