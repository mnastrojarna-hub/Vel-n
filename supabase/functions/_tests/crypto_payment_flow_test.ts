// ===== _tests/crypto_payment_flow_test.ts =====
// Krypto K-2: edge crypto-payment a crypto-sync celým handlerem nad in-memory DB.
//   bez SQL krypta  → nic nevznikne (crypto_unavailable / options prázdné / sync skipped), process-payment poukaz taky
//   přepínač vypnutý → zákazník crypto_not_allowed, server (Velín, tichý režim) projde
//   zapnuto          → požadavek + kanál rezervace + e-mail; opakování = reused bez e-mailu; cizí rezervace z appky = forbidden
//   vratka           → adresa dvakrát, kontrola sítě, uložení přes RPC
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/crypto_payment_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BankDb, BID, booking, eq, FN, loadHandler, MAPPED, net, ok, post, type Row, SVC, useDb } from './bank-helpers.ts'

const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const pay: any = MAPPED ? (await import(`${FN}crypto-payment/handler.ts`)).handle : null
const sync: any = MAPPED ? (await import(`${FN}crypto-sync/handler.ts`)).handle : null
const shop: any = MAPPED ? await import(`${FN}process-payment/crypto-shop.ts`) : null
const ANON = 'anon-bank-test'
const TOKEN = '66666666-2222-4333-8444-555555555555'
const ADDR = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'

function world(o: { sql?: boolean; flags?: boolean; bookings?: Row[] } = {}) {
  const sql = o.sql !== false
  const db = new BankDb({ bookings: (o.bookings ?? [booking({ pay_channel: null, payment_vs: null })]).map((b) => ({ ...b })),
    feature_flags: [{ key: 'crypto_payments_web', enabled: o.flags === true }, { key: 'crypto_payments_app', enabled: o.flags === true }],
    crypto_payment_requests: [], crypto_refunds: [{ id: 'f1', address_token: TOKEN, booking_id: BID, order_id: null, asset: 'btc', amount_czk: 1000,
      amount_crypto: 0.0005, status: 'awaiting_address', address: null, due_at: '2027-01-01T00:00:00Z' }],
    app_settings: [], admin_users: [], debug_log: [], admin_audit_log: [], shop_orders: [] })
  if (!sql) db.failSelect = (t) => (t.startsWith('crypto_') ? { code: '42P01', message: `relation "public.${t}" does not exist` } : null)
  if (sql) {
    db.rpcs.get_crypto_payment_options = () => ({ data: { enabled: o.flags === true, assets: o.flags ? [{ asset: 'btc', min_confirmations: 1 }] : [], min_czk: 50 }, error: null })
    db.rpcs.create_crypto_payment_request = (a: Row) => {
      const open = db.rows('crypto_payment_requests').find((r) => r.booking_id === a.p_booking_id && r.status === 'pending' && r.asset === a.p_asset)
      if (open) return { data: { ...open, success: true, reused: true }, error: null }
      const r = { id: 'r' + (db.rows('crypto_payment_requests').length + 1), kind: a.p_kind, booking_id: a.p_booking_id, order_id: a.p_order_id, asset: a.p_asset,
        address: ADDR, amount_czk: a.p_amount_czk, rate_czk: 2_000_000, amount_crypto: 0.0015, status: 'pending', min_confirmations: 1,
        expires_at: '2099-01-01T00:00:00Z', created_at: '2026-12-01T10:00:00Z' }
      db.rows('crypto_payment_requests').push(r)
      return { data: { ...r, success: true, reused: false }, error: null }
    }
    db.rpcs.get_crypto_payment_request = (a: Row) => {
      const r = db.rows('crypto_payment_requests').find((x) => x.id === a.p_request_id || (a.p_booking_id && x.booking_id === a.p_booking_id))
      return { data: r ? { request_id: r.id, ...r } : { status: 'none' }, error: null }
    }
    db.rpcs.set_booking_crypto_payment = (a: Row) => { Object.assign(db.rows('bookings')[0], { pay_channel: 'crypto' }); return { data: { success: true, booking_id: a.p_booking_id }, error: null } }
    db.rpcs.crypto_refund_set_address = (a: Row) => { Object.assign(db.rows('crypto_refunds')[0], { address: a.p_address, status: 'ready' }); return { data: { success: true }, error: null } }
  }
  useDb(db)
  const n = net()
  return { db, n }
}
const call = async (w: { n: any }, h: any, body: Row, token = ANON) => { try { return await post(h, body, token) } finally { w.n.restore() } }
const created = (db: BankDb) => db.callsOf('rpc', 'create_crypto_payment_request').length

T('bez SQL krypta: options prázdné, create / request / vratka crypto_unavailable, sync nic nedělá', async () => {
  let w = world({ sql: false })
  const o = await call(w, pay, { action: 'options', source: 'web' })
  eq([o.status, o.json.enabled, o.json.assets], [200, false, []])
  w = world({ sql: false })
  const c = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'web' })
  eq([c.status, c.json.error], [503, 'crypto_unavailable'])
  eq(w.db.calls.filter((x) => x.op === 'update' || x.op === 'insert').length, 0, 'žádný zápis')
  eq(w.n.calls.length, 0, 'žádný e-mail')
  w = world({ sql: false })
  eq((await call(w, pay, { action: 'request', request_id: TOKEN })).json.error, 'crypto_unavailable')
  w = world({ sql: false })
  eq((await call(w, pay, { action: 'refund_get', token: TOKEN })).status, 503)
  w = world({ sql: false })
  const s = await call(w, sync, { action: 'sync' }, SVC)
  eq([s.status, s.json.skipped], [200, 'sql_missing'])
})

T('bez SQL krypta: dárkový poukaz kryptem → 503 a objednávka NEVZNIKNE', async () => {
  const w = world({ sql: false })
  try {
    const r = await shop.cryptoVoucherCheckout(w.db, { orderId: TOKEN, origin: null, asset: 'btc', privileged: false, customerName: 'A', customerEmail: 'a@b.cz',
      customerPhone: '', shippingAddress: '', billingAddress: '', customerCompany: '', customerIco: '', customerDic: '', amountCzk: 1000, voucherAmount: 1000,
      isPrint: false, printFee: 0, discount: 0, quote: null, locale: 'cs' })
    eq([r.status, (await r.json()).code], [503, 'crypto_unavailable'])
    eq(w.db.rows('shop_orders').length, 0)
  } finally { w.n.restore() }
})

T('přepínač vypnutý: zákazník crypto_not_allowed, server (Velín / tichý režim) projde', async () => {
  let w = world({ flags: false })
  const c = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'web' })
  eq([c.status, c.json.error], [403, 'crypto_not_allowed'])
  eq(created(w.db), 0)
  w = world({ flags: false })
  const s = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'web' }, SVC)
  eq([s.status, s.json.success, s.json.status], [200, true, 'pending'])
})

T('zapnuto: požadavek, kanál rezervace, e-mail; opakování = reused bez e-mailu', async () => {
  let w = world({ flags: true })
  const c = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'app', locale: 'de' })
  eq(c.status, 200)
  eq([c.json.address, c.json.amount_crypto, c.json.reused, c.json.mailed, c.json.asset], [ADDR, '0.001500', false, true, 'btc'])
  ok(Array.isArray(c.json.qr) && c.json.pay_uri.startsWith('bitcoin:'), 'QR')
  const args = w.db.callsOf('rpc', 'create_crypto_payment_request')[0].data as Row
  eq([args.p_kind, args.p_amount_czk, args.p_hold_minutes, args.p_source, args.p_language], ['booking', 3000, 180, 'web', 'de'], 'anonym = vždy web')
  eq(w.db.rows('bookings')[0].pay_channel, 'crypto')
  const mail = w.n.mails.find((m: Row) => m.template_slug === 'crypto_payment') as Row
  eq([mail.to, mail.language, (mail.template_vars as Row).address], ['jan@example.com', 'de', ADDR])
  const db = w.db
  w = { db, n: net() } as any
  useDb(db)
  const again = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'web' })
  eq([again.json.reused, again.json.mailed], [true, false])
  const st = await call((w = { db, n: net() } as any), pay, { action: 'request', booking_id: BID })
  eq([st.status, st.json.status], [200, 'pending'])
})

T('appková rezervace bez přihlášení = forbidden; zaplacená = already_paid; doplatek bez nároku', async () => {
  let w = world({ flags: true, bookings: [booking({ booking_source: 'app' })] })
  eq((await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc' })).json.error, 'forbidden')
  w = world({ flags: true, bookings: [booking({ booking_source: 'app' })] })
  eq((await call(w, pay, { action: 'request', booking_id: BID })).json.error, 'login_required')
  w = world({ flags: true, bookings: [booking({ payment_status: 'paid' })] })
  eq((await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc' })).json.error, 'already_paid')
  w = world({ flags: true })
  eq((await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', mode: 'surcharge' })).json.error, 'no_surcharge_pending')
  w = world({ flags: true })
  eq((await call(w, pay, { action: 'create', booking_id: BID, asset: 'doge' })).json.error, 'asset_disabled')
})

T('vratka: údaje bez plné adresy, adresa dvakrát + kontrola sítě, uložení', async () => {
  let w = world()
  const g = await call(w, pay, { action: 'refund_get', token: TOKEN })
  eq([g.status, g.json.asset, g.json.amount_crypto, g.json.address_set, g.json.can_change], [200, 'btc', '0.000500', false, true])
  ok(!JSON.stringify(g.json).includes(BID), 'bez celého čísla rezervace')
  w = world()
  eq((await call(w, pay, { action: 'refund_set', token: TOKEN, address: ADDR, address2: ADDR + 'x' })).json.error, 'address_mismatch')
  w = world()
  const ltc = 'ltc1qcr8te4kr609gcawutmrza0j4xv80jy8z4nqduv'
  eq((await call(w, pay, { action: 'refund_set', token: TOKEN, address: ltc, address2: ltc })).json.error, 'wrong_network')
  eq(w.db.callsOf('rpc', 'crypto_refund_set_address').length, 0)
  w = world()
  const s = await call(w, pay, { action: 'refund_set', token: TOKEN, address: ADDR.toUpperCase(), address2: ADDR.toUpperCase() })
  eq([s.status, s.json.status, s.json.address_set], [200, 'ready', true])
  eq((w.db.callsOf('rpc', 'crypto_refund_set_address')[0].data as Row).p_address, ADDR, 'normalizovaná adresa')
})

T('crypto-sync: bez oprávnění forbidden; admin akce za server nejdou', async () => {
  let w = world()
  eq((await call(w, sync, { action: 'sync' }, ANON)).status, 403)
  w = world()
  eq((await call(w, sync, { action: 'pair', tx_id: 1, request_id: TOKEN }, SVC)).json.error, 'admin_only')
})
