// ===== _tests/crypto_confirm_flow_test.ts =====
// Krypto K-2: potvrzení cíle zaplaceného kryptoměnou (_shared/crypto/confirm.ts → processReady) nad in-memory DB:
// běžná platba, duplicita, uzavřený cíl, pozdní platba (oživení / neúspěch), změněná cena, doplatek bez nároku,
// objednávka, přechodná chyba (retry → po 6 h obsluha). Konečný stav jde vždy přes crypto_finish_request.
// Zpevnění 2026-12-14: M12 (zrušená rezervace s už začatým termínem se sama neobnoví), L17 (přeplatek → followup),
// L22 (odkaz platby z ID požadavku — nemění se s transakcí), M10 („Zpracovat znovu“ dává novou lhůtu).
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/crypto_confirm_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BankDb, BID, booking, clock, eq, FN, MAPPED, net, now, OID, ok, order, opsSubjects, type Row, SB, SVC, useDb } from './bank-helpers.ts'

const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const conf: any = MAPPED ? await import(`${FN}_shared/crypto/confirm.ts`) : null
const RQ = '55555555-2222-4333-8444-555555555555'

const req = (o: Row = {}): Row => ({ id: RQ, kind: 'booking', booking_id: BID, order_id: null, asset: 'btc', amount_czk: 3000, rate_czk: 2_000_000,
  amount_crypto: 0.0015, received_crypto: 0.0015, status: 'detected', txids: ['abcdef0123456789abcdef'], result: null,
  created_at: '2026-12-01T09:00:00Z', detected_at: '2026-12-01T09:50:00Z', min_confirmations: 1, ...o })

function world(o: { bookings?: Row[]; orders?: Row[]; request?: Row } = {}) {
  const db = new BankDb({ bookings: o.bookings ?? [booking({ pay_channel: 'crypto', payment_vs: null })], shop_orders: o.orders ?? [],
    crypto_payment_requests: [o.request ?? req()], invoices: [], admin_audit_log: [], debug_log: [], app_settings: [] })
  const finished: Row[] = []
  db.rpcs.crypto_finish_request = (a: Row) => { finished.push(a); return { data: { success: true, followup: null }, error: null } }
  db.rpcs.confirm_payment = (a: Row) => {
    const b = db.rows('bookings').find((r) => r.id === a.p_booking_id) as Row
    if (b.status === 'cancelled' && b.cancelled_by_source === 'auto' && b.__blocked) return { data: { success: false, error: 'overlap' }, error: null }
    Object.assign(b, { payment_status: 'paid', payment_method: a.p_method, status: b.status === 'cancelled' ? 'pending' : b.status })
    return { data: { success: true, was_already_paid: false }, error: null }
  }
  useDb(db)
  const n = net()
  n.edge['generate-invoice'] = () => ({ success: true, number: 'DP-1', pdf_path: 'x.pdf' })
  const ctx = { sb: db, env: { url: SB, key: SVC }, now }
  return { db, n, finished, ctx }
}
const run = async (w: ReturnType<typeof world>) => {
  try { return await conf.processReady(w.ctx, w.db.rows('crypto_payment_requests')[0]) } finally { w.n.restore() }
}

T('rezervace: platba potvrzena stejnou rutinou (confirm_payment crypto, doklady, e-mail, audit)', async () => {
  clock.t = Date.parse('2026-12-01T10:00:00Z')
  const w = world()
  const out = await run(w)
  eq(out.status, 'paid')
  const b = w.db.rows('bookings')[0]
  eq([b.payment_status, b.payment_method, b.payment_reference], ['paid', 'crypto', 'KRYPTO BTC 555555552222'])
  eq(w.finished.map((f) => [f.p_status, f.p_reason]), [['paid', null]])
  ok(w.n.calls.some((c) => c.url.endsWith('/generate-invoice') && c.body?.type === 'payment_receipt'), 'DP')
  ok(w.n.calls.some((c) => c.url.endsWith('/send-booking-email')), 'e-mail zákazníkovi')
  ok(w.db.rows('admin_audit_log').some((r) => r.action === 'booking_payment_confirmed_crypto'), 'audit afterBookingPaid')
  ok(w.db.rows('admin_audit_log').some((r) => r.action === 'crypto_request_paid'), 'audit požadavku')
  eq(opsSubjects(w.n).length, 0, 'bez provozního e-mailu')
})

T('rezervace už zaplacená kartou → review duplicate + e-mail obsluze, nic se nepotvrzuje', async () => {
  const w = world({ bookings: [booking({ payment_status: 'paid', payment_method: 'card' })] })
  const out = await run(w)
  eq([out.status, out.reason], ['review', 'duplicate'])
  eq(w.db.callsOf('rpc', 'confirm_payment').length, 0)
  eq(w.finished[0].p_status, 'review')
  ok(opsSubjects(w.n).some((s) => s.includes('duplicitní')), 'ops')
})

T('opakované zpracování téže platby → paid bez dalšího potvrzení', async () => {
  const w = world({ bookings: [booking({ payment_status: 'paid', payment_method: 'crypto', payment_reference: 'KRYPTO BTC 555555552222' })] })
  const out = await run(w)
  eq(out.status, 'paid')
  eq(w.db.callsOf('rpc', 'confirm_payment').length, 0)
})

T('zrušená zákazníkem → review target_closed', async () => {
  const w = world({ bookings: [booking({ status: 'cancelled', cancelled_by_source: 'customer' })] })
  const out = await run(w)
  eq([out.status, out.reason], ['review', 'target_closed'])
})

T('pozdní platba po automatickém zrušení: oživení / termín obsazený → failed late_cancelled', async () => {
  const a = world({ bookings: [booking({ status: 'cancelled', cancelled_by_source: 'auto' })] })
  const o1 = await run(a)
  eq([o1.status, o1.result?.late_revived], ['paid', true])
  const b = world({ bookings: [booking({ status: 'cancelled', cancelled_by_source: 'auto', __blocked: true })] })
  const o2 = await run(b)
  eq([o2.status, o2.reason], ['failed', 'late_cancelled'])
  ok(opsSubjects(b.n).length === 1, 'ops e-mail')
})

T('cena rezervace se po vytvoření požadavku zvýšila → review amount_changed; přijato obsluhou → paid', async () => {
  const w = world({ bookings: [booking({ total_price: 3500 })] })
  eq((await run(w)).reason, 'amount_changed')
  const w2 = world({ bookings: [booking({ total_price: 3500 })], request: req({ result: { accept_underpaid: true } }) })
  eq((await run(w2)).status, 'paid')
})

T('doplatek bez nároku → duplicate; objednávka zrušená → target_closed; objednávka zaplacena', async () => {
  const s = world({ bookings: [booking({ status: 'reserved', payment_status: 'paid', mod_surcharge_due: 0 })], request: req({ kind: 'surcharge' }) })
  eq((await run(s)).reason, 'duplicate')
  const oc = world({ orders: [order({ status: 'cancelled' })], request: req({ kind: 'shop_order', booking_id: null, order_id: OID, amount_czk: 1000 }) })
  eq((await run(oc)).reason, 'target_closed')
  const op = world({ orders: [order({ total: 1000 })], request: req({ kind: 'shop_order', booking_id: null, order_id: OID, amount_czk: 1000 }) })
  op.db.rpcs.confirm_shop_payment = (a: Row) => {
    Object.assign(op.db.rows('shop_orders')[0], { payment_status: 'paid', payment_method: a.p_method })
    return { data: { success: true, was_already_paid: true }, error: null }
  }
  eq((await run(op)).status, 'paid')
  eq(op.db.callsOf('rpc', 'confirm_shop_payment')[0].data, { p_order_id: OID, p_method: 'crypto' })
})

T('přechodná chyba → retry bez konečného stavu; po 6 h od zachycení → review confirm_failed', async () => {
  clock.t = Date.parse('2026-12-01T10:00:00Z')
  const w = world()
  w.db.rpcs.confirm_payment = () => ({ data: null, error: { message: 'timeout' } })
  eq((await run(w)).status, 'retry')
  eq(w.finished.length, 0)
  clock.t = Date.parse('2026-12-01T16:00:00Z')
  const w2 = world()
  w2.db.rpcs.confirm_payment = () => ({ data: null, error: { message: 'timeout' } })
  const o = await run(w2)
  eq([o.status, o.reason], ['review', 'confirm_failed'])
  eq(w2.finished[0].p_status, 'review')
  clock.t = Date.parse('2026-12-01T10:00:00Z')
})

T('M12: pozdní platba po automatickém zrušení, termín UŽ ZAČAL → review late_started, rezervace se neobnoví', async () => {
  clock.t = Date.parse('2026-12-01T10:00:00Z')
  const w = world({ bookings: [booking({ status: 'cancelled', cancelled_by_source: 'auto', start_date: '2026-11-30T08:00:00Z', end_date: '2026-12-02T08:00:00Z' })] })
  const out = await run(w)
  eq([out.status, out.reason], ['review', 'late_started'])
  eq(w.db.callsOf('rpc', 'confirm_payment').length, 0, 'rezervace se neobnovuje')
  eq([w.finished[0].p_status, w.finished[0].p_reason, w.finished[0].p_result.ops_mail], ['review', 'late_started', true])
  ok(opsSubjects(w.n).some((s) => s.includes('termín rezervace už začal')), 'e-mail obsluze')
  // obsluha po domluvě se zákazníkem přijme → obnoví se stejnou rutinou
  const w2 = world({ bookings: [booking({ status: 'cancelled', cancelled_by_source: 'auto', start_date: '2026-11-30T08:00:00Z', end_date: '2026-12-02T08:00:00Z' })],
    request: req({ result: { accept_underpaid: true } }) })
  const o2 = await run(w2)
  eq([o2.status, o2.result?.late_revived], ['paid', true])
})

T('L17: cena po vytvoření platby klesla → zaplaceno + followup overpaid s částkou přeplatku; drobný rozdíl ne', async () => {
  const w = world({ bookings: [booking({ total_price: 2400 })] })   // požadavek 3000 Kč
  const out = await run(w)
  eq([out.status, out.followup, out.result?.overpaid_czk], ['paid', 'overpaid', 600])
  eq([w.finished[0].p_status, w.finished[0].p_followup, w.finished[0].p_result.overpaid_czk], ['paid', 'overpaid', 600])
  const w2 = world({ bookings: [booking({ total_price: 2980 })] })  // 20 Kč = šum
  const o2 = await run(w2)
  eq([o2.status, o2.followup ?? null, w2.finished[0].p_followup], ['paid', null, null])
})

T('L22: odkaz platby je z ID požadavku — jiná transakce téhož požadavku není „duplicitní platba“', async () => {
  const w = world({ bookings: [booking({ payment_status: 'paid', payment_method: 'crypto', payment_reference: 'KRYPTO BTC 555555552222' })],
    request: req({ txids: ['ffff000011112222'] }) })   // nahrazená transakce (RBF) → jiné txid, stejný požadavek
  const out = await run(w)
  eq(out.status, 'paid')
  eq(opsSubjects(w.n).length, 0, 'žádný planý poplach')
})

T('M10: „Zpracovat znovu“ (result.retry_since) dává přechodné chybě novou lhůtu 6 h', async () => {
  clock.t = Date.parse('2026-12-01T18:00:00Z')   // 8 h po zachycení
  const w = world({ request: req({ result: { retry_since: '2026-12-01T17:30:00Z' } }) })
  w.db.rpcs.confirm_payment = () => ({ data: null, error: { message: 'timeout' } })
  eq((await run(w)).status, 'retry')
  eq(w.finished.length, 0, 'nespadne hned zpět do kontroly')
  clock.t = Date.parse('2026-12-01T10:00:00Z')
})
