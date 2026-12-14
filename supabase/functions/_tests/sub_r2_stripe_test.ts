// ===== _tests/sub_r2_stripe_test.ts =====
// Předplatné kolo 2 — Stripe: přechod na měsíční platbu (P13 B3), obnovení bez dvojího stržení (R1 6, 13, 19),
// webhook v libovolném pořadí a duplicitě, vratka / reklamace mimo systém (R1 18), zánik Stripe předplatného (R1 7).
import { chargeRenewal } from '../_shared/subscription/renewal.ts'
import { classifyInvoice, invoiceInfo, isOutOfBand } from '../_shared/subscription/stripe.ts'
import { settleOutOfBand, switchTrialEnd } from '../_shared/subscription/stripe-sync.ts'
import { handleSubscriptionEvent } from '../webhook-receiver/subscription-events.ts'
import { FakeDb } from './fake-supabase.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>
const realFetch = globalThis.fetch
let mails: Row[] = []
function noNet() { mails = []; globalThis.fetch = ((u: string, i: Row) => { try { if (String(u).includes('/send-email')) mails.push(JSON.parse(String(i?.body || '{}'))) } catch { /* */ }
  return Promise.resolve(new Response('{"success":true}', { status: 200 })) }) as unknown as typeof fetch }
function restore() { globalThis.fetch = realFetch }
const NOW = Date.parse('2027-01-10T10:00:00Z')

function stripeSub(o: Row = {}): Row {
  return { id: 'sub_A', status: 'active', metadata: {}, current_period_end: Math.floor(NOW / 1000) + 20 * 86400,
    items: { data: [{ id: 'si_1', price: { product: 'prod_1', unit_amount: 100000, recurring: { interval: 'month' } } }] }, ...o }
}
function fake(sub: Row, invoices: Record<string, Row[]> = {}) {
  const calls: Array<[string, unknown, unknown?]> = []
  return { calls,
    subscriptions: { retrieve: () => Promise.resolve(sub), list: () => Promise.resolve({ data: [sub] }),
      update: (id: string, p: Row, o?: Row) => { calls.push(['sub.update', p, o]); return Promise.resolve({ id }) },
      cancel: (id: string) => { calls.push(['sub.cancel', id]); return Promise.resolve({}) } },
    invoices: { list: (p: Row) => Promise.resolve({ data: invoices[String(p.status)] || [] }),
      pay: (id: string, p?: Row) => { calls.push(['inv.pay', id, p]); return Promise.resolve({}) },
      update: (id: string, p: Row) => { calls.push(['inv.update', id, p]); return Promise.resolve({}) },
      voidInvoice: (id: string) => { calls.push(['inv.void', id]); return Promise.resolve({}) },
      retrieve: (id: string) => Promise.resolve({ id, payment_intent: 'pi_x', amount_paid: 149000, subscription: 'sub_A' }) },
    refunds: { create: (p: Row, o?: Row) => { calls.push(['refund', p, o]); return Promise.resolve({ id: 're_1' }) }, list: () => Promise.resolve({ data: [] }) },
    charges: { retrieve: (id: string) => Promise.resolve({ id, payment_intent: 'pi_x', invoice: 'in_1' }) } }
}

Deno.test('R1-13: od 2. roku se obnovení nestrhne dvakrát — vlastní cyklus Stripe do 36 h = jen cena, žádný nový cyklus', async () => {
  const s = fake(stripeSub({ current_period_end: Math.floor(NOW / 1000) + 3600 }))
  eq(await chargeRenewal(s, 'sub_A', 3, { amount: 1200, interval: 'month' }, 0, NOW), 'waiting')
  const up = s.calls.find((c) => c[0] === 'sub.update') as [string, Row, Row]
  eq(['billing_cycle_anchor' in up[1], (up[1].metadata as Row).mg_next, 'mg_renewed' in (up[1].metadata as Row)], [false, 'renewal:3', false])
  // koncept dokladu Stripe už existuje → nic nevynucovat
  const d = fake(stripeSub(), { draft: [{ id: 'in_d', amount_due: 100000, created: Math.floor(NOW / 1000) - 60 }] })
  eq([await chargeRenewal(d, 'sub_A', 3, { amount: 1000, interval: 'month' }, 0, NOW), d.calls.length], ['paying', 0])
  // jednou na číslo období: značka mg_renewed → opakovaná událost nic nestrhne
  const a = fake(stripeSub({ metadata: { mg_renewed: '3' } }))
  eq([await chargeRenewal(a, 'sub_A', 3, { amount: 1000, interval: 'month' }, 0, NOW), a.calls.length], ['already', 0])
})

Deno.test('R1-6, R1-19: obnovení maže naplánovaný konec (cancel_at) a klíč idempotence je na pokus', async () => {
  const s = fake(stripeSub({ cancel_at: 1800000000, metadata: { mg_stop: 'scheduled_end' } }))
  eq(await chargeRenewal(s, 'sub_A', 2, { amount: 1000, interval: 'month' }, 2, NOW), 'charged')
  const up = s.calls.find((c) => c[0] === 'sub.update') as [string, Row, Row]
  eq([up[1].cancel_at, up[1].billing_cycle_anchor, (up[1].metadata as Row).mg_stop, (up[1].metadata as Row).mg_renewed, up[2].idempotencyKey],
    ['', 'now', '', '2', 'sub-renew-sub_A-2-2'])
  const p = fake(stripeSub({ cancel_at_period_end: true }))
  await chargeRenewal(p, 'sub_A', 2, { amount: 1000, interval: 'month' }, 0, NOW)
  eq(((p.calls.find((c) => c[0] === 'sub.update') as [string, Row])[1]).cancel_at_period_end, false)
  // zaniklé Stripe předplatné = definovaný výsledek (cron pak platbu vyžádá jinak)
  const g = fake(stripeSub({ status: 'canceled' }))
  eq(await chargeRenewal(g, 'sub_A', 2, { amount: 1000, interval: 'month' }, 0, NOW), 'gone')
})

Deno.test('B3: první splátka nového období — zkušební doba do prvního dne období, doklady přechodu se řadí správně', () => {
  eq(switchTrialEnd('2027-03-31', Date.parse('2027-03-01T10:00:00Z')) != null, true)
  eq(switchTrialEnd('2027-03-31', Date.parse('2027-03-30T10:00:00Z')), null, 'méně než 49 h → strhnout hned')
  const row = { id: 's1', status: 'active', billing: 'annual', period_no: 1, stripe_subscription_id: 'sub_OLD', next_pay_channel: 'card' }
  const sw = (o: Row = {}) => invoiceInfo({ id: 'in_s', subscription: 'sub_NEW', billing_reason: 'subscription_cycle', amount_paid: 100000, amount_due: 100000,
    currency: 'czk', subscription_details: { metadata: { mg_sub_id: 's1', mg_purpose: 'switch_monthly', mg_switch_period: '2' } }, ...o })
  eq(classifyInvoice(row, sw()), 'renewal', 'období ještě nepřetočeno → platba dalšího období')
  eq(classifyInvoice({ ...row, renewal_paid_at: '2027-04-01' }, sw()), 'installment')
  eq(classifyInvoice({ ...row, period_no: 2, billing: 'monthly', installments_paid: 3, stripe_subscription_id: 'sub_NEW' }, sw()), 'installment')
  eq(classifyInvoice(row, sw({ amount_paid: 0, amount_due: 0, billing_reason: 'subscription_create' })), 'ignore', 'nulový doklad zkušební doby')
})

function subDb(sub: Row, extra: Record<string, Row[]> = {}) {
  return new FakeDb({ subscriptions: [sub], debug_log: [], subscription_payments: [], subscription_refunds: [], subscription_events: [], shop_orders: [], ...extra })
}
const ANNUAL = { id: 's1', number: 'PP-1', status: 'active', billing: 'annual', period_no: 1, pay_channel: 'card', stripe_subscription_id: 'sub_OLD',
  ends_at: '2027-03-31', user_id: 'u1' }
const evt = (type: string, object: Row, id = 'evt_1') => ({ id, type, data: { object } })

Deno.test('B3 webhook: vazba karty z checkout.session.completed i z prvního dokladu (obě pořadí, opakování)', async () => {
  noNet()
  try {
    const db = subDb({ ...ANNUAL })
    const binds: Row[] = []
    db.rpcs.subscription_bind_card = (a) => { binds.push(a); db.rows('subscriptions')[0].next_pay_channel = 'card'
      return { data: { success: true, next_billing: 'monthly', next_pay_channel: 'card', already: binds.length > 1 }, error: null } }
    const st = fake(stripeSub({ id: 'sub_NEW', status: 'trialing', metadata: { mg_sub_id: 's1', mg_purpose: 'switch_monthly', mg_switch_period: '2' } }))
    const ses = { id: 'cs_1', mode: 'subscription', subscription: 'sub_NEW', customer: 'cus_1',
      metadata: { type: 'subscription', purpose: 'switch_monthly', subscription_id: 's1', prev_sub: 'sub_OLD' } }
    const r1 = await handleSubscriptionEvent(db, st, evt('checkout.session.completed', ses))
    eq(await r1?.json(), { received: true, subscription: 'switch_monthly', bind: 'bound' })
    eq([binds[0].p_id, binds[0].p_stripe_customer, binds[0].p_stripe_subscription], ['s1', 'cus_1', 'sub_NEW'])
    // dosavadní roční Stripe předplatné dostane konec (už nestrhne další rok)
    eq(st.calls.some((c) => c[0] === 'sub.update' && ((c[1] as Row).metadata as Row | undefined)?.mg_stop === 'scheduled_end'), true)
    // stejná událost podruhé = stejný výsledek, žádná chyba
    eq((await handleSubscriptionEvent(db, st, evt('checkout.session.completed', ses)))?.status, 200)
    // opačné pořadí: nejdřív doklad (0 Kč zkušební doby se nezapisuje), vazba se zapíše z dokladu první splátky
    const db2 = subDb({ ...ANNUAL })
    let bound = 0, paid: Row | null = null
    db2.rpcs.subscription_bind_card = () => { bound++; db2.rows('subscriptions')[0].next_pay_channel = 'card'; return { data: { success: true }, error: null } }
    db2.rpcs.subscription_record_payment = (a) => { paid = a; return { data: { success: true }, error: null } }
    const inv = { id: 'in_s', subscription: 'sub_NEW', customer: 'cus_1', billing_reason: 'subscription_cycle', amount_paid: 100000, amount_due: 100000, currency: 'czk',
      status_transitions: { paid_at: 1800000000 }, subscription_details: { metadata: { mg_sub_id: 's1', mg_purpose: 'switch_monthly', mg_switch_period: '2', mg_prev_sub: 'sub_OLD' } } }
    const r2 = await handleSubscriptionEvent(db2, st, evt('invoice.paid', inv))
    eq([bound, (paid as Row | null)?.p_kind, ((await r2?.json()) as Row).subscription], [1, 'renewal', 'renewal'])
  } finally { restore() }
})

Deno.test('B3 webhook: SQL vazbu odmítne → nové Stripe předplatné se zastaví, obsluha ví; chyba SQL → 500 (Stripe zopakuje)', async () => {
  noNet()
  try {
    const db = subDb({ ...ANNUAL })
    db.rpcs.subscription_bind_card = () => ({ data: { success: false, error: 'wrong_status' }, error: null })
    const st = fake(stripeSub({ id: 'sub_NEW', status: 'trialing' }))
    const ses = { id: 'cs_1', mode: 'subscription', subscription: 'sub_NEW', customer: 'cus_1', metadata: { type: 'subscription', purpose: 'switch_monthly', subscription_id: 's1' } }
    eq(((await (await handleSubscriptionEvent(db, st, evt('checkout.session.completed', ses)))?.json()) as Row).bind, 'rejected')
    eq([st.calls.some((c) => c[0] === 'sub.cancel'), mails.some((m) => String(m.subject || '').includes('kart'))], [true, true])
    db.rpcs.subscription_bind_card = () => ({ data: null, error: { message: 'deadlock detected' } })
    eq((await handleSubscriptionEvent(db, st, evt('checkout.session.completed', ses)))?.status, 500)
  } finally { restore() }
})

Deno.test('webhook: neznámé předplatné, jiná měna, doklad srovnaný mimo Stripe, chyba SQL — vždy definovaný stav', async () => {
  noNet()
  try {
    const inv = (o: Row = {}) => ({ id: 'in_1', subscription: 'sub_A', billing_reason: 'subscription_cycle', amount_paid: 100000, amount_due: 100000, currency: 'czk',
      status_transitions: { paid_at: 1800000000 }, subscription_details: { metadata: { mg_sub_id: 's1' } }, ...o })
    const st = fake(stripeSub())
    // neznámé předplatné s naší značkou → 200 + upozornění obsluze (peníze bez předplatného)
    const empty = subDb({ id: 'jiny', status: 'active' })
    eq(await (await handleSubscriptionEvent(empty, st, evt('invoice.paid', inv())))?.json(), { received: true, ignored: 'unknown_subscription' })
    eq(mails.length, 1)
    const row = { id: 's1', number: 'PP-1', status: 'active', billing: 'monthly', period_no: 1, installments_paid: 3, stripe_subscription_id: 'sub_A' }
    const db = subDb({ ...row })
    let rec = 0
    db.rpcs.subscription_record_payment = () => { rec++; return { data: { success: true }, error: null } }
    eq(((await (await handleSubscriptionEvent(db, st, evt('invoice.paid', inv({ currency: 'eur' }))))?.json()) as Row).ignored, 'non_czk')
    eq(isOutOfBand({ metadata: { mg_oob: 'installment:1' } }), true)
    eq(((await (await handleSubscriptionEvent(db, st, evt('invoice.paid', inv({ metadata: { mg_oob: 'x' } }))))?.json()) as Row).ignored, 'out_of_band')
    eq(rec, 0, 'nic z toho se nezapsalo jako platba')
    // duplicitní doručení téže zaplacené faktury: SQL vrátí already → žádný druhý úklid, 200
    db.rpcs.subscription_record_payment = () => { rec++; return { data: { success: true, already: true }, error: null } }
    eq((await handleSubscriptionEvent(db, st, evt('invoice.paid', inv())))?.status, 200)
    eq((await handleSubscriptionEvent(db, st, evt('invoice.payment_succeeded', inv(), 'evt_2')))?.status, 200)
    // neznámá chyba SQL → 500 (Stripe doručí znovu) a obsluha dostane upozornění
    db.rpcs.subscription_record_payment = () => ({ data: null, error: { message: 'could not serialize access' } })
    mails = []
    eq((await handleSubscriptionEvent(db, st, evt('invoice.paid', inv())))?.status, 500)
    eq(mails.length >= 1, true)
    // neúspěch doručený AŽ PO zaplacení téhož dokladu nic neoznačí za dlužné
    db.rows('subscription_payments').push({ id: 'p1', stripe_invoice_id: 'in_1', status: 'paid' })
    let failed = 0
    db.rpcs.subscription_payment_failed = () => { failed++; return { data: { success: true }, error: null } }
    eq(((await (await handleSubscriptionEvent(db, st, evt('invoice.payment_failed', inv())))?.json()) as Row).ignored, 'already_paid')
    eq(failed, 0)
  } finally { restore() }
})

Deno.test('C2 webhook: SQL platbu odmítne (sub_not_revived) a založí vratku → karta se vrátí hned, Stripe předplatné se zastaví; revived se propíše', async () => {
  noNet()
  try {
    const row = { id: 's1', number: 'PP-1', status: 'ended', billing: 'monthly', period_no: 1, installments_paid: 3, stripe_subscription_id: 'sub_A' }
    const db = subDb({ ...row }, { subscription_refunds: [{ id: 'r1', subscription_id: 's1', amount: 1000, method: 'card', status: 'pending', reason: 'late_payment' }] })
    db.rpcs.subscription_record_payment = () => ({ data: { success: false, error: 'sub_not_revived', code: 'blocked', refund_id: 'r1' }, error: null })
    const st = fake(stripeSub())
    const inv = { id: 'in_9', subscription: 'sub_A', billing_reason: 'subscription_cycle', amount_paid: 100000, amount_due: 100000, currency: 'czk',
      payment_intent: 'pi_9', status_transitions: { paid_at: 1800000000 }, subscription_details: { metadata: { mg_sub_id: 's1' } } }
    const j = (await (await handleSubscriptionEvent(db, st, evt('invoice.paid', inv)))?.json()) as Row
    eq([(j.result as Row).error, st.calls.filter((c) => c[0] === 'refund').length, st.calls.some((c) => c[0] === 'sub.cancel'), db.rows('subscription_refunds')[0].status],
      ['sub_not_revived', 1, true, 'sent'])
    db.rpcs.subscription_record_payment = () => ({ data: { success: true, revived: true }, error: null })
    eq(((await (await handleSubscriptionEvent(db, st, evt('invoice.paid', { ...inv, id: 'in_10' })))?.json()) as Row).revived, true)
  } finally { restore() }
})

Deno.test('R1-18: vratka / reklamace platby předplatného mimo systém → SQL + upozornění; vlastní vratka a cizí platba beze změny', async () => {
  noNet()
  try {
    const row = { id: 's1', number: 'PP-1', status: 'active', billing: 'monthly', period_no: 1, stripe_subscription_id: 'sub_A' }
    const db = subDb({ ...row }, { subscription_payments: [{ id: 'p1', subscription_id: 's1', stripe_invoice_id: 'in_1', stripe_payment_intent_id: 'pi_x', amount: 1000, kind: 'installment', status: 'paid' }] })
    const rev: Row[] = []
    db.rpcs.subscription_payment_reversed = (a) => { rev.push(a); return { data: { success: true, suspended: true }, error: null } }
    const st = fake(stripeSub())
    const ch = { id: 'ch_1', payment_intent: 'pi_x', invoice: 'in_1', amount_refunded: 100000, refunds: { data: [{ id: 're_ext', amount: 100000, metadata: {} }] } }
    eq((await handleSubscriptionEvent(db, st, evt('charge.refunded', ch)))?.status, 200)
    // klíč idempotence SQL = id vratky `re_…` (FS6c), ne id platby
    eq([rev[0].p_id, rev[0].p_kind, rev[0].p_amount, rev[0].p_stripe_invoice_id, rev[0].p_ref], ['s1', 'refund', 1000, 'in_1', 're_ext'])
    eq(mails.length, 1)
    await handleSubscriptionEvent(db, st, evt('charge.dispute.created', { id: 'dp_1', charge: 'ch_1', payment_intent: 'pi_x', amount: 100000 }))
    eq([rev.length, rev[1].p_kind, rev[1].p_ref], [2, 'dispute', 'dp_1'])
    // naše vlastní vratka (odstoupení…) → nic
    const own = { ...ch, refunds: { data: [{ id: 're_own', amount: 100000, metadata: { type: 'subscription_refund' } }] } }
    eq(await (await handleSubscriptionEvent(db, st, evt('charge.refunded', own)))?.json(), { received: true, ignored: 'own_refund' })
    // platba rezervace → null (dosavadní zpracování)
    eq(await handleSubscriptionEvent(db, st, evt('charge.refunded', { id: 'ch_b', payment_intent: 'pi_booking', metadata: { booking_id: 'b' } })), null)
    eq(rev.length, 2)
  } finally { restore() }
})

Deno.test('R1-7: Stripe předplatné zrušené zvenku → subscription_card_lost + upozornění; naše zastavení (mg_stop) nic', async () => {
  noNet()
  try {
    const db = subDb({ id: 's1', number: 'PP-1', status: 'active', billing: 'monthly', period_no: 1, stripe_subscription_id: 'sub_A' })
    const lost: Row[] = []
    db.rpcs.subscription_card_lost = (a) => { lost.push(a); return { data: { success: true }, error: null } }
    const st = fake(stripeSub())
    eq(await (await handleSubscriptionEvent(db, st, evt('customer.subscription.deleted', { id: 'sub_A', metadata: { mg_stop: 'ended' } })))?.json(),
      { received: true, subscription: 'deleted_known' })
    eq([lost.length, mails.length], [0, 0])
    const r = await handleSubscriptionEvent(db, st, evt('customer.subscription.deleted', { id: 'sub_A', metadata: { mg_sub_id: 's1' }, cancellation_details: { reason: 'payment_failed' } }))
    eq([((await r?.json()) as Row).subscription, lost[0].p_id, lost[0].p_stripe_subscription, lost[0].p_reason, mails.length], ['card_lost', 's1', 'sub_A', 'payment_failed', 1])
    // SQL funkce ještě není → stejně 200 a upozornění obsluze (nic nezapadne)
    delete db.rpcs.subscription_card_lost
    eq((await handleSubscriptionEvent(db, st, evt('customer.subscription.deleted', { id: 'sub_A', metadata: {} })))?.status, 200)
  } finally { restore() }
})

Deno.test('B5: platba převodem / kryptem srovná otevřený doklad Stripe (zaplaceno mimo) — doplatek vyššího tarifu se nedotkne', async () => {
  const st = fake(stripeSub(), { open: [{ id: 'in_up', amount_due: 50000, created: 1, metadata: { mg_upgrade: 'max' } }, { id: 'in_i', amount_due: 100000, created: 2 }] })
  const r = await settleOutOfBand(st, 'sub_A', 1000, 'installment:p1')
  eq(r.settled, ['in_i'])
  const pay = st.calls.find((c) => c[0] === 'inv.pay') as [string, string, Row]
  eq([pay[1], pay[2].paid_out_of_band], ['in_i', true])
  eq(st.calls.some((c) => c[0] === 'inv.update' && ((c[2] as Row).metadata as Row).mg_oob === 'installment:p1'), true)
  // přišlo méně než doklad → nechá být (kartu nestrháváme „napůl“)
  const st2 = fake(stripeSub(), { open: [{ id: 'in_i', amount_due: 100000, created: 2 }] })
  eq((await settleOutOfBand(st2, 'sub_A', 500, 'x')).skipped, ['in_i'])
})
