// Vysvětlení u výpůjčky z předplatného: řádky dokladů, blok v e-mailu, dovětek dobropisu. Nečinné bez předplatného.
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { breakdownToItems, subBreakdownItems, subDeliveryLabel, subPlanOf, subRentalItems } from '../generate-invoice/subscription-lines.ts'
import { breakdownMailNote, placeSubMailNote, SUB_MAIL_MARK, subscriptionBookingNote, subscriptionMailNote } from '../_shared/subscription/booking-mail-note.ts'
import { SUB_NOTHING_PAID, subCreditNoteSuffix } from '../process-refund/sub-floor.ts'

type Row = Record<string, unknown>
/** Náhrada klienta: tabulka → jeden řádek (nebo chyba), rpc → výsledek / chyba „funkce neexistuje“. */
function db(tables: Record<string, Row | null | 'err'>, rpc?: Row | null) {
  return {
    from(t: string) {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'neq', 'gt', 'limit', 'order']) q[m] = () => q
      q.maybeSingle = () => Promise.resolve(tables[t] === 'err' ? { data: null, error: { code: '42703' } } : { data: tables[t] ?? null, error: null })
      return q
    },
    rpc: () => Promise.resolve(rpc ? { data: rpc, error: null } : { data: null, error: { code: 'PGRST202' } }),
  }
}
const SUB_B: Row = { id: 'b1', subscription_id: 's1', start_date: '2027-05-01', end_date: '2027-05-05', total_price: 2300, delivery_fee: 500,
  subscription_extra_days: 2, subscription_extra_paid: 1800, subscription_extra_waived: 0, payment_method: 'card' }
const BD: Row = { plan_name: 'STANDARD', total: 2300, summary_cs: 'Nájem je v ceně předplatného.', lines: [
  { code: 'rent', amount: 0, days: 3, text_cs: 'Pronájem motorky (3 dny) — zdarma v rámci vašeho předplatného (tarif STANDARD)' },
  { code: 'gear', amount: 0, items: 0, text_cs: 'Výbava — zdarma v rámci vašeho předplatného (tarif STANDARD)' },
  { code: 'extra_days', amount: 1800, days: 2, text_cs: 'Dny navíc nad limit tarifu STANDARD (2 dny) — dle ceníku motorky' },
  { code: 'delivery', amount: 500, text_cs: 'Přistavení — sazba tarifu STANDARD' }] }

Deno.test('doklad: řádek nájmu 0 Kč nese důvod a tarif, placené řádky říkají proč', () => {
  const it = subRentalItems(SUB_B, { name: 'STANDARD' }, { motoLabel: 'CF 450', startDate: '1. 5. 2027', endDate: '5. 5. 2027', baseRental: 1800 })
  assertEquals(it[0].unit_price, 0); assert(it[0].description.includes('zdarma v rámci vašeho předplatného (tarif STANDARD)'))
  assert(it[1].description.includes('Dny navíc nad limit tarifu STANDARD')); assertEquals(it[1].qty * it[1].unit_price, 1800)
  assert(subDeliveryLabel('Přistavení', { name: 'STANDARD' }).includes('sazba tarifu STANDARD'))
  assertEquals(subDeliveryLabel('Přistavení', null), 'Přistavení')
})

Deno.test('doklad: rozpis ze serveru se použije jen když sedí na cenu rezervace; bez RPC / bez předplatného null', async () => {
  const it = breakdownToItems(BD.lines as Row[], 2300)!
  assertEquals(it.length, 3) // prázdná výbava se neuvádí
  assertEquals(it.reduce((s, x) => s + x.qty * x.unit_price, 0), 2300); assertEquals(it[1].qty, 2)
  assertEquals(breakdownToItems(BD.lines as Row[], 2000), null) // sleva / jiná cena → vlastní řádky
  assertEquals(await subBreakdownItems(db({}), SUB_B), null)                    // SQL není nasazené
  assertEquals(await subBreakdownItems(db({}, BD), { id: 'x', total_price: 2300 }), null) // běžná rezervace
  assertEquals((await subBreakdownItems(db({}, BD), SUB_B))!.length, 3)
  assertEquals(await subPlanOf(db({ subscriptions: 'err' }), SUB_B), null)
  assertEquals(await subPlanOf(db({}), { id: 'x' }), null)
})

Deno.test('e-mail: blok vysvětlení v 8 jazycích; běžná rezervace a chybějící sloupce = e-mail beze změny', async () => {
  for (const l of ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']) {
    const n = subscriptionMailNote(SUB_B, 'STANDARD', l)
    assert(n.startsWith(SUB_MAIL_MARK), l); assert(n.includes('STANDARD'), l); assert(!/\{\w\}/.test(n), l)
  }
  assert(subscriptionMailNote(SUB_B, 'STANDARD', 'cs').includes('předplatného'))
  assertEquals(await subscriptionBookingNote(db({ bookings: { id: 'b', subscription_id: null } }), 'b', 'cs'), '')
  assertEquals(await subscriptionBookingNote(db({ bookings: 'err' }), 'b', 'cs'), '')
  const viaRpc = await subscriptionBookingNote(db({ bookings: SUB_B, subscriptions: { plan_name: 'STANDARD' } }, BD), 'b1', 'cs')
  assert(viaRpc.includes('Přistavení — sazba tarifu STANDARD')); assert(!viaRpc.includes('Výbava'))
  const own = await subscriptionBookingNote(db({ bookings: SUB_B, subscriptions: { plan_name: 'STANDARD' } }), 'b1', 'cs')
  assert(own.includes('STANDARD') && own.includes('1 800'))
  assertEquals(breakdownMailNote({ lines: [] }), '')
  const html = '<p>Ahoj</p><p>Těšíme se na vás</p>'
  const placed = placeSubMailNote(html, own)
  assert(placed.indexOf(SUB_MAIL_MARK) < placed.indexOf('Těšíme')); assertEquals(placeSubMailNote(placed, own), placed)
  assertEquals(placeSubMailNote(html, ''), html)
})

Deno.test('dobropis: dovětek jen u výpůjčky z předplatného; text „není co vracet“', async () => {
  const s = await subCreditNoteSuffix(db({ bookings: SUB_B, subscriptions: { plan_name: 'PREMIUM' } }), 'b1')
  assert(s.includes('(tarif PREMIUM)')); assert(s.includes('zdarma v rámci vašeho předplatného'))
  assertEquals(await subCreditNoteSuffix(db({ bookings: { subscription_id: null } }), 'b1'), '')
  assertEquals(await subCreditNoteSuffix(db({ bookings: 'err' }), 'b1'), '')
  assertEquals(await subCreditNoteSuffix(db({}), null), '')
  assert(SUB_NOTHING_PAID.message.includes('zdarma v rámci vašeho předplatného'))
})
