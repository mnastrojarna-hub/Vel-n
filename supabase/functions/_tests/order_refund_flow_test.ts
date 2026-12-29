// ===== _tests/order_refund_flow_test.ts =====
// Vrácení peněz za objednávku e-shopu placenou kartou (process-refund/order-refund.ts, 2026-12-29): celý handler nad falešným
// Stripe a DB. Dřív větev objednávky končila vždy 404 (neexistující sloupec total_amount).
// Spuštění: deno test --allow-all --no-check --import-map=supabase/functions/_tests/storno-flow-map.json supabase/functions/_tests/order_refund_flow_test.ts
// deno-lint-ignore-file no-explicit-any
import { bk, boot, call, creditNotes, deliver, fresh, refundedKc, rows, setUniqueCnIndex, world } from './storno-harness.ts'

const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
if (MAPPED) await boot()

const OID = '99999999-2222-4333-8444-555555555555'
const g = globalThis as any
/** Zaplacená objednávka za 500 Kč s dokladem; `unique` = dnešní index „jeden doklad daného typu na objednávku“. */
function shop(o: { md?: Record<string, string>; order?: Record<string, any>; unique?: boolean } = {}) {
  fresh(10)
  world().addPi('pi_shop', 500, o.md || { type: 'shop', order_id: OID })
  rows('shop_orders').push({ id: OID, order_number: 'OBJ-1', customer_id: null, customer_name: 'Jana Nová', customer_email: 'jana@example.com', total: 500,
    payment_status: 'paid', subscription_id: null, stripe_payment_intent_id: 'pi_shop', stripe_session_id: null, ...(o.order || {}) })
  rows('invoices').push({ id: 'dp-shop', order_id: OID, booking_id: null, type: 'payment_receipt', status: 'paid', total: 500, number: 'DP-2026-2000', created_at: '2026-12-01T10:00:00Z' })
  const prev = g.__STORNO_DB.beforeInsert
  g.__STORNO_DB.beforeInsert = (t: string, r: any) => {
    if (t === 'invoices' && o.unique && r.order_id && rows('invoices').some((x) => x.order_id === r.order_id && x.type === r.type && x.status !== 'cancelled')) {
      return { code: '23505', message: 'duplicate key value violates unique constraint "uq_invoices_active_order_type"' }
    }
    return prev?.(t, r)
  }
}
const refund = (amount?: number, as: 'admin' | 'customer' = 'admin') => call('process-refund', { order_id: OID, reason: 'shop_order_refund', ...(amount ? { amount } : {}) }, as)
const order = () => rows('shop_orders')[0]
const eq = (label: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${label}: ${JSON.stringify(got)}, čekáno ${JSON.stringify(want)}`)
}
const t = (name: string, fn: () => Promise<void>) => Deno.test({ name: `objednávka e-shopu: ${name}`, ignore: !MAPPED, fn })

t('celá vratka → peníze, dobropis, „Vráceno“; rezervace beze změny', async () => {
  shop()
  const r = await refund()
  eq('odpověď', [r.success, r.refund_amount, r.remaining], [true, 500, 0])
  await deliver()
  eq('vráceno', refundedKc(), 500)
  eq('stav', order().payment_status, 'refunded')
  const cn = creditNotes()
  eq('dobropis', cn.map((x) => [x.order_id, x.booking_id ?? null, x.total, x.original_invoice_id, x.stripe_refund_id]), [[OID, null, -500, 'dp-shop', 're_1']])
  eq('účetní zápis', rows('accounting_entries').map((x) => [x.amount, x.category]), [[-500, 'refund']])
  const html = await g.__STORNO_DB.files.get(cn[0].pdf_path).text()
  if (!html.includes('Objednávka: OBJ-1') || html.includes('Termín:') || !html.includes('Jana Nová')) throw new Error('dobropis: špatný text')
  eq('rezervace', [bk().payment_status, bk().status], ['paid', 'reserved'])
  eq('podruhé', (await refund()).code, 'not_paid')
})
for (const unique of [true, false]) {
  t(`dvě částečné vratky (${unique ? 'dnešní index' : 'po SQL'}) → dva dobropisy, „Vráceno“ až po druhé`, async () => {
    shop({ unique })
    const a = await refund(200)
    eq('první', [a.success, a.refund_amount, a.remaining, order().payment_status], [true, 200, 300, 'paid'])
    const b = await refund(900)
    eq('druhá (víc, než zbývá)', [b.success, b.refund_amount, b.capped, order().payment_status], [true, 300, true, 'refunded'])
    eq('dobropisy', creditNotes().map((x) => [x.total, x.original_invoice_id]), [[-200, 'dp-shop'], [-300, 'dp-shop']])
    eq('vráceno', refundedKc(), 500)
  })
}
t('dvojí klepnutí → jedna vratka, jeden dobropis', async () => {
  shop(); setUniqueCnIndex(true)
  await Promise.all([refund(200), refund(200)])
  eq('vráceno', refundedKc(), 200)
  eq('dobropisy', creditNotes().map((x) => x.total), [-200])
})
t('část vrácená dřív ve Stripe → doplní dobropis a nic nepošle; další pokus vrátí zbytek', async () => {
  shop()
  await world().dashboardRefund('pi_shop', 10000)
  const a = await refund()
  eq('první', [a.code, a.remaining, refundedKc(), creditNotes().length], ['earlier_refund_found', 400, 100, 1])
  const b = await refund()
  eq('druhá', [b.refund_amount, refundedKc(), creditNotes().length, order().payment_status], [400, 500, 2, 'refunded'])
})
t('všechno vrácené ve Stripe → jen stav a dobropis', async () => {
  shop()
  await world().dashboardRefund('pi_shop')
  const a = await refund()
  eq('odpověď', [a.code, refundedKc(), creditNotes().length, order().payment_status], ['already_refunded', 500, 1, 'refunded'])
})
t('jedna platba za rezervaci i zboží, předplatné, bez karty, nezaplacená, zákazník → nic se nevrátí', async () => {
  const cases: Array<[string, any, string]> = [
    ['bundled_payment', { md: { type: 'booking', booking_id: bk()?.id || 'x', shop_order_id: OID } }, 'admin'],
    ['bundled_payment', { order: { stripe_payment_intent_id: 'pi_orig' } }, 'admin'],
    ['subscription_order', { order: { subscription_id: 'sub-1' } }, 'admin'],
    ['no_stripe_payment', { order: { stripe_payment_intent_id: null } }, 'admin'],
    ['not_paid', { order: { payment_status: 'pending' } }, 'admin'],
  ]
  for (const [code, o, as] of cases) {
    shop(o)
    const r = await refund(undefined, as as any)
    eq(code, [r.success, r.code, refundedKc(), creditNotes().length], [false, code, 0, 0])
    if (!/[ěščřžýáíéúů]/.test(r.error)) throw new Error(`${code}: hláška není česky`)
  }
  shop()
  eq('zákazník', [(await refund(undefined, 'customer')).reason, refundedKc()], ['customer_booking_only', 0])
})
t('banka vratku odmítne → chyba, žádný dobropis, objednávka zůstane zaplacená', async () => {
  shop(); world().refundStatus = () => 'failed'
  const r = await refund()
  eq('odpověď', [r.success, r.code, creditNotes().length, order().payment_status], [false, 'refund_failed', 0, 'paid'])
})
