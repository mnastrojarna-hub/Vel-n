// Pojistky create_booking_request (ai-public-agent/booking-guard.ts, audit 2026-12-18).
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { bookingRefusal, buildDiscounts, normalizeExtras, pickupLeadError } from '../ai-public-agent/booking-guard.ts'

const ACC = [
  { key: 'passenger_gear', price_czk: 690, pricing_unit: 'per_booking', is_active: true },
  { key: 'boots_rider', price_czk: 290, pricing_unit: 'per_booking', is_active: true },
  { key: 'boots_passenger', price_czk: 100, pricing_unit: 'per_day', is_active: true },
]
// deno-lint-ignore no-explicit-any
function fakeSb(rpc: Record<string, any> = {}): any {
  return {
    from: () => ({ select: () => ({ in: (_c: string, keys: string[]) => Promise.resolve({ data: ACC.filter((r) => keys.includes(r.key)), error: null }) }) }),
    rpc: (name: string) => Promise.resolve({ data: rpc[name] ?? null, error: null }),
  }
}

Deno.test('výbava: cena ze serveru, ne z modelu; názvy jako web', async () => {
  const r = await normalizeExtras(fakeSb(), [{ name: 'Výbava spolujezdce', unit_price: 1 }, { type: 'boots_rider' }, { name: 'Boty spolujezdce' }], 3)
  assert('extras' in r)
  assertEquals(r.extras, [
    { name: 'Výbava spolujezdce', unit_price: 690 },
    { name: 'Boty řidič', unit_price: 290 },
    { name: 'Boty spolujezdce', unit_price: 300 },
  ])
})

Deno.test('přistavení / vozík / GPS jako extra = odmítnuto', async () => {
  for (const n of ['Přistavení motorky', 'Vozík', 'GPS']) {
    const r = await normalizeExtras(fakeSb(), [{ name: n, unit_price: 0 }], 2)
    assert('error' in r, n)
  }
})

Deno.test('kód: promo i poukaz → p_discounts, neplatný → chyba', async () => {
  const p = await buildDiscounts(fakeSb({ validate_promo_code: { valid: true } }), 'jaro10')
  assertEquals(p, { discounts: [{ kind: 'promo_code', code: 'JARO10' }] })
  const v = await buildDiscounts(fakeSb({ validate_voucher_code: { valid: true } }), 'MG-ABC')
  assertEquals(v, { discounts: [{ kind: 'voucher', code: 'MG-ABC' }] })
  assert('error' in await buildDiscounts(fakeSb(), 'NIC'))
  assertEquals(await buildDiscounts(fakeSb(), ''), { discounts: null })
})

Deno.test('odmítnutí RPC se nikdy nevydá za vytvořenou rezervaci', () => {
  assert(bookingRefusal({ error: 'Booking overlap — motorka není v termínu dostupná' })?.error.includes('NEBYLA'))
  assert(bookingRefusal({})?.error.includes('NEBYLA'))
  assertEquals(bookingRefusal({ booking_id: 'x', amount: 100 }), null)
})

Deno.test('předstih vyzvednutí jako web', () => {
  assert(pickupLeadError('2020-01-01', '10:00', 'samoobslužná'))
  assertEquals(pickupLeadError('2099-01-01', '10:00', 'obslužná'), null)
})
