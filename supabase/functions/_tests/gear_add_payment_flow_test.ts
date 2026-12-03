// ===== _tests/gear_add_payment_flow_test.ts =====
// „Přidat kus“ k výpůjčce výbavy (2026-12-04) — CELÝ handler process-payment, platba v appce
// (type 'extension', mode 'intent', change = { _gear_add: { key, size }, _base? }):
//  • BEZ nasazeného SQL (customer_add_gear_item chybí) = dnešní odmítnutí gear_app_format, nic se nestrhne,
//  • se SQL: částku určuje server (dry-run pod JWT volajícího), změna jde do metadat platby,
//  • nesouhlas částky, zastaralý základ, minimum karty (15 Kč) a důvody odmítnutí,
//  • smíšený payload a motorková rezervace se chovají jako dosud (RPC se nevolá).
// Potřebuje import mapu (supabase-js = LooseDb); v běžném běhu ho spouští gear_flow_runner_test.ts:
//   deno test --allow-all --no-check --import-map=supabase/functions/_tests/gear-flow-map.json supabase/functions/_tests/gear_add_payment_flow_test.ts
import { LooseDb, stubFetch } from './gear-fake.ts'
import { GEAR_DRY_TXT } from '../process-payment/gear-checkout.ts'
import { GEAR_ADD_TXT } from '../process-payment/gear-add.ts'
import { stripe } from '../process-payment/stripe-customer.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>
type Handler = (req: Request) => Response | Promise<Response>

// Jen s gear-flow-map.json (supabase-js = LooseDb, Stripe SDK skutečné s podvrženým paymentIntents.create);
// se storno-flow-map.json (falešný Stripe bez paymentIntents.create) se přeskočí.
const MAPPED = (() => { try {
  return import.meta.resolve('https://esm.sh/@supabase/supabase-js@2').startsWith('file:') && !import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:')
} catch { return false } })()
const SVC = 'svc-test-key'
if (MAPPED) { // stejné hodnoty jako ostatní gear flow testy (sdílený proces)
  Deno.env.set('SUPABASE_URL', 'https://fake.supabase.test')
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', SVC)
}
const g = globalThis as unknown as { __gearHandlers?: Handler[]; __gearFakeDb?: unknown }
const BID = '11111111-2222-3333-4444-555566667777'
let handler: Handler | null = null
async function ppHandler(): Promise<Handler> {
  if (handler) return handler
  const d = Deno as unknown as { serve: unknown }
  const orig = d.serve
  let captured: Handler | null = null
  d.serve = (h: Handler) => { captured = h; return { finished: Promise.resolve(), shutdown: () => Promise.resolve() } }
  try { await import('../process-payment/index.ts') } finally { d.serve = orig }
  if (!captured) throw new Error('handler process-payment se nezaregistroval')
  return (handler = captured)
}
type StripeMock = { paymentIntents: { create: (p: Row) => Promise<Row> } }
async function pay(db: LooseDb, body: Row) {
  g.__gearFakeDb = db
  const h = await ppHandler()
  const st = stripe as unknown as StripeMock
  const orig = st.paymentIntents.create
  const intents: Row[] = []
  st.paymentIntents.create = (p: Row) => { intents.push(p); return Promise.resolve({ id: 'pi_t', client_secret: 'pi_t_secret', status: 'requires_payment_method' }) }
  const f = stubFetch(() => new Response('{}', { status: 200 }))
  try {
    const res = await h(new Request('http://x/pp', { method: 'POST', headers: { Authorization: `Bearer ${SVC}` }, body: JSON.stringify(body) }))
    return { status: res.status, json: await res.json(), intents, db }
  } finally { st.paymentIntents.create = orig; f.restore() }
}
function bookingRow(kind: 'gear' | 'moto'): Row {
  return {
    id: BID, booking_kind: kind, user_id: 'u1', status: 'reserved', payment_status: 'paid', booking_source: 'app',
    moto_id: kind === 'gear' ? null : 'm1', trailer_moto_id: null, total_price: 1440, card_rounding: 0, sos_replacement: false,
    start_date: '2026-12-20', end_date: '2026-12-22', pickup_time: '10:00:00', delivery_fee: 0,
    pickup_method: 'store', pickup_address: null, return_method: 'store', return_address: null,
    gear_per_day: kind === 'gear' ? 480 : null,
    motorcycles: kind === 'gear' ? null : { model: 'BMW R 1250 GS', manual_url: '', is_trailer: false },
    profiles: { full_name: 'Jana Nováková', email: 'jana@example.com' },
  }
}
/** `dry` = odpověď customer_add_gear_item (null = SQL nenasazené, funkce neexistuje). */
function mkDb(dry: Row | null, kind: 'gear' | 'moto' = 'gear') {
  const db = new LooseDb({ bookings: [bookingRow(kind)], profiles: [], debug_log: [] })
  if (dry) db.rpcs.customer_add_gear_item = () => ({ data: dry, error: null })
  return db
}
const ADD = { _gear_add: { key: 'pants', size: 'L' }, _base: { p: 1440, s: '2026-12-20', e: '2026-12-22' } }
const ext = (change: Row, amount: number, extra: Row = {}) => ({ type: 'extension', booking_id: BID, amount, mode: 'intent', change, ...extra })
const dryOk = (due: number) => ({ success: true, dry_run: true, applied: false, payment_required: true, amount_due: due, surcharge: due })
const addCalls = (db: LooseDb) => db.callsOf('rpc', 'customer_add_gear_item')
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, fn })

T('přidat kus BEZ SQL: funkce chybí → dnešní odmítnutí change_not_applicable / gear_app_format, nic se nestrhne', async () => {
  const r = await pay(mkDb(null), ext(ADD, 30))
  eq([r.status, r.json.success, r.json.code, r.json.reason, r.json.error], [409, false, 'change_not_applicable', 'gear_app_format', GEAR_DRY_TXT.gear_app_format])
  eq([r.intents.length, addCalls(r.db).length], [0, 1], 'jediný pokus o dry-run (funkce nenalezena), žádná platba')
  eq(r.db.calls.filter((c) => c.op === 'rpc' && c.fn !== 'customer_add_gear_item').length, 0, 'žádné jiné RPC')
})

T('přidat kus: doplatek určuje server → PaymentIntent na 30 Kč, změna v metadatech, dry-run s klíčem a velikostí', async () => {
  const r = await pay(mkDb(dryOk(30)), ext(ADD, 30, { attempt_id: 'att-1' }))
  eq([r.status, r.json.success], [200, true], JSON.stringify(r.json))
  eq(addCalls(r.db).map((c) => c.data), [{ p_booking_id: BID, p_key: 'pants', p_size: 'L', p_dry_run: true }])
  eq(r.db.calls.filter((c) => c.op === 'rpc' && ['apply_booking_changes', 'update_booking_gear', 'split_booking_moto_swap', 'apply_paid_gear_add'].includes(String(c.fn))).length, 0)
  eq(r.intents.length, 1)
  const md = r.intents[0].metadata as Row
  eq([r.intents[0].amount, r.intents[0].currency, md.type, md.booking_id], [3000, 'czk', 'extension', BID])
  eq(JSON.parse(String(md.chg)), ADD, 'celá změna v metadatech — po platbě ji zapíše server')
  eq(['due' in md, 'card_rounding' in md, typeof md.chg_hash], [false, false, 'string'], 'bez dorovnání; otisk změny pro duplicitní platby')
  eq(r.db.rows('bookings')[0].total_price, 1440, 'rezervace se před platbou nemění')
})

T('přidat kus: jiná částka než serverová → amount_mismatch; zastaralý základ → stale_booking; nic se nestrhne', async () => {
  const bad = await pay(mkDb(dryOk(30)), ext(ADD, 50))
  eq([bad.status, bad.json.code, bad.json.expected, bad.intents.length], [400, 'amount_mismatch', 30, 0])
  const stale = await pay(mkDb(dryOk(30)), ext({ ...ADD, _base: { ...ADD._base, p: 1200 } }, 30))
  eq([stale.status, stale.json.code, stale.intents.length], [409, 'stale_booking', 0])
})

T('přidat kus: doplatek pod 15 Kč — appka s card_min platí 15 (dorovnání v metadatech); bez card_min below_minimum', async () => {
  const r = await pay(mkDb(dryOk(10)), ext(ADD, 15, { card_min: true }))
  eq([r.status, r.json.success, r.intents.length], [200, true, 1], JSON.stringify(r.json))
  const md = r.intents[0].metadata as Row
  eq([r.intents[0].amount, md.due, md.card_rounding], [1500, '10', '5'])
  const exact = await pay(mkDb(dryOk(10)), ext(ADD, 10, { card_min: true }))
  eq([exact.status, exact.json.code, exact.json.charge, exact.intents.length], [400, 'below_minimum', 15, 0])
  const old = await pay(mkDb(dryOk(10)), ext(ADD, 10))
  eq([old.status, old.json.code, old.json.update_required, old.intents.length], [400, 'below_minimum', true, 0])
})

T('přidat kus: důvod odmítnutí z RPC → change_not_applicable + reason + vlastní text; nic se nestrhne', async () => {
  for (const code of ['already_has_item', 'out_of_stock', 'bad_size', 'bad_item', 'not_editable', 'disabled']) {
    const r = await pay(mkDb({ success: false, error: code }), ext(ADD, 30))
    eq([r.status, r.json.code, r.json.reason, r.json.error, r.intents.length], [409, 'change_not_applicable', code, GEAR_ADD_TXT[code], 0], code)
  }
  // kus bez doplatku (nezaplacená rezervace / doplatek 0) se neplatí — přidává se přímo přes RPC
  const free = await pay(mkDb({ success: true, dry_run: true, payment_required: false, amount_due: 0 }), ext(ADD, 30))
  eq([free.status, free.json.code, free.json.reason, free.json.error, free.intents.length], [409, 'change_not_applicable', 'gear_add_free', GEAR_ADD_TXT.gear_add_free, 0])
  // RPC selhala (vnitřní chyba) → nejde ověřit → nic se nestrhne
  const fail = await pay(mkDb({ success: false, error: 'failed' }), ext(ADD, 30))
  eq([fail.status, fail.json.code, fail.intents.length], [409, 'validation_unavailable', 0])
})

T('přidat kus: smíšený payload a motorková rezervace jako dosud — customer_add_gear_item se nevolá', async () => {
  // `_gear_add` vedle `p_new_*` se jako dosud ignoruje: nacení se jen termín (apply_booking_changes), kus se nepřidá.
  const mdb = mkDb(dryOk(30))
  mdb.rpcs.apply_booking_changes = () => ({ data: { success: true, net_diff: 480, new_total: 1920 }, error: null })
  const mixed = await pay(mdb, ext({ ...ADD, p_new_end: '2026-12-23' }, 480))
  eq([mixed.status, mixed.json.success, addCalls(mdb).length, mixed.intents.length, mixed.intents[0]?.amount], [200, true, 0, 1, 48000], JSON.stringify(mixed.json))
  eq(mdb.callsOf('rpc', 'apply_booking_changes')[0].data, { p_booking_id: BID, p_dry_run: true, p_new_end: '2026-12-23' })
  const col = await pay(mkDb(dryOk(30)), ext({ ...ADD, total_price: 1470 }, 30))
  eq([col.status, col.json.code, col.json.reason, addCalls(col.db).length, col.intents.length], [409, 'change_not_applicable', 'gear_app_format', 0, 0])
  const sizes = await pay(mkDb(dryOk(30)), ext({ _gear: { sizes: { helmet: 'L' } }, _gear_add: { key: 'pants', size: 'L' } }, 30))
  eq([sizes.status, sizes.json.reason, addCalls(sizes.db).length], [409, 'gear_sizes_free', 0])
  const moto = await pay(mkDb(dryOk(30), 'moto'), ext(ADD, 30))
  eq([moto.status, moto.json.code, addCalls(moto.db).length, moto.intents.length], [409, 'validation_unavailable', 0, 0], JSON.stringify(moto.json))
})
