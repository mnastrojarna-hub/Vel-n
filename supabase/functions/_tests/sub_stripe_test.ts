// ===== _tests/sub_stripe_test.ts =====
// Předplatné P-2 — Stripe pomůcky (_shared/subscription/stripe.ts): tvar faktury ve starém i novém API,
// zařazení zaplacené faktury (aktivace / upgrade / obnovení / splátka / duplicita), stržení obnovení
// 3 dny předem, vratky po fakturách. Bez sítě (falešný Stripe).
import { belongsToInvoice, chargeRenewal, classifyInvoice, invoiceInfo, nextPeriodPrice, refundInvoices, stopStripeSub } from '../_shared/subscription/stripe.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>

const OLD = { id: 'in_1', subscription: 'sub_A', payment_intent: 'pi_1', billing_reason: 'subscription_create', amount_paid: 149000,
  amount_due: 149000, currency: 'czk', subscription_details: { metadata: { mg_sub_id: 's1' } }, customer: 'cus_1' }
const NEW = { id: 'in_2', billing_reason: 'subscription_cycle', amount_paid: 149000, amount_due: 149000, currency: 'czk',
  parent: { subscription_details: { subscription: 'sub_A', metadata: { mg_next: 'renewal:2' } } },
  payments: { data: [{ payment: { payment_intent: 'pi_2' } }] } }

Deno.test('sub stripe: invoiceInfo čte starý i nový tvar API', () => {
  const a = invoiceInfo(OLD), b = invoiceInfo(NEW)
  eq([a.subId, a.piId, a.paidCzk, a.md.mg_sub_id], ['sub_A', 'pi_1', 1490, 's1'])
  eq([b.subId, b.piId, b.reason, b.md.mg_next], ['sub_A', 'pi_2', 'subscription_cycle', 'renewal:2'])
})

Deno.test('sub stripe: platby faktur se poznají (PI / charge s invoice nebo order_reference)', () => {
  eq(belongsToInvoice({ invoice: 'in_1' }), true)
  eq(belongsToInvoice({ payment_details: { order_reference: 'in_9' } }), true)
  eq(belongsToInvoice({ metadata: { booking_id: 'b' } }), false)
})

Deno.test('sub stripe: classifyInvoice', () => {
  const pending = { status: 'pending', stripe_subscription_id: null, billing: 'monthly', period_no: 1 }
  eq(classifyInvoice(pending, invoiceInfo(OLD)), 'activate')
  const active = { status: 'active', stripe_subscription_id: 'sub_A', billing: 'monthly', period_no: 1, installments_paid: 3 }
  eq(classifyInvoice(active, invoiceInfo(OLD)), 'activate', 'opakované doručení první faktury')
  eq(classifyInvoice(active, invoiceInfo({ ...OLD, subscription: 'sub_B' })), 'duplicate')
  eq(classifyInvoice(active, invoiceInfo({ ...NEW, parent: { subscription_details: { subscription: 'sub_A', metadata: {} } } })), 'installment')
  eq(classifyInvoice({ ...active, installments_paid: 12 }, invoiceInfo(NEW)), 'renewal')
  eq(classifyInvoice(active, invoiceInfo({ ...NEW, billing_reason: 'subscription_update' })), 'renewal', 'mg_next renewal:2')
  eq(classifyInvoice(active, invoiceInfo({ ...NEW, billing_reason: 'subscription_update',
    parent: { subscription_details: { subscription: 'sub_A', metadata: { mg_next: 'upgrade:max' } } } })), 'upgrade')
  eq(classifyInvoice({ ...active, billing: 'annual' }, invoiceInfo(NEW)), 'renewal')
  eq(classifyInvoice({ ...active, renewal_paid_at: '2026-12-01' }, invoiceInfo(NEW)), 'installment')
  eq(classifyInvoice(active, invoiceInfo({ ...NEW, amount_paid: 0, amount_due: 0 })), 'ignore')
})

Deno.test('sub stripe: cena dalšího období (tarif / platba dalšího období, roční sleva)', () => {
  eq(nextPeriodPrice({ plan_code: 'a', billing: 'monthly', monthly_price: 1000 }, { a: 1000 }, 8), { amount: 1000, interval: 'month', plan: 'a' })
  eq(nextPeriodPrice({ plan_code: 'a', next_plan_code: 'b', next_billing: 'annual', billing: 'monthly' }, { a: 1000, b: 2000 }, 8),
    { amount: 22080, interval: 'year', plan: 'b' })
})

function fakeStripe(open: Row[] = []) {
  const calls: Array<[string, unknown, unknown?]> = []
  const s = {
    calls,
    invoices: {
      list: (p: Row) => { calls.push(['inv.list', p]); return Promise.resolve({ data: open }) },
      pay: (id: string) => { calls.push(['inv.pay', id]); return Promise.resolve({}) },
      voidInvoice: (id: string) => { calls.push(['inv.void', id]); return Promise.resolve({}) },
      retrieve: (id: string) => Promise.resolve({ id, payment_intent: 'pi_' + id, amount_paid: id === 'in_a' ? 100000 : 50000 }),
    },
    subscriptions: {
      retrieve: (id: string) => Promise.resolve({ id, items: { data: [{ id: 'si_1', price: { product: 'prod_1', unit_amount: 100000, recurring: { interval: 'month' } } }] } }),
      update: (id: string, p: Row, o?: Row) => { calls.push(['sub.update', p, o]); return Promise.resolve({ id }) },
      cancel: (id: string, p: Row) => { calls.push(['sub.cancel', id, p]); return Promise.resolve({}) },
    },
    refunds: { create: (p: Row, o: Row) => { calls.push(['refund', p, o]); return Promise.resolve({}) } },
  }
  return s
}

Deno.test('sub stripe: obnovení 3 dny předem — otevřená faktura se zaplatí, jinak nový cyklus s cenou dalšího období', async () => {
  const s1 = fakeStripe([{ id: 'in_open', amount_due: 100000 }])
  eq(await chargeRenewal(s1, 'sub_A', 2, { amount: 1000, interval: 'month' }), 'paying')
  eq(s1.calls.some((c) => c[0] === 'inv.pay'), true)
  const s2 = fakeStripe()
  eq(await chargeRenewal(s2, 'sub_A', 2, { amount: 1200, interval: 'month' }), 'charged')
  const up = s2.calls.find((c) => c[0] === 'sub.update') as [string, Row, Row]
  eq((up[1].metadata as Row).mg_next, 'renewal:2')
  eq(up[1].billing_cycle_anchor, 'now')
  eq(((up[1].items as Row[])[0].price_data as Row).unit_amount, 120000)
  eq(String(up[2].idempotencyKey).startsWith('sub-renew-sub_A-2-'), true)
  const s3 = fakeStripe()
  await chargeRenewal(s3, 'sub_A', 2, { amount: 1000, interval: 'month' })
  eq('items' in ((s3.calls.find((c) => c[0] === 'sub.update') as [string, Row])[1]), false, 'stejná cena → bez změny položky')
})

Deno.test('sub stripe: vratka po fakturách od nejnovější, zastavení předplatného voiduje otevřené faktury', async () => {
  const s = fakeStripe([{ id: 'in_open' }])
  eq(await refundInvoices(s, ['in_b', 'in_a'], 800, 'k'), 800)
  const refs = s.calls.filter((c) => c[0] === 'refund') as Array<[string, Row, Row]>
  eq(refs.map((r) => [r[1].payment_intent, r[1].amount, r[2].idempotencyKey]), [['pi_in_b', 50000, 'k-in_b'], ['pi_in_a', 30000, 'k-in_a']])
  eq(await stopStripeSub(s, 'sub_A', 'ended'), 'stopped')
  eq(s.calls.some((c) => c[0] === 'inv.void'), true)
  eq((s.calls.find((c) => c[0] === 'sub.update') as [string, Row])[1], { metadata: { mg_stop: 'ended' } })
})
