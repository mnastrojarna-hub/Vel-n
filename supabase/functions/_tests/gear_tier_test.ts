// ===== _tests/gear_tier_test.ts =====
// Stupňovaný ceník výpůjčky JEN výbavy + doplňková výbava (2027-01-02, SQL 20270110b–e): vzorec, doklady
// (jeden řádek za celou výpůjčku, doplňky s počtem), smlouva, e-maily, mez vratky, AI nástroje a texty;
// dřívější řádky (bez price_first) i DB bez nového SQL beze změny.
import { gearSubtotal, lineTotal, publicLine, tierText, tierTotal } from '../_shared/gear-price.ts'
import { bookingExtras, motoExtrasOffer } from '../_shared/gear-extras.ts'
import { gearDaySource, gearInvoiceItems } from '../generate-invoice/gear-lines.ts'
import { gearPriceFloorCzk } from '../process-refund/gear.ts'
import { buildGearVars, loadGearPriceRows } from '../generate-document/gear-vars.ts'
import { buildAccessoriesBlock } from '../generate-document/vars.ts'
import { gearItemsText, renderGearItemsBlock } from '../_shared/email-gear-blocks.ts'
import { renderGearRentalEmail } from '../send-booking-email/gear-rental.ts'
import { gearItemsCs, gearPriceFacts } from '../_shared/agent-knowledge/gear-booking.ts'
import { formatGearBookingContext } from '../ai-moto-agent/gear-context.ts'
import { getGearRentalOffer } from '../_shared/agent-knowledge/gear-offer.ts'
import { createGearRental, gearRefusal } from '../ai-public-agent/chat-create-gear.ts'
import { FakeDb } from './gear-fake-supabase.ts'

// deno-lint-ignore no-explicit-any
type Any = any
function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
function ok(c: unknown, msg = '') { if (!c) throw new Error(`assert failed ${msg}`) }
const sum = (i: Array<{ qty: number; unit_price: number }>) => Math.round(i.reduce((s, x) => s + x.qty * x.unit_price, 0) * 100) / 100

// 3 dny: komplet 690+300×2 = 1290 (chybí rukavice), 2× nepromoky (100+50×2)×2 = 400, síť 25+10×2 = 45
const SET = { key: 'set_rider', kind: 'set', label: 'Komplet bez bot', includes: ['helmet', 'jacket', 'pants'], sizes: { helmet: 'M', jacket: 'L', pants: 'L' },
  price_first: 690, price_next: 300, price_long: 150, price_per_day: 430, total: 1290, missing: ['gloves'] }
const RAIN = { key: 'raincoat', kind: 'extra', label: 'Nepromoky', includes: ['raincoat'], sizes: {}, size: 'UNI', qty: 2,
  price_first: 100, price_next: 50, price_long: 25, price_per_day: 133.3333, total: 400 }
const NET = { key: 'cargo_net', kind: 'extra', label: 'Síť na zavazadla', includes: ['cargo_net'], sizes: {}, size: 'UNI', qty: 1,
  price_first: 25, price_next: 10, price_long: 5, price_per_day: 15, total: 45 }
const bk = (o: Any = {}) => ({ id: 'g1', booking_kind: 'gear', moto_id: null, start_date: '2027-02-10', end_date: '2027-02-12',
  total_price: 1735, gear_per_day: 578.3333, gear_lines: [SET, RAIN, NET], helmet_size: 'M', jacket_size: 'L', pants_size: 'L', ...o })

Deno.test('vzorec: první den + další dny + od 8. dne; dřívější řádky lineárně', () => {
  eq([1, 2, 7, 8, 10, 30].map((d) => tierTotal(690, 300, 150, d)), [690, 990, 2490, 2640, 2940, 5940])
  eq(tierTotal(200, null, null, 3), 600, 'bez dalších sazeb = stejně každý den')
  eq(lineTotal(RAIN, 3), 400); eq(lineTotal({ price_per_day: 490, total: 1 }, 3), 1470, 'dřívější řádek cena/den × dny')
  eq(gearSubtotal(bk(), 3), 1735); eq(gearSubtotal(bk(), 1), 690 + 200 + 25, 'jiný počet dní dle vzorce')
  eq(gearSubtotal({ gear_per_day: 400, gear_lines: [{ price_per_day: 490 }] }, 2), 800, 'dřívější: rozhoduje uložená cena za den')
  eq(gearSubtotal({ gear_per_day: null, gear_lines: null }, 2), null)
  eq(tierText(690, 300, 150), '690 Kč první den, každý další den +300 Kč (od 8. dne +150 Kč)')
  eq(tierText(1290, 400, 400, 'en'), '1 290 Kč for the first day, +400 Kč each further day')
  ok(!('price_per_day' in publicLine(SET)) && publicLine({ price_per_day: 5 }).price_per_day === 5)
})

Deno.test('ZF/DP: jeden řádek za celou výpůjčku, doplňky s počtem kusů, součet přesně = cena (bez korekce)', () => {
  const items = gearInvoiceItems(bk(), { startDate: '10. 2. 2027', endDate: '12. 2. 2027', expectedRental: 1735 })
  eq(items, [
    { description: 'Půjčení výbavy: Komplet bez bot (helma M, bunda L, kalhoty L) — 10. 2. 2027 – 12. 2. 2027 (3 dny)', qty: 1, unit_price: 1290 },
    { description: 'Půjčení výbavy: Nepromoky — 10. 2. 2027 – 12. 2. 2027 (3 dny)', qty: 2, unit_price: 200 },
    { description: 'Půjčení výbavy: Síť na zavazadla — 10. 2. 2027 – 12. 2. 2027 (3 dny)', qty: 1, unit_price: 45 },
  ])
  eq(sum(items), 1735)
  const odd = gearInvoiceItems(bk({ gear_lines: [{ ...RAIN, qty: 3, total: 100 }] }), { startDate: 'a', endDate: 'b', expectedRental: 100 })
  eq([odd.length, odd[0].qty, odd[0].unit_price, sum(odd)], [1, 1, 100, 100], 'nedělitelná cena'); ok(odd[0].description.includes('3× Nepromoky'))
  const fix = gearInvoiceItems(bk(), { startDate: 'a', endDate: 'b', expectedRental: 1700 })
  eq(fix[3], { description: 'Korekce ceny výpůjčky', qty: 1, unit_price: -35 }); eq(sum(fix), 1700)
  eq(gearDaySource(bk()), null, 'rozdílový doklad bez denního rozpisu z průměru')
})

Deno.test('mez zákaznické vratky: vzorec pro aktuální termín − slevy', async () => {
  const d = new FakeDb({ booking_discounts: [{ booking_id: 'g1', amount: 500 }] })
  eq(await gearPriceFloorCzk(d, bk(), 'g1'), 1235)
  eq(await gearPriceFloorCzk(d, bk({ end_date: '2027-02-10' }), 'g1'), 415, 'zkráceno na 1 den')
})

Deno.test('smlouva: sazba + celkem za výpůjčku, doplňky s počtem a překladem; průměr na den se netiskne', async () => {
  const rows = await loadGearPriceRows(new FakeDb({ gear_rental_prices: [{ key: 'set_rider', label: 'Komplet bez bot', translations: {} }],
    gear_extras: [{ key: 'raincoat', label: 'Nepromoky', translations: { en: { label: 'Rain suit' } } }] }))
  const cs = buildGearVars(bk(), 'cs', rows), en = buildGearVars(bk(), 'en', rows)
  ok(cs.gear_items_table.includes('Sazba') && cs.gear_items_table.includes('690 Kč první den, každý další den +300 Kč'), 'sazba')
  ok(/1\s735,00 Kč/u.test(cs.gear_items_table) && /1\s735,00/u.test(cs.rental_price), 'celkem')
  ok(!/430|578|133/.test(cs.gear_items_table + cs.gear_per_day + cs.daily_rate), 'žádný průměr na den')
  eq(cs.gear_items, 'Komplet bez bot (Helma M, Bunda / vesta L, Kalhoty L), 2× Nepromoky, Síť na zavazadla')
  ok(en.gear_items.includes('2× Rain suit') && en.gear_items_table.includes('for the first day'))
})

Deno.test('rezervace motorky: doplňky zdarma v tabulce výbavy; bez sloupce beze změny', () => {
  const rows = [{ key: 'raincoat', label: 'Nepromoky' }, { key: 'tankbag_small', label: 'Tankvak malý' }]
  const b = { helmet_size: 'M', gear_extras: [{ key: 'raincoat', size: 'UNI', qty: 2 }, { key: 'tankbag_small', size: 'UNI', qty: 1 }] }
  eq(buildAccessoriesBlock(b, {}, 'cs', rows).text, 'Helma (řidič) M, 2× Nepromoky, Tankvak malý')
  eq(buildAccessoriesBlock({ helmet_size: 'M' }, {}, 'cs').text, 'Helma (řidič) M')
  eq(bookingExtras({}), [])
})

Deno.test('e-maily: cena za celou výpůjčku, počet kusů doplňku; dřívější řádek Kč/den; přehled změn', () => {
  const labels = { raincoat: { cs: 'Nepromoky', en: 'Rain suit' }, tankbag_small: { cs: 'Tankvak malý' } }
  const html = renderGearItemsBlock([SET, RAIN], labels, 'cs', {}, 3)
  ok(/1\s290 Kč\)/u.test(html) && html.includes('2× Nepromoky') && html.includes('(400 Kč)') && !html.includes('/den'), html)
  ok(renderGearItemsBlock([{ key: 'boots', price_per_day: 400 }], {}, 'cs').includes('400 Kč/den'))
  eq(gearItemsText({ raincoat: '2×', tankbag_small: '1×' }, labels, 'cs'), 'Nepromoky 2×, Tankvak malý 1×')
  eq(gearItemsText([{ key: 'raincoat', size: 'UNI', qty: 2 }], labels, 'en'), '2× Rain suit')
  const m = renderGearRentalEmail('cs', { gear_days: '3', gear_start: '2027-02-10', gear_end: '2027-02-12', gear_lines_json: JSON.stringify([RAIN]), gear_labels_json: '{}' })
  ok(m.body.includes('2× Nepromoky') && m.body.includes('(400 Kč)') && !m.body.includes('/den'))
})

Deno.test('agenti: souhrn rezervace bez průměru na den; dřívější rezervace Kč/den', () => {
  eq(gearItemsCs(bk()), 'Komplet bez bot (helma M, bunda L, kalhoty L) · 2× Nepromoky · Síť na zavazadla')
  const f = gearPriceFacts(bk()) as Any
  ok(f.gear_subtotal === 1735 && !('gear_per_day' in f))
  eq(gearPriceFacts({ gear_per_day: 890, gear_lines: [] }), { gear_per_day: 890 })
  const ctx = formatGearBookingContext(bk(), null, () => '')
  ok(ctx.includes('1735 Kč za celou výpůjčku') && !ctx.includes('578'))
  ok(formatGearBookingContext(bk({ gear_per_day: 890, gear_lines: [] }), null, () => '').includes('Cena výbavy za den: 890 Kč'))
})

const BR = '11111111-1111-4111-8111-111111111111'
const price = (key: string, kind: string, label: string, p: number, n?: number, l?: number) => ({ key, kind, label, sizes: [], includes: [], is_active: true,
  sort_order: 1, translations: {}, price_per_day: p, ...(n == null ? {} : { price_next_day: n, price_long_day: l }) })
const EXTRA = { key: 'raincoat', label: 'Nepromoky', description: 'Set', sizes: [], price_first: 100, price_next: 50, price_long: 25, max_qty: 4, max_moto: 2, is_active: true,
  translations: { en: { label: 'Rain suit' } } }
const LOCK = { ...EXTRA, key: 'disc_lock', label: 'Kotoučový zámek', max_moto: 0, translations: {} }
function offerDb(sql: boolean, stock = 3, check = true) {
  const d = new FakeDb({
    app_settings: [{ key: 'gear_stock_check', value: { gear_rental: check } }], branches: [{ id: BR, name: 'Mezná', type: 'obslužná', active: true, is_open: true }],
    gear_rental_prices: sql ? [price('set_rider', 'set', 'Komplet bez bot', 690, 300, 150), price('helmet', 'item', 'Helma', 250, 100, 50)]
      : [price('set_rider', 'set', 'Komplet bez bot', 490), price('helmet', 'item', 'Helma', 200)],
    gear_extras: sql ? [EXTRA, LOCK] : [], gear_extras_stock: sql ? [{ key: 'raincoat', quantity: stock }, { key: 'disc_lock', quantity: stock }] : [],
  })
  if (sql) {
    d.rpcs.get_gear_extras = () => ({ data: { success: true, items: [{ ...EXTRA, max_qty: 2 }] }, error: null })
    d.rpcs.quote_gear_booking = (a) => ({ data: { total: 1290, per_day: 430, lines: [SET], seen: a.p_items }, error: null })
  }
  return d as Any
}

Deno.test('get_gear_rental_offer: nový ceník, doplňky, kalkulace bez průměru; bez SQL jako dřív', async () => {
  const o = await getGearRentalOffer(offerDb(true), {}) as Any
  eq(o.price_summary, 'Komplet bez bot: 690 Kč první den, každý další den +300 Kč (od 8. dne +150 Kč)')
  eq([o.items[0].price_first_day, o.items[0].price_next_day, 'price_per_day' in o.items[0]], [250, 100, false])
  eq(o.extras.map((x: Any) => x.key), ['raincoat', 'disc_lock'])
  const q = await getGearRentalOffer(offerDb(true), { branch_id: BR, start_date: '2027-02-10', end_date: '2027-02-12',
    items: [{ key: 'helmet', size: 'M', qty: 5 }, { key: 'raincoat', qty: 2 }], customer_language: 'en' }) as Any
  eq(q.quote.seen, [{ key: 'helmet', size: 'M' }, { key: 'raincoat', size: null, qty: 2 }])
  ok(q.quote.total === 1290 && !('per_day' in q.quote) && !('price_per_day' in q.quote.lines[0]) && q.quote.lines[0].missing[0] === 'gloves')
  eq([q.extras.length, q.extras[0].label, q.extras[0].max_qty, q.extras_live], [1, 'Rain suit', 2, true])
  ok(!('extras' in (await getGearRentalOffer(offerDb(true, 0), {}) as Any)), 'prázdný sklad = doplňky se nenabízejí')
  const old = await getGearRentalOffer(offerDb(false), {}) as Any
  eq([old.items[0].price_per_day, 'price_summary' in old, 'extras' in old, old.price_unit], [200, false, false, 'Kč za den (termín od–do včetně)'])
})

Deno.test('doplňky k motorce zdarma: jen skladem a s max_moto > 0; bez SQL nic', async () => {
  const m = await motoExtrasOffer(offerDb(true), 'cs')
  eq(m.items.map((x: Any) => [x.key, x.price_kc, x.max_qty]), [['raincoat', 0, 2]])
  eq((await motoExtrasOffer(offerDb(true, 0, false), 'cs')).items.length, 1, 'kontrola skladu vypnutá = nabízí se i bez zadaných počtů')
  eq(await motoExtrasOffer(offerDb(true, 0), 'cs'), null); eq(await motoExtrasOffer(offerDb(false), 'cs'), null)
  eq(await motoExtrasOffer({ from: () => { throw new Error('x') } }, 'cs'), null)
})

Deno.test('chat: výpůjčka s doplňkem pošle qty, odpověď bez průměru na den; příliš mnoho kusů doplňku', async () => {
  let seen: Any = null
  const sb = { rpc: (_: string, a: Any) => { seen = a; return Promise.resolve({ data: { success: true, booking_id: 'b', total: 400, per_day: 133.33, lines: [RAIN] }, error: null }) },
    from: () => ({ update: () => ({ eq: () => Promise.resolve({}) }) }) }
  const r = await createGearRental(sb, { branch_id: BR, start_date: '2027-02-10', end_date: '2027-02-12', items: [{ key: 'raincoat', qty: 2 }],
    password: 'tajneheslo', consent_vop: true, consent_gdpr: true, name: 'A B', email: 'a@b.cz', phone: '777' }, 'cs') as Any
  eq(seen.p_items, [{ key: 'raincoat', size: null, qty: 2 }])
  ok(r.success && !('per_day_kc' in r) && !('price_per_day' in r.lines[0]))
  ok(gearRefusal({ error: 'too_many_items', key: 'raincoat', max: 4 })!.error.includes('nejvýš 4 ks'))
})
