// ===== _tests/sub_discount_test.ts =====
// Slevové kódy a dárkové poukazy při koupi předplatného (zadání 2026-12-17): výpočty (_shared/subscription/discount.ts),
// sleva ve Stripe (discount-sync.ts), doklad na 0 Kč ve webhooku, doklad se slevou, e-mail a texty odmítnutí.
// Hlavní pravidlo nasazení: bez SQL slev (chybí sloupce `discount_*`) a pro předplatné bez kódu se NIC nemění.
import { addMonths, checkoutDiscount, discountOn, firstDue, instalment, leadingFree, nextCoupon, parseCodes, TRIAL_NOTE } from '../_shared/subscription/discount.ts'
import { loadDiscountRow, syncDiscount, zeroInvoice } from '../_shared/subscription/discount-sync.ts'
import { discountLine } from '../_shared/subscription/docs.ts'
import { invoiceInfo } from '../_shared/subscription/stripe.ts'
import { line } from '../_shared/subscription/mail.ts'
import { SUB_LANGS } from '../_shared/subscription/core.ts'
import { explain, REASON_LANGS } from '../_shared/reasons/index.ts'
import { handleSubscriptionEvent } from '../webhook-receiver/subscription-events.ts'
import { FakeDb } from './fake-supabase.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>
const realFetch = globalThis.fetch
function noNet() { globalThis.fetch = (() => Promise.resolve(new Response('{}', { status: 200 }))) as typeof fetch }
function restore() { globalThis.fetch = realFetch }

// rozpis jako z SQL _sub_discount_plan: START 4 490 Kč / měs.
const sched = (f: (seq: number) => [number, number]) => Array.from({ length: 12 }, (_, i) => {
  const [discount, rounding] = f(i + 1)
  return { seq: i + 1, list: 4490, discount, rounding, amount: Math.max(4490 - discount, 0) + rounding }
})
const PCT10 = sched(() => [449, 0])                                              // 10 % z každé splátky
const FIX6000 = sched((s) => [s === 1 ? 4490 : s === 2 ? 1510 : 0, 0])           // pevná částka přes dvě splátky
const VOUCHER10K = sched((s) => [s <= 2 ? 4490 : s === 3 ? 1020 : 0, 0])         // poukaz přes tři splátky
const CODES = [{ kind: 'promo', code: 'SUBPCT10', type: 'percent', value: 10 }]
const ROW: Row = { id: 's1', number: 'PP-1', status: 'active', billing: 'monthly', period_no: 1, installments_paid: 1, monthly_price: 4490,
  price_period: 53880, stripe_subscription_id: 'sub_A', discount_codes: CODES, discount_total: 5388, discount_schedule: PCT10, discount_period_no: 1 }

const stripe = (fail = false) => {
  const calls: Array<[string, unknown, unknown?]> = []
  return { calls,
    coupons: { create: (p: Row, o?: Row) => { calls.push(['coupon', p, o]); return fail ? Promise.reject(new Error('stripe down')) : Promise.resolve({ id: 'co_' + calls.length }) } },
    subscriptions: { update: (id: string, p: Row, o?: Row) => { calls.push(['update', [id, p], o]); return Promise.resolve({}) },
      cancel: (id: string) => { calls.push(['cancel', id]); return Promise.resolve({}) } },
    invoices: { list: () => Promise.resolve({ data: [] }), voidInvoice: () => Promise.resolve({}) },
    refunds: { create: (p: Row) => { calls.push(['refund', p]); return Promise.resolve({}) } } }
}

Deno.test('sleva: kódy z požadavku — pole i text, bez prázdných a opakování, nic se nezahazuje', () => {
  eq(parseCodes(['subpct10', ' DPSUB5000 ', '', 'SUBPCT10'], 'x1, x2;x3'), ['subpct10', 'DPSUB5000', 'x1', 'x2', 'x3'])
  eq(parseCodes(undefined, null, 5, {}), [])
  eq(parseCodes(Array.from({ length: 12 }, (_, i) => 'K' + i)).length, 12)     // strop hlídá SQL (odmítne důvodem)
})

Deno.test('sleva: splátka po slevě, první platba a úvodní splátky za 0 Kč — stejně jako SQL', () => {
  eq(instalment(ROW, 2), { list: 4490, amount: 4041, off: 449 })
  eq(instalment({ ...ROW, discount_schedule: FIX6000 }, 2), { list: 4490, amount: 2980, off: 1510 })
  eq(instalment({ ...ROW, discount_schedule: FIX6000 }, 3), { list: 4490, amount: 4490, off: 0 })
  // dorovnání na 15 Kč kartou: splátka 10 Kč → 15 Kč
  eq(instalment({ ...ROW, discount_schedule: sched((s) => [s === 1 ? 4480 : 0, s === 1 ? 5 : 0]) }, 1), { list: 4490, amount: 15, off: 4475 })
  // další období / předplatné bez kódu → běžná splátka
  eq(instalment({ ...ROW, period_no: 2 }, 2).amount, 4490); eq(discountOn({ ...ROW, period_no: 2 }), false)
  eq(instalment({ ...ROW, discount_schedule: null, discount_total: 0 }, 2).amount, 4490)
  eq(firstDue({ ...ROW, status: 'pending', period_no: 0, discount_schedule: FIX6000 }), 0)
  eq(firstDue({ ...ROW, billing: 'annual', price_period: 49570, discount_schedule: [{ seq: 1, list: 49570, discount: 4957, rounding: 0, amount: 44613 }] }), 44613)
  eq(firstDue({ billing: 'annual', price_period: 49570 }), 49570)
  eq([leadingFree(PCT10), leadingFree(FIX6000), leadingFree(VOUCHER10K), leadingFree(null)], [0, 1, 2, 0])
  eq([addMonths('2026-12-17', 1), addMonths('2027-01-31', 1), addMonths('2026-12-17', 12), addMonths('2028-01-31', 1)],
    ['2027-01-17', '2027-02-28', '2027-12-17', '2028-02-29'])
})

Deno.test('sleva: Stripe Checkout — běžná cena + jednorázový kupón; splátky za 0 Kč přeskočí zkušební doba', () => {
  eq(checkoutDiscount({ first_amount: 4490 }, 'monthly'), null)                 // koupě bez kódu = dnešní postup
  eq(checkoutDiscount({ first_amount: 4490, discount_codes: [] }, 'monthly'), null)
  const a = checkoutDiscount({ first_amount: 44613, list_first: 49570, discount_codes: CODES }, 'annual')!
  eq([a.unitAmount, a.couponOff, a.trialEnd, a.label], [49570, 4957, null, 'SUBPCT10'])
  const m = checkoutDiscount({ first_amount: 4041, list_first: 4490, discount_codes: CODES, schedule: PCT10 }, 'monthly')!
  eq([m.unitAmount, m.couponOff, m.trialEnd], [4490, 449, null])
  const z = checkoutDiscount({ first_amount: 0, list_first: 4490, discount_codes: CODES, schedule: VOUCHER10K }, 'monthly', '2026-12-17')!
  eq([z.unitAmount, z.couponOff, z.leading], [4490, 0, 2])
  eq(new Date(z.trialEnd! * 1000).toISOString(), '2027-02-16T23:00:00.000Z')    // půlnoc 17. 2. 2027 v Praze = den 3. splátky
  for (const l of SUB_LANGS) if (!TRIAL_NOTE[l]) throw new Error('chybí věta pro Checkout: ' + l)
})

Deno.test('sleva: kupón DALŠÍ splátky podle počtu zaplacených; po slevě / v dalším období žádný', () => {
  eq(nextCoupon(ROW), { seq: 2, off: 449, period: 1 })
  eq(nextCoupon({ ...ROW, discount_schedule: FIX6000 }), { seq: 2, off: 1510, period: 1 })
  eq(nextCoupon({ ...ROW, discount_schedule: FIX6000, installments_paid: 2 }), null)
  eq(nextCoupon({ ...ROW, installments_paid: 12 }), null)
  eq(nextCoupon({ ...ROW, period_no: 2, installments_paid: 0 }), null)
  eq(nextCoupon({ ...ROW, billing: 'annual' }), null)
  eq(nextCoupon({ ...ROW, discount_codes: [] }), null)
})

Deno.test('sleva ve Stripe: nastaví kupón další splátky, po poslední zlevněné slevu smaže; bez kódu a bez SQL nic nevolá', async () => {
  const db = new FakeDb({ subscriptions: [{ ...ROW }], debug_log: [] })
  let st = stripe()
  eq(await syncDiscount(db, st, 's1'), 'set')
  const [c, u] = st.calls
  eq([c[0], (c[1] as Row).amount_off, (c[1] as Row).currency, (c[1] as Row).duration, (c[1] as Row).max_redemptions], ['coupon', 44900, 'czk', 'once', 1])
  eq((c[2] as Row).idempotencyKey, 'sub-disc-s1-1-2-44900')
  eq(u[1], ['sub_A', { discounts: [{ coupon: 'co_1' }] }])
  // pevná částka dočerpaná druhou splátkou → třetí už bez slevy
  db.rows('subscriptions')[0].discount_schedule = FIX6000; db.rows('subscriptions')[0].installments_paid = 2
  st = stripe(); eq(await syncDiscount(db, st, 's1'), 'cleared'); eq(st.calls, [['update', ['sub_A', { discounts: '' }], undefined]])
  // další období: sleva dávno spotřebovaná → žádné volání Stripe
  db.rows('subscriptions')[0].period_no = 2
  st = stripe(); eq(await syncDiscount(db, st, 's1'), 'none'); eq(st.calls.length, 0)
  // předplatné bez kódu
  const plain = new FakeDb({ subscriptions: [{ ...ROW, discount_codes: null, discount_schedule: null, discount_total: 0 }], debug_log: [] })
  st = stripe(); eq(await syncDiscount(plain, st, 's1'), 'none'); eq(st.calls.length, 0)
  // SQL slev není nasazené (sloupec chybí) → řádek „bez slevy“, žádné volání Stripe, žádná chyba
  const old = new FakeDb({ subscriptions: [{ ...ROW }], debug_log: [] })
  old.missingCols.add('discount_codes')
  eq(await loadDiscountRow(old, 's1'), null)
  st = stripe(); eq(await syncDiscount(old, st, 's1'), 'none'); eq(st.calls.length, 0)
  // Stripe neodpovídá → 'error' (splátka se strhne plná a SQL rozdíl vrátí), nic nevyhodí
  const again = new FakeDb({ subscriptions: [{ ...ROW }], debug_log: [] })
  eq(await syncDiscount(again, stripe(true), 's1'), 'error')
  eq(await syncDiscount(again, null, 's1'), 'none')
})

const zeroInv = (o: Row = {}) => ({ id: 'in_0', subscription: 'sub_N', billing_reason: 'subscription_create', amount_paid: 0, amount_due: 0, currency: 'czk',
  status_transitions: { paid_at: 1765000000 }, subscription_details: { metadata: { mg_sub_id: 's1' } }, ...o })
const evt = (type: string, object: Row) => ({ id: 'evt_1', type, data: { object } })

Deno.test('webhook: doklad na 0 Kč aktivuje koupi, jejíž první splátku pokryla sleva, a nastaví kupón další splátky', async () => {
  noNet()
  try {
    const db = new FakeDb({ subscriptions: [{ ...ROW, status: 'pending', period_no: 0, installments_paid: 0, stripe_subscription_id: null,
      discount_schedule: FIX6000, discount_total: 6000 }], debug_log: [] })
    let args: Row | null = null
    db.rpcs.subscription_activate = (a) => {
      args = a
      Object.assign(db.rows('subscriptions')[0], { status: 'active', period_no: 1, installments_paid: 1, stripe_subscription_id: a.p_stripe_subscription_id })
      return { data: { success: true, status: 'active' }, error: null }
    }
    const st = stripe()
    const r = await handleSubscriptionEvent(db, st, evt('invoice.paid', zeroInv()))
    const j = await r!.json()
    eq([r!.status, j.subscription, j.zero], [200, 'activate', true])
    eq([args!.p_id, args!.p_method, args!.p_amount, args!.p_stripe_invoice_id, args!.p_stripe_subscription_id], ['s1', 'card', 0, 'in_0', 'sub_N'])
    eq(st.calls.map((c) => c[0]), ['coupon', 'update'])
    eq((st.calls[0][1] as Row).amount_off, 151000)                              // druhá splátka 2 980 Kč = sleva 1 510 Kč
    eq(st.calls[1][1], ['sub_N', { discounts: [{ coupon: 'co_1' }] }])
  } finally { restore() }
})

Deno.test('webhook: doklad na 0 Kč se dál ignoruje u koupě bez kódu, u zkušební doby přechodu a bez SQL slev', async () => {
  noNet()
  try {
    let called = 0
    const mk = (sub: Row) => { const d = new FakeDb({ subscriptions: [sub], debug_log: [] }); d.rpcs.subscription_activate = () => { called++; return { data: { success: true }, error: null } }; return d }
    const pend = { ...ROW, status: 'pending', period_no: 0, installments_paid: 0, stripe_subscription_id: null }
    const ignored = async (d: FakeDb, inv: Row) => (await (await handleSubscriptionEvent(d, stripe(), evt('invoice.paid', inv)))!.json()).ignored
    eq(await ignored(mk({ ...pend, discount_codes: null, discount_schedule: null, discount_total: 0 }), zeroInv()), 'zero')      // bez kódu
    eq(await ignored(mk({ ...pend }), zeroInv()), 'zero')                                                                         // sleva, ale první splátka se platí
    eq(await ignored(mk({ ...pend, discount_schedule: FIX6000 }), zeroInv({ subscription_details: { metadata: { mg_sub_id: 's1', mg_purpose: 'rebind_card' } } })), 'zero')
    eq(await ignored(mk({ ...pend, discount_schedule: FIX6000 }), zeroInv({ billing_reason: 'subscription_cycle' })), 'zero')
    const old = mk({ ...pend, discount_schedule: FIX6000 }); old.missingCols.add('discount_schedule')
    eq(await ignored(old, zeroInv()), 'zero')
    eq(called, 0)
    // koupě už neplatí (zrušená, nejde obnovit) → Stripe předplatné se zastaví, aby po zkušební době nestrhávalo
    const gone = new FakeDb({ subscriptions: [{ ...pend, status: 'cancelled', discount_schedule: FIX6000 }], debug_log: [] })
    gone.rpcs.subscription_activate = () => ({ data: { success: false, error: 'sub_not_revived', code: 'other_subscription' }, error: null })
    const st = stripe()
    const z = await zeroInvoice(gone, st, gone.rows('subscriptions')[0], invoiceInfo(zeroInv()), new Date().toISOString())
    eq(z?.error, 'sub_not_revived'); eq(st.calls.some((c) => c[0] === 'cancel' && c[1] === 'sub_N'), true)
    // chyba SQL → výjimka (webhook odpoví 500 a Stripe doručí znovu)
    const bad = new FakeDb({ subscriptions: [{ ...pend, discount_schedule: FIX6000 }], debug_log: [] })
    bad.rpcs.subscription_activate = () => ({ data: null, error: { message: 'deadlock detected' } })
    eq((await handleSubscriptionEvent(bad, stripe(), evt('invoice.paid', zeroInv())))!.status, 500)
  } finally { restore() }
})

Deno.test('webhook: po zapsané splátce kartou srovná slevu ve Stripe; předplatné bez kódu beze změny', async () => {
  noNet()
  try {
    const paid = { id: 'in_2', subscription: 'sub_A', billing_reason: 'subscription_cycle', amount_paid: 404100, amount_due: 404100, currency: 'czk',
      status_transitions: { paid_at: 1765000000 }, subscription_details: { metadata: { mg_sub_id: 's1' } } }
    const run = async (sub: Row) => {
      const db = new FakeDb({ subscriptions: [sub], debug_log: [], shop_orders: [] })
      db.rpcs.subscription_record_payment = () => { db.rows('subscriptions')[0].installments_paid = 2; return { data: { success: true }, error: null } }
      const st = stripe()
      eq((await handleSubscriptionEvent(db, st, evt('invoice.paid', paid)))!.status, 200)
      return st.calls.filter((c) => c[0] === 'coupon' || (c[0] === 'update' && 'discounts' in ((c[1] as unknown[])[1] as Row)))
    }
    const withCode = await run({ ...ROW })
    eq(withCode.map((c) => c[0]), ['coupon', 'update']); eq((withCode[0][2] as Row).idempotencyKey, 'sub-disc-s1-1-3-44900')
    eq((await run({ ...ROW, discount_codes: null, discount_schedule: null, discount_total: 0 })).length, 0)
  } finally { restore() }
})

Deno.test('doklad: platba prvního období po slevě nese běžnou cenu, slevu a kód; jinak beze změny', async () => {
  const db = new FakeDb({ subscriptions: [{ ...ROW }] })
  const sub = { id: 's1' }
  eq(await discountLine(db, sub, { kind: 'installment', period_no: 1 }, 4041), { list: 4490, discount: 449, codes: CODES })
  eq(await discountLine(db, sub, { kind: 'installment', period_no: 2 }, 4490), { list: 4490, discount: 0, codes: null })     // další období
  eq(await discountLine(db, sub, { kind: 'upgrade', period_no: 1 }, 1200), { list: 1200, discount: 0, codes: null })          // doplatek tarifu
  eq(await discountLine(db, sub, { kind: 'annual', period_no: 1 }, 44613), { list: 53880, discount: 9267, codes: CODES })
  const old = new FakeDb({ subscriptions: [{ ...ROW }] }); old.missingCols.add('discount_total')
  eq(await discountLine(old, sub, { kind: 'installment', period_no: 1 }, 4041), { list: 4041, discount: 0, codes: null })     // bez SQL slev
})

Deno.test('texty: věta o slevě v e-mailu a důvody odmítnutí kódu / zrušení koupě v 8 jazycích', () => {
  for (const l of SUB_LANGS) {
    const t = line(l, '_discount_line', { discount_codes: 'SUBPCT10', discount_total: '5 388 Kč' })
    if (!t.includes('SUBPCT10') || !t.includes('5 388 Kč')) throw new Error('věta o slevě: ' + l)
  }
  const codes = ['discount_unsupported', 'slevomat_not_allowed', 'code_invalid', 'code_expired', 'code_not_yet_valid', 'code_exhausted', 'voucher_used',
    'multiple_percent', 'min_order', 'not_applicable', 'rate_limited', 'not_free', 'no_pending', 'already_paid', 'payment_in_progress', 'cancel_unsupported']
  const seen = new Set<string>()
  for (const c of codes) for (const l of REASON_LANGS) {
    const r = explain(c, l)
    if (!r.known || !r.message || /\{\w+\}/.test(r.message)) throw new Error(`důvod ${c}/${l}`)
    if (l === 'en') seen.add(r.message)
  }
  if (seen.size < 9) throw new Error('důvody odmítnutí kódu mají být rozlišené, ne jedna obecná věta: ' + seen.size)
  eq(explain('min_order', 'cs', { min: 60000 }).message, 'Tento kód platí až od částky 60000 Kč.')
  eq(explain('slevomat_not_allowed', 'de').message.includes('Slevomat'), true)
})
