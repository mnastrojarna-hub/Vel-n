// ===== _tests/pp_bank_change_flow_test.ts =====
// process-payment (celý handler) — WEB doplatek úpravy rezervace QR kódem / převodem (`pay_method:'bank'`):
//  • všechna dosavadní odmítnutí platí i v bankovním režimu (vlastník, zastaralý základ, neproveditelná
//    změna, stornovaná rezervace, nesouhlas částky) a nic se přitom nezaloží,
//  • místo Stripe Checkout Session vznikne čekající požadavek; rezervace se nemění; žádná session,
//  • 1–15 Kč se platí přesně (karta by dorovnala na 15 Kč), do 1 Kč se odpouští jako u karty,
//  • platba kartou téže rezervace čekající požadavek zruší,
//  • BEZ `pay_method` se chová přesně jako dřív (Checkout Session), i když bank tabulky neexistují,
//  • bez nasazeného SQL: `pay_method:'bank'` → 503 bank_unavailable, nic se nezaloží.
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/pp_bank_change_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BID, bk, call, fresh, loadFn, opsMails, rows, world } from './storno-harness.ts'

const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const db = () => (globalThis as any).__STORNO_DB
function eq(a: unknown, b: unknown, msg = '') { const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`) }

/** Zaplacená webová rezervace + serverový dry-run úpravy (apply_booking_changes) s doplatkem `net`. */
async function setup(net: number, o: { sql?: boolean; dry?: Record<string, any> } = {}) {
  await loadFn('process-payment')
  fresh(10, { booking: { booking_source: 'web', card_rounding: 0, updated_at: '2026-11-27T10:00:00.000Z' } })
  const d = db()
  for (const t of ['debug_log', 'bank_payment_requests', 'booking_discounts']) d.rows(t)
  d.rpcs.apply_booking_changes = () => ({ data: o.dry ?? { success: true, net_diff: net, new_total: 3000 + net, new_delivery_fee: 0, breakdown: {} }, error: null })
  let seq = 10000800
  if (o.sql !== false) {
    d.rpcs.create_bank_payment_request = (a: any) => {
      const list = d.rows('bank_payment_requests')
      const cur = list.find((r: any) => r.booking_id === a.p_booking_id && r.status === 'pending')
      if (cur && Number(cur.amount) === Number(a.p_amount) && cur.chg === a.p_chg) return { data: { success: true, reused: true, request_id: cur.id, vs: cur.vs, amount: cur.amount, expires_at: cur.expires_at }, error: null }
      if (cur) cur.status = 'cancelled'
      const r = { id: 'rq' + seq, kind: a.p_kind, vs: String(seq++), amount: a.p_amount, booking_id: a.p_booking_id, order_id: null, chg: a.p_chg, srv: a.p_srv, change_kind: a.p_change_kind,
        status: 'pending', created_by: a.p_created_by, expires_at: new Date(Date.now() + a.p_hold_minutes * 60000).toISOString() }
      list.push(r)
      return { data: { success: true, reused: false, request_id: r.id, vs: r.vs, amount: r.amount, expires_at: r.expires_at }, error: null }
    }
    d.rpcs.cancel_bank_payment_request = (a: any) => { const r = d.rows('bank_payment_requests').find((x: any) => x.id === a.p_request_id); r.status = 'cancelled'; r.note = a.p_note; return { data: { success: true }, error: null } }
  } else delete d.tables.bank_payment_requests
  const b = bk()
  const change = { p_new_end: '2027-01-15', _base: { s: String(b.start_date).slice(0, 10), e: String(b.end_date).slice(0, 10), p: 3000 } }
  const body = (extra: Record<string, any> = {}) => ({ type: 'extension', mode: 'checkout', booking_id: BID, amount: net, change,
    success_url: 'https://www.motogo24.cz/upravit-rezervaci?paid_booking=' + BID, cancel_url: 'https://www.motogo24.cz/upravit-rezervaci', ...extra })
  return { d, body, change }
}
const snap = () => JSON.stringify(bk())

T('převod: po všech kontrolách vznikne čekající požadavek s přesným doplatkem; rezervace beze změny; žádná Checkout Session', async () => {
  const s = await setup(1500)
  const before = snap()
  const r = await call('process-payment', s.body({ pay_method: 'bank' }), 'customer')
  eq([r.success, r.pay_method, r.status, r.amount, r.vs, r.hold_minutes, r.booking_id, 'checkout_url' in r], [true, 'bank', 'pending', 1500, '10000800', 60, BID, false])
  if (!r.spd.includes('X-VS:10000800') || !r.spd.includes('AM:1500.00') || !r.iban || !r.account || !r.expires_at || !r.deadline_text) throw new Error(JSON.stringify(r))
  const q = rows('bank_payment_requests')[0]
  eq([q.kind, q.amount, q.chg, q.change_kind, !!q.created_by, JSON.parse(q.srv).t], ['booking_change', 1500, JSON.stringify(s.change), 'edit', true, 4500])
  eq([snap(), world().sessions.length, s.d.rows('debug_log').some((x: any) => x.action === 'stripe_session_created')], [before, 0, false])
  // (falešný send-email harnessu neodpovídá {success:true} → po šabloně jde i záložní mail; oba zákazníkovi)
  eq([opsMails.length, [...new Set(opsMails.map((m) => m.to))]], [2, ['zakaznik@example.com']], 'e-mail jen zákazníkovi, žádný mail obsluze')
  if (!opsMails[1].html.includes('10000800') || !opsMails[1].subject.includes('#' + BID.slice(-8).toUpperCase())) throw new Error(JSON.stringify(opsMails[1]))
  const again = await call('process-payment', s.body({ pay_method: 'bank' }), 'customer')
  eq([again.reused, again.vs, rows('bank_payment_requests').length, opsMails.length], [true, '10000800', 1, 2], 'opakování: stejný požadavek, žádný další e-mail')
})

T('převod: dosavadní odmítnutí platí beze změny a nic nezaloží (cizí rezervace, zastaralý základ, neproveditelná změna, částka, špatný režim)', async () => {
  const none = (r: any, code: string) => { eq(r.code, code); eq([rows('bank_payment_requests').length, world().sessions.length, opsMails.length], [0, 0, 0], code) }
  const s2 = await setup(1500)
  bk().user_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
  none(await call('process-payment', s2.body({ pay_method: 'bank' }), 'customer'), 'forbidden')
  const s3 = await setup(1500)
  none(await call('process-payment', s3.body({ pay_method: 'bank', change: { ...s3.change, _base: { ...s3.change._base, p: 2500 } } }), 'customer'), 'stale_booking')
  const s4 = await setup(1500, { dry: { success: false, error: 'moto_unavailable' } })
  none(await call('process-payment', s4.body({ pay_method: 'bank' }), 'customer'), 'moto_unavailable')
  const s4b = await setup(1500)
  bk().status = 'cancelled'
  none(await call('process-payment', s4b.body({ pay_method: 'bank' }), 'customer'), 'wrong_status')
  const s5 = await setup(1500)
  none(await call('process-payment', s5.body({ pay_method: 'bank', amount: 900 }), 'customer'), 'amount_mismatch')
  const s6 = await setup(1500)
  none(await call('process-payment', { ...s6.body({ pay_method: 'bank' }), mode: 'intent' }, 'customer'), 'bank_not_allowed')
  none(await call('process-payment', { ...s6.body({ pay_method: 'bank' }), change: undefined }, 'customer'), 'bank_not_allowed')
  none(await call('process-payment', { type: 'booking', booking_id: BID, amount: 3000, pay_method: 'bank' }, 'customer'), 'bank_not_allowed')
  // stejné odmítnutí dostane i platba kartou (kontroly jsou společné)
  const s7 = await setup(1500, { dry: { success: false, error: 'moto_unavailable' } })
  eq((await call('process-payment', s7.body(), 'customer')).code, 'moto_unavailable')
})

T('převod: 1–15 Kč přesně (bez dorovnání karty); doplatek do 1 Kč se odpouští stejně jako u karty', async () => {
  const s = await setup(7.4)
  const r = await call('process-payment', s.body({ pay_method: 'bank' }), 'customer')
  eq([r.success, r.amount, r.spd.includes('AM:7.40'), world().sessions.length], [true, 7.4, true, 0])
  const card = await setup(7.4)
  const c = await call('process-payment', card.body(), 'customer')
  eq([c.charge, c.due, world().sessions.length], [15, 7.4, 1], 'karta dorovnává na 15 Kč (beze změny)')
  const norm = (r: any) => JSON.stringify(r).replace(/"at":"[^"]+"/g, '"at":"<ts>"')
  const w = await setup(0.6)
  const wb = await call('process-payment', w.body({ pay_method: 'bank' }), 'customer')
  eq([rows('bank_payment_requests').length, world().sessions.length, String(bk().end_date).slice(0, 10)], [0, 0, '2027-01-15'], 'do 1 Kč: změna zapsána hned, bez požadavku i bez platby')
  const x = await setup(0.6)
  const wc = await call('process-payment', x.body(), 'customer')
  eq(norm(wb), norm(wc), 'odpuštění do 1 Kč: stejná odpověď pro kartu i převod')
  eq(wb.success, true)
})

T('bez pay_method: Checkout Session jako dřív — i když bank tabulky neexistují; platba kartou zruší čekající požadavek', async () => {
  const s = await setup(1500, { sql: false })
  const r = await call('process-payment', s.body(), 'customer')
  eq([r.success, typeof r.checkout_url, r.amount, world().sessions.length], [true, 'string', 1500, 1])
  const s2 = await setup(1500)
  await call('process-payment', s2.body({ pay_method: 'bank' }), 'customer')
  eq(rows('bank_payment_requests')[0].status, 'pending')
  const card = await call('process-payment', s2.body(), 'customer')
  eq([typeof card.checkout_url, rows('bank_payment_requests')[0].status, rows('bank_payment_requests')[0].note], ['string', 'cancelled', 'zákazník zvolil platbu kartou'])
})

T('pay_method bank bez nasazeného SQL: 503 bank_unavailable, nic se nezaloží, rezervace beze změny', async () => {
  const s = await setup(1500, { sql: false })
  const before = snap()
  const r = await call('process-payment', s.body({ pay_method: 'bank' }), 'customer')
  eq([r.success, r.code, world().sessions.length, snap(), opsMails.length], [false, 'bank_unavailable', 0, before, 0])
})
