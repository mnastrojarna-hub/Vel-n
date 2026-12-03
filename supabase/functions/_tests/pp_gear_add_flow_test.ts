// ===== _tests/pp_gear_add_flow_test.ts =====
// „Přidat kus“ k výpůjčce výbavy (2026-12-04) — celé handlery nad falešným Stripe + in-memory DB:
//  • WEB karta: hosted Checkout na serverový doplatek (položka „Doplatek za výbavu“, dorovnání na 15 Kč),
//  • WEB převod / QR: čekající požadavek s přesnou částkou a druhem „výbava“; rezervace se nemění,
//  • BEZ nasazeného SQL: karta i převod = dnešní odmítnutí (gear_app_format), nic se nezaloží,
//  • po zaplacení (webhook payment_intent.succeeded i complete_extension) kus zapíše apply_paid_gear_add;
//    opakování nic nepřičte; kus mezitím nedostupný → změna se nezapíše a doplatek se vrátí.
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/pp_gear_add_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BID, bk, boot, call, deliver, fresh, loadFn, opsMails, rows, webhookStatuses, world } from './storno-harness.ts'
import { GEAR_DRY_TXT } from '../process-payment/gear-checkout.ts'

const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const db = () => (globalThis as any).__STORNO_DB
function eq(a: unknown, b: unknown, msg = '') { const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`) }
const now = () => Math.floor(Date.now() / 1000)

type Opt = { sql?: boolean; due?: number; apply?: (a: any) => any }
/** Zaplacená výpůjčka výbavy (helma) + server: dry-run přidání kalhot s doplatkem `due`, zápis po platbě. */
async function setup(o: Opt = {}) {
  await boot(); await loadFn('process-payment')
  fresh(10, { gear: true, booking: { booking_source: 'web', card_rounding: 0, updated_at: '2026-12-03T10:00:00.000Z' } })
  const d = db(), due = o.due ?? 300, applied: any[] = []
  for (const t of ['debug_log', 'bank_payment_requests', 'booking_discounts', 'financial_events']) d.rows(t)
  if (o.sql !== false) {
    d.rpcs.customer_add_gear_item = (a: any) => ({ data: bk().pants_size ? { success: false, error: 'already_has_item' }
      : { success: true, dry_run: a.p_dry_run, applied: false, payment_required: true, amount_due: due, surcharge: due, key: a.p_key, size: a.p_size }, error: null })
    // Zápis po platbě jako SQL: značka platby v historii = už zapsáno; jinak kus + cena (+ dorovnání).
    d.rpcs.apply_paid_gear_add = o.apply ?? ((a: any) => {
      applied.push(a)
      const b = bk()
      if ((b.modification_history || []).some((h: any) => h.payment_ref === a.p_payment_ref)) return { data: { success: true, already_applied: true, net_diff: 0, card_rounding: 0, new_total: b.total_price }, error: null }
      if (b.pants_size) return { data: { success: false, error: 'already_has_item' }, error: null }
      const r = a.p_paid != null ? a.p_paid - due : Number(a.p_card_rounding || 0)
      b.pants_size = a.p_size; b.total_price = Number(b.total_price) + due + r; b.card_rounding = r
      b.modification_history = [...(b.modification_history || []), { at: new Date().toISOString(), type: 'gear_add', key: a.p_key, size: a.p_size,
        price_diff: due + r, payment_ref: a.p_payment_ref, chg_hash: a.p_chg_hash }]
      return { data: { success: true, key: a.p_key, size: a.p_size, net_diff: due, card_rounding: r, new_total: b.total_price }, error: null }
    })
    let seq = 10000900
    d.rpcs.create_bank_payment_request = (a: any) => {
      const r = { id: 'rq' + seq, kind: a.p_kind, vs: String(seq++), amount: a.p_amount, booking_id: a.p_booking_id, order_id: null, chg: a.p_chg, srv: a.p_srv,
        change_kind: a.p_change_kind, status: 'pending', created_by: a.p_created_by, expires_at: new Date(Date.now() + a.p_hold_minutes * 60000).toISOString() }
      d.rows('bank_payment_requests').push(r)
      return { data: { success: true, reused: false, request_id: r.id, vs: r.vs, amount: r.amount, expires_at: r.expires_at }, error: null }
    }
  }
  const b = bk()
  const change = { _gear_add: { key: 'pants', size: 'L' }, _base: { s: String(b.start_date).slice(0, 10), e: String(b.end_date).slice(0, 10), p: 3000 } }
  const body = (extra: Record<string, any> = {}) => ({ type: 'extension', mode: 'checkout', booking_id: BID, amount: due, change,
    success_url: 'https://www.motogo24.cz/upravit-rezervaci?paid_booking=' + BID + '&session_id={CHECKOUT_SESSION_ID}',
    cancel_url: 'https://www.motogo24.cz/upravit-rezervaci', ...extra })
  return { d, body, change, applied, due }
}
const snap = () => JSON.stringify(bk())
const lines = () => (world().sessions[0]?.line_items || []).map((x: any) => [x.price_data?.product_data?.name, x.price_data?.unit_amount])
/** Zaplacená platba doplatku (metadata jako u platby vytvořené process-payment). */
function paidPi(id: string, czk: number, change: unknown, extra: Record<string, string> = {}) {
  const md = { booking_id: BID, type: 'extension', chg: JSON.stringify(change), chg_hash: 'h_' + id, attempt_id: 'att_' + id, ...extra }
  world().addPi(id, czk, md, -30)
  bk().stripe_payment_intent_id = id
  return { md, event: { id: `evt_${id}_${Math.random().toString(36).slice(2, 8)}`, type: 'payment_intent.succeeded', created: now(),
    data: { object: { id, object: 'payment_intent', amount: Math.round(czk * 100), amount_received: Math.round(czk * 100), currency: 'czk', status: 'succeeded',
      metadata: md, customer: 'cus_1', created: now() - 30, latest_charge: 'ch_' + id.slice(3) } } } }
}

T('přidat kus WEB karta: Checkout na serverový doplatek s položkou „Doplatek za výbavu“; změna v metadatech; rezervace beze změny', async () => {
  const s = await setup()
  const before = snap()
  const r = await call('process-payment', s.body(), 'customer')
  eq([r.success, typeof r.checkout_url, r.amount, world().sessions.length], [true, 'string', 300, 1], JSON.stringify(r))
  eq(lines(), [['MotoGo24 — Doplatek za výbavu', 30000]])
  const md = world().sessions[0].metadata
  eq([md.type, md.booking_id, JSON.parse(md.chg)], ['extension', BID, s.change])
  eq([snap(), s.applied.length, rows('bank_payment_requests').length], [before, 0, 0], 'před platbou se nic nezapisuje')
  const bad = await call('process-payment', s.body({ amount: 200 }), 'customer')
  eq([bad.code, bad.expected, world().sessions.length], ['amount_mismatch', 300, 1])
})

T('přidat kus WEB karta: doplatek 10 Kč → strhne se 15 Kč, dorovnání jako samostatná položka a v metadatech', async () => {
  const s = await setup({ due: 10 })
  const r = await call('process-payment', s.body(), 'customer')
  eq([r.success, r.charge, r.due, world().sessions.length], [true, 15, 10, 1], JSON.stringify(r))
  eq(lines().map((l: any) => l[1]), [1000, 500])
  eq([lines()[0][0], world().sessions[0].metadata.due, world().sessions[0].metadata.card_rounding], ['MotoGo24 — Doplatek za výbavu', '10', '5'])
})

T('přidat kus WEB převod / QR: čekající požadavek s přesnou částkou a druhem „výbava“; žádná Checkout Session', async () => {
  const s = await setup()
  const before = snap()
  const r = await call('process-payment', s.body({ pay_method: 'bank' }), 'customer')
  eq([r.success, r.pay_method, r.status, r.amount, r.vs, r.booking_id, 'checkout_url' in r], [true, 'bank', 'pending', 300, '10000900', BID, false], JSON.stringify(r))
  if (!r.spd.includes('X-VS:10000900') || !r.spd.includes('AM:300.00')) throw new Error(JSON.stringify(r))
  const q = rows('bank_payment_requests')[0]
  eq([q.kind, q.amount, q.chg, q.change_kind], ['booking_change', 300, JSON.stringify(s.change), 'gear'])
  eq([snap(), world().sessions.length, s.applied.length], [before, 0, 0])
  // 1–15 Kč se převodem platí přesně (bez dorovnání karty)
  const s2 = await setup({ due: 10 })
  const r2 = await call('process-payment', s2.body({ pay_method: 'bank' }), 'customer')
  eq([r2.success, r2.amount, rows('bank_payment_requests')[0].amount], [true, 10, 10])
})

T('přidat kus BEZ SQL: karta i převod = dnešní odmítnutí gear_app_format; nic se nezaloží; cizí rezervace forbidden', async () => {
  for (const extra of [{}, { pay_method: 'bank' }]) {
    const s = await setup({ sql: false })
    const before = snap()
    const r = await call('process-payment', s.body(extra), 'customer')
    eq([r.success, r.code, r.reason, r.error], [false, 'change_not_applicable', 'gear_app_format', GEAR_DRY_TXT.gear_app_format], JSON.stringify(extra))
    eq([snap(), world().sessions.length, rows('bank_payment_requests').length, opsMails.length], [before, 0, 0, 0])
  }
  const s = await setup()
  bk().user_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
  const r = await call('process-payment', s.body(), 'customer')
  eq([r.code, world().sessions.length], ['forbidden', 0])
})

T('po platbě (webhook): kus se zapíše až teď, se zaplacenou částkou a značkou platby; opakovaná událost nic nepřičte', async () => {
  const s = await setup()
  const p = paidPi('pi_add1', 300, s.change)
  await deliver([p.event])
  eq(webhookStatuses, [200])
  eq(s.applied.map((a) => [a.p_booking_id, a.p_key, a.p_size, a.p_paid, a.p_payment_ref, typeof a.p_chg_hash]), [[BID, 'pants', 'L', 300, 'pi_add1', 'string']])
  eq([bk().pants_size, bk().total_price, bk().payment_status, world().refunds.length], ['L', 3300, 'paid', 0])
  await deliver([p.event], 2)
  eq([bk().total_price, bk().modification_history.filter((h: any) => h.type === 'gear_add').length, world().refunds.length], [3300, 1, 0], 'opakování nic nepřičte')
  // zákazník se vrací ze Stripe / fronta appky: změna už je zapsaná
  const done = await call('process-payment', { action: 'complete_extension', payment_intent_id: 'pi_add1' }, 'customer')
  eq([done.success, done.state, done.booking_id], [true, 'already_applied', BID])
})

T('po platbě (complete_extension, appka): applied + nová cena; dorovnání 15 Kč jde jako zaplacená částka', async () => {
  const s = await setup({ due: 10 })
  paidPi('pi_add2', 15, s.change, { due: '10', card_rounding: '5' })
  const r = await call('process-payment', { action: 'complete_extension', payment_intent_id: 'pi_add2' }, 'customer')
  eq([r.success, r.state, r.booking_id, r.new_booking_id, r.total_price], [true, 'applied', BID, null, 3015], JSON.stringify(r))
  eq([s.applied[0].p_paid, 'p_card_rounding' in s.applied[0], bk().card_rounding, bk().pants_size], [15, false, 5, 'L'])
  const again = await call('process-payment', { action: 'complete_extension', payment_intent_id: 'pi_add2' }, 'customer')
  eq([again.success, again.state, bk().total_price, s.applied.length <= 2], [true, 'already_applied', 3015, true])
})

T('po platbě: kus už není volný → změna se nezapíše, doplatek se automaticky vrací, obsluha dostane zprávu', async () => {
  const s = await setup({ apply: () => ({ data: { success: false, error: 'out_of_stock' }, error: null }) })
  paidPi('pi_add3', 300, s.change)
  const before = [bk().total_price, bk().pants_size]
  const r = await call('process-payment', { action: 'complete_extension', payment_intent_id: 'pi_add3' }, 'customer')
  eq([r.success, r.state, r.code, r.reason, r.refund, r.amount], [false, 'failed', 'change_failed', 'out_of_stock', 'auto', 300], JSON.stringify(r))
  eq([[bk().total_price, bk().pants_size], world().refunds.map((x) => [x.payment_intent, x.amount])], [before, [['pi_add3', 30000]]])
  const log = rows('debug_log').find((x: any) => x.action === 'paid_change_failed')
  eq([log?.request_data?.payment_ref, opsMails.some((m) => m.to === 'info@motogo24.cz')], ['pi_add3', true], 'záznam + e-mail obsluze')
  const again = await call('process-payment', { action: 'complete_extension', payment_intent_id: 'pi_add3' }, 'customer')
  eq([again.state, world().refunds.length], ['failed', 1], 'opakování nevrací podruhé')
})

T('po platbě: druhá platba za tentýž kus (dvě záložky) → duplicita, vrací se celá; SQL dočasně nedostupné → retry bez vratky', async () => {
  const s = await setup()
  const first = paidPi('pi_add4', 300, s.change, { chg_hash: 'same' })
  await deliver([first.event])
  eq([bk().pants_size, bk().total_price], ['L', 3300])
  // otisk změny počítá server z payloadu — druhá platba nese tutéž změnu
  const second = paidPi('pi_add5', 300, s.change, { chg_hash: 'same' })
  await deliver([second.event])
  eq([bk().total_price, world().refunds.map((x) => [x.payment_intent, x.amount])], [3300, [['pi_add5', 30000]]], 'druhá platba vrácena, cena beze změny')
  const s2 = await setup({ apply: () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.apply_paid_gear_add' } }) })
  paidPi('pi_add6', 300, s2.change)
  const r = await call('process-payment', { action: 'complete_extension', payment_intent_id: 'pi_add6' }, 'customer')
  eq([r.success, r.state, r.code, world().refunds.length, bk().pants_size ?? null], [false, 'retry', 'apply_failed', 0, null], JSON.stringify(r))
})
