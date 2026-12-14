// ===== _tests/sub_r2_paths_test.ts =====
// Předplatné kolo 2 — okolní cesty: platba přes rezervaci hrazenou předplatným (R1 1), `sub_not_revived` u rezervace
// i objednávky (P13 C2, F3), předvyplnění protokolu z kiosku (C7), vratky a storno text (D), smlouva (A6/E5),
// poznámka v nájemní smlouvě, kanál krypto platby z appky (R2 11), veřejné API bez SQL předplatného.
Deno.env.set('SUPABASE_URL', 'http://local.test')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'svc')
Deno.env.set('STRIPE_SECRET_KEY', Deno.env.get('STRIPE_SECRET_KEY') || 'sk_test_dummy')
import { bookingPaidBySubscription, refundCardPaidOverSubscription, refundNotRevivedBooking } from '../_shared/subscription/paid-over.ts'
import { subOrderOutcome } from '../_shared/subscription/orders.ts'
import { parseRefundNote } from '../_shared/subscription/refund.ts'
import { BUILTIN_CONTRACT_HTML, contractVars, fillContract } from '../_shared/subscription/contract.ts'
import { subscriberDeliveryAfterCreate, subscriptionFaq, subscriptionPromptBlock } from '../_shared/subscription/public-info.ts'
import { isSubOrder, subNotRevived, subOrderCardCheckout, subOrderGate, subOrderRefusal } from '../process-payment/sub-order-card.ts'
import { cryptoSource } from '../process-payment/crypto-change.ts'
import { loadSubBooking, manualCapCzk, subscriptionFloorCzk, subscriptionNothingPaid } from '../process-refund/sub-floor.ts'
import { prefillPayload, wantsPrefill, writePrefill } from '../submit-handover-protocol/prefill.ts'
import { subCancelKind, withSubCancelNote } from '../send-cancellation-email/subscription-note.ts'
import { placeSubNote, renderSubNote, subscriptionNote } from '../generate-document/subscription-note.ts'
import { rebindRefusal, switchRefusal } from '../subscription-checkout/switch.ts'
import { FakeDb } from './fake-supabase.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>
const realFetch = globalThis.fetch
let posts: Array<{ url: string; body: Row }> = []
function net(refundOk = true) {
  posts = []
  globalThis.fetch = ((u: string, i: Row) => {
    posts.push({ url: String(u), body: JSON.parse(String(i?.body || '{}')) })
    const fail = String(u).includes('/process-refund') && !refundOk
    return Promise.resolve(new Response(fail ? '{"success":false,"error":"stripe_down"}' : '{"success":true}', { status: fail ? 500 : 200 }))
  }) as unknown as typeof fetch
}
function restore() { globalThis.fetch = realFetch }
const B1 = '11111111-1111-4111-8111-111111111111', O1 = '22222222-2222-4222-8222-222222222222'

Deno.test('R1-1: karta zaplacená přes rezervaci, kterou mezitím potvrdilo předplatné → celá vratka právě jednou', async () => {
  net()
  try {
    const d = new FakeDb({ bookings: [{ id: B1, payment_status: 'paid', payment_method: 'subscription', subscription_id: 's1' },
      { id: 'b2', payment_status: 'paid', payment_method: 'card', subscription_id: 's1' }, { id: 'b3', payment_status: 'paid', payment_method: 'subscription', subscription_id: null }], debug_log: [] })
    eq([await bookingPaidBySubscription(d, B1), await bookingPaidBySubscription(d, 'b2'), await bookingPaidBySubscription(d, 'b3'), await bookingPaidBySubscription(d, 'nic')],
      [true, false, false, false])
    const refunds: Row[] = []
    let md: Row = { type: 'booking', booking_id: B1 }
    const stripe = { refunds: { create: (p: Row, o?: Row) => { refunds.push({ ...p, key: o?.idempotencyKey }); return Promise.resolve({ id: 're_1' }) } },
      paymentIntents: { retrieve: (id: string) => Promise.resolve({ id, amount: 520000, metadata: md as Record<string, string> }) } }
    eq(await refundCardPaidOverSubscription(d, stripe, { bookingId: B1, piId: 'pi_dup', via: 'webhook' }), true)
    eq([refunds.length, refunds[0].payment_intent, refunds[0].key], [1, 'pi_dup', 'mg-dup-pi_dup'])
    // druhé doručení téže události → zámek, žádná druhá vratka
    eq([await refundCardPaidOverSubscription(d, stripe, { bookingId: B1, piId: 'pi_dup', via: 'webhook' }), refunds.length], [true, 1])
    // rezervace placená kartou (doplatek dnů navíc) → sem nepatří; doplatek úpravy u rezervace z předplatného se nevrací
    eq(await refundCardPaidOverSubscription(d, stripe, { bookingId: 'b2', piId: 'pi_x', via: 'webhook' }), false)
    md = { type: 'extension', booking_id: B1 }
    eq([await refundCardPaidOverSubscription(d, stripe, { bookingId: B1, piId: 'pi_ext', via: 'webhook' }), refunds.length], [false, 1])
    // platba s přibalenou objednávkou e-shopu → jen obsluha, nic se nevrací samo
    md = { type: 'booking', booking_id: B1, shop_order_id: O1 }
    eq([await refundCardPaidOverSubscription(d, stripe, { bookingId: B1, piId: 'pi_bundle', via: 'webhook' }), refunds.length], [true, 1])
    eq(posts.filter((p) => p.url.includes('/send-email')).length, 2, 'obsluha ví o obou případech')
    // SQL předplatného nenasazené (sloupec chybí) → dnešní chování
    const old = new FakeDb({ bookings: [{ id: B1, payment_status: 'paid', payment_method: 'subscription' }] }); old.missingCols.add('subscription_id')
    eq(await bookingPaidBySubscription(old, B1), false)
  } finally { restore() }
})

Deno.test('C2: sub_not_revived u rezervace — PI se uloží, vratka celé částky přes process-refund; selhání → obsluha (jednou)', async () => {
  net()
  try {
    const d = new FakeDb({ bookings: [{ id: B1, total_price: 3200, stripe_payment_intent_id: null, status: 'cancelled' }], debug_log: [] })
    eq(await refundNotRevivedBooking(d, { bookingId: B1, piId: 'pi_late', sessionId: 'cs_1', code: 'sub_ended', via: 'webhook' }), true)
    const r = posts.find((p) => p.url.includes('/process-refund'))!
    eq([d.rows('bookings')[0].stripe_payment_intent_id, r.body.amount, r.body.reason, r.body.booking_id, posts.some((p) => p.url.includes('/send-email'))],
      ['pi_late', 3200, 'subscription_late_payment', B1, false])
    net(false)
    eq(await refundNotRevivedBooking(d, { bookingId: B1, piId: 'pi_late', code: 'sub_ended', via: 'webhook' }), false)
    const m = posts.find((p) => p.url.includes('/send-email'))!
    eq([String(m.body.subject).includes('vratka pozdní platby se nepodařila'), String(m.body.idempotency_key).startsWith('sub-notrev-' + B1)], [true, true])
    const res = subNotRevived({ success: false, error: 'sub_not_revived', code: 'sub_ended', refund_dispatched: true }, B1)
    eq([res.status, await res.json()], [409, { success: false, error: 'sub_not_revived', code: 'sub_not_revived', reason: 'sub_ended', booking_id: B1, refund_dispatched: true, new_status: 'cancelled' }])
  } finally { restore() }
})

Deno.test('F3 / R2-5: objednávka předplatného přes process-payment — odmítnutí sub_not_revived, převod a krypto dosavadní cestou', async () => {
  const order = { id: O1, subscription_id: 's1', subscription_purpose: 'renewal', payment_status: 'pending', status: 'new', total: 16450 }
  const d = new FakeDb({ subscriptions: [{ id: 's1', status: 'ended' }], shop_orders: [order] })
  eq([isSubOrder(order), isSubOrder({ id: 'x' }), isSubOrder(null)], [true, false, false])
  d.rpcs.subscription_create_order = () => ({ data: { success: false, error: 'sub_not_revived', code: 'sub_ended' }, error: null })
  const no = await subOrderGate(d, order, { locale: 'cs' }, { pay_method: 'bank', source: 'web' })
  eq([no!.status, await no!.json()], [409, { success: false, error: 'sub_not_revived', code: 'sub_not_revived', reason: 'sub_ended', order_id: O1 }])
  // oživení možné → převod / krypto pokračují dosavadní cestou (null); SQL vrátí jinou objednávku → klient se dozví, kterou platit
  d.rpcs.subscription_create_order = () => ({ data: { success: true, order_id: O1, amount: 16450 }, error: null })
  eq([await subOrderGate(d, order, {}, { pay_method: 'crypto' }), await subOrderRefusal(d, order, 'card')], [null, null])
  d.rpcs.subscription_create_order = () => ({ data: { success: true, order_id: 'jina', order_number: 'OBJ-2', amount: 17000 }, error: null })
  eq((await (await subOrderRefusal(d, order, 'bank'))!.json()).code, 'order_changed')
  // běžící předplatné / první nákup → bez dotazu do SQL; funkce chybí (SQL nenasazené) → rozhodne až připsání platby
  d.rows('subscriptions')[0].status = 'active'
  d.rpcs.subscription_create_order = () => { throw new Error('nemá se volat') }
  eq(await subOrderRefusal(d, order, 'bank'), null)
  d.rows('subscriptions')[0].status = 'ended'
  delete d.rpcs.subscription_create_order
  eq(await subOrderRefusal(d, order, 'bank'), null)
  // karta: zaplacená / zrušená / pod minimem se odmítne dřív, než se sáhne na Stripe
  const codes: string[] = []
  for (const o of [{ ...order, payment_status: 'paid' }, { ...order, status: 'cancelled' }, { ...order, total: 10 }]) {
    codes.push((await (await subOrderCardCheckout(d, { order: o, locale: 'cs', origin: '' })).json()).code)
  }
  eq(codes, ['already_paid', 'wrong_status', 'below_minimum'])
})

Deno.test('C2: výsledek zaplacené objednávky — applied / revived / not_revived; cizí objednávka a chybějící SQL = null', async () => {
  const d = new FakeDb({ shop_orders: [{ id: O1, subscription_id: 's1', subscription_purpose: 'renewal' }, { id: 'o2' }], subscription_refunds: [], subscription_events: [] })
  eq([(await subOrderOutcome(d, O1))!.state, await subOrderOutcome(d, 'o2')], ['applied', null])
  d.rows('subscription_events').push({ id: 1, subscription_id: 's1', type: 'revived', data: { order_id: O1 } })
  eq((await subOrderOutcome(d, O1))!.state, 'revived')
  // přeplatek (`overpayment`) není „neobnoveno“ (FS6b); odmítnutá platba ano — důvod je až ZA dvojtečkou poznámky (FS6a)
  d.rows('subscription_refunds').push({ id: 'r0', order_id: O1, status: 'pending', reason: 'overpayment', note: 'revive_overpaid' })
  eq((await subOrderOutcome(d, O1))!.state, 'revived')
  d.rows('subscription_refunds').push({ id: 'r1', order_id: O1, status: 'pending', reason: 'late_payment', note: 'sub_not_revived:blocked' })
  const no = (await subOrderOutcome(d, O1))!
  eq([no.state, no.error, no.code], ['not_revived', 'sub_not_revived', 'blocked'])
  // zdroj pravdy = výsledek zapsaný SQL na objednávku (`_sub_order_apply` → subscription_meta.applied / result)
  const o = d.rows('shop_orders')[0]
  o.subscription_meta = { plan: 'start', applied: false, result: { success: false, error: 'sub_not_revived', code: 'auto_renew_off', refund_id: 'r1' } }
  eq(await subOrderOutcome(d, O1), { subscription_id: 's1', purpose: 'renewal', state: 'not_revived', error: 'sub_not_revived', code: 'auto_renew_off' })
  o.subscription_meta = { applied: false, result: { success: false, error: 'renewal_already_paid', refund_id: 'r2' } }
  eq(await subOrderOutcome(d, O1), { subscription_id: 's1', purpose: 'renewal', state: 'not_revived', error: 'renewal_already_paid', code: null })
  o.subscription_meta = { applied: true, result: { success: true, revived: true, status: 'active' } }
  d.rows('subscription_events').length = 0
  eq((await subOrderOutcome(d, O1))!.state, 'revived')
  o.subscription_meta = { applied: true, result: { success: true, renewal_paid: true, revived: false } }
  eq((await subOrderOutcome(d, O1))!.state, 'applied')
  o.subscription_meta = { applied: false, result: { success: false, error: 'not_found' } }                  // SQL platbu nezapsalo ani nevrátilo
  eq([(await subOrderOutcome(d, O1))!.state, (await subOrderOutcome(d, O1))!.error], ['unknown', 'not_found'])
  // první koupě se „obnovením“ nenazývá, ani když šla cestou obnovy vypršelé koupě
  Object.assign(o, { subscription_purpose: 'annual', subscription_meta: { applied: true, result: { success: true, revived: true } } })
  eq((await subOrderOutcome(d, O1))!.state, 'applied')
  eq([parseRefundNote('inv:in_1 sub_not_revived:withdrawn · Stripe vratka 100 Kč'), parseRefundNote('renewal_already_paid'), parseRefundNote(null)],
    [{ invoice: 'in_1', error: 'sub_not_revived', code: 'withdrawn' }, { invoice: null, error: 'renewal_already_paid', code: null }, { invoice: null, error: '', code: null }])
  const old = new FakeDb({ shop_orders: [{ id: O1 }] }); old.missingCols.add('subscription_id')
  eq(await subOrderOutcome(old, O1), null)
})

Deno.test('B3: přechod na měsíční platbu a nová karta — kódy odmítnutí', () => {
  const s = { status: 'active', billing: 'annual' }
  eq([switchRefusal(null, null), switchRefusal(s, null), switchRefusal({ ...s, billing: 'monthly' }, null), switchRefusal({ ...s, status: 'suspended' }, null),
    switchRefusal({ ...s, overdue_since: '2027-01-01' }, null), switchRefusal({ ...s, status: 'ended' }, null),
    switchRefusal({ ...s, next_billing: 'monthly', next_pay_channel: 'card' }, null), switchRefusal({ ...s, renewal_paid_at: '2027-01-01' }, null),
    switchRefusal(s, { can_switch_monthly: false }), switchRefusal(s, { can_switch_monthly: true })],
    ['sub_none', null, 'not_annual', 'sub_payment_overdue', 'sub_payment_overdue', 'wrong_status', 'already_monthly', 'wrong_status', 'wrong_status', null])
  const m = { status: 'active', billing: 'monthly' }
  eq([rebindRefusal(null, false), rebindRefusal(m, false), rebindRefusal(m, true), rebindRefusal({ ...m, billing: 'annual' }, false), rebindRefusal({ ...m, status: 'ended' }, false)],
    ['sub_none', null, 'card_active', 'not_monthly', 'wrong_status'])
})

Deno.test('C7: předvyplnění protokolu z kiosku — jen přistavení ze samoobsluhy, zapíše se jednou, bez SQL beze změny', async () => {
  const d = new FakeDb({ bookings: [{ id: B1, handover_prefill: null, handover_prefilled_at: null, handover_protocol_filled_at: null }] })
  const b = d.rows('bookings')[0]
  eq(await wantsPrefill(d, b, false), false, 'funkce _is_self_service_delivery chybí → běžný podpis')
  d.rpcs._is_self_service_delivery = (a) => ({ data: a.p_booking_id === B1, error: null })
  eq([await wantsPrefill(d, b, false), await wantsPrefill(d, b, true), await wantsPrefill(d, { id: B1 }, false)], [true, false, false])
  const at = new Date('2027-05-01T08:00:00Z')
  const p = prefillPayload({ checks: { tires: true }, notes: 'ok', mileage: '12345', accessories: ['kufr'], signature: 'data:…' }, 12345, at, 'dev1')
  eq(p, { form: { checks: { tires: true }, damage: { checked: false, desc: '' }, notes: 'ok', mileage: '12345', accessories: ['kufr'] },
    mileage: 12345, signed_at: '2027-05-01T08:00:00.000Z', by: 'kiosk', device_id: 'dev1' })
  eq(await writePrefill(d, B1, p, at.toISOString()), { state: 'prefilled' })
  eq([await writePrefill(d, B1, { ...p, mileage: 1 }, 'x'), (b.handover_prefill as Row).mileage, b.handover_protocol_filled_at, 'mileage_start' in b],
    [{ state: 'already' }, 12345, null, false])
})

Deno.test('D: vratka u výpůjčky z předplatného — mez = zaplacené dny navíc, nic nezaplaceno → žádná vratka, strop ruční vratky', async () => {
  const d = new FakeDb({ bookings: [{ id: B1, subscription_id: 's1', subscription_extra_paid: 1800, total_price: 2300, payment_method: 'card' },
    { id: 'b0', subscription_id: 's1', subscription_extra_paid: 0, total_price: 0, payment_method: 'subscription' }, { id: 'bn', subscription_id: null, total_price: 5000 }],
    invoices: [] })
  const sub = await loadSubBooking(d, B1), zero = await loadSubBooking(d, 'b0')
  eq([subscriptionFloorCzk(sub), subscriptionFloorCzk(zero), subscriptionFloorCzk(await loadSubBooking(d, 'bn'))], [1800, 0, null])
  eq([await subscriptionNothingPaid(d, 'b0', zero), await subscriptionNothingPaid(d, B1, sub), await subscriptionNothingPaid(d, 'bn', null)], [true, false, false])
  d.rows('invoices').push({ id: 'i1', booking_id: 'b0', type: 'payment_receipt', status: 'issued', total: 500 })
  eq(await subscriptionNothingPaid(d, 'b0', zero), false, 'k rezervaci něco přišlo → běžná cesta')
  eq([manualCapCzk(null, 0, true), manualCapCzk(null, 0, false), manualCapCzk(700, 0, true), manualCapCzk(null, 2300, false)], [0, null, 700, 2300])
  const old = new FakeDb({ bookings: [{ id: B1, total_price: 100 }] }); old.missingCols.add('subscription_id')
  eq(await loadSubBooking(old, B1), null)
})

Deno.test('D: storno e-mail — z předplatného bez platby žádná věta o vratce, s doplatkem 100 %, předplatitel zdarma; jinak beze změny', () => {
  eq([subCancelKind({ subscription_id: 's1' }, 0), subCancelKind({ subscription_id: 's1' }, 1800), subCancelKind({ modification_history: [{ free_cancel: true }] }, 5000),
    subCancelKind({ modification_history: [{ free_cancel: true }] }, 0), subCancelKind({ modification_history: [] }, 5000), subCancelKind(null, 1)],
    [{ kind: 'zero' }, { kind: 'full' }, { kind: 'free_cancel' }, null, null, null])
  const html = '<p>Rezervace č. AB12CD34 byla zrušena.</p><p>Na shledanou</p>'
  const cs = withSubCancelNote(html, { kind: 'zero' }, 'cs', 'AB12CD34')
  eq([cs.indexOf('nic jsme vám za ni neúčtovali') > cs.indexOf('AB12CD34'), cs.indexOf('nic jsme vám') < cs.indexOf('Na shledanou'), withSubCancelNote(cs, { kind: 'zero' }, 'cs', 'AB12CD34') === cs,
    withSubCancelNote(html, null, 'cs', 'AB12CD34') === html, withSubCancelNote(html, { kind: 'full' }, 'de', '').endsWith('vollständig.</p>')], [true, true, true, true, true])
  for (const l of ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']) for (const k of ['zero', 'full', 'free_cancel'] as const) {
    if (withSubCancelNote('<p>x</p>', { kind: k }, l, '').length < 40) throw new Error(`chybí text ${l}/${k}`)
  }
})

Deno.test('A6/E5: smlouva — měsíční i roční varianta se vyplní celá (žádné {{…}}), poskytovatel doslova; poznámka v nájemní smlouvě', async () => {
  const sub = { id: 's1', number: 'PP-2027-0001', plan_name: 'Plus', plan_code: 'plus', billing: 'monthly', monthly_price: 1490, annual_price: 16450,
    starts_at: '2027-04-01', ends_at: '2028-03-31', created_at: '2027-03-20T10:00:00Z', days_total: 12, pay_channel: 'card' }
  const prof = { full_name: 'Jan Novák', email: 'jan@example.com', phone: '+420 600 000 000', street: 'Dlouhá 1', city: 'Praha', zip: '110 00' }
  for (const billing of ['monthly', 'annual']) {
    const html = fillContract(BUILTIN_CONTRACT_HTML, billing, contractVars({ ...sub, billing }, prof))
    eq([/\{\{|\}\}/.test(html), /data-only=/.test(html), html.includes('MotoGo24 s.r.o.'), html.includes('29909864'), html.includes('Mezná 9, 393 01 Mezná'), html.includes('vložka 36876'),
      html.includes('Jan Novák'), html.includes('PP-2027-0001'), html.length > 5000], [false, false, true, true, true, true, true, true, true], billing)
  }
  eq(fillContract('<p data-only="monthly">M {{a}}</p><p data-only="annual">R</p><p>{{nezname}} {{ a }}</p>', 'annual', { a: '1' }), '<p>R</p><p> 1</p>')
  const sql = await Deno.readTextFile(new URL('../../../.claude/plan-krypto-predplatne/sql-navrhy/p17_smlouvy.sql', import.meta.url))
  const body = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
  eq([body.includes("'subscription_contract'"), body.includes('data-only="monthly"'), body.includes('data-only="annual"'), body.includes('rental_contract_subscription_note'),
    body.includes('MotoGo24 s.r.o.'), /\{\{\s*company_/.test(body)], [true, true, true, true, true, false])
  // nájemní smlouva / předávací protokol výpůjčky z předplatného: „hrazeno předplatným“ + jen dny navíc, přistavení, doplňky
  const b = { id: B1, subscription_id: 's1', start_date: '2027-05-01', end_date: '2027-05-04', subscription_extra_days: 1, subscription_extra_paid: 1800, delivery_fee: 500, extras_price: 0, total_price: 2300 }
  for (const l of ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk']) {
    const n = renderSubNote(b, sub, l)
    eq([/\{\{/.test(n), n.includes('Plus'), n.includes('PP-2027-0001'), n.includes('2 300')], [false, true, true, true], l)
  }
  eq(renderSubNote(b, sub, 'cs', '<p>{{sub_plan_name}} / {{sub_covered_days}} + {{sub_extra_days}}</p>'), '<p>Plus / 3 + 1</p>')
  // dny navíc odpuštěné obsluhou (P12c §10): subscription_extra_days = zaplacené + odpuštěné → na smlouvě jen placené, odpuštěné mezi krytými
  const T = '{{sub_covered_days}}+{{sub_extra_days}}'
  eq([renderSubNote({ ...b, subscription_extra_days: 3, subscription_extra_waived: 2 }, sub, 'cs', T), renderSubNote({ ...b, subscription_extra_days: 2, subscription_extra_waived: 2 }, sub, 'cs', T),
    renderSubNote({ ...b, subscription_extra_days: 1, subscription_extra_waived: 5 }, sub, 'cs', T), renderSubNote({ ...b, subscription_extra_waived: null }, sub, 'cs', T),
    renderSubNote({ ...b, subscription_extra_days: 3, subscription_extra_waived: 2 }, sub, 'en').includes(': 1 —')], ['3+1', '4+0', '4+0', '3+1', true])
  eq([placeSubNote('<h1>Smlouva</h1><p>a</p>', '<i>n</i>'), placeSubNote('<p>{{subscription_note}}</p>', ''), placeSubNote('<p>a</p>', '')],
    ['<h1>Smlouva</h1>\n<i>n</i><p>a</p>', '<p></p>', '<p>a</p>'])
  const d = new FakeDb({ subscriptions: [{ id: 's1', number: 'PP-2027-0001', plan_name: 'Plus' }], document_templates: [] })
  eq([(await subscriptionNote(d, b, 'rental_contract', 'cs')).includes('Plus'), await subscriptionNote(d, b, 'vop', 'cs'), await subscriptionNote(d, { ...b, subscription_id: null }, 'rental_contract', 'cs'),
    await subscriptionNote(new FakeDb({}), b, 'rental_contract', 'cs')], [true, '', '', ''])
})

Deno.test('R2-11 + veřejné API: kanál krypto platby z appky; bez SQL předplatného se nic nemění', async () => {
  eq([cryptoSource({ source: 'app_ios' }, false), cryptoSource({ source: 'app' }, false), cryptoSource({}, false), cryptoSource({ crypto_source: 'app_ios', source: 'app' }, false),
    cryptoSource({ source: 'app_ios' }, true), cryptoSource({ source: 'hack' }, false)], ['app_ios', 'app', 'app', 'app_ios', 'web', 'app'])
  const none = new FakeDb({})
  eq([await subscriberDeliveryAfterCreate(none, B1), await subscriptionPromptBlock(none), await subscriptionFaq(none)], [{ applied: false, total: null }, '', null])
  const d = new FakeDb({ bookings: [{ id: B1, total_price: 5200 }] })
  d.rpcs.get_subscription_offer = () => ({ data: { sales_open: false, plans: [] }, error: null })
  eq([await subscriptionPromptBlock(d), await subscriptionFaq(d)], ['', null], 'prodej zavřený → AI o předplatném nemluví')
})
