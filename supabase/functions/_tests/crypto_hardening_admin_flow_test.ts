// ===== _tests/crypto_hardening_admin_flow_test.ts =====
// Krypto zpevnění 2026-12-14 (SQL 20261214d*): akce Velínu (crypto-sync) a zakládání plateb (crypto-payment) celým handlerem.
//   M10 resolve retry / accept → RPC pod JWT obsluhy + dokončení stejnou rutinou; chybové kódy projdou beze změny;
//       převod v jiné minci → asset_mismatch, s potvrzením pair_cross
//   M14 / M15 vratka: „odesláno“ nese adresu (address_changed projde), e-mail jen jednou, zrušení, varování bez kontr. součtu,
//       e-mail zákazníkovi o nastavení / změně adresy (jen server)
//   L19 derive_preview / wallet_save jen superadmin; wallet_save kontroluje adresu (EIP-55) před uložením
//   H2  strop zakládání (crypto_request_guard / SQL) → 429 too_many_requests, nic nevznikne
//   L22 kanál se bere z rezervace (tělo ho nepřebije);  fetch_tx dohledá převod podle ID
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/crypto_hardening_admin_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BankDb, BID, booking, eq, FN, MAPPED, net, ok, post, type Row, SVC, UID, useDb } from './bank-helpers.ts'

const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const sync: any = MAPPED ? (await import(`${FN}crypto-sync/handler.ts`)).handle : null
const pay: any = MAPPED ? (await import(`${FN}crypto-payment/handler.ts`)).handle : null
const ADMIN = 'admin-jwt-test'
const USER = 'aaa.bbb.ccc'
const RQ = '55555555-2222-4333-8444-555555555555'
const RF = '66666666-2222-4333-8444-555555555555'
const ADDR = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const ADDR2 = 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g'
const TXID = 'ab'.repeat(32)

function world(o: { superadmin?: boolean; bookings?: Row[]; flags?: Row[] } = {}) {
  const db = new BankDb({ bookings: o.bookings ?? [booking({ pay_channel: 'crypto', payment_vs: null })],
    crypto_payment_requests: [{ id: RQ, kind: 'booking', booking_id: BID, order_id: null, asset: 'btc', match_mode: 'address', address: ADDR, amount_czk: 3000,
      rate_czk: 2_000_000, amount_crypto: 0.0015, received_crypto: 0.0015, status: 'review', reason: 'confirm_failed', min_confirmations: 1, txids: [TXID],
      result: null, created_at: '2026-12-01T09:00:00Z', detected_at: '2026-12-01T09:50:00Z' }],
    crypto_refunds: [{ id: RF, booking_id: BID, order_id: null, asset: 'btc', amount_czk: 1000, amount_crypto: 0.0005, status: 'ready', address: ADDR,
      address_token: '77777777-2222-4333-8444-555555555555', sent_txid: null, due_at: '2027-01-01T00:00:00Z' }],
    crypto_wallets: [{ asset: 'btc', enabled: true, mode: 'static', address: ADDR, min_confirmations: 1 },
      { asset: 'usdt_erc20', enabled: true, mode: 'static', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', min_confirmations: 12 }],
    crypto_rates: [{ asset: 'btc', czk: 2_000_000, fetched_at: new Date().toISOString() }], crypto_transactions: [], crypto_addresses: [],
    feature_flags: o.flags ?? [{ key: 'crypto_payments_web', enabled: true }, { key: 'crypto_payments_app', enabled: true }],
    app_settings: [{ key: 'company_info', value: { name: 'MotoGo24 s.r.o.', email: 'info@motogo24.cz', phone: '+420 774 256 271' } }],
    invoices: [], admin_audit_log: [], debug_log: [], admin_users: [], shop_orders: [] })
  db.rpcs.is_admin = () => ({ data: true, error: null })
  db.rpcs.is_superadmin = () => ({ data: o.superadmin === true, error: null })
  db.rpcs.crypto_finish_request = (a: Row) => { Object.assign(db.rows('crypto_payment_requests')[0], { status: a.p_status }); return { data: { success: true }, error: null } }
  db.rpcs.confirm_payment = (a: Row) => { Object.assign(db.rows('bookings')[0], { payment_status: 'paid', payment_method: a.p_method }); return { data: { success: true }, error: null } }
  db.rpcs._crypto_recalc_request = () => ({ data: { request_id: RQ, status: 'detected', ready: true }, error: null })
  useDb(db)
  const n = net()
  n.edge['generate-invoice'] = () => ({ success: true, number: 'DP-1', pdf_path: 'x.pdf' })
  return { db, n }
}
const call = async (w: { n: any }, h: any, body: Row, token = ADMIN) => { try { return await post(h, body, token) } finally { w.n.restore() } }
const rpcArgs = (w: { db: BankDb }, fn: string) => w.db.callsOf('rpc', fn).map((c) => c.data as Row)

T('M10: resolve retry → RPC pod JWT obsluhy a dokončení stejnou rutinou; chybové kódy projdou; jiná mince → pair_cross', async () => {
  let w = world()
  eq((await call(w, sync, { action: 'resolve', request_id: RQ })).json.error, 'bad_input', 'chybí decision')
  w = world()
  w.db.rpcs.admin_crypto_resolve_request = (a: Row) => {
    Object.assign(w.db.rows('crypto_payment_requests')[0], { status: 'detected', reason: null })
    return { data: { success: true, request_id: a.p_request_id, status: 'detected', ready: true }, error: null }
  }
  const out = await call(w, sync, { action: 'resolve', request_id: RQ, decision: 'retry', note: 'znovu' })
  eq(rpcArgs(w, 'admin_crypto_resolve_request')[0], { p_request_id: RQ, p_action: 'retry', p_note: 'znovu' })
  eq([out.status, out.json.processed.status, w.db.rows('bookings')[0].payment_status], [200, 'paid', 'paid'])

  w = world()
  w.db.rpcs.admin_crypto_resolve_request = () => ({ data: { success: false, error: 'other_request_has_money', other_request_id: 'x1' }, error: null })
  const bad = await call(w, sync, { action: 'resolve', request_id: RQ, decision: 'accept' })
  eq([bad.status, bad.json.error, bad.json.other_request_id], [400, 'other_request_has_money', 'x1'])
  eq(w.db.callsOf('rpc', 'confirm_payment').length, 0)

  w = world()
  w.db.rpcs.admin_crypto_pair_transaction = () => ({ data: { success: false, error: 'asset_mismatch', tx_asset: 'ltc', request_asset: 'btc', credit_amount: 0.0015,
    value_czk: 3000, confirm_with: 'admin_crypto_pair_cross' }, error: null })
  const p1 = await call(w, sync, { action: 'pair', tx_id: 5, request_id: RQ })
  eq([p1.status, p1.json.error, p1.json.confirm_with, p1.json.credit_amount], [400, 'asset_mismatch', 'admin_crypto_pair_cross', 0.0015])
  w = world()
  w.db.rpcs.admin_crypto_pair_cross = () => {
    Object.assign(w.db.rows('crypto_payment_requests')[0], { status: 'detected', reason: null })
    return { data: { success: true, credit_amount: 0.0015, request_id: RQ, status: 'detected', ready: true }, error: null }
  }
  const p2 = await call(w, sync, { action: 'pair_cross', tx_id: 5, request_id: RQ, confirm: true, note: 'LTC místo BTC' })
  eq(rpcArgs(w, 'admin_crypto_pair_cross')[0], { p_tx_id: 5, p_request_id: RQ, p_confirm: true, p_accept: false, p_note: 'LTC místo BTC' })
  eq([p2.status, p2.json.processed.status], [200, 'paid'])
  w = world()
  eq((await call(w, sync, { action: 'pair_cross', tx_id: 5, request_id: RQ, confirm: true }, SVC)).json.error, 'admin_only', 'server za obsluhu nerozhoduje')
})

T('M14 / M15: vratka — „odesláno“ nese adresu, změněná adresa se vrátí k potvrzení, e-mail jen jednou, zrušení, obnovení odkazu', async () => {
  let w = world()
  w.db.rpcs.admin_crypto_refund_sent = (a: Row) => a.p_address === ADDR
    ? { data: { success: true, payment_status: 'refunded', remainder_open: false, txid: a.p_txid, mail_queued: true }, error: null }
    : { data: { success: false, error: 'address_changed', address: ADDR, address_set_at: '2026-12-10T10:00:00Z' }, error: null }
  const changed = await call(w, sync, { action: 'refund_sent', refund_id: RF, txid: TXID, address: ADDR2 })
  eq([changed.status, changed.json.error, changed.json.address], [400, 'address_changed', ADDR])
  w = world()
  w.db.rpcs.admin_crypto_refund_sent = (a: Row) => ({ data: { success: true, payment_status: 'refunded', remainder_open: false, txid: a.p_txid, mail_queued: true }, error: null })
  const sent = await call(w, sync, { action: 'refund_sent', refund_id: RF, txid: ` ${TXID} `, address: ADDR, note: 'ok' })
  eq(rpcArgs(w, 'admin_crypto_refund_sent')[0], { p_refund_id: RF, p_txid: TXID, p_note: 'ok', p_address: ADDR })
  eq([sent.status, sent.json.mailed, w.n.mails.length], [200, true, 0], 'e-mail zařadilo SQL — edge ho neposílá podruhé')
  // SQL e-mail nezařadilo (pg_net / klíč chybí) → pošle ho akce sama
  w = world()
  w.db.rpcs.admin_crypto_refund_sent = (a: Row) => {
    Object.assign(w.db.rows('crypto_refunds')[0], { status: 'sent', sent_txid: a.p_txid })
    return { data: { success: true, payment_status: 'refunded', txid: a.p_txid, mail_queued: false }, error: null }
  }
  const sent2 = await call(w, sync, { action: 'refund_sent', refund_id: RF, txid: TXID, address: ADDR })
  eq([sent2.json.mailed, w.n.mails.length], [true, 1])

  w = world()
  w.db.rpcs.admin_crypto_refund_cancel = () => ({ data: { success: true, credit_note_id: null, request_id: RQ }, error: null })
  const c = await call(w, sync, { action: 'refund_cancel', refund_id: RF, note: 'omyl' })
  eq([c.status, rpcArgs(w, 'admin_crypto_refund_cancel')[0]], [200, { p_refund_id: RF, p_note: 'omyl' }])
  w = world()
  w.db.rpcs.admin_crypto_refund_renew_token = () => ({ data: { success: true, token_expires_at: '2027-02-12T00:00:00Z', mail_queued: true }, error: null })
  const rn = await call(w, sync, { action: 'refund_renew', refund_id: RF })
  eq([rn.status, rn.json.mailed, w.n.mails.length], [200, true, 0])
  // adresa od obsluhy: špatná síť se odmítne bez RPC; 0x… malými písmeny projde s varováním
  w = world()
  w.db.rows('crypto_refunds')[0].asset = 'usdt_erc20'
  w.db.rpcs.admin_crypto_refund_set_address = (a: Row) => ({ data: { success: true, refund_id: a.p_refund_id, changed: true, mail_queued: true }, error: null })
  const bad = await call(w, sync, { action: 'refund_address', refund_id: RF, address: ADDR })
  eq([bad.json.error, w.db.callsOf('rpc', 'admin_crypto_refund_set_address').length], ['wrong_network', 0])
  w = world()
  w.db.rows('crypto_refunds')[0].asset = 'usdt_erc20'
  w.db.rpcs.admin_crypto_refund_set_address = (a: Row) => ({ data: { success: true, refund_id: a.p_refund_id, changed: true, mail_queued: true }, error: null })
  const low = await call(w, sync, { action: 'refund_address', refund_id: RF, address: '0xdac17f958d2ee523a2206206994597c13d831ec7' })
  eq([low.status, low.json.warning, rpcArgs(w, 'admin_crypto_refund_set_address')[0].p_address], [200, 'no_checksum', '0xdAC17F958D2ee523a2206206994597C13D831ec7'])
})

T('M15: e-mail zákazníkovi o nastavení / změně adresy pro vrácení posílá jen server (SQL → refund_addr_notice)', async () => {
  let w = world()
  eq((await call(w, sync, { action: 'refund_addr_notice', refund_id: RF, first: false, by: 'staff' }, ADMIN)).status, 403)
  w = world()
  const r = await call(w, sync, { action: 'refund_addr_notice', refund_id: RF, first: false, by: 'staff' }, SVC)
  eq([r.status, r.json.mailed, w.n.mails.length], [200, true, 1])
  const m = w.n.mails[0]
  eq(m.to, 'jan@example.com')
  ok(!String(m.raw_html).includes(ADDR), 'plná adresa v e-mailu není (jen zkrácená)')
  ok(String(m.raw_html).includes('info@motogo24.cz'), 'kontakt z company_info')
})

T('L19: klíč peněženky jen superadmin — derive_preview / wallet_fill / wallet_save; wallet_save kontroluje adresu před uložením', async () => {
  let w = world({ superadmin: false })
  for (const action of ['derive_preview', 'wallet_fill', 'wallet_save']) {
    w = world({ superadmin: false })
    const r = await call(w, sync, { action, asset: 'btc', mode: 'static', address: ADDR })
    eq([action, r.status, r.json.error], [action, 403, 'forbidden'])
  }
  w = world({ superadmin: true })
  w.db.rpcs.admin_crypto_wallet_save = () => ({ data: { success: true, key_changed: true, enable_after: null }, error: null })
  const badSum = await call(w, sync, { action: 'wallet_save', asset: 'usdt_erc20', mode: 'static', address: '0xdAC17F958D2ee523a2206206994597C13D831Ec7' })
  eq([badSum.json.error, w.db.callsOf('rpc', 'admin_crypto_wallet_save').length], ['bad_checksum', 0])
  w = world({ superadmin: true })
  w.db.rpcs.admin_crypto_wallet_save = () => ({ data: { success: true, key_changed: true, enable_after: '2026-12-15T10:00:00Z' }, error: null })
  const okSave = await call(w, sync, { action: 'wallet_save', asset: 'usdt_erc20', mode: 'static', address: '0xdac17f958d2ee523a2206206994597c13d831ec7', min_confirmations: 12 })
  eq([okSave.status, okSave.json.warning, okSave.json.enable_after], [200, 'no_checksum', '2026-12-15T10:00:00Z'])
  eq(rpcArgs(w, 'admin_crypto_wallet_save')[0], { p_asset: 'usdt_erc20', p_mode: 'static', p_xpub: null, p_address: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    p_addr_type: 'p2wpkh', p_min_conf: 12 })
  w = world({ superadmin: true })
  eq((await call(w, sync, { action: 'wallet_save', asset: 'ltc', mode: 'static', address: '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy' })).json.error, 'wrong_network')
})

T('fetch_tx: převod, který synchronizace minula, se dohledá podle ID transakce a zapíše stejným SQL', async () => {
  const w = world()
  w.db.rpcs.crypto_record_transfer = () => {
    Object.assign(w.db.rows('crypto_payment_requests')[0], { status: 'detected', reason: null })
    return { data: { tx_id: 9, request_id: RQ, status: 'detected', ready: true }, error: null }
  }
  const inner = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith('https://mempool.space/')) {
      if (url.endsWith('/blocks/tip/height')) return new Response('800002')
      if (url.endsWith('/tx/' + TXID)) return new Response(JSON.stringify({ txid: TXID, vin: [{ prevout: { scriptpubkey_address: 'bc1qpayer' } }],
        vout: [{ scriptpubkey_address: 'bc1qother', value: 1 }, { scriptpubkey_address: ADDR, value: 150000 }], status: { confirmed: true, block_height: 800001, block_time: 1764583200 } }))
      return new Response('not found', { status: 404 })
    }
    return await inner(input, init)
  }) as typeof fetch
  const r = await call(w, sync, { action: 'fetch_tx', asset: 'btc', txid: TXID })
  eq([r.status, r.json.found, r.json.transfers[0].amount, r.json.transfers[0].idx, r.json.transfers[0].matched], [200, 1, '0.0015', 1, true])
  eq(rpcArgs(w, 'crypto_record_transfer')[0].p_address, ADDR)
  eq(r.json.processed[0].status, 'paid')
  const w2 = world()
  eq((await call(w2, sync, { action: 'fetch_tx', asset: 'btc', txid: 'xyz' })).json.error, 'bad_input')
})

function payWorld(o: { bookings?: Row[]; flags?: Row[]; guard?: Row | null; created?: Row } = {}) {
  const w = world({ bookings: o.bookings ?? [booking({ pay_channel: null, payment_vs: null })], flags: o.flags })
  w.db.tables.crypto_payment_requests = []
  w.db.rpcs.is_admin = () => ({ data: false, error: null })
  if (o.guard !== null) w.db.rpcs.crypto_request_guard = () => ({ data: o.guard ?? { allowed: true }, error: null })
  w.db.rpcs.create_crypto_payment_request = (a: Row) => ({ data: o.created ?? { success: true, reused: false, id: 'r1', kind: a.p_kind, booking_id: a.p_booking_id, asset: a.p_asset,
    address: ADDR, amount_czk: a.p_amount_czk, rate_czk: 2_000_000, amount_crypto: 0.0015, status: 'pending', min_confirmations: 1, expires_at: '2099-01-01T00:00:00Z' }, error: null })
  w.db.rpcs.set_booking_crypto_payment = () => ({ data: { success: true }, error: null })
  return w
}

T('H2: strop zakládání — guard (IP / e-mail) i SQL (mince / cíl) → 429 too_many_requests, nic nevznikne; bez RPC guardu jako dřív', async () => {
  let w = payWorld({ guard: { allowed: false, error: 'too_many_requests', scope: 'email' } })
  const r = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'web' }, 'anon')
  eq([r.status, r.json.error, w.db.callsOf('rpc', 'create_crypto_payment_request').length, w.n.mails.length], [429, 'too_many_requests', 0, 0])
  const g = rpcArgs(w, 'crypto_request_guard')[0]
  eq([g.p_asset, g.p_email, g.p_target], ['btc', 'jan@example.com', 'b:' + BID])
  w = payWorld({ created: { success: false, error: 'too_many_requests', scope: 'asset' } })
  eq((await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc' }, 'anon')).status, 429)
  w = payWorld({ created: { success: false, error: 'request_conflict' } })
  eq((await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc' }, 'anon')).status, 409)
  w = payWorld({ guard: null })   // SQL d3 ještě není → RPC chybí → jako dřív
  const o = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc' }, 'anon')
  eq([o.status, o.json.success], [200, true])
  w = payWorld({ guard: { allowed: false, error: 'too_many_requests', scope: 'ip' } })   // server (Velín) strop nemá
  const s = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'velin' }, SVC)
  eq([s.status, w.db.callsOf('rpc', 'crypto_request_guard').length], [200, 0])
})

T('L22: kanál určuje rezervace — vlastník rezervace z appky nemůže tělem „web“ obejít vypnutý přepínač appky', async () => {
  const g = globalThis as any
  g.__gearAuthUser = { id: UID }
  try {
    const flags = [{ key: 'crypto_payments_web', enabled: true }, { key: 'crypto_payments_app', enabled: false }]
    let w = payWorld({ bookings: [booking({ booking_source: 'app', pay_channel: null, payment_vs: null })], flags })
    const r = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'web' }, USER)
    eq([r.status, r.json.error, w.db.callsOf('rpc', 'create_crypto_payment_request').length], [403, 'crypto_not_allowed', 0])
    w = payWorld({ bookings: [booking({ booking_source: 'web', pay_channel: null, payment_vs: null })], flags })
    const r2 = await call(w, pay, { action: 'create', booking_id: BID, asset: 'btc', source: 'app' }, USER)
    eq([r2.status, rpcArgs(w, 'create_crypto_payment_request')[0].p_source], [200, 'web'])
  } finally { g.__gearAuthUser = null }
})
