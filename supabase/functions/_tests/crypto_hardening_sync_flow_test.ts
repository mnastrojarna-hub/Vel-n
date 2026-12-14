// ===== _tests/crypto_hardening_sync_flow_test.ts =====
// Krypto zpevnění 2026-12-14 (SQL 20261214d*): běh crypto-sync celým handlerem nad in-memory DB a uloženými odpověďmi sítě.
//   H1  po ÚSPĚŠNÉM dotazu na adresu se volá crypto_retire_unseen (zmizelé nepotvrzené převody); po výpadku zdroje ne
//   H2  čekající platba se zkontroluje, i když je před ní 600 prošlých sledovaných požadavků (ty nejvýš 25 za běh)
//   H3  platba předaná obsluze v SQL / převod bez přiřazení → e-mail obsluze (crypto_claim_notifications), každý jednou
//   H4  zdroje kurzů se rozcházejí → kurz se neuloží + e-mail obsluze
//   H9  nad 20 000 Kč: druhý zdroj nedostupný < 60 min čeká, pak review source_unavailable + e-mail; jeden zdroj nestačí
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/crypto_hardening_sync_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { BankDb, BID, booking, eq, FN, MAPPED, net, ok, opsSubjects, post, type Row, SVC, useDb } from './bank-helpers.ts'

const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const sync: any = MAPPED ? (await import(`${FN}crypto-sync/handler.ts`)).handle : null
const ADDR = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
const RQ = '55555555-2222-4333-8444-555555555555'
const TXID = 'ab'.repeat(32)
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()

const reqRow = (o: Row = {}): Row => ({ id: RQ, kind: 'booking', booking_id: BID, order_id: null, asset: 'btc', match_mode: 'address', address: ADDR,
  amount_czk: 3000, rate_czk: 2_000_000, amount_crypto: 0.0015, received_crypto: 0, status: 'pending', min_confirmations: 1, txids: [], result: null,
  created_at: ago(30), expires_at: '2099-01-01T00:00:00Z', watch_until: '2099-02-01T00:00:00Z', last_checked_at: null, ...o })

type Opt = { requests?: Row[]; txs?: Row[]; ratesFresh?: boolean; mempool?: 'ok' | 'down'; blockstream?: 'ok' | 'down'; gecko?: number; paprika?: number }
function world(o: Opt = {}) {
  const db = new BankDb({ bookings: [booking({ pay_channel: 'crypto', payment_vs: null, total_price: (o.requests?.[0]?.amount_czk as number) ?? 3000 })],
    crypto_wallets: [{ asset: 'btc', enabled: true, mode: 'xpub', xpub: 'zpub-not-used', address: null, addr_type: 'p2wpkh', min_confirmations: 1 }],
    crypto_rates: [{ asset: 'btc', czk: 2_000_000, fetched_at: o.ratesFresh === false ? ago(30) : ago(0) }],
    crypto_payment_requests: o.requests ?? [reqRow()], crypto_transactions: o.txs ?? [],
    invoices: [], admin_audit_log: [], debug_log: [], app_settings: [] })
  const ends: Row[] = [], finished: Row[] = []
  db.rpcs.crypto_sync_begin = (a: Row) => ({ data: { acquired: true, cursors: {}, lease: a.p_lease_seconds }, error: null })
  db.rpcs.crypto_sync_end = (a: Row) => { ends.push(a); return { data: { success: true, alert: false, recovered: false, rates_alert: false }, error: null } }
  db.rpcs.crypto_fill_addresses = () => ({ data: { success: true, inserted: 0, free: 120, max_idx: 199 }, error: null })
  db.rpcs.crypto_record_transfer = () => ({ data: { tx_id: 1, request_id: null, status: 'unmatched', ready: false }, error: null })
  db.rpcs._crypto_recalc_request = (a: Row) => {
    const r = db.rows('crypto_payment_requests').find((x) => x.id === a.p_id) as Row
    return { data: { request_id: r.id, status: r.status, reason: null, ready: r.status === 'detected' }, error: null }
  }
  db.rpcs.crypto_finish_request = (a: Row) => {
    finished.push(a)
    Object.assign(db.rows('crypto_payment_requests').find((x) => x.id === a.p_id) as Row, { status: a.p_status, reason: a.p_reason })
    return { data: { success: true, followup: null }, error: null }
  }
  db.rpcs.confirm_payment = (a: Row) => { Object.assign(db.rows('bookings')[0], { payment_status: 'paid', payment_method: a.p_method }); return { data: { success: true }, error: null } }
  useDb(db)
  const n = net()
  n.edge['generate-invoice'] = () => ({ success: true, number: 'DP-1', pdf_path: 'x.pdf' })
  const inner = globalThis.fetch
  const hits: string[] = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const es = url.startsWith('https://mempool.space/') ? (o.mempool ?? 'ok') : url.startsWith('https://blockstream.info/') ? (o.blockstream ?? 'ok') : null
    if (es) {
      hits.push(url)
      if (es === 'down') return new Response('busy', { status: 503 })
      if (url.endsWith('/blocks/tip/height')) return new Response('800002')
      const tx = { txid: TXID, vin: [{ prevout: { scriptpubkey_address: 'bc1qpayer' } }], vout: [{ scriptpubkey_address: ADDR, value: 1_500_000 }],
        status: { confirmed: true, block_height: 800001, block_time: 1764583200 } }
      if (url.includes('/tx/')) return new Response(JSON.stringify(tx))
      return new Response(JSON.stringify(url.includes(ADDR) ? [tx] : []))
    }
    if (url.includes('coingecko')) { hits.push(url); return o.gecko ? new Response(JSON.stringify({ bitcoin: { czk: o.gecko, usd: o.gecko / 23 } })) : new Response('x', { status: 500 }) }
    if (url.includes('coinpaprika')) { hits.push(url); return o.paprika ? new Response(JSON.stringify({ quotes: { CZK: { price: o.paprika }, USD: { price: o.paprika / 23 } } })) : new Response('x', { status: 500 }) }
    return await inner(input, init)
  }) as typeof fetch
  return { db, n, ends, finished, hits }
}
const run = async (w: ReturnType<typeof world>) => { try { return await post(sync, { action: 'sync' }, SVC) } finally { w.n.restore() } }

T('H1: po úspěšném dotazu na adresu se vyřazují zmizelé převody (crypto_retire_unseen); po výpadku zdroje ne', async () => {
  const w = world()
  w.db.rpcs.crypto_retire_unseen = () => ({ data: { dropped: 1, requests: [{ request_id: RQ, status: 'pending', ready: false }] }, error: null })
  const t0 = Date.now()
  const r = await run(w)
  eq(r.json.errors, [])
  const c = w.db.callsOf('rpc', 'crypto_retire_unseen')
  eq(c.length, 1)
  const a = c[0].data as Row
  eq([a.p_asset, a.p_address, a.p_from_height, a.p_to_height], ['btc', ADDR, null, null])
  ok(Date.parse(a.p_scan_started) >= t0 - 5 && Date.parse(a.p_scan_started) <= Date.now(), 'čas začátku dotazu (starší last_seen = zdroj převod už neukázal)')
  eq(r.json.stats.dropped, 1)
  eq((w.db.callsOf('rpc', 'crypto_sync_begin')[0].data as Row).p_lease_seconds, 300, 'L20: zámek 300 s')
  // zdroj neodpověděl → nic se nevyřazuje (jinak by výpadek shodil čekající platby)
  const d = world({ mempool: 'down', blockstream: 'down' })
  d.db.rpcs.crypto_retire_unseen = () => ({ data: { dropped: 0, requests: [] }, error: null })
  const r2 = await run(d)
  eq(r2.json.errors.length, 1)
  eq(d.db.callsOf('rpc', 'crypto_retire_unseen').length, 0)
  // bez SQL d2 (RPC chybí) běh jede jako dřív, bez chyby
  const old = world()
  eq((await run(old)).json.errors, [])
})

T('H2: 600 prošlých sledovaných požadavků nevytlačí čekající platbu; prošlých nejvýš 25 za běh', async () => {
  const many: Row[] = []
  for (let i = 0; i < 600; i++) many.push(reqRow({ id: `e${i}`, booking_id: null, address: `bc1qexpired${i}`, status: 'expired', expires_at: ago(600), created_at: ago(900) }))
  const w = world({ requests: [...many, reqRow()] })   // čekající je v tabulce až ZA nimi
  const r = await run(w)
  eq(r.json.errors, [])
  const asked = w.hits.filter((u) => u.includes('/address/')).map((u) => u.split('/address/')[1].split('/')[0])
  ok(asked.includes(ADDR), 'adresa čekající platby zkontrolována')
  eq(asked.length, 26, '1 otevřená + 25 prošlých')
  eq(w.hits.filter((u) => u.endsWith('/blocks/tip/height')).length, 1, 'L20: výška řetězce jednou za běh')
  eq(w.db.callsOf('rpc', 'crypto_record_transfer').length, 1)
})

T('H3: platba ke kontrole (z SQL) a převod bez přiřazení → e-mail obsluze, každý jednou', async () => {
  const w = world()
  let claims = 0
  w.db.rpcs.crypto_claim_notifications = () => ({ data: claims++ === 0 ? {
    requests: [{ id: RQ, kind: 'booking', booking_id: BID, asset: 'btc', amount_czk: 3000, amount_crypto: 0.0015, received_crypto: 0.001, reason: 'underpaid', status: 'review' }],
    transfers: [{ id: 7, asset: 'btc', txid: 'cd'.repeat(32), amount: 0.0005, note: 'částka neodpovídá žádnému požadavku' }] } : { requests: [], transfers: [] }, error: null })
  const r = await run(w)
  eq(r.json.notified, { requests: 1, transfers: 1 })
  const subj = opsSubjects(w.n)
  eq(subj.length, 2)
  ok(subj.some((s) => s.includes('přišlo méně')), 'nedoplatek')
  ok(subj.some((s) => s.includes('bez přiřazení')), 'nespárovaný převod')
  ok(!w.n.mails.some((m) => String(m.raw_html || m.html || '').includes(ADDR)), 'adresa peněženky v e-mailu není')
  const again = world()
  again.db.rpcs.crypto_claim_notifications = () => ({ data: { requests: [], transfers: [] }, error: null })
  await run(again)
  eq(opsSubjects(again.n).length, 0, 'podruhé nic')
})

T('H4: zdroje kurzů se liší o víc než 5 % → kurz se neuloží + e-mail obsluze (nejvýš 1× za 6 h)', async () => {
  const w = world({ ratesFresh: false, gecko: 2_000_000, paprika: 200_000 })
  let due = 0
  w.db.rpcs.crypto_alert_due = (a: Row) => { eq([a.p_key, a.p_hours], ['rates_warn', 6]); return { data: due++ === 0, error: null } }
  w.db.rpcs.crypto_upsert_rates = () => ({ data: 1, error: null })
  const r = await run(w)
  eq(w.db.callsOf('rpc', 'crypto_upsert_rates').length, 0, 'nic se neposílá do DB')
  eq(r.json.rates, 0)
  ok(opsSubjects(w.n).some((s) => s.includes('kurz')), 'e-mail o kurzu')
  ok(r.json.warnings.some((x: string) => x.startsWith('btc: zdroje se liší')), 'varování v odpovědi')
  // shodné zdroje → uloží se průměr, e-mail ne
  const g = world({ ratesFresh: false, gecko: 2_000_000, paprika: 2_010_000 })
  g.db.rpcs.crypto_upsert_rates = (a: Row) => { eq(a.p_rates[0].czk, '2005000'); return { data: 1, error: null } }
  const r2 = await run(g)
  eq([r2.json.rates, opsSubjects(g.n).length], [1, 0])
  ok(g.hits.filter((u) => u.includes('coinpaprika')).length === 1, 'L18: jen zapnutá mince')
})

const big = (o: Row = {}) => reqRow({ amount_czk: 30_000, amount_crypto: 0.015, received_crypto: 0.015, status: 'detected', confirmations: 2, txids: [TXID], ...o })
const bigTx = [{ id: 1, request_id: RQ, status: 'matched', asset: 'btc', txid: TXID, idx: 0, address: ADDR, from_address: 'bc1qpayer', amount: 0.015, block_height: 800001, confirmations: 2 }]

T('H9: nad 20 000 Kč — druhý zdroj nedostupný: do 60 min čeká, potom review source_unavailable + e-mail; oba zdroje → zaplaceno', async () => {
  const a = world({ requests: [big({ detected_at: ago(10) })], txs: bigTx, blockstream: 'down' })
  const r1 = await run(a)
  eq([r1.json.confirmed, a.finished.length, a.db.rows('bookings')[0].payment_status], [[], 0, 'unpaid'], 'čeká na druhý zdroj')
  const b = world({ requests: [big({ detected_at: ago(61) })], txs: bigTx, blockstream: 'down' })
  const r2 = await run(b)
  eq(r2.json.confirmed, [{ request_id: RQ, status: 'review', reason: 'source_unavailable' }])
  eq([b.finished[0].p_status, b.finished[0].p_reason, b.finished[0].p_result.ops_mail], ['review', 'source_unavailable', true])
  eq(b.db.rows('bookings')[0].payment_status, 'unpaid')
  ok(opsSubjects(b.n).some((s) => s.includes('druhým zdrojem')), 'e-mail obsluze')
  const c = world({ requests: [big({ detected_at: ago(61) })], txs: bigTx })
  const r3 = await run(c)
  eq([r3.json.confirmed[0].status, c.db.rows('bookings')[0].payment_status], ['paid', 'paid'], 'dva různé zdroje potvrdily')
  // „Zpracovat znovu“ z Velínu dává novou hodinu; „Přijmout“ (staff_accepted) druhý zdroj nevyžaduje
  const d = world({ requests: [big({ detected_at: ago(300), result: { retry_since: ago(5) } })], txs: bigTx, blockstream: 'down' })
  eq((await run(d)).json.confirmed, [])
  const e = world({ requests: [big({ detected_at: ago(300), result: { staff_accepted: true, accept_underpaid: true } })], txs: bigTx, blockstream: 'down' })
  eq((await run(e)).json.confirmed[0].status, 'paid')
})
