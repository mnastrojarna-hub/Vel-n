// ===== _tests/sub_extension_test.ts =====
// Předplatné P-E — zaplacené dny navíc: payload `_sub_change` / `_sub_swap`, zápis po platbě
// (applyPaidExtension → subscription_change_booking / subscription_swap_moto s p_paid + p_payment_ref),
// kontrola před platbou (process-payment/sub-extra.ts) a spodní mez ceny (due-verify.ts).
import { applyPaidExtension } from '../_shared/extension-apply.ts'
import { subChangeOf } from '../_shared/extension-apply-sub.ts'
import { subExtraDry } from '../process-payment/sub-extra.ts'
import { subscriptionFloor } from '../process-payment/due-verify.ts'
import { FakeDb } from './fake-supabase.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>

Deno.test('sub extension: subChangeOf — jen čistý payload předplatného', () => {
  eq(subChangeOf({ _sub_change: { e: '2026-12-24' }, _base: { p: 0 } }), { kind: 'change', s: null, e: '2026-12-24', m: null, t: null })
  eq(subChangeOf({ _sub_swap: { m: 'moto2', d: '2026-12-22' } }), { kind: 'swap', m: 'moto2', d: '2026-12-22', t: null })
  eq(subChangeOf({ _sub_change: { e: '2026-12-24' }, p_new_end: '2026-12-24' }), null, 'smíšený')
  eq(subChangeOf({ _sub_change: { e: '24.12.2026' } }), null, 'špatné datum')
  eq(subChangeOf({ _sub_change: {} }), null)
  eq(subChangeOf({ _swap: { m: 'x', d: '2026-12-22' } }), null)
})

function db(rpc: (a: Row) => { data: unknown; error: unknown }) {
  const d = new FakeDb({ bookings: [{ id: 'b1', user_id: 'u1', subscription_id: 's1', status: 'reserved', total_price: 0 }], debug_log: [] })
  d.rpcs.subscription_change_booking = rpc as never
  d.rpcs.subscription_swap_moto = rpc as never
  return d
}

Deno.test('sub extension: po zaplacení zapíše změnu se značkou platby; opakování = already_applied', async () => {
  let got: Row | null = null
  const d = db((a) => { got = a; return { data: { success: true, net_diff: 900, new_total: 900 }, error: null } })
  const r = await applyPaidExtension(d, { bookingId: 'b1', chg: JSON.stringify({ _sub_change: { e: '2026-12-24' } }), paidCzk: 900, payRef: 'pi_1' })
  eq(r.state, 'applied')
  eq([got!.p_dry_run, got!.p_paid, got!.p_payment_ref, got!.p_new_end], [false, 900, 'pi_1', '2026-12-24'])
  const d2 = db(() => ({ data: { success: true, already: true, net_diff: 0 }, error: null }))
  eq((await applyPaidExtension(d2, { bookingId: 'b1', chg: JSON.stringify({ _sub_change: { e: '2026-12-24' } }), paidCzk: 900, payRef: 'pi_1' })).state, 'already_applied')
})

Deno.test('sub extension: výměna motorky přes placené dny; obsazeno = failed (vratka), chybějící SQL = retry', async () => {
  let fn = ''
  const d = db((a) => { fn = 'p_swap_date' in a ? 'swap' : 'change'; return { data: { success: true, mode: 'split', new_booking_id: 'b2' }, error: null } })
  const r = await applyPaidExtension(d, { bookingId: 'b1', chg: JSON.stringify({ _sub_swap: { m: 'm2', d: '2026-12-22' } }), paidCzk: 300, payRef: 'pi_2' })
  eq([fn, r.state, (r as Row).newBookingId], ['swap', 'applied', 'b2'])
  const f = db(() => ({ data: { success: false, error: 'sub_moto_unavailable' }, error: null }))
  const rf = await applyPaidExtension(f, { bookingId: 'b1', chg: JSON.stringify({ _sub_change: { m: 'm3' } }), paidCzk: 300, payRef: 'pi_3' })
  eq([rf.state, (rf as Row).reason], ['failed', 'sub_moto_unavailable'])
  const m = new FakeDb({ debug_log: [] })
  const rm = await applyPaidExtension(m, { bookingId: 'b1', chg: JSON.stringify({ _sub_change: { m: 'm3' } }), paidCzk: 300, payRef: 'pi_4' })
  eq(rm.state, 'retry')
})

Deno.test('sub extension: kontrola před platbou (sub-extra)', async () => {
  const plain = new FakeDb({ bookings: [{ id: 'b0', subscription_id: null }] })
  const user = new FakeDb({})
  eq(await subExtraDry(plain, user, 'b0', { p_new_end: '2026-12-24' }, null), { state: 'none' }, 'běžná rezervace')
  const noCol = new FakeDb({ bookings: [{ id: 'b0' }] }); noCol.missingCols.add('subscription_id')
  eq(await subExtraDry(noCol, user, 'b0', { p_new_end: '2026-12-24' }, null), { state: 'none' }, 'bez SQL')
  const sub = new FakeDb({ bookings: [{ id: 'b1', subscription_id: 's1' }] })
  eq(await subExtraDry(sub, user, 'b1', { p_new_end: '2026-12-24' }, null), { state: 'err', code: 'sub_use_subscription_change' })
  eq(await subExtraDry(sub, user, 'b1', { p_new_pickup_address: 'Praha', p_new_pickup_method: 'delivery' }, null), { state: 'none' }, 'jen místo')
  eq(await subExtraDry(sub, user, 'b1', { total_price: 500, delivery_fee: 500 }, { total_price: 0, delivery_fee: 0 }), { state: 'none' })
  eq(await subExtraDry(sub, user, 'b1', { total_price: 900, delivery_fee: 500 }, { total_price: 0, delivery_fee: 0 }),
    { state: 'err', code: 'sub_change_not_allowed' })
  user.rpcs.subscription_change_booking = (a) => ({ data: a.p_dry_run ? { success: true, net_diff: 900 } : null, error: null })
  eq(await subExtraDry(sub, user, 'b1', { _sub_change: { e: '2026-12-24' } }, null), { state: 'ok', due: 900 })
  user.rpcs.subscription_change_booking = () => ({ data: { success: true, net_diff: 0 }, error: null })
  eq(await subExtraDry(sub, user, 'b1', { _sub_change: { e: '2026-12-20' } }, null), { state: 'err', code: 'sub_no_payment_needed' })
  user.rpcs.subscription_change_booking = () => ({ data: { success: false, error: 'sub_too_long' }, error: null })
  eq(await subExtraDry(sub, user, 'b1', { _sub_change: { e: '2027-02-20' } }, null), { state: 'err', code: 'sub_too_long' })
  eq(await subExtraDry(plain, user, 'b0', { _sub_change: { e: '2026-12-24' } }, null), { state: 'err', code: 'not_subscription' })
})

Deno.test('sub extension: spodní mez ceny rezervace z předplatného = zaplacené dny navíc', async () => {
  const d = new FakeDb({ bookings: [{ id: 'b1', subscription_id: 's1', subscription_extra_paid: 900 }, { id: 'b2', subscription_id: null }] })
  eq(await subscriptionFloor(d, { id: 'b1' }), 900)
  eq(await subscriptionFloor(d, { id: 'b2' }), null)
  eq(await subscriptionFloor(d, { id: 'b3', subscription_id: 's1', subscription_extra_paid: null }), 0)
  const m = new FakeDb({ bookings: [{ id: 'b1' }] }); m.missingCols.add('subscription_id')
  eq(await subscriptionFloor(m, { id: 'b1' }), null)
})
