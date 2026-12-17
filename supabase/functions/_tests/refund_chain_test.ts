// ===== _tests/refund_chain_test.ts =====
// Strop vratky přes ŘETĚZ výměny motorky (process-refund/chain.ts, 2026-12-17). Po výměně rozdělením zůstávají platby
// na části A, část B (continues_booking_id → A) má cenu bez platby. Strop „zaplaceno − vráceno − cena“ jedné
// rezervace dřív u A zahrnul i cenu B. Zkoušky počítají stropy stejným pořadím kroků jako process-refund/index.ts:
// zákazník kartou (customerCapHaleru), zákazník převodem (customerManualCapCzk), obsluha „celý zůstatek“
// (staffFullBalanceHaleru + staffChainCapHaleru). Mimo řetěz musí vyjít PŘESNĚ dosavadní čísla.
import { customerCapHaleru, partBalanceHaleru, staffFullBalanceHaleru } from '../process-refund/other-intents.ts'
import { chainAdjHaleru, chainHeldText, chainOthers, staffChainCapHaleru } from '../process-refund/chain.ts'
import { customerManualCapCzk } from '../process-refund/manual-cap.ts'
import { FakeDb } from './fake-supabase.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>
const id = (n: number) => `0000000${n}-2222-4333-8444-555555555555`
const A = id(1), B = id(2), C = id(3)
const NOW = Date.UTC(2026, 11, 17, 12, 0, 0)
type Pi = { id: string; status: string; amount_received: number; created: number; currency: string; metadata: Record<string, string> }
const pi = (pid: string, bookingId: string, czk: number, type = 'booking', more: Record<string, string> = {}): Pi =>
  ({ id: pid, status: 'succeeded', amount_received: czk * 100, created: 100, currency: 'czk', metadata: { booking_id: bookingId, type, ...more } })
const ext = (pid: string, bookingId: string, czk: number) => pi(pid, bookingId, czk, 'extension', { applied_at: '2026-12-10T10:00:00Z' })

function world(intents: Pi[], tables: Record<string, Row[]>) {
  const refunds: Record<string, Array<{ id: string; amount: number; status: string; metadata: Record<string, string> }>> = {}
  let fail = false
  const stripe = {
    paymentIntents: {
      search: (p: Row) => { if (fail) return Promise.reject(new Error('rate_limit'))
        const m = String(p.query).match(/booking_id'\]:'([^']+)'/)
        return Promise.resolve({ data: intents.filter((x) => x.metadata.booking_id === m?.[1] && x.status === 'succeeded') }) },
      retrieve: (pid: string) => { const x = intents.find((q) => q.id === pid); return x ? Promise.resolve(x) : Promise.reject(new Error('missing')) },
    },
    refunds: { list: (p: Row) => Promise.resolve({ data: refunds[String(p.payment_intent)] || [] }), create: () => Promise.reject(new Error('n/a')) },
  }
  const d = new FakeDb({ debug_log: [], fio_transactions: [], invoices: [], booking_cancellations: [], shop_orders: [], ...tables })
  const s = stripe as never
  const row = (bid: string) => d.rows('bookings').find((r) => r.id === bid)!
  // `held` (kdo kolik drží a proč — text pro obsluhu) se porovnává zvlášť v testu chainHeldText
  const adj = async (bid: string) => {
    const r = await chainAdjHaleru(d, bid, (p) => partBalanceHaleru(s, d, { bookingId: p.id, storedPiId: p.stripe_payment_intent_id, nowMs: NOW }))
    if ('held' in r) delete r.held
    return r
  }
  /** stropy rezervace v Kč: [zákazník kartou, obsluha „celý zůstatek“, zákazník kartou PŘED opravou (jen tato rezervace)] */
  async function caps(bid: string): Promise<[number | null, number | null, number | null] | { error: string }> {
    const b = row(bid)
    const storedId = (b.stripe_payment_intent_id as string | null) || null
    const storedPi = storedId ? await stripe.paymentIntents.retrieve(storedId) : null
    const storedRefunds = storedId ? (await stripe.refunds.list({ payment_intent: storedId })).data : null
    const ch = await adj(bid)
    if ('error' in ch) return ch
    const a = { bookingId: bid, storedPi, storedRefunds, totalPrice: Number(b.total_price), nowMs: NOW }
    const cust = await customerCapHaleru(s, d, { ...a, chainAdjHaleru: ch.adjHaleru })
    const before = await customerCapHaleru(s, d, a)
    const bal = await staffFullBalanceHaleru(s, d, a)
    const kc = (h: number | null) => (h == null ? null : h / 100)
    return [kc(cust), kc(bal == null ? null : staffChainCapHaleru(bal, ch)), kc(before)]
  }
  const refund = (pid: string, czk: number) => { (refunds[pid] ||= []).push({ id: 're_' + pid + czk, amount: czk * 100, status: 'succeeded', metadata: { mg_source: 'process-refund' } }) }
  return { d, s, row, adj, caps, refund, stripeDown: (on: boolean) => { fail = on } }
}
const bk = (bid: string, o: Row = {}): Row => ({ id: bid, user_id: 'u1', status: 'reserved', payment_status: 'paid', total_price: 3000, modification_history: [],
  stripe_payment_intent_id: null, continues_booking_id: null, payment_vs: null, mod_surcharge_vs: null, ...o })
const manualCn = (bid: string, czk: number): Row => ({ id: 'cn' + bid + czk, booking_id: bid, type: 'credit_note', status: 'issued', total: -czk, stripe_refund_id: null })

Deno.test('řetěz výměny: rezervace MIMO řetěz → oprava 0 a stropy přesně jako dosud (karta, převod, částečná vratka, SOS náhrada, výbava)', async () => {
  // karta: zaplaceno 3000 + doplatek 115, cena po zkrácení 2615 → přeplatek 500; po vratce 200 zbývá 300
  const w = world([pi('pi_o', A, 3000), ext('pi_e', A, 115)], { bookings: [bk(A, { total_price: 2615, stripe_payment_intent_id: 'pi_e' })] })
  eq(await w.adj(A), { chain: false, adjHaleru: 0, parts: [] })
  eq(await w.caps(A), [500, 3115, 500])
  w.refund('pi_o', 200)
  eq(await w.caps(A), [300, 2915, 300])
  // převod / QR: příchozí 3000, ruční dobropis 400, cena 2500 → 100 (s opravou 0 totéž jako bez parametru)
  const q = world([], { bookings: [bk(A, { total_price: 2500, payment_method: 'bank_transfer', payment_vs: '2600001' })],
    fio_transactions: [{ fio_id: 1, booking_id: A, amount: 3000, vs: '2600001' }], invoices: [manualCn(A, 400)] })
  eq([await customerManualCapCzk(q.d, A, 2500), await customerManualCapCzk(q.d, A, 2500, 0), (await q.adj(A) as Row).chain], [100, 100, false])
  // SOS náhrada (replacement_for_booking_id) do řetězu nepatří: původní rezervace si drží celou cenu i platby
  const sos = world([pi('pi_o', A, 3000)], { bookings: [bk(A, { status: 'completed', ended_by_sos: true, stripe_payment_intent_id: 'pi_o' }),
    bk(B, { status: 'active', total_price: 0, sos_replacement: true, replacement_for_booking_id: A })] })
  eq([await sos.adj(A), await sos.adj(B), await sos.caps(A), await sos.caps(B)],
    [{ chain: false, adjHaleru: 0, parts: [] }, { chain: false, adjHaleru: 0, parts: [] }, [0, 3000, 0], [0, 0, 0]])
  // placená SOS náhrada s vlastní platbou: každá rezervace počítá jen sebe
  const sos2 = world([pi('pi_o', A, 3000), pi('pi_r', B, 1500)], { bookings: [bk(A, { status: 'completed', ended_by_sos: true, stripe_payment_intent_id: 'pi_o' }),
    bk(B, { status: 'active', total_price: 1200, sos_replacement: true, replacement_for_booking_id: A, stripe_payment_intent_id: 'pi_r' })] })
  eq([await sos2.caps(A), await sos2.caps(B)], [[0, 3000, 0], [300, 1500, 300]])
  // výpůjčka jen výbavy (bez motorky) a DB bez sloupce continues_booking_id → žádný řetěz
  const g = world([pi('pi_g', A, 900)], { bookings: [bk(A, { booking_kind: 'gear', moto_id: null, total_price: 700, stripe_payment_intent_id: 'pi_g' })] })
  eq(await g.caps(A), [200, 900, 200])
  g.d.missingCols.add('continues_booking_id')
  eq([await chainOthers(g.d, A), await g.caps(A)], [[], [200, 900, 200]])
})

Deno.test('řetěz výměny: A + B zaplacené na A — strop A už nezahrnuje cenu B (zákazník i „celý zůstatek“ obsluhy); zkrácení kterékoli části', async () => {
  // 3000 zaplaceno, výměna s doplatkem 100 (platba vedená u A); A zkrácena na 1200, B stojí 1900 (vč. přeneseného odvozu)
  const w = world([pi('pi_o', A, 3000), ext('pi_e', A, 100)], { bookings: [bk(A, { status: 'active', total_price: 1200, stripe_payment_intent_id: 'pi_e' }),
    bk(B, { total_price: 1900, continues_booking_id: A })] })
  eq(await w.adj(A), { chain: true, adjHaleru: -190000, parts: [B] })
  // dřív: zákazník 1900 Kč „přeplatku“ a obsluha celých 3100 Kč; teď 0 a 1200 (jen hodnota části A)
  eq(await w.caps(A), [0, 1200, 1900])
  eq(await w.caps(B), [0, 0, 0])
  // zákazník zkrátí A o 200 → přeplatek řetězu 200 (stejný z pohledu A i B)
  w.row(A).total_price = 1000
  eq([await w.caps(A), await w.caps(B)], [[200, 1200, 2100], [200, 0, 0]])
  // už vráceno 150 z původní platby → zbývá 50; po vrácení všeho 0 (nikdy záporně)
  w.refund('pi_o', 150)
  eq((await w.caps(A) as number[])[0], 50)
  w.refund('pi_e', 100)
  eq(await w.caps(A), [0, 950, 1850])
  // zkrácena B (levnější) → přeplatek se pozná i z A
  w.row(A).total_price = 1200; w.row(B).total_price = 1500
  eq((await w.caps(A) as number[]).slice(0, 2), [150, 1350])
})

Deno.test('řetěz výměny: doplatek zaplacený na B, tříčlenný řetěz A → B → C, platba převodem', async () => {
  // B později prodloužena s doplatkem 500 zaplaceným kartou u B
  const w = world([pi('pi_o', A, 3100), ext('pi_b', B, 500)], { bookings: [bk(A, { status: 'completed', total_price: 1200, stripe_payment_intent_id: 'pi_o' }),
    bk(B, { status: 'active', total_price: 2400, continues_booking_id: A, stripe_payment_intent_id: 'pi_b' })] })
  eq([await w.adj(A), await w.adj(B)], [{ chain: true, adjHaleru: -190000, parts: [B] }, { chain: true, adjHaleru: 190000, parts: [A] }])
  eq([await w.caps(A), await w.caps(B)], [[0, 1200, 1900], [0, 500, 0]])
  w.row(B).total_price = 2100                                    // zákazník B zkrátí o 300
  eq([await w.caps(A), await w.caps(B)], [[300, 1500, 1900], [300, 500, 0]])
  // tři části: zaplaceno 3000 na A; ceny 800 + 900 + 1300
  const t = world([pi('pi_o', A, 3000)], { bookings: [bk(A, { status: 'completed', total_price: 800, stripe_payment_intent_id: 'pi_o' }),
    bk(B, { status: 'completed', total_price: 900, continues_booking_id: A }), bk(C, { status: 'active', total_price: 1300, continues_booking_id: B })] })
  eq([(await chainOthers(t.d, A) as Row[]).map((p) => p.id), (await chainOthers(t.d, B) as Row[]).map((p) => p.id).sort(), (await chainOthers(t.d, C) as Row[]).map((p) => p.id).sort()],
    [[B, C], [A, C], [A, B]])
  eq([await t.caps(A), await t.caps(B), await t.caps(C)], [[0, 800, 2200], [0, 0, 0], [0, 0, 0]])
  t.row(C).total_price = 1000                                    // zkrácena poslední část → 300 zpět, ať se ptá kdokoli
  eq([(await t.caps(A) as number[])[0], (await t.caps(B) as number[])[0], (await t.caps(C) as number[])[0]], [300, 300, 300])
  // převod / QR: 3100 přišlo na A; strop A dřív 1900, teď 0; po zkrácení A o 200 → 200 (z A i z B)
  const q = world([], { bookings: [bk(A, { total_price: 1200, payment_method: 'bank_transfer', payment_vs: '2600001' }), bk(B, { total_price: 1900, continues_booking_id: A })],
    fio_transactions: [{ fio_id: 1, booking_id: A, amount: 3100, vs: '2600001' }] })
  const man = async (bid: string) => customerManualCapCzk(q.d, bid, Number(q.row(bid).total_price), ((await q.adj(bid)) as { adjHaleru: number }).adjHaleru / 100)
  eq([await customerManualCapCzk(q.d, A, 1200), await man(A), await man(B)], [1900, 0, 0])
  q.row(A).total_price = 1000
  eq([await man(A), await man(B)], [200, 200])
})

Deno.test('řetěz výměny: zrušená část B — vrácená částka i storno poplatek zůstávají mimo strop A; chyba čtení → nic nevracet', async () => {
  const mk = () => world([pi('pi_o', A, 3000), ext('pi_e', A, 100)], { bookings: [bk(A, { status: 'active', total_price: 1200, stripe_payment_intent_id: 'pi_e' }),
    bk(B, { status: 'cancelled', total_price: 1900, continues_booking_id: A })] })
  // B zrušena se 100 % vratkou převodem (ruční dobropis 1900): cena B „vypadla“, ale peníze za ni už odešly → A beze změny
  const w = mk()
  w.d.rows('booking_cancellations').push({ booking_id: B, refund_amount: 1900 })
  w.d.rows('invoices').push(manualCn(B, 1900))
  eq([await w.adj(A), await w.caps(A)], [{ chain: true, adjHaleru: -190000, parts: [B] }, [0, 1200, 1900]])
  // B zrušena s vratkou 50 %: 950 odešlo, 950 je storno poplatek — ten zákazník přes A nedostane
  const h = mk()
  h.d.rows('booking_cancellations').push({ booking_id: B, refund_amount: 950 })
  h.d.rows('invoices').push(manualCn(B, 950))
  eq(await h.caps(A), [0, 1200, 1900])
  // vratka storna B ještě nebyla vystavená (jen záznam storna 100 %) → peníze na ni se drží dál, přes A nejdou vrátit podruhé
  const p = mk()
  p.d.rows('booking_cancellations').push({ booking_id: B, refund_amount: 1900 })
  eq(await p.caps(A), [0, 1200, 1900])
  // storno bez záznamu o vratce a bez dobropisu → část drží celou cenu
  eq(await mk().caps(A), [0, 1200, 1900])
  // storno BEZ záznamu (hromadné zrušení / Stripe), vratka 950 doložená dobropisem po stornu → drží se cena − dobropis;
  // dřív celá cena + odečtený dobropis = strop A o 950 nižší (obsluha 250 místo 1200)
  const n = mk()
  n.row(B).cancelled_at = '2026-12-16T10:00:00Z'
  n.d.rows('invoices').push({ ...manualCn(B, 950), created_at: '2026-12-16T10:00:05Z' })
  eq(await n.caps(A), [0, 1200, 1900])
  // dobropis z doby PŘED stornem (zkrácení B: cena už je nižší) vratkou storna není — se záznamem storna 100 % bez dobropisu se drží dál
  const o = mk()
  o.row(B).cancelled_at = '2026-12-16T10:00:00Z'
  o.d.rows('booking_cancellations').push({ booking_id: B, refund_amount: 1900 })
  o.d.rows('invoices').push({ ...manualCn(B, 300), created_at: '2026-12-10T10:00:00Z' })
  eq((await o.caps(A) as number[]).slice(0, 2), [0, 900])
  // Stripe neodpovídá / chyba čtení řetězu → error (zákazník → obsluha, obsluha → zkusit znovu), nikdy „0 = není řetěz“
  const e = mk()
  e.stripeDown(true)
  eq('error' in (await e.adj(A)), true)
  const bad = { from: (t: string) => t === 'bookings'
    ? { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: { code: '57014', message: 'statement timeout' } }) }) }) }
    : e.d.from(t) }
  eq([await chainOthers(bad, A), staffChainCapHaleru(5000, { chain: false, adjHaleru: -999 }), staffChainCapHaleru(5000, { chain: true, adjHaleru: 700 }),
    staffChainCapHaleru(5000, { chain: true, adjHaleru: -9000 })], [{ error: 'statement timeout' }, 5000, 5000, 0])
})

Deno.test('řetěz výměny: text pro obsluhu jmenuje, která část drží kolik a proč', () => {
  const t = chainHeldText([
    { id: '00000002-2222-4333-8444-5555555555aa', priceHaleru: 190000, heldHaleru: 190000, why: 'active', issuedCzk: null, backCzk: null },
    { id: '00000003-2222-4333-8444-5555555555bb', priceHaleru: 100000, heldHaleru: 30000, why: 'cancelled', issuedCzk: 700, backCzk: 700 },
    { id: '00000004-2222-4333-8444-5555555555cc', priceHaleru: 50000, heldHaleru: 50000, why: 'cancelled_no_record', issuedCzk: 0, backCzk: null },
    { id: '00000005-2222-4333-8444-5555555555dd', priceHaleru: 50000, heldHaleru: 0, why: 'cancelled', issuedCzk: 500, backCzk: 500 },
  ])
  for (const rx of [/#555555AA platí \(není zrušená\) a drží svou cenu 1900 Kč/, /#555555BB je zrušená — storno jí vrací 700 Kč z ceny 1000 Kč.*drží 300 Kč/,
    /#555555CC je zrušená BEZ záznamu o stornu.*= 500 Kč/]) if (!rx.test(t)) throw new Error(`chybí ${rx}: ${t}`)
  if (/555555DD/.test(t)) throw new Error('část, která nic nedrží, se nejmenuje')
})
