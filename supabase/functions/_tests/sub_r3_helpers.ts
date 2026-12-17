// ===== _tests/sub_r3_helpers.ts — společné pomůcky testů P13 F-K (sub_r3_card_test.ts, sub_r3_orders_test.ts) =====
// Falešná síť (e-maily, Stripe API), databáze s `_sub_event` (jedna událost na klíč) a falešný klient Stripe.
import { FakeDb } from './fake-supabase.ts'

export function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
export type Row = Record<string, unknown>
const realFetch = globalThis.fetch
export let mails: Row[] = [], stripeCalls: Array<{ url: string; auth: string }> = []
let stripeReply: (url: string) => Response = () => new Response('{"id":"cs","status":"expired"}', { status: 200 })
export function net() {
  mails = []; stripeCalls = []
  globalThis.fetch = ((u: string, i: Row) => {
    const url = String(u)
    if (url.includes('api.stripe.com')) { stripeCalls.push({ url, auth: String((i?.headers as Row | undefined)?.Authorization || '') }); return Promise.resolve(stripeReply(url)) }
    if (url.includes('/send-email')) { try { mails.push(JSON.parse(String(i?.body || '{}'))) } catch { /* */ } }
    return Promise.resolve(new Response('{"success":true}', { status: 200 }))
  }) as unknown as typeof fetch
}
export function restore() { globalThis.fetch = realFetch; stripeReply = () => new Response('{}', { status: 200 }) }
export const staff = () => mails.filter((m) => String(m.to || '').includes('info@motogo24'))
export const cust = () => mails.filter((m) => !String(m.to || '').includes('info@motogo24'))
export const evt = (type: string, object: Row) => ({ id: 'evt_1', type, data: { object } })

export const SUB = { id: 's1', number: 'PP-1', user_id: 'u1', status: 'active', billing: 'monthly', pay_channel: 'card', plan_name: 'Plus', plan_code: 'plus',
  monthly_price: 1490, period_no: 1, installments_paid: 3, paid_until: '2027-02-28', starts_at: '2026-11-01', ends_at: '2027-10-31', stripe_subscription_id: 'sub_A' }
export function db(sub: Row = {}, extra: Record<string, Row[]> = {}): FakeDb {
  const d = new FakeDb({ subscriptions: [{ ...SUB, ...sub }], profiles: [{ id: 'u1', email: 'jan@example.com', full_name: 'Jan Novák', stripe_customer_id: 'cus_1' }],
    subscription_events: [], subscription_refunds: [], subscription_payments: [], shop_orders: [], debug_log: [], ...extra })
  let seq = 100
  // SQL _sub_event: jedna událost na (předplatné, klíč)
  d.rpcs._sub_event = (a) => {
    const ev = d.rows('subscription_events')
    if (a.p_dedupe && ev.some((e) => e.subscription_id === a.p_sub && e.dedupe_key === a.p_dedupe)) return { data: false, error: null }
    ev.push({ id: ++seq, subscription_id: a.p_sub, type: a.p_type, data: a.p_data || {}, dedupe_key: a.p_dedupe ?? null, notify: a.p_notify === true,
      processed_at: null, created_at: new Date().toISOString() })
    return { data: true, error: null }
  }
  d.rpcs.subscription_events_mark = (a) => {
    for (const id of a.p_ids as number[]) { const e = d.rows('subscription_events').find((r) => r.id === id); if (e && !a.p_error) e.processed_at = 'now' }
    return { data: { success: true }, error: null }
  }
  d.rpcs._sub_cfg = () => ({ data: {}, error: null })
  return d
}
export function stripe(o: { expire?: (id: string) => void } = {}) {
  const calls: Array<[string, unknown, unknown?]> = []
  return { calls,
    subscriptions: { retrieve: (id: string) => Promise.resolve({ id, status: 'active', metadata: {} }), list: () => Promise.resolve({ data: [] }),
      update: (id: string, p: Row) => { calls.push(['sub.update', id, p]); return Promise.resolve({ id }) },
      cancel: (id: string) => { calls.push(['sub.cancel', id]); return Promise.resolve({}) } },
    invoices: { list: () => Promise.resolve({ data: [] }), voidInvoice: () => Promise.resolve({}) },
    refunds: { create: (p: Row, k?: Row) => { calls.push(['refund', p, k]); return Promise.resolve({ id: 're_1' }) } },
    checkout: { sessions: { expire: (id: string) => { calls.push(['expire', id]); o.expire?.(id); return Promise.resolve({ id }) } } } }
}
export const lostEvents = (d: FakeDb) => d.rows('subscription_events').filter((e) => e.type === 'card_lost')
export const clearMails = () => { mails = [] }
export const setStripeReply = (f: (url: string) => Response) => { stripeReply = f }
export const stripeCallsOf = () => stripeCalls

export const order = (id: string, o: Row = {}): Row => ({ id, subscription_id: 's1', subscription_purpose: 'renewal', subscription_meta: null, status: 'new',
  payment_status: 'pending', total: 16450, stripe_session_id: null, stripe_payment_intent_id: null, cancelled_at: null, ...o })
