// Doklad o platbě za doplatek výměny motorky: jen zaplacený (payment_ref), nikdy dvakrát, správný text řádku.
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { swapEditDoc, swapEditItem, swapEditOf } from '../generate-invoice/edit-swap.ts'

const rec = (o: Record<string, unknown>) => ({ at: '2026-12-17T09:59:00Z', type: 'moto_swap_shorten', net: 600, new_moto_id: 'm2', ...o })

Deno.test('výměna bez značky platby = nezaplaceno (doklad se nevystaví)', () => {
  const s = swapEditOf([{ at: '2026-12-01T00:00:00Z', source: 'edit' }, rec({})], 600)
  assert(s); assertEquals(s.paid, false); assertEquals(s.ref, null)
})

Deno.test('výměna se značkou platby = zaplaceno; replace i předplatné', () => {
  const s = swapEditOf([rec({ payment_ref: 'pi_1' })], 600)
  assert(s?.paid); assertEquals(s?.ref, 'pi_1'); assertEquals(s?.sub, false)
  const r = swapEditOf([rec({ type: 'moto_swap_replace', price_diff: 615, net: 600.4, payment_ref: 'pi_2' })], 615)
  assert(r?.paid); assertEquals(r?.type, 'moto_swap_replace')
  assert(swapEditOf([rec({ sub_swap: true, payment_ref: 'pi_3' })], 600)?.sub)
})

Deno.test('starý záznam výměny s jinou částkou není tato úprava; stejná částka ano; běžná úprava = null', () => {
  const old = rec({ at: '2026-12-10T09:00:00Z' })
  assertEquals(swapEditOf([old], 900), null)
  assert(swapEditOf([old], 600))
  assertEquals(swapEditOf([{ at: '2026-12-17T09:59:00Z', from_end: '2026-12-20', to_end: '2026-12-22' }], 600), null)
  assertEquals(swapEditOf(null, 600), null)
  assertEquals(swapEditOf([rec({ payment_ref: 'x' }), { at: '2026-12-17T09:59:30Z', source: 'edit' }], 600), null)
})

Deno.test('text řádku: běžná výměna, replace, předplatné', () => {
  const s = swapEditOf([rec({ payment_ref: 'pi_1' })], 600)!
  const a = swapEditItem(s, { oldMoto: 'CF 450 (1A1)', newMoto: 'BMW R1300 (2B2)', amount: 600 })
  assertEquals(a.label, 'ÚPRAVA — doplatek za výměnu motorky')
  assert(a.item.description.includes('CF 450 (1A1) za BMW R1300 (2B2)')); assertEquals(a.item.unit_price, 600)
  assert(a.item.description.includes('navazující rezervace'))
  const r = swapEditOf([rec({ type: 'moto_swap_replace', payment_ref: 'p' })], 600)!
  const b = swapEditItem(r, { oldMoto: 'BMW R1300 (2B2)', newMoto: 'BMW R1300 (2B2)', amount: 600 })
  assert(b.item.description.includes('výměnu motorky na BMW R1300 (2B2) —')); assert(!b.item.description.includes('navazující'))
  const c = swapEditItem(s, { oldMoto: 'A', newMoto: 'B', amount: 300, planName: 'STANDARD' })
  assert(c.item.description.includes('dny navíc nad limit tarifu STANDARD')); assert(c.item.description.includes('zdarma v rámci vašeho předplatného'))
})

Deno.test('nikdy dvakrát: doklad vystavený po zápisu výměny se vrátí i po 15 minutách', async () => {
  const seen: Record<string, unknown> = {}
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'neq', 'order']) q[m] = () => q
  q.gte = (c: string, v: string) => { seen[c] = v; return q }
  q.limit = () => Promise.resolve({ data: [{ id: 'i1', number: 'DP-1', pdf_path: 'invoices/i1.pdf' }] })
  const sb = { from: () => q }
  const s = swapEditOf([rec({ at: '2026-12-17T06:00:00Z', payment_ref: 'pi_1' })], 600)!
  const d = await swapEditDoc(sb, 'b1', 'payment_receipt', 600, s)
  assertEquals(d.id, 'i1'); assertEquals(seen.created_at, '2026-12-17T05:59:00.000Z')
})

import { SWAP_UNPAID_LANGS, SWAP_UNPAID_MARK, swapUnpaidAmount, swapUnpaidNote } from '../send-booking-email/return-moved.ts'
Deno.test('mail: nezaplacený doplatek výměny — 8 jazyků, částka, nikdy formulace „zaplaceno“', () => {
  assertEquals(SWAP_UNPAID_LANGS.sort(), ['cs', 'de', 'en', 'es', 'fr', 'nl', 'pl', 'uk'])
  assertEquals(swapUnpaidAmount('1 200'), '1 200 Kč'); assertEquals(swapUnpaidAmount('1 200 Kč'), '1 200 Kč')
  for (const l of SWAP_UNPAID_LANGS) {
    const n = swapUnpaidNote(l, '1 200 Kč')
    assert(n.startsWith(SWAP_UNPAID_MARK), l); assert(n.includes('<strong>1 200 Kč</strong>'), l)
  }
  const cs = swapUnpaidNote('cs', '600 Kč')
  assert(cs.includes('není uhrazen') && cs.includes('na pobočce') && cs.includes('s obsluhou'))
  assert(swapUnpaidNote('xx', '1 Kč').includes('není uhrazen')) // neznámý jazyk → čeština
})
