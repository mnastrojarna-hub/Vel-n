// ===== _tests/pp_bank_voucher_flow_test.ts =====
// DÁRKOVÝ POUKAZ QR kódem / převodem od objednávky po vystavení poukazu (process-payment
// handleWebShopCheckout s `pay_method:'bank'` → fio-sync):
//  • objednávka se založí jako u karty (cena a sleva ze serveru — RPC quote_web_voucher_order), bez Stripe,
//  • zákazník dostane QR + VS; poukaz NEEXISTUJE, dokud peníze nedorazí,
//  • příchozí platba s VS → stejná potvrzovací rutina jako po kartě (confirm_shop_payment 'bank_transfer')
//    → poukaz e-mailem; slevový kód platí tak, jak byl naceněn při objednávce,
//  • neplatný kód / částka pod minimem / zboží e-shopu / SQL nenasazené → odmítnuto, nic nevznikne.
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/pp_bank_voucher_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { clock, edgeCalls, eq, fioTx, FN, now, ok, type Row, SB, statement, SVC, tx } from './bank-helpers.ts'
import { world } from './bank-world.ts'
import { setWorld, World, world as stripeWorld } from './storno-fake-stripe.ts'

const STRIPE = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
const pf: any = STRIPE ? await import(`${FN}process-payment/payment-flows.ts`) : null
const run: any = STRIPE ? await import(`${FN}fio-sync/run.ts`) : null
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !STRIPE, sanitizeOps: false, sanitizeResources: false, fn })

const PROMO = '3a7ebbf2-c547-403d-8a8a-431ebcc2cabf'
const body = (extra: Row = {}) => ({ amount: 1062, voucher_amount: 1000, is_print: true, customer_email: 'kupujici@example.com', customer_name: 'Kup Ující',
  billing_address: 'Dlouhá 1, Brno', type: 'shop', source: 'web', mode: 'checkout', origin: 'https://www.motogo24.cz', locale: 'cs', pay_method: 'bank', ...extra })

function setup(sql = true) {
  const w = world({ shop_order_items: [] })
  setWorld(new World())
  let seq = 10000900
  w.db.rpcs.quote_web_voucher_order = (a: Row) => {
    if ((a.p_codes || []).includes('NOPE')) return { data: { success: false, error: 'bad_code', code: 'NOPE', message: 'Kód neexistuje nebo už neplatí.' }, error: null }
    return { data: { success: true, amount: 1000, print_fee: 180, subtotal: 1180, discount: 118, total: 1062, promo_code_id: PROMO,
      discount_codes: [{ kind: 'promo_code', code: 'PCT10', promo_code_id: PROMO, discount_type: 'percent', value: 10, amount: 118 }] }, error: null }
  }
  if (sql) {
    w.db.rpcs.create_bank_payment_request = (a: Row) => {
      const r = { id: 'rq' + seq, kind: a.p_kind, vs: String(seq++), amount: a.p_amount, booking_id: null, order_id: a.p_order_id, status: 'pending', chg: null,
        expires_at: new Date(now() + a.p_hold_minutes * 60000).toISOString(), created_at: new Date(now()).toISOString() }
      w.db.rows('bank_payment_requests').push(r)
      return { data: { success: true, reused: false, request_id: r.id, vs: r.vs, amount: r.amount, expires_at: r.expires_at }, error: null }
    }
  } else w.db.failSelect = (t: string) => (t === 'bank_payment_requests' ? { code: '42P01', message: 'relation "public.bank_payment_requests" does not exist' } : null)
  w.n.edge['generate-invoice'] = (b) => (b?.type === 'shop_proforma' ? { success: true, number: 'ZF-2026-0088', pdf_path: 'invoices/zf88.pdf' } : { success: true })
  return w
}

T('poukaz převodem se slevovým kódem: objednávka + QR bez Stripe; poukaz až po připsání platby; kód platí, jak byl naceněn', async () => {
  const w = setup()
  try {
    const res: Response = await pf.handleWebShopCheckout(body({ codes: [' pct10 '] }))
    const j = await res.json()
    const so = w.db.rows('shop_orders')[0]
    eq([res.status, j.success, j.pay_method, j.amount, j.vs, j.order_id, j.hold_days, j.invoice_number, 'checkout_url' in j], [200, true, 'bank', 1062, '10000900', so.id, 7, 'ZF-2026-0088', false])
    eq([so.payment_method, so.payment_status, so.status, Number(so.total), Number(so.discount), so.promo_code_id, so.discount_codes[0].code], ['bank_transfer', 'pending', 'new', 1062, 118, PROMO, 'PCT10'])
    eq(w.db.rows('shop_order_items').map((x: Row) => [x.product_name, Number(x.total_price)]), [['Dárkový poukaz', 1000], ['Tisk a poštovné', 180]])
    eq([stripeWorld().sessions.length, w.db.rows('vouchers').length, w.db.callsOf('rpc', 'confirm_shop_payment').length], [0, 0, 0], 'žádná Checkout Session, žádný poukaz před platbou')
    eq(edgeCalls(w.n, 'send-email').map((c) => [c.body?.template_slug, c.body?.to, c.body?.template_vars?.vs]), [['shop_qr_payment', 'kupujici@example.com', '10000900']])
    // kód mezitím přestal platit — na ceně objednávky se nic nemění; platba dorazí za 3 dny
    w.db.rpcs.quote_web_voucher_order = () => ({ data: { success: false, error: 'expired' }, error: null })
    clock.t += 3 * 86400_000
    w.n.fio.push(() => new Response(statement([fioTx(990, 1062, { vs: '10000900', name: 'UJICI KUP' })]), { status: 200 }))
    const r = await run.runSync(w.db, { token: 'tok', env: { url: SB, key: SVC, now } })
    eq([r.body.orders, tx(w.db, 990).status, tx(w.db, 990).order_id, tx(w.db, 990).expected_amount], [1, 'confirmed_order', so.id, 1062])
    eq(w.db.callsOf('rpc', 'confirm_shop_payment').map((c: any) => c.data), [{ p_order_id: so.id, p_method: 'bank_transfer' }])
    eq([so.payment_status, w.db.rows('vouchers').length, w.db.rows('bank_payment_requests')[0].status], ['paid', 1, 'paid'])
    ok(edgeCalls(w.n, 'send-booking-email').some((c) => c.body?.type === 'voucher_purchased' && c.body?.order_id === so.id), 'e-mail s poukazem po platbě')
  } finally { w.n.restore() }
})

T('poukaz převodem: neplatný kód, částka pod minimem, zboží e-shopu, SQL nenasazené → odmítnuto a nic nevznikne', async () => {
  const w = setup()
  try {
    const bad: Response = await pf.handleWebShopCheckout(body({ codes: ['NOPE'] }))
    eq([bad.status, (await bad.json()).discount_code], [409, 'NOPE'])
    const low: Response = await pf.handleWebShopCheckout(body({ voucher_amount: 10, is_print: false, amount: 10 }))
    eq([low.status, (await low.json()).code], [400, 'below_minimum'])
    // zboží e-shopu má vlastní větev (pp_bank_goods_flow_test.ts); neexistující objednávka → 404, nic nevznikne
    const goods: Response = await pf.handleWebShopCheckout(body({ order_id: '99999999-2222-4333-8444-555555555555', kind: 'products' }))
    eq(goods.status, 404)
    eq([w.db.rows('shop_orders').length, w.db.rows('bank_payment_requests').length, w.n.calls.length, stripeWorld().sessions.length], [0, 0, 0, 0])
  } finally { w.n.restore() }
  const n = setup(false)
  try {
    const res: Response = await pf.handleWebShopCheckout(body())
    eq([res.status, (await res.json()).code, n.db.rows('shop_orders').length, n.n.calls.length], [503, 'bank_unavailable', 0, 0])
  } finally { n.n.restore() }
})

T('poukaz kartou (bez pay_method) beze změny: objednávka stripe + Checkout Session, žádný požadavek na převod', async () => {
  const w = setup()
  try {
    const res: Response = await pf.handleWebShopCheckout(body({ pay_method: undefined, codes: ['PCT10'] }))
    const j = await res.json()
    const so = w.db.rows('shop_orders')[0]
    eq([res.status, typeof j.checkout_url, so.payment_method, Number(so.total), Number(so.discount), stripeWorld().sessions.length, w.db.rows('bank_payment_requests').length],
      [200, 'string', 'stripe', 1062, 118, 1, 0])
    eq(w.db.rows('shop_order_items').map((x: Row) => x.product_name), ['Dárkový poukaz', 'Tisk a poštovné'])
  } finally { w.n.restore() }
})
