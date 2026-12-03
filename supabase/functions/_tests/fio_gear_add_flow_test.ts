// ===== _tests/fio_gear_add_flow_test.ts =====
// „Přidat kus“ k výpůjčce výbavy (2026-12-04) zaplacený PŘEVODEM / QR z webu (bank_payment_requests
// kind 'booking_change', change_kind 'gear', chg = { _gear_add }): kus se zapíše až po připsání peněz
// stejnou rutinou jako po kartě (applyPaidExtension → apply_paid_gear_add, payRef 'FIO …', zaplaceno =
// částka požadavku); když už přidat nejde, rezervace zůstane beze změny a peníze vrací obsluha převodem.
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/fio_gear_add_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BID, booking, clock, eq, fioTx, FN, MAPPED, now, request, RID, type Row, SB, statement, SVC, tx } from './bank-helpers.ts'
import { world } from './bank-world.ts'

const run: any = MAPPED ? await import(`${FN}fio-sync/run.ts`) : null
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })

const gearPaid = () => booking({ status: 'reserved', payment_status: 'paid', payment_method: 'card', payment_vs: null, pay_channel: null,
  booking_kind: 'gear', moto_id: null, helmet_size: 'L', gear_per_day: 1000, total_price: 3000, card_rounding: 0,
  start_date: '2026-12-20T00:00:00+00:00', end_date: '2026-12-22T00:00:00+00:00', pickup_time: '10:00:00', updated_at: '2026-12-01T09:00:00.000Z' })
const chg = JSON.stringify({ _gear_add: { key: 'pants', size: 'L' }, _base: { s: '2026-12-20', e: '2026-12-22', p: 3000 } })
const change = () => request({ kind: 'booking_change', vs: '10000410', amount: 300, booking_id: BID, order_id: null, chg, srv: null,
  change_kind: 'gear', created_at: '2026-12-01T09:30:00Z', expires_at: '2026-12-01T10:30:00Z' })
const sync = (db: any) => run.runSync(db, { token: 'tok', env: { url: SB, key: SVC, now } })
const give = (w: any, txs: unknown[]) => w.n.fio.push(() => new Response(statement(txs), { status: 200 }))
const bk = (w: any) => w.db.rows('bookings')[0]
const rq = (w: any) => w.db.rows('bank_payment_requests')[0]

T('přidat kus převodem: po připsání platby apply_paid_gear_add (zaplaceno 300, značka FIO …); požadavek paid; opakovaný pohyb nic nezdvojí', async () => {
  const w = world({ bookings: [gearPaid()], bank_payment_requests: [change()] })
  const applied: Row[] = []
  w.db.rpcs.apply_paid_gear_add = (a: Row) => {
    applied.push(a)
    const b = bk(w)
    if ((b.modification_history || []).some((h: Row) => h.payment_ref === a.p_payment_ref)) return { data: { success: true, already_applied: true, new_total: b.total_price }, error: null }
    Object.assign(b, { pants_size: a.p_size, total_price: 3300,
      modification_history: [{ at: new Date(now()).toISOString(), type: 'gear_add', key: a.p_key, price_diff: 300, payment_ref: a.p_payment_ref, chg_hash: a.p_chg_hash }] })
    return { data: { success: true, net_diff: 300, card_rounding: 0, new_total: 3300 }, error: null }
  }
  try {
    give(w, [fioTx(800, 300, { vs: '10000410' })])
    const r = await sync(w.db)
    eq(r.body.changes, 1)
    eq(applied.map((a) => [a.p_booking_id, a.p_key, a.p_size, a.p_paid, a.p_payment_ref, typeof a.p_chg_hash, 'p_card_rounding' in a]), [[BID, 'pants', 'L', 300, 'FIO 800', 'string', false]])
    eq([bk(w).pants_size, bk(w).total_price, bk(w).status, bk(w).payment_status], ['L', 3300, 'reserved', 'paid'])
    eq([rq(w).status, rq(w).fio_id, rq(w).result.state], ['paid', 800, 'applied'])
    const t = tx(w.db, 800)
    eq([t.status, t.booking_id, t.request_id, t.expected_amount], ['confirmed_change', BID, RID, 300])
    eq(w.n.calls.filter((c: any) => c.url.includes('stripe')).length, 0, 'žádné volání Stripe')
    clock.t += 60_000
    give(w, [fioTx(801, 300, { vs: '10000410' })])
    await sync(w.db)
    eq([tx(w.db, 801).status, tx(w.db, 801).reason_code, bk(w).total_price, bk(w).modification_history.length, applied.length], ['needs_review', 'duplicate', 3300, 1, 1])
  } finally { w.n.restore() }
})

T('přidat kus převodem: kus mezitím není volný → rezervace beze změny, požadavek failed (out_of_stock), obsluha vrací převodem — žádná automatická vratka', async () => {
  const w = world({ bookings: [gearPaid()], bank_payment_requests: [change()] })
  w.db.rpcs.apply_paid_gear_add = () => ({ data: { success: false, error: 'out_of_stock' }, error: null })
  try {
    give(w, [fioTx(810, 300, { vs: '10000410', account: '987654321' })])
    await sync(w.db)
    eq([bk(w).pants_size ?? null, bk(w).total_price], [null, 3000])
    eq([rq(w).status, rq(w).result.reason, rq(w).fio_id], ['failed', 'out_of_stock', 810])
    const t = tx(w.db, 810)
    eq([t.status, t.reason_code, t.booking_id, t.request_id], ['needs_review', 'change_failed', BID, RID])
    const log = w.db.rows('debug_log').find((d: Row) => d.action === 'paid_change_failed')
    eq([log.request_data.payment_ref, log.response_data.refund], ['FIO 810', 'staff'])
    eq(w.n.calls.filter((c: any) => c.url.includes('stripe') || c.url.includes('process-refund')).length, 0, 'žádná automatická vratka')
  } finally { w.n.restore() }
})

T('přidat kus převodem: SQL dočasně nedostupné (funkce chybí) → nic se nezapíše ani nevrací, požadavek zůstává k dalšímu pokusu', async () => {
  const w = world({ bookings: [gearPaid()], bank_payment_requests: [change()] })
  try {
    give(w, [fioTx(820, 300, { vs: '10000410' })])
    await sync(w.db)
    eq([bk(w).pants_size ?? null, bk(w).total_price, rq(w).status !== 'paid', rq(w).status !== 'failed'], [null, 3000, true, true], JSON.stringify(rq(w)))
    eq(w.db.rows('debug_log').some((d: Row) => d.action === 'paid_change_failed'), false)
  } finally { w.n.restore() }
})
