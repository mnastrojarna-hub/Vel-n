// ===== _tests/sub_discount_buy_test.ts =====
// subscription-checkout: koupě se slevovým kódem / poukazem (buy.ts) a zrušení nezaplacené koupě zákazníkem (cancel.ts).
// Bezpečné nasazení: bez SQL slev je koupě BEZ kódu stejná jako dřív a kód se odmítne jasným důvodem (nikdy se tiše
// nezahodí); bez SQL zrušení akce vrátí `cancel_unsupported` a ve Stripe se nic nemění.
// Klient Stripe (SDK) si `fetch` vezme při svém vzniku → falešná síť se nasazuje PŘED načtením modulů (dynamický import);
// test tak nikdy nevolá skutečné api.stripe.com.
import { FakeDb } from './fake-supabase.ts'

Deno.env.set('STRIPE_SECRET_KEY', 'sk_test_dummy')
type Row = Record<string, unknown>
let stripeReq: Array<{ path: string; method: string; body: URLSearchParams }> = []
let sessions: Record<string, Row> = {}
globalThis.fetch = ((u: string | URL | Request, i?: Row) => {
  const url = String(u instanceof Request ? u.url : u)
  if (!url.includes('api.stripe.com')) return Promise.resolve(new Response('{"success":true}', { status: 200 }))
  const path = new URL(url).pathname, method = String(i?.method || 'GET')
  stripeReq.push({ path, method, body: new URLSearchParams(String(i?.body || '')) })
  let out: Row = { id: 'x' }
  if (path === '/v1/coupons') out = { id: 'co_first' }
  else if (path === '/v1/checkout/sessions') out = { id: 'cs_new', url: 'https://checkout.stripe.test/cs_new' }
  else if (path.endsWith('/expire')) { const id = path.split('/')[4]; if (sessions[id]) sessions[id].status = 'expired'; out = { id, status: 'expired' } }
  else if (path.startsWith('/v1/checkout/sessions/')) out = sessions[path.split('/')[4]] || { id: path.split('/')[4], status: 'expired' }
  return Promise.resolve(new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json', 'request-id': 'req_1' } }))
}) as unknown as typeof fetch
const { buy } = await import('../subscription-checkout/buy.ts')
const { cancelPending, settleCardSessions } = await import('../subscription-checkout/cancel.ts')

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
function net() { stripeReq = []; sessions = {} }
function restore() { sessions = {} }
const created = (path: string) => stripeReq.filter((r) => r.method === 'POST' && r.path === path)

function ctx(db: FakeDb, body: Row) {
  const sb = { from: db.from.bind(db), rpc: db.rpc.bind(db), auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1', email: 'jan@example.com' } } }) } }
  const req = new Request('https://x.test/functions/v1/subscription-checkout', { method: 'POST', headers: { authorization: 'Bearer t' } })
  return { sb, user: { id: 'u1', email: 'jan@example.com' }, body: { consents: { contract: true, terms: true }, source: 'web', ...body }, req, lang: 'cs' as const }
}
function db(pending: (a: Row) => Row | null): { d: FakeDb; args: Row[] } {
  const d = new FakeDb({ profiles: [{ id: 'u1', email: 'jan@example.com', full_name: 'Jan Novák', stripe_customer_id: 'cus_1' }],
    subscriptions: [], subscription_events: [], shop_orders: [], debug_log: [] })
  const args: Row[] = []
  d.rpcs.subscription_create_pending = (a) => {
    args.push(a)
    const r = pending(a)
    return r ? { data: r, error: null } : { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.subscription_create_pending(p_billing, p_codes, …)' } }
  }
  d.rpcs._sub_event = () => ({ data: true, error: null })
  return { d, args }
}
const OK = { success: true, subscription_id: 's1', number: 'PP-1', plan_code: 'start', plan_name: 'START', price_period: 53880 }
const CODES = [{ kind: 'promo', code: 'SUBPCT10', type: 'percent', value: 10, amount: 5388 }]

Deno.test('koupě bez kódu: volání SQL i Stripe Checkout stejné jako dřív (žádný p_codes, žádný kupón)', async () => {
  net()
  try {
    const { d, args } = db(() => ({ ...OK, first_amount: 4490 }))
    const r = await buy(ctx(d, { plan: 'start', billing: 'monthly', pay_method: 'card' }))
    const j = await r.json()
    eq([r.status, j.success, j.first_amount, j.session_id, 'discount' in j], [200, true, 4490, 'cs_new', false])
    eq('p_codes' in args[0], false)
    eq(created('/v1/coupons').length, 0)
    const s = created('/v1/checkout/sessions')[0].body
    eq([s.get('line_items[0][price_data][unit_amount]'), s.get('discounts[0][coupon]'), s.get('subscription_data[trial_end]')], ['449000', null, null])
  } finally { restore() }
})

Deno.test('koupě s kódem, SQL slev ještě není: odmítnuto `discount_unsupported`, nic nevzniklo ve Stripe', async () => {
  net()
  try {
    const { d, args } = db((a) => ('p_codes' in a ? null : { ...OK, first_amount: 4490 }))
    const r = await buy(ctx(d, { plan: 'start', billing: 'monthly', pay_method: 'card', codes: ['SUBPCT10'] }))
    const j = await r.json()
    eq([r.status, j.success, j.error, j.codes], [409, false, 'discount_unsupported', ['SUBPCT10']])
    eq(args.length, 1); eq(args[0].p_codes, ['SUBPCT10'])
    eq(stripeReq.length, 0)
  } finally { restore() }
})

Deno.test('koupě s kódem kartou: Stripe nese běžnou cenu, první platbu sníží jednorázový kupón v Kč', async () => {
  net()
  try {
    const { d } = db(() => ({ ...OK, first_amount: 4041, list_first: 4490, discount: 5388, discount_codes: CODES, total: 48492, schedule: [] }))
    const r = await buy(ctx(d, { plan: 'start', billing: 'monthly', pay_method: 'card', promo_code: 'subpct10' }))
    const j = await r.json()
    eq([r.status, j.first_amount, j.discount, j.list_first, j.discount_codes[0].code], [200, 4041, 5388, 4490, 'SUBPCT10'])
    const c = created('/v1/coupons')[0].body
    eq([c.get('amount_off'), c.get('currency'), c.get('duration'), c.get('max_redemptions')], ['44900', 'czk', 'once', '1'])
    const s = created('/v1/checkout/sessions')[0].body
    eq([s.get('line_items[0][price_data][unit_amount]'), s.get('discounts[0][coupon]'), s.get('subscription_data[trial_end]')], ['449000', 'co_first', null])
  } finally { restore() }
})

Deno.test('koupě měsíčně, první splátky pokryl poukaz: bez kupónu, první stržení až po zlevněných splátkách', async () => {
  net()
  try {
    const schedule = Array.from({ length: 12 }, (_, i) => ({ seq: i + 1, list: 4490, amount: i < 2 ? 0 : i === 2 ? 3470 : 4490 }))
    const { d } = db(() => ({ ...OK, first_amount: 0, list_first: 4490, discount: 10000, discount_codes: [{ kind: 'voucher', code: 'DPSUB10000' }], schedule }))
    const r = await buy(ctx(d, { plan: 'start', billing: 'monthly', pay_method: 'card', codes: 'DPSUB10000' }))
    const j = await r.json()
    eq([r.status, j.first_amount, j.charge_now, j.free_installments], [200, 0, false, 2])
    eq(created('/v1/coupons').length, 0)
    const s = created('/v1/checkout/sessions')[0].body
    eq(s.get('line_items[0][price_data][unit_amount]'), '449000')
    const trial = Number(s.get('subscription_data[trial_end]'))
    if (!(trial > Date.now() / 1000 + 55 * 86400 && trial < Date.now() / 1000 + 63 * 86400)) throw new Error('trial_end má být za 2 měsíce: ' + trial)
    if (!s.get('custom_text[submit][message]')) throw new Error('chybí věta pod tlačítkem Checkout')
  } finally { restore() }
})

Deno.test('koupě ročně celá pokrytá slevou: aktivace bez platby, žádný Stripe ani objednávka; neplatný kód jde ke klientovi s důvodem', async () => {
  net()
  try {
    const a = db(() => ({ ...OK, first_amount: 0, list_first: 49570, discount: 49570, discount_codes: [{ kind: 'promo', code: 'SUBFREE' }], schedule: [] }))
    let free: Row | null = null
    a.d.rpcs.subscription_activate_free = (x) => { free = x; return { data: { success: true, status: 'active' }, error: null } }
    const r = await buy(ctx(a.d, { plan: 'start', billing: 'annual', pay_method: 'bank', codes: ['SUBFREE'] }))
    const j = await r.json()
    eq([r.status, j.success, j.free, j.activated, free!.p_id], [200, true, true, true, 's1'])
    eq(stripeReq.length, 0); eq(a.d.calls.some((c) => c.fn === 'subscription_create_order'), false)
    const b = db(() => ({ success: false, error: 'slevomat_not_allowed', bad_code: 'SUBSLEVO', invalid: [{ code: 'SUBSLEVO', error: 'slevomat_not_allowed' }] }))
    const r2 = await buy(ctx(b.d, { plan: 'start', billing: 'annual', pay_method: 'bank', codes: ['SUBSLEVO'] }))
    const j2 = await r2.json()
    eq([r2.status, j2.error, j2.bad_code, j2.invalid.length], [409, 'slevomat_not_allowed', 'SUBSLEVO', 1])
    const c = db(() => ({ success: false, error: 'min_order', bad_code: 'X', invalid: [], params: { min: 60000 } }))
    const j3 = await (await buy(ctx(c.d, { plan: 'start', billing: 'annual', pay_method: 'bank', codes: ['X'] }))).json()
    eq([j3.error, j3.min, j3.params.min], ['min_order', 60000, 60000])
  } finally { restore() }
})

// ---------- zrušení nezaplacené koupě ----------
function cancelDb(sql: ((a: Row) => Row) | null): { d: FakeDb; calls: Row[] } {
  const d = new FakeDb({ subscriptions: [{ id: 's1', number: 'PP-1', user_id: 'u1', status: 'pending', stripe_subscription_id: null }],
    subscription_events: [{ id: 1, subscription_id: 's1', type: 'checkout_created', data: { session_id: 'cs_old' } }],
    shop_orders: [{ id: 'o1', subscription_id: 's1', payment_status: 'pending', status: 'new', stripe_session_id: null }], debug_log: [] })
  const calls: Row[] = []
  if (sql) d.rpcs.subscription_cancel_pending = (a) => { calls.push(a); return { data: sql(a), error: null } }
  return { d, calls }
}

Deno.test('zrušení koupě: bez SQL → `cancel_unsupported` a Stripe beze změny', async () => {
  net()
  try {
    const { d } = cancelDb(null)
    const r = await cancelPending(ctx(d, {}))
    eq([r.status, (await r.json()).error], [409, 'cancel_unsupported'])
    eq(stripeReq.length, 0)
  } finally { restore() }
})

Deno.test('zrušení koupě: SQL zruší → úklid hned (Checkout session expire, objednávka zrušená)', async () => {
  net()
  try {
    const { d, calls } = cancelDb(() => ({ success: true, subscription_id: 's1', number: 'PP-1', cancelled_orders: 1 }))
    const r = await cancelPending(ctx(d, { subscription_id: '11111111-1111-1111-1111-111111111111' }))
    const j = await r.json()
    eq([r.status, j.success, j.cancelled, j.subscription_id], [200, true, true, 's1'])
    eq([calls[0].p_user_id, calls[0].p_subscription_id, calls[0].p_card_checked], ['u1', '11111111-1111-1111-1111-111111111111', false])
    eq(stripeReq.some((q) => q.path === '/v1/checkout/sessions/cs_old/expire'), true)
    eq(d.rows('shop_orders')[0].status, 'cancelled')
  } finally { restore() }
})

Deno.test('zrušení koupě: karta otevřená před chvílí → ověřit ve Stripe; otevřená se zruší a SQL dostane p_card_checked', async () => {
  net()
  try {
    sessions.cs_old = { id: 'cs_old', status: 'open', created: Math.floor(Date.now() / 1000) - 60 }
    const { d, calls } = cancelDb((a) => a.p_card_checked === true ? { success: true, subscription_id: 's1', number: 'PP-1' }
      : { success: false, error: 'payment_in_progress', subscription_id: 's1', params: { minutes: 10, channel: 'card' } })
    const r = await cancelPending(ctx(d, {}))
    eq([r.status, (await r.json()).success], [200, true])
    eq(calls.map((c) => c.p_card_checked), [false, true])
    eq(sessions.cs_old.status, 'expired')
  } finally { restore() }
})

Deno.test('zrušení koupě: platba kartou právě dokončená / krypto v síti → `payment_in_progress`, koupě zůstává', async () => {
  net()
  try {
    sessions.cs_old = { id: 'cs_old', status: 'complete', created: Math.floor(Date.now() / 1000) - 30 }
    const a = cancelDb(() => ({ success: false, error: 'payment_in_progress', subscription_id: 's1', params: { minutes: 10, channel: 'card' } }))
    const r = await cancelPending(ctx(a.d, {}))
    const j = await r.json()
    eq([r.status, j.error, j.minutes, a.calls.length], [409, 'payment_in_progress', 10, 1])
    eq(stripeReq.some((q) => q.path.endsWith('/expire')), false)
    const b = cancelDb(() => ({ success: false, error: 'payment_in_progress', subscription_id: 's1', params: { minutes: 10, channel: 'crypto' } }))
    const r2 = await cancelPending(ctx(b.d, {}))
    eq([r2.status, (await r2.json()).error, b.calls.length], [409, 'payment_in_progress', 1])       // krypto se ve Stripe neověřuje
    const c = cancelDb(() => ({ success: false, error: 'no_pending' }))
    eq((await (await cancelPending(ctx(c.d, {}))).json()).error, 'no_pending')
  } finally { restore() }
})

Deno.test('zrušení koupě: ověření karty — dokončená odmítne, otevřená se zruší, nedostupný Stripe = neověřeno', async () => {
  const now = 1_800_000_000_000
  const api = (map: Record<string, Row | null>, expireFails = false) => {
    const expired: string[] = []
    return { expired, checkout: { sessions: {
      retrieve: (id: string) => map[id] ? Promise.resolve(map[id]) : Promise.reject(new Error('stripe down')),
      expire: (id: string) => { if (expireFails) return Promise.reject(new Error('already complete')); expired.push(id); return Promise.resolve({ id }) } } } }
  }
  eq(await settleCardSessions(api({}), []), { refuse: false, checked: true, expired: 0 })
  eq(await settleCardSessions(null, ['cs_1']), { refuse: false, checked: false, expired: 0 })
  const open = api({ cs_1: { status: 'open', created: now / 1000 - 60 }, cs_2: { status: 'expired' } })
  eq(await settleCardSessions(open, ['cs_1', 'cs_2'], now), { refuse: false, checked: true, expired: 1 }); eq(open.expired, ['cs_1'])
  eq((await settleCardSessions(api({ cs_1: { status: 'complete', created: now / 1000 - 60 } }), ['cs_1'], now)).refuse, true)
  // dokončená před víc než hodinou a koupě pořád nezaplacená → neblokuje navždy
  eq(await settleCardSessions(api({ cs_1: { status: 'complete', created: now / 1000 - 7200 } }), ['cs_1'], now), { refuse: false, checked: true, expired: 0 })
  eq(await settleCardSessions(api({ cs_1: null }), ['cs_1'], now), { refuse: false, checked: false, expired: 0 })
  eq((await settleCardSessions(api({ cs_1: { status: 'open', created: now / 1000 - 60 } }, true), ['cs_1'], now)).checked, false)
})
