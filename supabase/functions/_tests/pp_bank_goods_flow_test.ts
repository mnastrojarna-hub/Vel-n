// ===== _tests/pp_bank_goods_flow_test.ts =====
// ZBOŽÍ z košíku e-shopu QR kódem / převodem (process-payment handleWebShopCheckout, kind 'products',
// `pay_method:'bank'` → fio-sync), majitel 2026-12-03:
//  • objednávka už existuje (create_web_shop_order); vznikne jen požadavek na platbu + ZF + e-mail, bez Stripe,
//  • objednávka se označí payment_method 'bank_transfer'; platba s VS ji potvrdí stejnou rutinou jako kartu,
//  • karta po zvoleném převodu → čekající požadavek se zruší, vznikne běžná Checkout Session,
//  • SQL nenasazené / zaplacená / zrušená objednávka → odmítnuto, objednávka beze změny.
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/pp_bank_goods_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { edgeCalls, eq, fioTx, FN, now, type Row, SB, statement, SVC, tx } from './bank-helpers.ts'
import { world } from './bank-world.ts'
import { setWorld, World, world as stripeWorld } from './storno-fake-stripe.ts'

const STRIPE = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
const pf: any = STRIPE ? await import(`${FN}process-payment/payment-flows.ts`) : null
const run: any = STRIPE ? await import(`${FN}fio-sync/run.ts`) : null
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !STRIPE, sanitizeOps: false, sanitizeResources: false, fn })

const OID = '77777777-2222-4333-8444-555555555555'
const body = (extra: Row = {}) => ({ type: 'shop', kind: 'products', source: 'web', order_id: OID, amount: 1389, currency: 'czk', customer_email: 'kupujici@example.com',
  customer_name: 'Kup Ující', shipping_method: 'post', origin: 'https://www.motogo24.cz', locale: 'cs', pay_method: 'bank', ...extra })

function setup(sql = true, order: Row = {}) {
  const w = world({
    shop_orders: [{ id: OID, order_number: 'MG-2026-0077', status: 'new', payment_status: 'pending', payment_method: 'card', total: 1389, card_rounding: 0,
      customer_name: 'Kup Ující', customer_email: 'kupujici@example.com', stripe_session_id: null, ...order }],
    shop_order_items: [{ order_id: OID, product_name: 'Tričko MotoGo24', product_sku: 'zbozi-tricko-logo', size: 'L', quantity: 1, unit_price: 1290, total_price: 1290 }],
    gear_rentals: [],
  })
  setWorld(new World())
  let seq = 10000950
  if (sql) {
    w.db.rpcs.create_bank_payment_request = (a: Row) => {
      const old = w.db.rows('bank_payment_requests').find((x: Row) => x.order_id === a.p_order_id && x.status === 'pending')
      if (old) return { data: { success: true, reused: true, request_id: old.id, vs: old.vs, amount: old.amount, expires_at: old.expires_at }, error: null }
      const r = { id: 'rq' + seq, kind: a.p_kind, vs: String(seq++), amount: a.p_amount, booking_id: null, order_id: a.p_order_id, status: 'pending', chg: null,
        expires_at: new Date(now() + a.p_hold_minutes * 60000).toISOString(), created_at: new Date(now()).toISOString() }
      w.db.rows('bank_payment_requests').push(r)
      return { data: { success: true, reused: false, request_id: r.id, vs: r.vs, amount: r.amount, expires_at: r.expires_at }, error: null }
    }
    w.db.rpcs.cancel_bank_payment_request = (a: Row) => {
      const r = w.db.rows('bank_payment_requests').find((x: Row) => x.id === a.p_request_id)
      if (r) r.status = 'cancelled'
      return { data: { success: !!r }, error: null }
    }
  } else w.db.failSelect = (t: string) => (t === 'bank_payment_requests' ? { code: '42P01', message: 'relation "public.bank_payment_requests" does not exist' } : null)
  w.n.edge['generate-invoice'] = (b) => (b?.type === 'shop_proforma' ? { success: true, number: 'ZF-2026-0099', pdf_path: 'invoices/zf99.pdf' } : { success: true })
  return w
}

T('zboží převodem: požadavek + QR bez Stripe, objednávka bank_transfer; platba s VS ji potvrdí', async () => {
  const w = setup()
  try {
    const res: Response = await pf.handleWebShopCheckout(body())
    const j = await res.json()
    const so = w.db.rows('shop_orders')[0]
    eq([res.status, j.success, j.pay_method, j.amount, j.vs, j.order_id, j.order_number, j.hold_days, j.invoice_number, 'checkout_url' in j],
      [200, true, 'bank', 1389, '10000950', OID, 'MG-2026-0077', 7, 'ZF-2026-0099', false])
    eq([j.confirm_url, so.payment_method, so.payment_status, so.status], ['https://www.motogo24.cz/potvrzeni?order_id=' + OID + '&flow=qr', 'bank_transfer', 'pending', 'new'])
    eq([stripeWorld().sessions.length, w.db.callsOf('rpc', 'confirm_shop_payment').length], [0, 0])
    eq(edgeCalls(w.n, 'send-email').map((c) => [c.body?.template_slug, c.body?.to, c.body?.template_vars?.vs, c.body?.template_vars?.order_number]),
      [['shop_qr_payment', 'kupujici@example.com', '10000950', 'MG-2026-0077']])
    eq(edgeCalls(w.n, 'generate-invoice').map((c) => [c.body?.type, c.body?.variable_symbol, c.body?.send_email]), [['shop_proforma', '10000950', false]])
    // opakované klepnutí: stejný VS, žádný druhý e-mail
    const again = await (await pf.handleWebShopCheckout(body())).json()
    eq([again.vs, again.reused, edgeCalls(w.n, 'send-email').length, w.db.rows('bank_payment_requests').length], ['10000950', true, 1, 1])
    w.n.fio.push(() => new Response(statement([fioTx(991, 1389, { vs: '10000950', name: 'UJICI KUP' })]), { status: 200 }))
    const r = await run.runSync(w.db, { token: 'tok', env: { url: SB, key: SVC, now } })
    eq([r.body.orders, tx(w.db, 991).status, tx(w.db, 991).order_id], [1, 'confirmed_order', OID])
    eq(w.db.callsOf('rpc', 'confirm_shop_payment').map((c: any) => c.data), [{ p_order_id: OID, p_method: 'bank_transfer' }])
    eq([so.payment_status, w.db.rows('bank_payment_requests')[0].status], ['paid', 'paid'])
  } finally { w.n.restore() }
})

T('zboží: karta po zvoleném převodu → požadavek zrušen, běžná Checkout Session', async () => {
  const w = setup()
  try {
    await pf.handleWebShopCheckout(body())
    const res: Response = await pf.handleWebShopCheckout(body({ pay_method: undefined }))
    const j = await res.json()
    eq([res.status, typeof j.checkout_url, stripeWorld().sessions.length, w.db.rows('bank_payment_requests')[0].status], [200, 'string', 1, 'cancelled'])
  } finally { w.n.restore() }
})

T('zboží převodem: SQL nenasazené / zaplacená / zrušená objednávka → odmítnuto, objednávka beze změny', async () => {
  const n = setup(false)
  try {
    const res: Response = await pf.handleWebShopCheckout(body())
    const so = n.db.rows('shop_orders')[0]
    eq([res.status, (await res.json()).code, so.payment_method, so.status, edgeCalls(n.n, 'send-email').length], [503, 'bank_unavailable', 'card', 'new', 0])
    // karta bez SQL funguje dál jako dosud
    const card: Response = await pf.handleWebShopCheckout(body({ pay_method: undefined }))
    eq([card.status, stripeWorld().sessions.length], [200, 1])
  } finally { n.n.restore() }
  const p = setup(true, { payment_status: 'paid', status: 'paid' })
  try {
    const res: Response = await pf.handleWebShopCheckout(body())
    eq([res.status, p.db.rows('bank_payment_requests').length], [409, 0])
  } finally { p.n.restore() }
  const c = setup(true, { status: 'cancelled' })
  try {
    const res: Response = await pf.handleWebShopCheckout(body())
    eq([res.status, (await res.json()).code, c.db.rows('bank_payment_requests').length], [409, 'wrong_status', 0])
  } finally { c.n.restore() }
})
