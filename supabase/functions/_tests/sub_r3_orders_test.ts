// ===== _tests/sub_r3_orders_test.ts =====
// Předplatné — P13 oddíl F-K: ukončení otevřených platebních stránek Stripe zrušených objednávek + závod (FK3),
// krypto vratka nepokrytá kryptem (FK4).
Deno.env.set('SUPABASE_URL', 'http://local.test')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'svc')
import { runCron } from '../subscription-cron/run.ts'
import { makeCtx } from '../subscription-cron/ctx.ts'
import { dispatch } from '../subscription-cron/dispatch.ts'
import { afterSubOrderPaid } from '../_shared/subscription/orders.ts'
import { expireCheckout, sweepOrderSessions } from '../_shared/subscription/order-sessions.ts'
import { FakeDb } from './fake-supabase.ts'
import { clearMails, cust, db, eq, net, order, restore, type Row, setStripeReply, staff, stripe, stripeCallsOf } from './sub_r3_helpers.ts'

Deno.test('FK3: úklid — otevřené stránky Stripe zrušených objednávek předplatného se ukončí, hotové se značí, chyba se zkusí příště', async () => {
  net()
  try {
    const now = Date.parse('2027-01-10T10:00:00Z'), ago = (h: number) => new Date(now - h * 3600e3).toISOString()
    const d = db({}, { shop_orders: [
      order('oA', { status: 'cancelled', stripe_session_id: 'cs_open', cancelled_at: ago(1) }),
      order('oB', { status: 'cancelled', stripe_session_id: 'cs_done', cancelled_at: ago(2), subscription_meta: { plan: 'max' } }),
      order('oC', { status: 'cancelled', stripe_session_id: 'cs_old', cancelled_at: ago(30) }),                      // relace dávno zanikla sama
      order('oD', { status: 'cancelled', stripe_session_id: 'cs_shop', cancelled_at: ago(1), subscription_id: null, subscription_purpose: null }),  // e-shop
      order('oE', { status: 'cancelled', stripe_session_id: 'cs_err', cancelled_at: ago(1) }),
      order('oF', { stripe_session_id: 'cs_live' }),                                                                 // čeká na platbu → nesahat
      order('oG', { status: 'cancelled', stripe_session_id: 'cs_paid', cancelled_at: ago(1), payment_status: 'paid' })] })
    let fail = true
    const st = stripe({ expire: (id) => {
      if (id === 'cs_done') throw new Error('Only Checkout Sessions with a status in ["open"] can be expired. This Checkout Session has a status of `complete`.')
      if (id === 'cs_err' && fail) throw new Error('An error occurred with our connection to Stripe')
    } })
    eq(await sweepOrderSessions(d, st, { nowMs: now }), 2)
    const meta = (id: string) => (d.rows('shop_orders').find((o) => o.id === id)!.subscription_meta || {}) as Row
    eq([st.calls.map((c) => c[1]).sort(), meta('oA').session_result, meta('oB').session_result, meta('oB').plan, meta('oE').session_closed ?? null, meta('oC').session_closed ?? null],
      [['cs_done', 'cs_err', 'cs_open'], 'expired', 'gone', 'max', null, null])
    // další běh cronu (bez událostí): zkusí jen tu, která selhala
    st.calls.length = 0; fail = false
    const r = await runCron(d, st, { now: () => now })
    eq([r.processed, st.calls.map((c) => c[1]), meta('oE').session_result], [0, ['cs_err'], 'expired'])
    st.calls.length = 0
    eq([await sweepOrderSessions(d, st, { nowMs: now }), st.calls.length], [0, 0])
    // bez klienta Stripe: přímo přes API klíčem z prostředí; bez klíče nic (a nic se neoznačí)
    const key = Deno.env.get('STRIPE_SECRET_KEY')
    try {
      Deno.env.set('STRIPE_SECRET_KEY', 'sk_test_x')
      setStripeReply((u) => u.includes('cs_gone') ? new Response('{"error":{"message":"This Checkout Session has a status of `expired`."}}', { status: 400 })
        : u.includes('cs_down') ? new Response('{"error":{"message":"overloaded"}}', { status: 503 }) : new Response('{"id":"x"}', { status: 200 }))
      eq([await expireCheckout(null, 'cs_1'), await expireCheckout(null, 'cs_gone'), await expireCheckout(null, 'cs_down'), await expireCheckout(null, 'pi_1')],
        ['expired', 'gone', 'error', 'gone'])
      eq([stripeCallsOf()[0].url, stripeCallsOf()[0].auth], ['https://api.stripe.com/v1/checkout/sessions/cs_1/expire', 'Bearer sk_test_x'])
      Deno.env.delete('STRIPE_SECRET_KEY')
      eq(await expireCheckout(null, 'cs_1'), 'no_stripe')
      // SQL předplatného chybí (sloupce) → úklid nic nedělá
      const old = new FakeDb({ shop_orders: [{ id: 'o', status: 'cancelled', payment_status: 'pending', stripe_session_id: 'cs_1' }] }); old.missingCols.add('subscription_purpose')
      eq(await sweepOrderSessions(old, st, { nowMs: now }), 0)
    } finally { if (key) Deno.env.set('STRIPE_SECRET_KEY', key); else Deno.env.delete('STRIPE_SECRET_KEY') }
  } finally { restore() }
})

Deno.test('FK3: po zaplacení objednávky se sourozenec zruší i s platební stránkou; platba, která přesto projde, se vrátí právě jednou', async () => {
  net()
  const key = Deno.env.get('STRIPE_SECRET_KEY')
  try {
    Deno.env.set('STRIPE_SECRET_KEY', 'sk_test_x')
    const d = db({}, { shop_orders: [order('o1', { payment_status: 'paid', status: 'delivered', payment_method: 'bank_transfer' }),
      order('o2', { stripe_session_id: 'cs_2', payment_method: 'card' })] })
    // potvrzení z fio-sync / krypta nemá klienta Stripe → ukončení jde přímo přes API
    eq((await afterSubOrderPaid(d, null, 'o1'))?.state, 'applied')
    const o2 = d.rows('shop_orders')[1]
    eq([o2.status, (o2.subscription_meta as Row).session_result, stripeCallsOf().map((c) => c.url.split('/sessions/')[1])], ['cancelled', 'expired', ['cs_2/expire']])
    // ZÁVOD: zákazník stránku dokončil dřív, než se ukončila → objednávka o2 se potvrdí, SQL platbu odmítne a založí vratku
    Object.assign(o2, { payment_status: 'paid', stripe_payment_intent_id: 'pi_2' })
    d.rows('subscription_refunds').push({ id: 'r1', subscription_id: 's1', amount: 16450, method: 'card', status: 'pending', reason: 'duplicate',
      note: 'renewal_already_paid', order_id: 'o2' })
    eq(await afterSubOrderPaid(d, null, 'o2'), { subscription_id: 's1', purpose: 'renewal', state: 'not_revived', error: 'renewal_already_paid', code: null })
    const st = stripe()
    const e = { id: 7, subscription_id: 's1', type: 'late_payment_refund', data: { refund_id: 'r1' }, created_at: new Date().toISOString() }
    eq(await dispatch(await makeCtx(d, st, d.rows('subscriptions')[0], {}, e, null), e), 'ok', 'platba objednávky se vrací hned (nečeká 15 min na webhook)')
    const ref = st.calls.filter((c) => c[0] === 'refund')
    eq([ref.length, (ref[0][1] as Row).payment_intent, (ref[0][1] as Row).amount, (ref[0][2] as Row).idempotencyKey, d.rows('subscription_refunds')[0].status],
      [1, 'pi_2', 1645000, 'subref-r1-pi_2', 'sent'])
    eq(d.rows('subscription_refunds')[0].note, 'renewal_already_paid', 'poznámku SQL edge nepřepisuje (podle ní SQL pozná opakování i důvod)')
    await dispatch(await makeCtx(d, st, d.rows('subscriptions')[0], {}, e, null), e)                              // opakovaná událost
    eq(st.calls.filter((c) => c[0] === 'refund').length, 1)
  } finally { if (key) Deno.env.set('STRIPE_SECRET_KEY', key); else Deno.env.delete('STRIPE_SECRET_KEY'); restore() }
})

function cryptoDb(amount = 16450) {
  const d = db({ pay_channel: 'crypto', billing: 'annual', stripe_subscription_id: null }, {
    subscription_refunds: [{ id: 'r1', subscription_id: 's1', amount, method: 'crypto', status: 'pending', reason: 'withdrawal', order_id: 'o1', note: null }],
    shop_orders: [order('o1', { payment_status: 'paid', payment_method: 'crypto', confirmed_at: '2026-11-01' })] })
  return d
}
const wd = { id: 8, subscription_id: 's1', type: 'withdrawn', data: { refund_id: 'r1', refund: 16450, used_part: 0 } }

Deno.test('FK4: krypto vratka pokryje jen část → vazba přes SQL, řádek se nedělí; zbytek hlásí obsluze událost refund_crypto_partial (jednou)', async () => {
  net()
  try {
    const d = cryptoDb()
    const opened: Row[] = [], linked: Row[] = []
    d.rpcs.crypto_refund_open = (a) => { opened.push(a); return { data: { success: true, id: 'cr1', asset: 'usdt_trc20', amount_crypto: 430, amount_czk: 10000, address_token: 'tok',
      created_at: '2027-01-01T00:00:00Z', due_at: '2027-01-15T00:00:00Z', reused: opened.length > 1, covered_czk: 10000, uncovered_czk: Number(a.p_amount_czk) - 10000 }, error: null } }
    // finální SQL: vazbu zapisuje subscription_refund_set_crypto(p_refund_id, p_crypto_refund_id)
    d.rpcs.subscription_refund_set_crypto = (a) => { linked.push(a); d.rows('subscription_refunds')[0].crypto_refund_id = a.p_crypto_refund_id; return { data: { success: true }, error: null } }
    eq(await dispatch(await makeCtx(d, null, d.rows('subscriptions')[0], {}, wd, null), wd), 'ok')
    const rows = d.rows('subscription_refunds')
    eq([rows.length, rows[0].amount, rows[0].method, rows[0].crypto_refund_id, rows[0].status, rows[0].note, linked],
      [1, 16450, 'crypto', 'cr1', 'pending', null, [{ p_refund_id: 'r1', p_crypto_refund_id: 'cr1' }]], 'jeden řádek na celou částku, poznámku píše SQL')
    const n = staff().find((m) => String(m.subject).includes('Odstoupení'))!
    eq([/10[\s ]000/.test(String(n.raw_html)), /6[\s ]450/.test(String(n.raw_html)), String(n.raw_html).includes('zůstane po odeslání krypto části otevřená')], [true, true, true])
    // opakovaná událost: krypto vratka se podruhé nezakládá ani nepropojuje
    d.rows('crypto_refunds').push({ id: 'cr1', uncovered_czk: 6450 })
    await dispatch(await makeCtx(d, null, d.rows('subscriptions')[0], {}, wd, null), wd)
    eq([opened.length, linked.length, d.rows('subscription_refunds').length], [1, 1, 1])
    // SQL po odeslání krypto části nechá vratku otevřenou a zapíše refund_crypto_partial → obsluha zná celek, krypto část i zbytek
    clearMails()
    d.rpcs._sub_event({ p_sub: 's1', p_type: 'refund_crypto_partial', p_data: { refund_id: 'r1', crypto_refund_id: 'cr1', uncovered_czk: 6450, covered_czk: 10000 },
      p_dedupe: 'refund_partial:r1', p_notify: true })
    await runCron(d, null); await runCron(d, null)
    const p = staff().filter((m) => String(m.subject).includes('nepokryla celou částku'))
    eq([p.length, cust().length, /16[\s ]450/.test(String(p[0].raw_html)), /10[\s ]000/.test(String(p[0].raw_html)), /6[\s ]450/.test(String(p[0].raw_html)),
      d.rows('subscription_events').find((e) => e.type === 'refund_crypto_partial')!.processed_at], [1, 0, true, true, true, 'now'])
    // obsluha zbytek mezitím vyřídila (vratka uzavřená) → žádné upozornění
    const d2 = cryptoDb()
    d2.rows('subscription_refunds')[0].status = 'sent'
    d2.rpcs._sub_event({ p_sub: 's1', p_type: 'refund_crypto_partial', p_data: { refund_id: 'r1', uncovered_czk: 6450, covered_czk: 10000 }, p_dedupe: 'refund_partial:r1', p_notify: true })
    clearMails()
    await runCron(d2, null)
    eq(staff().length, 0)
  } finally { restore() }
})

Deno.test('FK4: krypto vratku nejde založit → celá částka zůstává otevřená k převodu; starší SQL bez funkce vazby; jedna krypto vratka na řádek', async () => {
  net()
  try {
    const d = cryptoDb()
    d.rows('subscription_refunds')[0].note = 'sub_not_revived:blocked'
    d.rpcs.crypto_refund_open = () => ({ data: { success: false, error: 'no_paid_request' }, error: null })
    eq(await dispatch(await makeCtx(d, null, d.rows('subscriptions')[0], {}, wd, null), wd), 'ok')
    const r = d.rows('subscription_refunds')
    eq([r.length, r[0].method, r[0].status, r[0].amount, r[0].crypto_refund_id ?? null, r[0].note], [1, 'bank', 'pending', 16450, null, 'sub_not_revived:blocked'])
    const n = staff().find((m) => String(m.subject).includes('Odstoupení'))!
    eq([String(n.raw_html).includes('Krypto vratku se nepodařilo založit'), /16[\s ]450/.test(String(n.raw_html))], [true, true])
    // SQL krypta chybí úplně (funkce neexistuje) → stejný výsledek: nic se neztratí; prázdná poznámka dostane vysvětlení
    const d0 = cryptoDb()
    await dispatch(await makeCtx(d0, null, d0.rows('subscriptions')[0], {}, wd, null), wd)
    eq([d0.rows('subscription_refunds')[0].method, d0.rows('subscription_refunds')[0].status, String(d0.rows('subscription_refunds')[0].note).includes('převodem')], ['bank', 'pending', true])
    // první objednávku kryptem vrátit nejde, druhou ano → JEDNA krypto vratka (SQL vede jedinou vazbu); bez funkce vazby přímý zápis
    const d2 = cryptoDb()
    d2.rows('shop_orders').push(order('o9', { payment_status: 'paid', payment_method: 'crypto', subscription_purpose: 'upgrade', confirmed_at: '2026-12-01' }))
    const opened: Row[] = []
    d2.rpcs.crypto_refund_open = (a) => { opened.push(a)
      return a.p_order_id === 'o1' ? { data: { success: false, error: 'no_paid_request' }, error: null }
        : { data: { success: true, id: 'cr2', asset: 'btc', amount_crypto: 1, address_token: 't2', created_at: '2027-01-01T00:00:00Z', due_at: '2027-01-15T00:00:00Z', covered_czk: a.p_amount_czk, uncovered_czk: 0 }, error: null } }
    clearMails()
    await dispatch(await makeCtx(d2, null, d2.rows('subscriptions')[0], {}, wd, null), wd)
    eq([opened.map((o) => [o.p_order_id, o.p_amount_czk]), d2.rows('subscription_refunds').length, d2.rows('subscription_refunds')[0].amount, d2.rows('subscription_refunds')[0].crypto_refund_id,
      d2.rows('subscription_refunds')[0].method], [[['o1', 16450], ['o9', 16450]], 1, 16450, 'cr2', 'crypto'])
    // částečně krytá první objednávka → další se už neotvírá (zbytek jde převodem, hlídá ho SQL)
    const d3 = cryptoDb()
    d3.rows('shop_orders').push(order('o9', { payment_status: 'paid', payment_method: 'crypto', confirmed_at: '2026-12-01' }))
    let n3 = 0
    d3.rpcs.crypto_refund_open = (a) => { n3++; return { data: { success: true, id: 'cr3', asset: 'btc', amount_crypto: 1, address_token: 't3', created_at: '2027-01-01T00:00:00Z', due_at: '2027-01-15T00:00:00Z',
      covered_czk: 10000, uncovered_czk: Number(a.p_amount_czk) - 10000 }, error: null } }
    await dispatch(await makeCtx(d3, null, d3.rows('subscriptions')[0], {}, wd, null), wd)
    eq([n3, d3.rows('subscription_refunds').length, d3.rows('subscription_refunds')[0].crypto_refund_id], [1, 1, 'cr3'])
  } finally { restore() }
})
