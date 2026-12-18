// Záložní zdroj Litecoinu (Blockbook): převod tvaru, stejná pravidla jako Esplora, použije se jen při výpadku hlavního.
import { assertEquals as eq } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { blockbookToUtxo } from '../_shared/crypto/provider-blockbook.ts'
import { esploraTransfers, parseEsploraTxs } from '../_shared/crypto/provider-esplora.ts'

const A = 'ltc1qzsww2yferrjz8kn50asqv6qqqqdsp39rs848g4'
const PAYER = 'MEGs1fGus7ZButGD13GbSf9Cp1DRhEqfas'
const tx = (o: Record<string, unknown> = {}) => ({
  txid: 'cd'.repeat(32), blockHeight: 3232100, blockTime: 1797605664, confirmations: 3,
  vin: [{ n: 0, addresses: [PAYER], isAddress: true, value: '54000000' }],
  vout: [{ n: 1, addresses: [A], isAddress: true, value: '25000000' }, { n: 0, addresses: [PAYER], isAddress: true, value: '28000000' }], ...o,
})

Deno.test('blockbook: výstup na naši adresu, index výstupu podle n, potvrzení z výšky', () => {
  const out = parseEsploraTxs([blockbookToUtxo(tx())], A, 3232102, 8)
  eq(out.length, 1)
  eq([out[0].idx, out[0].amount, out[0].conf, out[0].height, out[0].from], [1, '0.25', 3, 3232100, PAYER])
})

Deno.test('blockbook: nepotvrzená transakce = 0 potvrzení; vlastní útrata se nepočítá', () => {
  const mem = parseEsploraTxs([blockbookToUtxo(tx({ blockHeight: -1, confirmations: 0, blockTime: 0 }))], A, 3232102, 8)
  eq([mem[0].conf, mem[0].height, mem[0].time], [0, null, null])
  const own = tx({ vin: [{ n: 0, addresses: [A], isAddress: true, value: '1' }] })
  eq(parseEsploraTxs([blockbookToUtxo(own)], A, 3232102, 8).length, 0)
})

Deno.test('ltc: hlavní zdroj mlčí → záloha Blockbook; první záloha mlčí → druhá', async () => {
  const inner = globalThis.fetch
  const hits: string[] = []
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input)
    hits.push(new URL(url).host)
    if (url.includes('litecoinspace.org') || url.includes('atomicwallet')) return Promise.resolve(new Response('busy', { status: 525 }))
    if (url.endsWith('/api/v2')) return Promise.resolve(new Response(JSON.stringify({ blockbook: { bestHeight: 3232102, inSync: true } })))
    return Promise.resolve(new Response(JSON.stringify({ page: 1, totalPages: 1, transactions: [tx()] })))
  }) as typeof fetch
  try {
    const out = await esploraTransfers('ltc', A, { tips: new Map() })
    eq(out.map((t) => [t.amount, t.conf]), [['0.25', 3]])
    eq([...new Set(hits)], ['litecoinspace.org', 'litecoin.atomicwallet.io', 'blockbook.ltc.zelcore.io'])
    // druhá adresa v témže běhu: hlavní zdroj se už nezkouší
    const tips = new Map<string, number>()
    await esploraTransfers('ltc', A, { tips })
    hits.length = 0
    await esploraTransfers('ltc', A, { tips })
    eq(hits.includes('litecoinspace.org'), false)
  } finally { globalThis.fetch = inner }
})

Deno.test('ltc: všechny zdroje mlčí → chyba hlavního zdroje (hlásí se až po selhání záloh)', async () => {
  const inner = globalThis.fetch
  globalThis.fetch = (() => Promise.resolve(new Response('busy', { status: 503 }))) as typeof fetch
  try {
    let err = ''
    try { await esploraTransfers('ltc', A, { tips: new Map() }) } catch (e) { err = (e as Error).message }
    eq(err, 'HTTP 503 litecoinspace.org')
  } finally { globalThis.fetch = inner }
})
