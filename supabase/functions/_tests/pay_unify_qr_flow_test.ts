// ===== _tests/pay_unify_qr_flow_test.ts =====
// Sjednocení plateb web × appka (2026-12-19) — qr-payment: lhůta ze serveru, matice QR a rezervace z appky.
// BEZ SQL 20261219 (RPC get_payment_capabilities neexistuje, set_booking_qr_payment vrací jen due_hours)
// se funkce chová jako dosud: appka odmítnuta, lhůta 4 h. S SQL: appka jen pro vlastníka a jen se zapnutým kanálem.
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/pay_unify_qr_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BankDb, BID, booking, edgeCalls, eq, FN, MAPPED, net, ok, post, type Row, UID, useDb } from './bank-helpers.ts'

const handle: any = MAPPED ? (await import(`${FN}qr-payment/handler.ts`)).handle : null
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const OWNER = 'own.jwt.token'
const G = globalThis as any

/** caps = odpověď get_payment_capabilities ('none' = RPC neexistuje); hold = co vrací set_booking_qr_payment */
function setup(o: { bookings: Row[]; caps?: Row | 'none'; hold?: number | null; user?: string | null }) {
  const db = new BankDb({ bookings: o.bookings, shop_orders: [], invoices: [], app_settings: [], admin_users: [], debug_log: [], bank_payment_requests: [] })
  const seen: Row[] = []
  db.rpcs.set_booking_qr_payment = (a: Row) => {
    seen.push(a)
    const b = db.rows('bookings').find((r) => r.id === a.p_booking_id) as Row
    if (b.booking_source !== 'web' && !(a.p_app === true && b.booking_source === 'app')) return { data: { success: false, error: 'not_web_booking' }, error: null }
    b.payment_vs = b.payment_vs || '10000700'
    Object.assign(b, { pay_channel: 'qr', payment_method: 'bank_transfer' })
    const h = o.hold ?? null
    return { data: { success: true, booking_id: b.id, vs: b.payment_vs, amount: b.total_price, due_hours: h ? Math.ceil(h / 60) : 4,
      ...(h ? { hold_minutes: h } : {}), expires_at: '2026-12-01T13:00:00+00:00' }, error: null }
  }
  if (o.caps && o.caps !== 'none') db.rpcs.get_payment_capabilities = () => ({ data: o.caps, error: null })
  useDb(db)
  G.__gearAuthUser = o.user ? { id: o.user } : null
  const n = net()
  n.edge['generate-invoice'] = () => ({ success: true, number: 'ZF-2026-0070', pdf_path: 'invoices/zf70.pdf' })
  return { db, n, seen, call: (body: Row, t = OWNER) => post(handle, body, t) }
}
const caps = (bank: boolean, min = 180): Row => ({ source: 'app', hold: { unified: true, booking_minutes: min, change_minutes: min, order_minutes: min },
  bank_transfer: { enabled: bank, booking: bank, gear: bank, change: bank, shop: bank, voucher: bank } })
const appBk = () => booking({ booking_source: 'app', payment_vs: null, pay_channel: null })
const done = (w: { n: any }) => { w.n.restore(); G.__gearAuthUser = null }

T('appka bez SQL: rezervace z appky je odmítnuta jako dosud (bez `source` i se `source`), RPC se nevolá', async () => {
  const w = setup({ bookings: [appBk()], caps: 'none', user: UID })
  try {
    const a = await w.call({ booking_id: BID })
    eq([a.status, a.json.error], [400, 'not_web_booking'])
    const b = await w.call({ booking_id: BID, source: 'app' })
    eq([b.status, b.json.error, w.seen.length], [400, 'bank_not_available', 0])
  } finally { done(w) }
})

T('appka s SQL, kanál vypnutý: bank_not_available; kanál zapnutý, cizí zákazník: 403; nepřihlášený: 403', async () => {
  const off = setup({ bookings: [appBk()], caps: caps(false), user: UID })
  try { const r = await off.call({ booking_id: BID, source: 'app' }); eq([r.status, r.json.error, off.seen.length], [400, 'bank_not_available', 0]) } finally { done(off) }
  const other = setup({ bookings: [appBk()], caps: caps(true), user: 'ffffffff-0000-4000-8000-000000000001' })
  try { const r = await other.call({ booking_id: BID, source: 'app' }); eq([r.status, other.seen.length], [403, 0]) } finally { done(other) }
  const anon = setup({ bookings: [appBk()], caps: caps(true), user: null })
  try { const r = await anon.call({ booking_id: BID, source: 'app_ios' }); eq([r.status, anon.seen.length], [403, 0]) } finally { done(anon) }
})

T('appka s SQL a zapnutým kanálem: vlastník dostane údaje, lhůtu 180 min ze serveru, matici QR; ZF i mail nesou 3 hodiny', async () => {
  const w = setup({ bookings: [appBk()], caps: caps(true), hold: 180, user: UID })
  try {
    const r = await w.call({ booking_id: BID, source: 'app', locale: 'cs' })
    eq([r.status, r.json.success, r.json.vs, r.json.hold_minutes, r.json.due_hours, r.json.expires_at], [200, true, '10000700', 180, 3, '2026-12-01T13:00:00+00:00'])
    eq(w.seen, [{ p_booking_id: BID, p_app: true }])
    ok(Array.isArray(r.json.qr) && r.json.qr.length > 20 && r.json.qr.every((x: string) => /^[01]+$/.test(x) && x.length === r.json.qr.length), 'matice QR')
    ok(r.json.recipient && r.json.message && r.json.spd.includes('X-VS:10000700') && Number.isFinite(Date.parse(r.json.server_time)), 'příjemce, zpráva, čas serveru')
    const zf = edgeCalls(w.n, 'generate-invoice').map((c) => c.body as Row)
    eq(zf.map((b) => b.due_note), ['do 3 hodin od vystavení'])
    const m = edgeCalls(w.n, 'send-email').map((c) => c.body as Row)
    eq(m[0].template_vars.hold, '3 hodin')
    ok(String(m[m.length - 1].raw_html).includes('Splatnost 3 h') && String(m[m.length - 1].raw_html).includes('(z aplikace)'), 'mail obsluze')
  } finally { done(w) }
})

T('web beze změny: staré SQL (jen due_hours) → 4 hodiny v ZF, odpovědi i šabloně; RPC bez p_app; anonym projde', async () => {
  const w = setup({ bookings: [booking({ payment_vs: null, pay_channel: null })], caps: 'none', user: null })
  try {
    const r = await w.call({ booking_id: BID, locale: 'cs' }, 'anon-bank-test')
    eq([r.status, r.json.due_hours, r.json.hold_minutes], [200, 4, 240])
    eq(w.seen, [{ p_booking_id: BID }])
    eq(edgeCalls(w.n, 'generate-invoice').map((c) => (c.body as Row).due_note), ['do 4 hodin od vystavení'])
    eq((edgeCalls(w.n, 'send-email')[0].body as Row).template_vars.hold, '4 hodin')
  } finally { done(w) }
})

T('web s jednotnou lhůtou: RPC vrátí 180 min → 3 hodiny všude, i v záložním mailu', async () => {
  const w = setup({ bookings: [booking({ payment_vs: null, pay_channel: null })], caps: 'none', hold: 180, user: null })
  try {
    w.n.edge['send-email'] = (b: Row) => ({ success: !b.template_slug })   // šablona neodejde → záložní HTML
    const r = await w.call({ booking_id: BID, locale: 'en' }, 'anon-bank-test')
    eq([r.status, r.json.due_hours, r.json.hold_minutes], [200, 3, 180])
    const raw = edgeCalls(w.n, 'send-email').map((c) => c.body as Row).find((b) => b.raw_html && b.to !== 'info@motogo24.cz') as Row
    ok(String(raw.raw_html).includes('within 3 hours') && !String(raw.raw_html).includes('{hold}'), 'záložní mail anglicky s lhůtou ze serveru')
  } finally { done(w) }
})
