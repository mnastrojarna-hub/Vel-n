// ===== _tests/sub_r2_cron_test.ts =====
// Předplatné kolo 2 — subscription-cron (P13 C4, R1 14, 23, R2 1): zábor událostí (žádný dvojí běh), dávky nad 40
// událostí, odstup po chybě, pád uprostřed, e-mail jednou, vratka před e-mailem, krypto vratka s odkazem na adresu.
Deno.env.set('SUPABASE_URL', 'http://local.test')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'svc')
import { claimEvent, MAX_ATTEMPTS, runCron } from '../subscription-cron/run.ts'
import { makeCtx, type Res } from '../subscription-cron/ctx.ts'
import { dispatch } from '../subscription-cron/dispatch.ts'
import { FakeDb } from './fake-supabase.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>
const realFetch = globalThis.fetch
let sent: Row[] = []
let mailFails = false
function net() {
  sent = []; mailFails = false
  globalThis.fetch = ((u: string, i: Row) => {
    const b = (() => { try { return JSON.parse(String(i?.body || '{}')) } catch { return {} } })() as Row
    if (String(u).includes('/send-email')) {
      sent.push(b)
      const toStaff = String(b.to || '').includes('motogo24')
      if (mailFails && !toStaff) return Promise.resolve(new Response('{"error":"resend down"}', { status: 500 }))
    }
    return Promise.resolve(new Response('{"success":true}', { status: 200 }))
  }) as unknown as typeof fetch
}
function restore() { globalThis.fetch = realFetch }

function db(nEvents: number, extra: Record<string, Row[]> = {}): FakeDb {
  const d = new FakeDb({
    subscriptions: [{ id: 's1', number: 'PP-1', user_id: 'u1', status: 'active', billing: 'monthly', pay_channel: 'card', plan_name: 'Plus', plan_code: 'plus',
      monthly_price: 1000, period_no: 1, ends_at: '2027-03-31', starts_at: '2026-04-01', stripe_subscription_id: 'sub_A' }],
    profiles: [{ id: 'u1', email: 'jan@example.com', full_name: 'Jan Novák', stripe_customer_id: 'cus_1' }],
    subscription_events: Array.from({ length: nEvents }, (_, i) => ({ id: i + 1, subscription_id: 's1', type: 'early_start', data: {}, notify: true, processed_at: null })),
    debug_log: [], ...extra })
  d.rpcs.subscription_events_mark = (a) => {
    for (const id of a.p_ids as number[]) {
      const e = d.rows('subscription_events').find((r) => r.id === id)!
      if (a.p_error) e.data = { ...(e.data as Row), last_error: a.p_error, attempts: Number((e.data as Row).attempts || 0) + 1 }
      else e.processed_at = 'now'
    }
    return { data: { success: true }, error: null }
  }
  d.rpcs._sub_cfg = () => ({ data: {}, error: null })
  return d
}

Deno.test('R1-23: 130 čekajících událostí se zpracuje v jednom běhu (dávky po 100), každá právě jednou', async () => {
  net()
  try {
    const d = db(130)
    const seen: number[] = []
    const r = await runCron(d, null, { handle: (_s, _st, _sub, _c, e) => { seen.push(Number(e.id)); return Promise.resolve('ok' as Res) } })
    eq([r.processed, r.more, seen.length, new Set(seen).size, d.rows('subscription_events').every((e) => e.processed_at)], [130, false, 130, 130, true])
    eq((await runCron(d, null, {})).processed, 0, 'druhý běh hned po prvním nemá co dělat')
    // vyčerpaný čas → zbytek příště (more), nic se neztratí
    const d2 = db(30)
    let t = 0
    const r2 = await runCron(d2, null, { budgetMs: 1000, now: () => (t += 100), handle: () => Promise.resolve('ok' as Res) })
    eq([r2.more, Number(r2.processed) > 0 && Number(r2.processed) < 30], [true, true])
    eq((await runCron(d2, null, { handle: () => Promise.resolve('ok' as Res) })).processed, 30 - Number(r2.processed))
  } finally { restore() }
})

Deno.test('C4: dva souběžné běhy — událost zabere jen jeden (porovnej-a-nastav), druhý ji přeskočí', async () => {
  net()
  try {
    const d = db(6)
    const handled: number[] = []
    let inner: Row | null = null
    const handle = async (_s: unknown, _st: unknown, _sub: Row, _c: Row, e: Row): Promise<Res> => {
      handled.push(Number(e.id))
      // uprostřed prvního běhu se spustí druhý (webhook po platbě) — nesmí vzít rozpracovanou ani ji zopakovat
      if (!inner) { inner = {}; inner = await runCron(d, null, { runId: 'B', handle }) }
      return 'ok'
    }
    await runCron(d, null, { runId: 'A', handle })
    eq([handled.length, new Set(handled).size, d.rows('subscription_events').every((e) => e.processed_at)], [6, 6, true])
    const e = { id: 1, data: {} }
    const d3 = db(1)
    eq([!!(await claimEvent(d3, e, 'A', 1000)), await claimEvent(d3, e, 'B', 1001)], [true, null])
  } finally { restore() }
})

Deno.test('C4: chyba → odstup (2, 4, 8… min) a další pokus; po 5 pokusech uzavřít a upozornit obsluhu; pád běhu → zábor propadne', async () => {
  net()
  try {
    const d = db(1)
    let now = Date.parse('2027-01-10T10:00:00Z'), calls = 0
    const fail = () => { calls++; return Promise.resolve({ error: 'stripe timeout' } as Res) }
    await runCron(d, null, { now: () => now, handle: fail })
    const ev = d.rows('subscription_events')[0]
    eq([calls, ev.processed_at, (ev.data as Row).attempts, 'claimed_at' in (ev.data as Row), Date.parse(String((ev.data as Row).next_try_at)) - now], [1, null, 1, false, 2 * 60e3])
    await runCron(d, null, { now: () => now, handle: fail })
    eq(calls, 1, 'před uplynutím odstupu se nezkouší')
    for (let i = 0; i < MAX_ATTEMPTS; i++) { now += 61 * 60e3; await runCron(d, null, { now: () => now, handle: fail }) }
    eq([calls, !!ev.processed_at, sent.some((m) => String(m.subject || '').includes('nepodařilo zpracovat'))], [MAX_ATTEMPTS, true, true])
    // pád uprostřed: čerstvý zábor (2 min) se respektuje, starý (11 min) propadá a událost se dokončí
    const d2 = db(2)
    const t0 = Date.parse('2027-01-10T10:00:00Z')
    d2.rows('subscription_events')[0].data = { claimed_at: new Date(t0 - 2 * 60e3).toISOString(), claimed_by: 'dead' }
    d2.rows('subscription_events')[1].data = { claimed_at: new Date(t0 - 11 * 60e3).toISOString(), claimed_by: 'dead', mailed: ['subscription_ended'] }
    const got: Row[] = []
    await runCron(d2, null, { now: () => t0, handle: (_s, _st, _sub, _c, e) => { got.push(e); return Promise.resolve('ok' as Res) } })
    eq([got.length, got[0].id, ((got[0].data as Row).mailed as string[])[0]], [1, 2, 'subscription_ended'])
    // odklad (defer) = za 5 minut znovu, bez počítání pokusů
    const d3 = db(1)
    await runCron(d3, null, { now: () => t0, handle: () => Promise.resolve('defer' as Res) })
    const dv = d3.rows('subscription_events')[0].data as Row
    eq([Date.parse(String(dv.next_try_at)) - t0, dv.attempts ?? 0], [5 * 60e3, 0])
  } finally { restore() }
})

Deno.test('C4: e-mail události nese klíč idempotence a po úspěchu se podruhé neposílá (ani po pádu před uzavřením)', async () => {
  net()
  try {
    const d = db(1)
    const ev = d.rows('subscription_events')[0]
    const h = await makeCtx(d, null, d.rows('subscriptions')[0], {}, ev, null)
    eq(await h.mail('subscription_ended'), 'ok')
    eq([sent.length, sent[0].idempotency_key, (ev.data as Row).mailed], [1, 'subev-1-subscription_ended-t', ['subscription_ended']])
    // nový běh téže (neuzavřené) události: značka mailed → žádné druhé odeslání
    const h2 = await makeCtx(d, null, d.rows('subscriptions')[0], {}, ev, null)
    eq([await h2.mail('subscription_ended'), sent.length], ['ok', 1])
    // poskytovatel e-mailů padá → událost zůstává k opakování (nic se neztratí)
    mailFails = true
    const h3 = await makeCtx(d, null, d.rows('subscriptions')[0], {}, { id: 2, data: {} }, null)
    eq(typeof (await h3.mail('subscription_renewed')), 'object')
  } finally { restore() }
})

function stripe() {
  const calls: Array<[string, unknown, unknown?]> = []
  return { calls,
    subscriptions: { retrieve: (id: string) => Promise.resolve({ id, status: 'active', metadata: {} }), list: () => Promise.resolve({ data: [] }),
      update: (id: string, p: Row) => { calls.push(['sub.update', id, p]); return Promise.resolve({}) }, cancel: (id: string) => { calls.push(['sub.cancel', id]); return Promise.resolve({}) } },
    invoices: { list: () => Promise.resolve({ data: [] }), voidInvoice: () => Promise.resolve({}),
      retrieve: (id: string) => Promise.resolve({ id, payment_intent: 'pi_1', amount_paid: 149000 }) },
    refunds: { create: (p: Row, o?: Row) => { calls.push(['refund', p, o]); return Promise.resolve({ id: 're_1' }) } } }
}

Deno.test('R1-14: odstoupení — vratka kartou proběhne, i když e-mail selže; opakování nevrátí podruhé', async () => {
  net()
  try {
    const d = db(0, { subscription_refunds: [{ id: 'r1', subscription_id: 's1', amount: 1490, method: 'card', status: 'pending', reason: 'withdrawal' }],
      subscription_payments: [{ id: 'p1', subscription_id: 's1', stripe_invoice_id: 'in_1', status: 'paid', paid_at: '2026-04-01' }] })
    const st = stripe()
    mailFails = true
    const e = { id: 7, subscription_id: 's1', type: 'withdrawn', data: { refund_id: 'r1', refund: 1490, used_part: 0 } }
    const r1 = await dispatch(await makeCtx(d, st, d.rows('subscriptions')[0], {}, e, null), e)
    eq([typeof r1, st.calls.filter((c) => c[0] === 'refund').length, d.rows('subscription_refunds')[0].status, st.calls.some((c) => c[0] === 'sub.cancel')],
      ['object', 1, 'sent', true])
    mailFails = false
    const r2 = await dispatch(await makeCtx(d, st, d.rows('subscriptions')[0], {}, e, null), e)
    eq([r2, st.calls.filter((c) => c[0] === 'refund').length], ['ok', 1])
  } finally { restore() }
})

Deno.test('R2-1: odstoupení placené kryptem → skutečná krypto vratka nad objednávkou, crypto_refund_id zapsán, odkaz /vratka-krypto e-mailem', async () => {
  net()
  try {
    const d = db(0, { subscription_refunds: [{ id: 'r1', subscription_id: 's1', amount: 16450, method: 'crypto', status: 'pending', reason: 'withdrawal', order_id: 'o1' }],
      shop_orders: [{ id: 'o1', subscription_id: 's1', payment_status: 'paid', payment_method: 'crypto' }] })
    d.rows('subscriptions')[0].pay_channel = 'crypto'
    const opened: Row[] = []
    d.rpcs.crypto_refund_open = (a) => { opened.push(a); return { data: { success: true, id: 'cr1', asset: 'usdt_trc20', amount_crypto: 700, address_token: 'tok123',
      created_at: '2027-01-01T00:00:00Z', due_at: '2027-01-15T00:00:00Z', reused: opened.length > 1 }, error: null } }
    const e = { id: 8, subscription_id: 's1', type: 'withdrawn', data: { refund_id: 'r1', refund: 16450, used_part: 0 } }
    eq(await dispatch(await makeCtx(d, null, d.rows('subscriptions')[0], {}, e, null), e), 'ok')
    eq([opened[0].p_order_id, opened[0].p_amount_czk, d.rows('subscription_refunds')[0].crypto_refund_id], ['o1', 16450, 'cr1'])
    const link = sent.find((m) => m.template_slug === 'crypto_refund_address') as Row
    eq(String((link.template_vars as Row).refund_url).includes('/vratka-krypto?t=tok123'), true)
    // pozdní platba kryptem, kterou nejde přijmout (late_payment_refund) → stejná cesta; opakování nezaloží druhou vratku
    d.rows('subscription_refunds').push({ id: 'r2', subscription_id: 's1', amount: 16450, method: 'crypto', status: 'pending', reason: 'late_payment', note: 'sub_ended', order_id: 'o1' })
    const e2 = { id: 9, subscription_id: 's1', type: 'late_payment_refund', data: { refund_id: 'r2', amount: 16450 }, created_at: '2027-01-01T00:00:00Z' }
    eq(await dispatch(await makeCtx(d, null, d.rows('subscriptions')[0], {}, e2, null), e2), 'ok')
    eq([opened.length, d.rows('subscription_refunds')[1].crypto_refund_id, sent.some((m) => String(m.subject || '').includes('nešlo použít'))], [2, 'cr1', true])
    await dispatch(await makeCtx(d, null, d.rows('subscriptions')[0], {}, e2, null), e2)
    eq(opened.length, 2, 'crypto_refund_id už je → podruhé se nezakládá')
  } finally { restore() }
})
