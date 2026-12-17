// ===== _tests/sub_webhook_test.ts =====
// Předplatné P-2 — webhook-receiver/subscription-events.ts: nečinnost bez SQL, cizí události beze změny,
// aktivace / splátka / duplicitní Stripe předplatné / neúspěšná platba, přeskočení plateb faktur (P11b 4.4).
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

function missingSubs(db: FakeDb) {
  return { rpc: db.rpc.bind(db), from: (t: string) => t === 'subscriptions'
    ? { select: () => ({ limit: () => Promise.resolve({ data: null, error: { code: '42P01', message: 'relation "subscriptions" does not exist' } }) }) }
    : db.from(t) }
}

const stripe = () => {
  const calls: Array<[string, unknown]> = []
  return { calls,
    subscriptions: { update: (id: string, p: Row) => { calls.push(['update', [id, p]]); return Promise.resolve({}) },
      cancel: (id: string) => { calls.push(['cancel', id]); return Promise.resolve({}) } },
    invoices: { list: () => Promise.resolve({ data: [] }), voidInvoice: () => Promise.resolve({}),
      retrieve: (id: string) => Promise.resolve({ id, payment_intent: 'pi_x', amount_paid: 149000 }) },
    refunds: { create: (p: Row) => { calls.push(['refund', p]); return Promise.resolve({}) } } }
}

const inv = (o: Row = {}) => ({ id: 'in_1', subscription: 'sub_A', billing_reason: 'subscription_create', amount_paid: 149000, amount_due: 149000,
  currency: 'czk', status_transitions: { paid_at: 1765000000 }, subscription_details: { metadata: { mg_sub_id: 's1' } }, ...o })
const evt = (type: string, object: Row) => ({ id: 'evt_1', type, data: { object } })

Deno.test('sub webhook: bez SQL předplatného vše null (dnešní zpracování)', async () => {
  noNet()
  try {
    const db = new FakeDb({})
    const sb = missingSubs(db)
    eq(await handleSubscriptionEvent(sb, stripe(), evt('invoice.paid', inv())), null)
    eq(await handleSubscriptionEvent(sb, stripe(), evt('payment_intent.succeeded', { id: 'pi', invoice: 'in_1' })), null)
    eq(await handleSubscriptionEvent(sb, stripe(), evt('payment_intent.succeeded', { id: 'pi', metadata: { booking_id: 'b' } })), null)
    eq(db.calls.filter((c) => c.op === 'rpc').length, 0)
  } finally { restore() }
})

Deno.test('sub webhook: běžné platby rezervací se nedotknou DB předplatného', async () => {
  const db = new FakeDb({ subscriptions: [] })
  eq(await handleSubscriptionEvent(db, stripe(), evt('payment_intent.succeeded', { id: 'pi', metadata: { type: 'booking' } })), null)
  eq(await handleSubscriptionEvent(db, stripe(), evt('checkout.session.completed', { id: 'cs', mode: 'payment', metadata: {} })), null)
  eq(db.calls.length, 0)
})

Deno.test('sub webhook: první faktura aktivuje předplatné (karta, id Stripe předplatného, čas platby)', async () => {
  noNet()
  try {
    const db = new FakeDb({ subscriptions: [{ id: 's1', number: 'PP-1', status: 'pending', billing: 'monthly', period_no: 0 }], debug_log: [] })
    let args: Row | null = null
    db.rpcs.subscription_activate = (a) => { args = a; return { data: { success: true, status: 'active' }, error: null } }
    const r = await handleSubscriptionEvent(db, stripe(), evt('invoice.paid', inv()))
    eq(r?.status, 200)
    eq([args!.p_id, args!.p_method, args!.p_amount, args!.p_stripe_invoice_id, args!.p_stripe_subscription_id],
      ['s1', 'card', 1490, 'in_1', 'sub_A'])
    eq(args!.p_paid_at, new Date(1765000000 * 1000).toISOString())
  } finally { restore() }
})

Deno.test('sub webhook: splátka → subscription_record_payment; přechodná chyba RPC → 500 (Stripe zopakuje)', async () => {
  noNet()
  try {
    const db = new FakeDb({ subscriptions: [{ id: 's1', number: 'PP-1', status: 'active', billing: 'monthly', period_no: 1,
      installments_paid: 3, stripe_subscription_id: 'sub_A' }], debug_log: [] })
    let kind = ''
    db.rpcs.subscription_record_payment = (a) => { kind = String(a.p_kind); return { data: { success: true }, error: null } }
    const r = await handleSubscriptionEvent(db, stripe(), evt('invoice.paid', inv({ id: 'in_2', billing_reason: 'subscription_cycle' })))
    eq([r?.status, kind], [200, 'installment'])
    db.rpcs.subscription_record_payment = () => ({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } })
    const r2 = await handleSubscriptionEvent(db, stripe(), evt('invoice.paid', inv({ id: 'in_3', billing_reason: 'subscription_cycle' })))
    eq(r2?.status, 500)
  } finally { restore() }
})

Deno.test('sub webhook: druhé Stripe předplatné k témuž řádku → zrušit a vrátit kartou', async () => {
  noNet()
  try {
    const db = new FakeDb({ subscriptions: [{ id: 's1', number: 'PP-1', status: 'active', billing: 'monthly', period_no: 1,
      stripe_subscription_id: 'sub_A' }], subscription_refunds: [], subscription_payments: [], debug_log: [] })
    db.rpcs._sub_event = () => ({ data: true, error: null })
    const st = stripe()
    const r = await handleSubscriptionEvent(db, st, evt('invoice.paid', inv({ id: 'in_9', subscription: 'sub_B' })))
    eq(r?.status, 200)
    eq(st.calls.some((c) => c[0] === 'cancel' && c[1] === 'sub_B'), true)
    const ref = db.rows('subscription_refunds')[0]
    eq([ref.reason, ref.method, ref.amount, ref.status], ['duplicate', 'card', 1490, 'sent'])
    eq(st.calls.filter((c) => c[0] === 'refund').length, 1)
  } finally { restore() }
})

Deno.test('sub webhook: neúspěšná splátka / obnovení a ignorované platby faktur', async () => {
  noNet()
  try {
    const db = new FakeDb({ subscriptions: [{ id: 's1', number: 'PP-1', status: 'active', billing: 'annual', period_no: 1,
      stripe_subscription_id: 'sub_A' }], debug_log: [] })
    let kind = ''
    db.rpcs.subscription_payment_failed = (a) => { kind = String(a.p_kind); return { data: { success: true }, error: null } }
    await handleSubscriptionEvent(db, stripe(), evt('invoice.payment_failed', inv({ id: 'in_4', billing_reason: 'subscription_cycle' })))
    eq(kind, 'renewal')
    // platba faktury předplatného nejde do zpracování rezervací (P11b 4.4); vratka / reklamace má vlastní cestu (sub_round2_test)
    const r = await handleSubscriptionEvent(db, stripe(), evt('payment_intent.succeeded', { id: 'pi', invoice: 'in_4' }))
    eq(await r?.json(), { received: true, ignored: 'subscription_invoice_payment' })
  } finally { restore() }
})
