// ===== _tests/crypto_sync_flow_test.ts =====
// Krypto K-2: jeden běh crypto-sync celým handlerem — zámek, kurzy (čerstvé = bez stažení), zásoba adres,
// převod z Esplory (uložená odpověď) → crypto_record_transfer → potvrzení rezervace → crypto_sync_end.
// Výpadek zdroje dat → běh doběhne, chyba jde do crypto_sync_end (p_ok false), nic se nepotvrdí.
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/crypto_sync_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BankDb, BID, booking, eq, FN, MAPPED, net, ok, post, type Row, SVC, useDb } from './bank-helpers.ts'

const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const sync: any = MAPPED ? (await import(`${FN}crypto-sync/handler.ts`)).handle : null
const ADDR = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const RQ = '55555555-2222-4333-8444-555555555555'

function world(esplora: 'ok' | 'down') {
  const fresh = new Date().toISOString()
  const db = new BankDb({ bookings: [booking({ pay_channel: 'crypto', payment_vs: null })],
    crypto_wallets: [{ asset: 'btc', enabled: true, mode: 'xpub', xpub: 'zpub-not-used', address: null, addr_type: 'p2wpkh', min_confirmations: 1 }],
    crypto_rates: [{ asset: 'btc', czk: 2_000_000, fetched_at: fresh }],
    crypto_payment_requests: [{ id: RQ, kind: 'booking', booking_id: BID, order_id: null, asset: 'btc', match_mode: 'address', address: ADDR,
      amount_czk: 3000, rate_czk: 2_000_000, amount_crypto: 0.0015, received_crypto: 0, status: 'pending', min_confirmations: 1, txids: [],
      created_at: '2026-12-01T09:00:00Z', expires_at: '2099-01-01T00:00:00Z', watch_until: '2099-02-01T00:00:00Z', last_checked_at: null }],
    invoices: [], admin_audit_log: [], debug_log: [], app_settings: [] })
  const ends: Row[] = []
  db.rpcs.crypto_sync_begin = () => ({ data: { acquired: true, cursors: {} }, error: null })
  db.rpcs.crypto_sync_end = (a: Row) => { ends.push(a); return { data: { success: true, alert: false, recovered: false, rates_alert: false }, error: null } }
  db.rpcs.crypto_fill_addresses = () => ({ data: { success: true, inserted: 0, free: 120, max_idx: 199 }, error: null })
  db.rpcs.crypto_record_transfer = (a: Row) => {
    const r = db.rows('crypto_payment_requests')[0]
    Object.assign(r, { status: 'detected', received_crypto: Number(a.p_amount), confirmations: a.p_conf, txids: [a.p_txid], detected_at: '2026-12-01T09:55:00Z' })
    return { data: { tx_id: 1, request_id: RQ, status: 'detected', ready: Number(a.p_conf) >= 1 }, error: null }
  }
  db.rpcs.crypto_finish_request = (a: Row) => { Object.assign(db.rows('crypto_payment_requests')[0], { status: a.p_status }); return { data: { success: true }, error: null } }
  db.rpcs.confirm_payment = (a: Row) => {
    Object.assign(db.rows('bookings')[0], { payment_status: 'paid', payment_method: a.p_method })
    return { data: { success: true }, error: null }
  }
  useDb(db)
  const n = net()
  const inner = globalThis.fetch
  const hits: string[] = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith('https://mempool.space/') || url.startsWith('https://blockstream.info/')) {
      hits.push(url)
      if (esplora === 'down') return new Response('busy', { status: 503 })
      if (url.endsWith('/blocks/tip/height')) return new Response('800002')
      return new Response(JSON.stringify([{ txid: 'ab'.repeat(32), vin: [{ prevout: { scriptpubkey_address: 'bc1qpayer' } }],
        vout: [{ scriptpubkey_address: ADDR, value: 150000 }], status: { confirmed: true, block_height: 800001, block_time: 1764583200 } }]))
    }
    if (url.includes('coingecko') || url.includes('coinpaprika')) throw new Error('kurzy se nemají stahovat (čerstvé)')
    return await inner(input, init)
  }) as typeof fetch
  return { db, n, ends, hits }
}

T('sync: převod nalezen → rezervace zaplacena stejnou rutinou, běh OK', async () => {
  const w = world('ok')
  try {
    const r = await post(sync, { action: 'sync' }, SVC)
    eq(r.status, 200)
    eq(r.json.errors, [])
    eq(r.json.confirmed, [{ request_id: RQ, status: 'paid', reason: null }])
    const tr = w.db.callsOf('rpc', 'crypto_record_transfer')[0].data as Row
    eq([tr.p_asset, tr.p_address, tr.p_amount, tr.p_conf, tr.p_idx], ['btc', ADDR, '0.0015', 2, 0])
    eq([w.db.rows('bookings')[0].payment_status, w.db.rows('bookings')[0].payment_method], ['paid', 'crypto'])
    eq(w.ends.map((e) => e.p_ok), [true])
    ok(w.db.callsOf('rpc', 'crypto_upsert_rates').length === 0, 'kurzy čerstvé')
  } finally { w.n.restore() }
})

T('sync: výpadek zdroje → běh doběhne, chyba do crypto_sync_end, nic se nepotvrdí', async () => {
  const w = world('down')
  try {
    const r = await post(sync, { action: 'sync' }, SVC)
    eq(r.status, 200)
    ok(r.json.errors.length === 1 && String(r.json.errors[0]).startsWith('btc:'), 'chyba mince')
    ok(!String(r.json.errors[0]).includes(ADDR), 'adresa se nevypisuje')
    eq(w.ends.map((e) => e.p_ok), [false])
    eq(w.db.rows('bookings')[0].payment_status, 'unpaid')
    eq(w.db.callsOf('rpc', 'crypto_record_transfer').length, 0)
  } finally { w.n.restore() }
})
