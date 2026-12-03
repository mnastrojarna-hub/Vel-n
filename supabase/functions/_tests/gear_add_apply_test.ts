// ===== _tests/gear_add_apply_test.ts =====
// „Přidat kus“ k výpůjčce výbavy (2026-12-04) — jednotkové testy bez import mapy:
//  • gearAddOf: jen ČISTÝ payload { _gear_add, _base?, new_total? } (smíšený = dnešní chování),
//  • applyPaidExtension → applyGearAdd: volání apply_paid_gear_add (zaplaceno, značka platby, otisk),
//    stavy applied / already_applied / duplicate / failed / retry,
//  • dry-run pro process-payment (gearAddDryRun): chybějící SQL = 'missing' (dnešní odmítnutí),
//  • popisky (Stripe položka, druh změny u převodu) a věty pro obsluhu.
import { applyPaidExtension, chgDigest } from '../_shared/extension-apply.ts'
import { gearAddOf } from '../_shared/extension-apply-gear-add.ts'
import { failureReasonCs } from '../_shared/paid-change-failure.ts'
import { GEAR_ADD_TXT, gearAddDryRun } from '../process-payment/gear-add.ts'
import { gearChangeBlock, GEAR_DRY_TXT } from '../process-payment/gear-checkout.ts'
import { FakeDb } from './fake-supabase.ts'

Deno.env.set('STRIPE_SECRET_KEY', Deno.env.get('STRIPE_SECRET_KEY') || 'sk_test_dummy')

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>
type Res = { data: unknown; error: { code?: string; message: string } | null }

const CHG = JSON.stringify({ _gear_add: { key: 'pants', size: 'L' }, _base: { p: 1440, s: '2026-12-20', e: '2026-12-22' } })
const SINCE = '2026-12-04T10:00:00.000Z'
function db(rpc: ((a: Row) => Res) | null, hist: Row[] = []) {
  const d = new FakeDb({ bookings: [{ id: 'b1', user_id: 'u1', booking_kind: 'gear', status: 'reserved', payment_status: 'paid',
    total_price: 1440, modification_history: hist }], debug_log: [] })
  if (rpc) d.rpcs.apply_paid_gear_add = rpc as never
  return d
}
const args = (o: Row = {}) => ({ bookingId: 'b1', chg: CHG, srv: null, paidCzk: 30, payRef: 'pi_1', rounding: 0, since: SINCE, ...o }) as never
const rpcCalls = (d: FakeDb, fn = 'apply_paid_gear_add') => d.calls.filter((c) => c.op === 'rpc' && c.fn === fn) as unknown as Array<{ data: Row }>

Deno.test('gearAddOf: čistý payload ano; smíšený, prázdný klíč a jiné tvary ne', () => {
  eq(gearAddOf({ _gear_add: { key: ' Pants ', size: ' L ' } }), { key: 'pants', size: 'L' })
  eq(gearAddOf({ _gear_add: { key: 'boots', size: 43 }, _base: { p: 1 }, new_total: 5 }), { key: 'boots', size: '43' })
  eq(gearAddOf({ _gear_add: { key: 'gloves' } }), { key: 'gloves', size: '' }, 'kus bez velikostní řady')
  for (const bad of [null, 'x', [], {}, { _gear_add: null }, { _gear_add: [] }, { _gear_add: { key: '' } }, { _gear_add: { size: 'L' } },
    { _gear_add: { key: 'pants', size: 'L' }, p_new_end: '2026-12-23' }, { _gear_add: { key: 'pants', size: 'L' }, total_price: 1 },
    { _gear_add: { key: 'pants', size: 'L' }, _gear: { sizes: {} } }, { _gear_add: { key: 'pants', size: 'L' }, _swap: { m: 'm', d: 'd' } },
    { _gear_add: { key: 'pants', size: 'L' }, _time_update: {} }]) {
    eq(gearAddOf(bad), null, JSON.stringify(bad))
  }
})

Deno.test('apply: zaplacený kus → apply_paid_gear_add se zaplacenou částkou, značkou platby a otiskem; applied + nová cena', async () => {
  const d = db(() => ({ data: { success: true, net_diff: 30, card_rounding: 0, new_total: 1470 }, error: null }))
  const r = await applyPaidExtension(d, args())
  eq(r, { state: 'applied', bookingId: 'b1', totalPrice: 1470 })
  eq(rpcCalls(d).length, 1)
  eq(rpcCalls(d)[0].data, { p_booking_id: 'b1', p_key: 'pants', p_size: 'L', p_payment_ref: 'pi_1', p_chg_hash: await chgDigest(CHG), p_paid: 30 })
  eq(d.calls.filter((c) => c.op === 'update' && c.table === 'bookings').length, 0, 'rezervaci zapisuje jen RPC')
  eq(d.rows('debug_log').map((l) => l.action), ['gear_add_applied'])
})

Deno.test('apply: dorovnání karty — zaplaceno 15 jde jako p_paid; bez částky jde dorovnání z metadat', async () => {
  const d = db(() => ({ data: { success: true, net_diff: 10, card_rounding: 5, new_total: 1455 }, error: null }))
  eq((await applyPaidExtension(d, args({ paidCzk: 15, rounding: 5 }))).state, 'applied')
  eq([rpcCalls(d)[0].data.p_paid, 'p_card_rounding' in (rpcCalls(d)[0].data as Row)], [15, false])
  const d2 = db(() => ({ data: { success: true, net_diff: 10, card_rounding: 5, new_total: 1455 }, error: null }))
  await applyPaidExtension(d2, args({ paidCzk: null, rounding: 5 }))
  eq(['p_paid' in (rpcCalls(d2)[0].data as Row), rpcCalls(d2)[0].data.p_card_rounding], [false, 5])
  // odpuštěný doplatek do 1 Kč: zaplaceno 0
  const d3 = db(() => ({ data: { success: true, net_diff: 1, card_rounding: -1, new_total: 1440 }, error: null }))
  await applyPaidExtension(d3, args({ paidCzk: 0, rounding: -1, payRef: 'waive:a1:h' }))
  eq([rpcCalls(d3)[0].data.p_paid, rpcCalls(d3)[0].data.p_payment_ref], [0, 'waive:a1:h'])
})

Deno.test('apply: opakování téže platby → already_applied; kus bez velikosti → p_size null', async () => {
  const d = db(() => ({ data: { success: true, already_applied: true, net_diff: 0, card_rounding: 0, new_total: 1470 }, error: null }))
  eq(await applyPaidExtension(d, args()), { state: 'already_applied', bookingId: 'b1', totalPrice: 1470 })
  const d2 = db(() => ({ data: { success: true, new_total: 1680 }, error: null }))
  await applyPaidExtension(d2, args({ chg: JSON.stringify({ _gear_add: { key: 'gloves' } }) }))
  eq([rpcCalls(d2)[0].data.p_key, rpcCalls(d2)[0].data.p_size], ['gloves', null])
})

Deno.test('apply: kus už nejde přidat → failed s důvodem z RPC (doplatek se vrací), rezervace beze změny', async () => {
  for (const code of ['out_of_stock', 'not_editable', 'gear_price_changed', 'bad_size', 'already_has_item', 'not_paid', 'not_found', 'disabled']) {
    const d = db(() => ({ data: { success: false, error: code }, error: null }))
    eq(await applyPaidExtension(d, args()), { state: 'failed', code: 'change_failed', reason: code }, code)
    eq(d.rows('bookings')[0].total_price, 1440)
    eq(d.rows('debug_log').map((l) => l.action), ['gear_add_apply_failed'])
  }
})

Deno.test('apply: tutéž změnu od vytvoření platby zapsala JINÁ platba → duplicate (vrací se tahle); starší / jiný otisk → failed', async () => {
  const hash = await chgDigest(CHG)
  const fail = () => ({ data: { success: false, error: 'already_has_item' }, error: null })
  const other = { at: '2026-12-04T10:05:00.000Z', type: 'gear_add', payment_ref: 'FIO 700', chg_hash: hash }
  eq(await applyPaidExtension(db(fail, [other]), args()), { state: 'duplicate', bookingId: 'b1', otherRef: 'FIO 700' })
  eq((await applyPaidExtension(db(fail, [{ ...other, at: '2026-12-01T10:00:00.000Z' }]), args())).state, 'failed', 'záznam z doby před platbou')
  eq((await applyPaidExtension(db(fail, [{ ...other, chg_hash: 'jiny' }]), args())).state, 'failed', 'jiná změna')
  eq((await applyPaidExtension(db(fail, [other]), args({ since: null }))).state, 'failed', 'bez času vzniku platby se duplicita netvrdí')
})

Deno.test('apply: chybějící funkce / síť / prázdná odpověď → retry; odmítnutí pojistkou DB → failed', async () => {
  const none = await applyPaidExtension(db(null), args())
  eq([none.state, (none as Row).code], ['retry', 'gear_add_unavailable'], 'SQL nenasazené: nic se nevrací, zkusí se znovu')
  const net = await applyPaidExtension(db(() => ({ data: null, error: { message: 'connection reset' } })), args())
  eq([net.state, (net as Row).code], ['retry', 'apply_failed'])
  const empty = await applyPaidExtension(db(() => ({ data: null, error: null })), args())
  eq([empty.state, (empty as Row).code], ['retry', 'apply_failed'])
  const perm = await applyPaidExtension(db(() => ({ data: null, error: { code: 'P0001', message: 'gear_booking_needs_item' } })), args())
  eq([perm.state, (perm as Row).reason], ['failed', 'gear_add_rejected'])
})

Deno.test('apply: smíšený payload není „přidat kus“ → apply_paid_gear_add se nevolá (dnešní cesta beze změny)', async () => {
  const d = db(() => ({ data: { success: true, new_total: 1 }, error: null }))
  d.rpcs.apply_paid_gear_change = (() => ({ data: { success: true, net_diff: 0, card_rounding: 0 }, error: null })) as never
  await applyPaidExtension(d, args({ chg: JSON.stringify({ _gear: { sizes: { helmet: 'L' } }, _gear_add: { key: 'pants', size: 'L' } }) }))
  eq([rpcCalls(d).length, rpcCalls(d, 'apply_paid_gear_change').length], [0, 1])
})

// ── dry-run pro process-payment ──
const client = (res: Res) => { const calls: Row[] = []; return { calls, rpc: (fn: string, a: Row) => { calls.push({ fn, ...a }); return Promise.resolve(res) } } }
Deno.test('dry-run: chybějící funkce = missing (→ dnešní odmítnutí gear_app_format); doplatek ze serveru; ostatní fail closed', async () => {
  const miss = client({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.customer_add_gear_item' } })
  eq(await gearAddDryRun(miss, 'b1', { key: 'pants', size: 'L' }), { state: 'missing' })
  eq(miss.calls, [{ fn: 'customer_add_gear_item', p_booking_id: 'b1', p_key: 'pants', p_size: 'L', p_dry_run: true }])
  eq(gearChangeBlock({ _gear_add: { key: 'pants', size: 'L' }, _base: { p: 1 } }), 'gear_app_format', 'dnešní kód odmítnutí')
  eq(GEAR_ADD_TXT.gear_app_format, undefined, 'bez SQL platí dnešní text')
  if (!GEAR_DRY_TXT.gear_app_format) throw new Error('dnešní text chybí')
  const okRes = client({ data: { success: true, dry_run: true, payment_required: true, amount_due: 30 }, error: null })
  eq(await gearAddDryRun(okRes, 'b1', { key: 'pants', size: 'L' }), { state: 'ok', due: 30 })
  const uni = client({ data: { success: true, payment_required: true, amount_due: 240 }, error: null })
  await gearAddDryRun(uni, 'b1', { key: 'gloves', size: '' })
  eq(uni.calls[0].p_size, null)
  const D = (res: Res) => gearAddDryRun(client(res), 'b1', { key: 'pants', size: 'L' })
  eq(await D({ data: { success: true, payment_required: false, amount_due: 0 }, error: null }), { state: 'error', code: 'gear_add_free' })
  eq(await D({ data: { success: true, payment_required: true, amount_due: 0 }, error: null }), { state: 'error', code: 'validation_unavailable' })
  eq(await D({ data: { success: true, payment_required: true }, error: null }), { state: 'error', code: 'validation_unavailable' })
  for (const code of ['out_of_stock', 'already_has_item', 'not_editable', 'bad_size', 'bad_item', 'not_found', 'disabled', 'unauthenticated']) {
    eq(await D({ data: { success: false, error: code }, error: null }), { state: 'error', code })
    if (!/nic jsme nestrhli/.test(GEAR_ADD_TXT[code])) throw new Error(`text ${code}`)
  }
  eq(await D({ data: { success: false, error: 'failed' }, error: null }), { state: 'error', code: 'validation_unavailable' })
  eq(await D({ data: null, error: null }), { state: 'error', code: 'validation_unavailable' })
  eq(await D({ data: null, error: { message: 'timeout' } }), { state: 'error', code: 'validation_unavailable' })
  eq(await gearAddDryRun({ rpc: () => { throw new Error('x') } }, 'b1', { key: 'pants', size: 'L' }), { state: 'error', code: 'validation_unavailable' })
})

Deno.test('popisky: čistý _gear_add = „výbava“ (Stripe položka i druh u převodu); smíšený payload jako dosud', async () => {
  const { editKind, editLineLabel } = await import('../process-payment/checkout-labels.ts')
  const { bankChangeKind } = await import('../process-payment/bank-change.ts')
  const add = { _gear_add: { key: 'pants', size: 'L' }, _base: { p: 1 } }
  eq([editKind(add), editLineLabel(add, 'cs'), editLineLabel(add, 'en'), bankChangeKind(add)],
    ['gear', 'MotoGo24 — Doplatek za výbavu', 'MotoGo24 — Riding gear surcharge', 'gear'])
  const mixed = { ...add, p_new_end: '2026-12-23' }
  eq([editKind(mixed), bankChangeKind(mixed)], ['edit', 'edit'])
  eq([editKind({ p_new_end: 'x' }), editKind({ _gear: {} }), editKind({ _swap: {} }), bankChangeKind({ p_new_moto_id: 'm' })], ['edit', 'gear', 'swap', 'moto'])
})

Deno.test('věty pro obsluhu: důvody přidání kusu mají vlastní text; dosavadní důvody beze změny', () => {
  for (const r of ['already_has_item', 'not_editable', 'gear_price_changed']) {
    if (failureReasonCs(r).includes(`(${r})`)) throw new Error(`chybí věta pro ${r}`)
  }
  eq(failureReasonCs('out_of_stock'), 'Rezervace se mezitím změnila tak, že změnu nešlo zapsat (out_of_stock).')
  eq(failureReasonCs('wrong_status'), 'Rezervace mezitím skončila nebo byla zrušená.')
  eq(failureReasonCs('moto_unavailable').startsWith('Vybranou motorku mezitím obsadila'), true)
})
