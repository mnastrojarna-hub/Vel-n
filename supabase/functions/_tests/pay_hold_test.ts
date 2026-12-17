// ===== _tests/pay_hold_test.ts =====
// _shared/pay-hold.ts + věta o lhůtě požadavku (_shared/bank-request.ts): bez SQL 20261219 dnešní lhůty a
// dnešní znění bajt po bajtu; s odpovědí serveru jednotná lhůta. Čisté funkce, bez sítě.
import { bankAllowed, dueHours, dueNote, holdMinutesFrom, holdSpan, holdText, holdUnified, LEGACY_HOLD, loadPayCaps, paySource, withHold } from '../_shared/pay-hold.ts'
import { deadlineText } from '../_shared/bank-request.ts'
import { BANK_TEXTS, deadlineLabel } from '../_shared/bank-request-texts.ts'
import { customerEmailHtml } from '../qr-payment/fallback-html.ts'
import { QR_FALLBACK } from '../qr-payment/fallback-texts.ts'
import { GEAR_QR } from '../qr-payment/gear-texts.ts'

const eq = (a: unknown, b: unknown, m = '') => { const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) throw new Error(`${m} expected ${B}, got ${A}`) }
const ok = (c: unknown, m = '') => { if (!c) throw new Error('assert failed: ' + m) }
const LANGS = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'] as const

Deno.test('bez SQL: RPC neexistuje → caps null → dnešní lhůty 240 / 60 / 10080; převod jen web', async () => {
  const missing = { rpc: () => Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) }
  const throws = { rpc: () => { throw new Error('boom') } }
  eq([await loadPayCaps(missing, 'app'), await loadPayCaps(throws, 'web')], [null, null])
  eq([holdMinutesFrom(null, 'booking'), holdMinutesFrom(null, 'change'), holdMinutesFrom(null, 'order')], [240, 60, 10080])
  eq(LEGACY_HOLD, { booking: 240, change: 60, order: 10080 })
  eq([bankAllowed(null, 'web', 'shop'), bankAllowed(null, 'app', 'booking'), bankAllowed(null, 'app_ios', 'shop'), holdUnified(null)], [true, false, false, false])
  eq([paySource('app_ios'), paySource('app'), paySource('x'), paySource(undefined)], ['app_ios', 'app', 'web', 'web'])
})

Deno.test('se SQL: lhůta a dostupnost z odpovědi serveru; nesmyslná hodnota → dnešní', async () => {
  const caps = { source: 'app', hold: { unified: true, booking_minutes: 180, change_minutes: 180, order_minutes: 180 },
    bank_transfer: { enabled: true, booking: true, shop: true, voucher: false, subscription_monthly: false } }
  const sb = { rpc: (_f: string, a: Record<string, unknown>) => Promise.resolve({ data: { ...caps, source: a.p_source }, error: null }) }
  const c = await loadPayCaps(sb, 'app')
  eq([holdMinutesFrom(c, 'booking'), holdMinutesFrom(c, 'order'), holdUnified(c)], [180, 180, true])
  eq([bankAllowed(c, 'app', 'booking'), bankAllowed(c, 'app', 'voucher'), bankAllowed(c, 'app', 'gear_add'), bankAllowed(c, 'web', 'voucher')], [true, false, false, false])
  eq(bankAllowed({ ...caps, bank_transfer: { ...caps.bank_transfer, enabled: false } }, 'app', 'booking'), false)
  eq(holdMinutesFrom({ hold: { booking_minutes: 'x', order_minutes: 0 } }, 'booking'), 240)
  eq(holdMinutesFrom({ hold: { order_minutes: 0 } }, 'order'), 10080)
  eq(await loadPayCaps({ rpc: () => Promise.resolve({ data: { foo: 1 }, error: null }) }, 'web'), null)
})

Deno.test('texty lhůty: dnešní hodnoty dávají dnešní znění ve všech jazycích; jiné lhůty se skloňují', () => {
  eq([dueNote(240), dueNote(10080), dueNote(180), dueNote(60), dueNote(90)],
    ['do 4 hodin od vystavení', 'do 7 dnů od vystavení', 'do 3 hodin od vystavení', 'do 60 minut od vystavení', 'do 90 minut od vystavení'])
  eq(LANGS.map((l) => holdText(l, 240)), ['4 hodin', '4 hours', '4 Stunden', '4 horas', '4 heures', '4 uur', '4 godzin', '4 годин'])
  eq(LANGS.map((l) => holdSpan(l, 240)), ['4 hodiny', '4 hours', '4 Stunden', '4 horas', '4 heures', '4 uur', '4 godziny', '4 години'])
  eq([holdSpan('cs', 180), holdSpan('cs', 300), holdSpan('pl', 300), holdSpan('uk', 180), holdSpan('cs', 45), holdSpan('cs', 2880), holdSpan('de', 2880)],
    ['3 hodiny', '5 hodin', '5 godzin', '3 години', '45 minut', '2 dny', '2 Tage'])
  eq([dueHours(240), dueHours(180), dueHours(90), dueHours(30)], [4, 3, 2, 1])
  eq(withHold('do {hold}, {hold}', 'en', 180), 'do 3 hours, 3 hours')
  for (const l of LANGS) {
    ok(QR_FALLBACK[l].deadline.includes('{hold}') && GEAR_QR[l].deadline.includes('{hold}'), 'zástupný znak ' + l)
    ok(!/\b4\b/.test(QR_FALLBACK[l].deadline) && !/\b4\b/.test(GEAR_QR[l].deadline), 'žádná čtyřka natvrdo ' + l)
  }
  const p = { custName: 'Jan', amount: 100, account: 'a', iban: 'CZ00', bank: 'b', vs: '1', qrUrl: 'u', bookingNumber: 'X', invoiceNumber: null }
  ok(customerEmailHtml(p, 'cs').includes('Platbu prosím proveďte do 4 hodin.') && customerEmailHtml(p, 'cs', 180).includes('do 3 hodin.'), 'záložní mail')
  ok(!customerEmailHtml(p, 'de', 180).includes('{hold}') && customerEmailHtml(p, 'de', 180).includes('innerhalb von 3 Stunden'), 'německy')
})

Deno.test('věta o lhůtě požadavku: dnešní lhůta (nebo neznámá) = dnešní znění; jednotná = přesný konec bez závorky', () => {
  const exp = '2026-12-08T09:00:00+00:00', now = Date.parse('2026-12-08T06:00:00Z')
  for (const l of LANGS) {
    eq(deadlineText('shop_order', l, exp), BANK_TEXTS[l].orderDeadline(deadlineLabel(l, exp, 'date')), 'objednávka bez lhůty ' + l)
    eq(deadlineText('shop_order', l, exp, 10080), BANK_TEXTS[l].orderDeadline(deadlineLabel(l, exp, 'date')), 'objednávka 7 dní ' + l)
    eq(deadlineText('booking_change', l, exp, 60), BANK_TEXTS[l].changeDeadline(deadlineLabel(l, exp, 'time')), 'doplatek 60 min ' + l)
    const o = deadlineText('shop_order', l, exp, 180, now), c = deadlineText('booking_change', l, exp, 180, now)
    ok(!/[()]/.test(o) && !/[()]/.test(c) && !o.includes('7') && !c.includes('60'), 'bez závorky a bez staré lhůty ' + l)
    ok(o.includes(deadlineLabel(l, exp, 'datetime')) && c.includes(deadlineLabel(l, exp, 'time')), 'přesný konec ' + l)
  }
  ok(deadlineText('shop_order', 'cs', exp, 180, now).startsWith('Platbu prosím proveďte do 8. 12. 2026 10:00. '), deadlineText('shop_order', 'cs', exp, 180, now))
  // doplatek přes půlnoc → datum i čas
  ok(deadlineText('booking_change', 'cs', '2026-12-09T00:30:00+00:00', 180, Date.parse('2026-12-08T21:30:00Z')).includes('9. 12. 2026 1:30')
    || deadlineText('booking_change', 'cs', '2026-12-09T00:30:00+00:00', 180, Date.parse('2026-12-08T21:30:00Z')).includes('9. 12. 2026 01:30'), 'přes půlnoc')
  eq(deadlineText('shop_order', 'cs', null, 180), '')
})

Deno.test('krypto: appka s vyžádaným oknem drží termín do konce okna, bez okna 30 min (20261219h)', async () => {
  const { holdEndMs } = await import('../crypto-payment/hold.ts')
  const now = Date.parse('2026-12-20T10:00:00Z')
  const min = (ms: number) => Math.round((ms - now) / 60_000)
  eq(min(holdEndMs(now, 180, null, true)), 30)
  eq(min(holdEndMs(now, 180, null, true, now + 170 * 60_000)), 170)
  eq(min(holdEndMs(now, 180, null, true, now + 600 * 60_000)), 180)
  eq(min(holdEndMs(now, 180, null, false, now + 5 * 60_000)), 180)
})
