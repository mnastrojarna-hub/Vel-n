// ===== _tests/crypto_units_test.ts =====
// Krypto K-2: částky (nahoru / jedinečnost / tolerance / strop vratky), rozbor uložených odpovědí poskytovatelů
// (Esplora, Ethereum logy, TronGrid, kurzy) bez sítě, QR a veřejné údaje požadavku.
// Spuštění: deno test -A --no-check supabase/functions/_tests/crypto_units_test.ts (QR knihovna z esm.sh)
import { fmtCrypto, quoteAmount, refundAmount, uniqueAmount, withinTolerance } from '../_shared/crypto/math.ts'
import { esploraTransfers, PAGE, parseEsploraTxs } from '../_shared/crypto/provider-esplora.ts'
import { evmScan, parseLogs, TRANSFER_TOPIC, topicFor } from '../_shared/crypto/provider-evm.ts'
import { parseTron } from '../_shared/crypto/provider-tron.ts'
import { backoffMs, combineRates, fetchRates, stableProblem } from '../_shared/crypto/rates.ts'
import { requestDetails } from '../_shared/crypto/request.ts'
import { type AssetCode, USDC_ETH, USDT_ETH, USDT_TRON } from '../_shared/crypto/assets.ts'

const ALL: AssetCode[] = ['btc', 'ltc', 'dgb', 'usdt_trc20', 'usdt_erc20', 'usdc_erc20']
const ok = (c: unknown, m = '') => { if (!c) throw new Error(m || 'assertion failed') }
const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }

Deno.test('math: částka v minci nahoru, vratka dolů se stropem, tolerance, jedinečnost', () => {
  eq(quoteAmount(3000, 2_000_000, 6), '0.001500', 'přesně míst mince')
  eq(quoteAmount(1000, 3_000_000, 6), '0.000334', 'nahoru (0.000333…)')
  eq(quoteAmount(500, 23.4567, 2), '21.32', 'USDT nahoru')
  eq(refundAmount(1000, 3_000_000, 6, '1'), '0.000333', 'vratka dolů')
  eq(refundAmount(1000, 3_000_000, 6, '0.0002'), '0.000200', 'strop = přijato')
  eq(withinTolerance('0.00099', '0.001', 1), true)
  eq(withinTolerance('0.000989', '0.001', 1), false)
  eq(uniqueAmount('21.32', 2, ['21.32', 21.33]), '21.34')
  eq(uniqueAmount('1', 2, ['1'], 0), null)
  eq(fmtCrypto('0.00150000', 8, 'BTC'), '0,0015 BTC')
  eq(fmtCrypto('12.5', 2, 'USDT', 'en'), '12.5 USDT')
})

Deno.test('esplora: příchozí výstupy, potvrzení, mempool, vlastní útrata se nepočítá', () => {
  const A = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
  const txs = [
    { txid: 'aa', vin: [{ prevout: { scriptpubkey_address: 'bc1qother' } }], vout: [{ scriptpubkey_address: 'bc1qchange', value: 5 }, { scriptpubkey_address: A, value: 150000 }],
      status: { confirmed: true, block_height: 800000, block_time: 1700000000 } },
    { txid: 'bb', vin: [{ prevout: { scriptpubkey_address: 'bc1qx' } }], vout: [{ scriptpubkey_address: A, value: 1 }], status: { confirmed: false } },
    { txid: 'cc', vin: [{ prevout: { scriptpubkey_address: A } }], vout: [{ scriptpubkey_address: A, value: 999 }], status: { confirmed: true, block_height: 800001 } },
  ]
  const r = parseEsploraTxs(txs, A, 800002)
  eq(r.map((t) => [t.txid, t.idx, t.amount, t.conf, t.height]), [['aa', 1, '0.0015', 3, 800000], ['bb', 0, '0.00000001', 0, null]])
  eq(r[0].from, 'bc1qother')
  eq(r[0].time, '2023-11-14T22:13:20.000Z')
  eq(parseEsploraTxs({ error: 'x' }, A, 1), [])
})

Deno.test('evm: jen Transfer z oficiálního kontraktu na naši adresu, ne odvolané logy', () => {
  const ME = '0x1111111111111111111111111111111111111111'
  const log = (o: Record<string, unknown>) => ({ address: USDT_ETH, topics: [TRANSFER_TOPIC, topicFor('0x2222222222222222222222222222222222222222'), topicFor(ME)],
    data: '0x' + (12_500_000).toString(16), blockNumber: '0x' + (100).toString(16), transactionHash: '0xABC', logIndex: '0x3', ...o })
  const r = parseLogs([log({}), log({ address: USDC_ETH }), log({ removed: true }), log({ topics: [TRANSFER_TOPIC, topicFor(ME), topicFor('0x3333333333333333333333333333333333333333')] }), log({ data: '0x0' })], USDT_ETH, ME, 111)
  eq(r.length, 1)
  eq([r[0].txid, r[0].idx, r[0].amount, r[0].conf, r[0].from], ['0xabc', 3, '12.5', 12, '0x2222222222222222222222222222222222222222'])
})

Deno.test('tron: jen oficiální USDT kontrakt, jen na naši adresu, potvrzení ≥ minimum', () => {
  const ME = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE'
  const t = (o: Record<string, unknown>) => ({ transaction_id: 'tx1', block_timestamp: 1700000000000, from: 'TFrom', to: ME, type: 'Transfer', value: '25000000',
    token_info: { address: USDT_TRON, decimals: 6 }, ...o })
  const r = parseTron({ data: [t({}), t({ transaction_id: 'fake', token_info: { address: 'TFakeToken', decimals: 6 } }), t({ transaction_id: 'out', to: 'TOther' }), t({ transaction_id: 'tx1', value: '1000000' })] }, ME, 19)
  eq(r.map((x) => [x.txid, x.idx, x.amount, x.conf]), [['tx1', 0, '25', 19], ['tx1', 1, '1', 19]])
})

Deno.test('kurzy: průměr dvou zdrojů, poznámka při rozdílu > 3 %, jeden zdroj, žádný', () => {
  const r = combineRates({ bitcoin: { czk: 2_000_000 }, litecoin: { czk: 2000 }, tether: { czk: 23, usd: 1.0 } },
    { 'btc-bitcoin': { czk: 2_020_000 }, 'ltc-litecoin': { czk: 2080 }, 'usdc-usd-coin': { czk: 23.1, usd: 0.999 } }, ALL)
  const by = Object.fromEntries(r.rows.map((x) => [x.asset, x]))
  eq(by.btc.czk, '2010000')
  eq(by.ltc.sources.warn, 'divergence')
  eq(by.usdt_trc20.sources.warn, 'single')
  eq(by.usdc_erc20.czk, '23.1')
  eq(by.dgb, undefined)
  eq(r.warnings.some((w) => w.startsWith('dgb')), true)
  eq(r.rejected, [])
})

Deno.test('kurzy H4: zdroje > 5 % od sebe → kurz se NEPOŠLE; stablecoin mimo pásmo → zdroj se zahodí', () => {
  // jeden zdroj lže o 10× (kompromitovaný / chybný) — dřív se uložil průměr, teď nic
  const r = combineRates({ bitcoin: { czk: 2_000_000 }, litecoin: { czk: 2000 } }, { 'btc-bitcoin': { czk: 200_000 }, 'ltc-litecoin': { czk: 2110 } }, ['btc', 'ltc'])
  eq(r.rows.map((x) => x.asset), [], 'btc (10×) ani ltc (5,5 %) se neposílá')
  eq(r.rejected.length, 2)
  // USDT: jeden zdroj tvrdí 0,5 USD / 11,5 Kč → zahozen, druhý (1 USD, 23 Kč) zůstane jako jediný
  const s = combineRates({ tether: { czk: 11.5, usd: 0.5 } }, { 'usdt-tether': { czk: 23, usd: 1.001 } }, ['usdt_trc20'])
  eq([s.rows.length, s.rows[0].czk, s.rows[0].sources.warn, s.rejected.length], [1, '23', 'single', 1])
  // kurz mimo pásmo 10–60 Kč za „dolar“ u obou → nic
  const t = combineRates({ tether: { czk: 2300, usd: 1 } }, { 'usdt-tether': { czk: 2300, usd: 1 } }, ['usdt_erc20'])
  eq([t.rows.length, t.rejected.length], [0, 2])
  eq(stableProblem({ czk: 23.4, usd: 1.02 }), null)
  ok(stableProblem({ czk: 23.4, usd: 1.05 }) !== null, 'odchylka 5 % od 1 USD')
})

Deno.test('kurzy L18: jen zapnuté mince, zdroj po chybě v odstupu (roste do 30 min)', async () => {
  const urls: string[] = []
  const orig = globalThis.fetch
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    urls.push(url)
    if (url.includes('coingecko')) return Promise.resolve(new Response('limit', { status: 429 }))
    return Promise.resolve(new Response(JSON.stringify({ quotes: { CZK: { price: 2_000_000 }, USD: { price: 87000 } } })))
  }) as typeof fetch
  try {
    const now = 1_800_000_000_000
    const a = await fetchRates(['btc'], {}, now)
    eq(urls.filter((u) => u.includes('coinpaprika')).length, 1, 'jen 1 mince (dřív 5)')
    ok(urls.some((u) => u.includes('ids=bitcoin&')), 'coingecko jen bitcoin')
    eq([a.rows.length, a.rows[0].sources.warn, a.backoff.coingecko?.fails, a.backoff.coingecko?.until], [1, 'single', 1, now + 60_000])
    urls.length = 0
    const b = await fetchRates(['btc'], a.backoff, now + 30_000)
    eq(urls.some((u) => u.includes('coingecko')), false, 'v odstupu se nevolá')
    eq(b.backoff.coingecko?.fails, 1)
    const c = await fetchRates(['btc'], b.backoff, now + 61_000)
    eq([c.backoff.coingecko?.fails, c.backoff.coingecko?.until], [2, now + 61_000 + 120_000])
    eq([backoffMs(1), backoffMs(3), backoffMs(9)], [60_000, 240_000, 1_800_000])
    eq((await fetchRates([], {}, now)).rows, [], 'žádná zapnutá mince = žádné volání')
  } finally { globalThis.fetch = orig }
})

Deno.test('esplora: sdílená adresa se stránkuje (/txs/chain/<poslední>) až po transakce starší než nejstarší sledovaný požadavek', async () => {
  const A = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'
  const tx = (n: number, time: number) => ({ txid: n.toString(16).padStart(64, '0'), vin: [{ prevout: { scriptpubkey_address: 'bc1qpayer' } }],
    vout: [{ scriptpubkey_address: A, value: 1000 + n }], status: { confirmed: true, block_height: 800000 - n, block_time: time } })
  const page1 = Array.from({ length: PAGE }, (_, k) => tx(k + 1, 1_764_000_000 - k * 600))          // novější než hranice
  const page2 = Array.from({ length: PAGE }, (_, k) => tx(100 + k, 1_763_000_000 - k * 600))         // končí pod hranicí
  const urls: string[] = []
  const orig = globalThis.fetch
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    urls.push(url)
    if (url.endsWith('/blocks/tip/height')) return Promise.resolve(new Response('800010'))
    if (url.includes('/txs/chain/' + page1[PAGE - 1].txid)) return Promise.resolve(new Response(JSON.stringify(page2)))
    if (url.includes('/txs/chain/')) return Promise.resolve(new Response('[]'))
    return Promise.resolve(new Response(JSON.stringify(page1)))
  }) as typeof fetch
  try {
    const tips = new Map<string, number>()
    const all = await esploraTransfers('btc', A, { tips, floorMs: 1_763_500_000_000 })
    eq(all.length, 2 * PAGE, 'obě stránky (dřív jen prvních 25 → starší platba na sdílené adrese zapadla)')
    eq(urls.filter((u) => u.includes('/txs/chain/')).length, 1, 'třetí stránka se nečte — druhá už končí pod hranicí')
    await esploraTransfers('btc', A, { tips, floorMs: 1_764_100_000_000 })
    eq(urls.filter((u) => u.endsWith('/blocks/tip/height')).length, 1, 'výška řetězce jednou (L20)')
  } finally { globalThis.fetch = orig }
})

Deno.test('evm: bez kurzoru se začíná od nejstaršího sledovaného požadavku (ne jen 300 bloků zpět); další kurzor drží nepotvrzené bloky', async () => {
  const ranges: Array<[number, number]> = []
  const orig = globalThis.fetch
  globalThis.fetch = ((_input: string | URL | Request, init?: RequestInit) => {
    const b = JSON.parse(String(init?.body || '{}'))
    const res = b.method === 'eth_blockNumber' ? '0x' + (20_000_000).toString(16)
      : b.method === 'eth_getLogs' ? (ranges.push([parseInt(b.params[0].fromBlock, 16), parseInt(b.params[0].toBlock, 16)]), []) : null
    return Promise.resolve(new Response(JSON.stringify({ jsonrpc: '2.0', id: b.id, result: res })))
  }) as typeof fetch
  try {
    const me = '0x1111111111111111111111111111111111111111'
    const a = await evmScan(USDT_ETH, me, null, 12, ['https://rpc.test'], 1200)   // požadavek starý ~4 h = 1200 bloků
    eq([a.from, ranges[0][0], a.to, a.next], [20_000_000 - 1200, 20_000_000 - 1200, 20_000_000, 20_000_000 - 11])
    ranges.length = 0
    const b = await evmScan(USDT_ETH, me, null, 12, ['https://rpc.test'], 10)     // čerstvý požadavek → aspoň 300 bloků
    eq(b.from, 20_000_000 - 300)
    const c = await evmScan(USDT_ETH, me, null, 12, ['https://rpc.test'], 10_000_000) // strop 7 dní
    eq(c.from, 20_000_000 - 50_400)
  } finally { globalThis.fetch = orig }
})

Deno.test('requestDetails: veřejné údaje + QR, vypršení, bez interních polí', () => {
  const d = requestDetails({ id: 'r1', kind: 'booking', asset: 'btc', address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', amount_crypto: 0.0015,
    amount_czk: 3000, rate_czk: 2_000_000, expires_at: '2020-01-01T00:00:00Z', status: 'pending', min_confirmations: 1, chg: 'x', srv: 'y' })
  eq(d.status, 'expired')
  eq(d.amount_crypto, '0.001500')
  eq(d.pay_uri, 'bitcoin:bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu?amount=0.001500')
  eq(Array.isArray(d.qr) && d.qr.length > 20 && /^[01]+$/.test(d.qr[0]), true, 'QR matice')
  eq('chg' in d || 'srv' in d, false, 'bez chg/srv')
  const t = requestDetails({ id: 'r2', asset: 'usdt_trc20', address: USDT_TRON, amount_crypto: '21.32', status: 'detected' })
  eq([t.pay_uri, t.token, t.network], [null, true, 'TRON (TRC-20)'])
})

Deno.test('kurzy: čtyři zdroje — medián, zdroj mimo se nepoužije jen při většině ve shodě, 2 × 2 se nepošle', () => {
  const q = (czk: number) => ({ czk })
  // první kurz mince bez CoinGecko (přetížený): stačí shoda dvou jiných zdrojů
  const a = combineRates({}, { 'ltc-litecoin': q(955.9) }, ['ltc'], { coinbase: { ltc: q(956.5) }, coinmate: { ltc: q(959.4) } })
  eq([a.rows[0].czk, a.rows[0].sources.coingecko, a.rows[0].sources.warn, a.rejected.length], ['956.5', null, undefined, 0])
  // jeden zdroj lže 10× → ostatní tři rozhodnou, obsluha dostane varování
  const b = combineRates({ bitcoin: q(10_000_000) }, { 'btc-bitcoin': q(1_000_000) }, ['btc'], { coinbase: { btc: q(1_002_000) }, coinmate: { btc: q(1_004_000) } })
  eq([b.rows[0].czk, b.rows[0].sources.coingecko, (b.rows[0].sources.dropped as Record<string, number>).coingecko], ['1002000', null, 10_000_000])
  ok(b.warnings.some((w) => w.includes('nepoužit zdroj')))
  // dva proti dvěma → nikdo nemá většinu, kurz se nepošle
  const c = combineRates({ bitcoin: q(1_000_000) }, { 'btc-bitcoin': q(1_001_000) }, ['btc'], { coinbase: { btc: q(1_100_000) }, coinmate: { btc: q(1_101_000) } })
  eq([c.rows.length, c.rejected.length], [0, 1])
  // tři zdroje, každý jinde → nic
  const d = combineRates({ bitcoin: q(1_000_000) }, { 'btc-bitcoin': q(1_100_000) }, ['btc'], { coinbase: { btc: q(1_210_000) } })
  eq([d.rows.length, d.rejected.length], [0, 1])
  // starší SQL chce kurz mezi coingecko a coinpaprika → medián se do toho pásma srovná
  const e = combineRates({ bitcoin: q(1_000_000) }, { 'btc-bitcoin': q(1_001_000) }, ['btc'], { coinbase: { btc: q(1_010_000) }, coinmate: { btc: q(1_012_000) } })
  eq(e.rows[0].czk, '1001000')
  // stablecoin: Coinmate nedává USD → rozhoduje pásmo v Kč
  const f = combineRates({}, {}, ['usdc_erc20'], { coinbase: { usdc_erc20: { czk: 22.84, usd: 1 } }, coinmate: { usdc_erc20: q(22.89) } })
  eq([f.rows.length, f.rows[0].sources.warn], [1, undefined])
})

Deno.test('kurzy: Coinbase a Coinmate — tvar odpovědi, mělký trh se nepoužije', async () => {
  const orig = globalThis.fetch
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('coinbase')) return Promise.resolve(new Response(JSON.stringify({ data: { rates: { CZK: '956.5', USD: '41.87' } } })))
    if (url.includes('LTC_CZK')) return Promise.resolve(new Response(JSON.stringify({ error: false, data: { bid: 959.1, ask: 959.7 } })))
    if (url.includes('BTC_CZK')) return Promise.resolve(new Response(JSON.stringify({ error: false, data: { bid: 1_000_000, ask: 1_050_000 } })))
    return Promise.resolve(new Response('limit', { status: 429 }))
  }) as typeof fetch
  try {
    const r = await fetchRates(['ltc', 'btc', 'dgb'], {}, 1_800_000_000_000)
    const by = Object.fromEntries(r.rows.map((x) => [x.asset, x]))
    eq([by.ltc.czk, by.ltc.sources.coinbase, by.ltc.sources.coinmate], ['957.95', 956.5, 959.4])
    eq([by.btc.sources.warn, by.btc.sources.coinmate], ['single', null], 'Coinmate BTC s rozpětím 5 % se nepoužije')
    eq(by.dgb, undefined, 'DigiByte mají jen agregátory')
    eq(Object.keys(r.backoff).sort(), ['coingecko', 'coinpaprika'])
  } finally { globalThis.fetch = orig }
})
