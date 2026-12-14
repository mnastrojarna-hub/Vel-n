// ===== _tests/sub_r4_final_sql_test.ts =====
// Předplatné — edge proti FINÁLNÍMU SQL (P12c, P13 F-SQL): každá událost SQL má krok nebo je vědomě bez kroku,
// nové události pro obsluhu a Stripe, vratka / reklamace po jednotlivých vratkách Stripe + e-mail zákazníkovi,
// zánik Stripe předplatného podle `which`, poznámka vratky se nepřepisuje, přeplatek se vrací hned.
Deno.env.set('SUPABASE_URL', 'http://local.test')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'svc')
import { runCron } from '../subscription-cron/run.ts'
import { makeCtx } from '../subscription-cron/ctx.ts'
import { dispatch } from '../subscription-cron/dispatch.ts'
import { handleSubscriptionEvent } from '../webhook-receiver/subscription-events.ts'
import { markRefund, parseRefundNote } from '../_shared/subscription/refund.ts'
import { clearMails, cust, db, eq, evt, lostEvents, net, restore, type Row, staff, stripe } from './sub_r3_helpers.ts'

const HERE = new URL('.', import.meta.url).pathname
const raise = (d: ReturnType<typeof db>, type: string, data: Row, dedupe: string | null = null) =>
  d.rpcs._sub_event({ p_sub: 's1', p_type: type, p_data: data, p_dedupe: dedupe, p_notify: true })
const done = (d: ReturnType<typeof db>, type: string) => d.rows('subscription_events').filter((e) => e.type === type).map((e) => e.processed_at)

// typy, které SQL zapisuje jen jako záznam (bez `notify`) — dispatcher je vrací jako hotové větví `default`
const RECORD_ONLY = new Set(['created', 'booking_applied', 'booking_changed', 'booking_swapped', 'admin_booking_created', 'admin_change',
  'admin_debt_write_off', 'admin_mark_paid', 'admin_mark_paid_refused', 'admin_set_billing', 'admin_update'])
// typy skládané v SQL (`'payment_' || …`, `'admin_' || akce`, `'refund_' || stav`, `'resend_' || co`)
const BUILT = ['payment_debt', 'payment_accelerated', 'admin_end', 'admin_cancel', 'refund_sent', 'resend_contract', 'resend_confirmation', 'resend_payment_request']

Deno.test('finální SQL: každý typ události z návrhů SQL má v dispatcheru větev nebo je vědomě jen záznam; neznámý typ = hotovo', async () => {
  const src = await Deno.readTextFile(HERE + '../subscription-cron/dispatch.ts')
  const has = (t: string) => src.includes(`case '${t}'`)
  for (const t of BUILT) if (!has(t)) throw new Error('chybí větev ' + t)
  let types: string[] = []
  try {
    const dir = HERE + '../../../.claude/plan-krypto-predplatne/sql-navrhy/'
    for await (const f of Deno.readDir(dir)) {
      if (!/^p\d.*\.sql$/.test(f.name)) continue
      for (const m of (await Deno.readTextFile(dir + f.name)).matchAll(/_sub_event\([^,]+,\s*'([a-z_]+)'\s*([,|])/g)) if (m[2] === ',') types.push(m[1])
    }
  } catch { types = [] }                                    // návrhy SQL v repu nejsou (po přesunu do migrací) → jen pevný seznam výše
  const unknown = [...new Set(types)].filter((t) => !has(t) && !RECORD_ONLY.has(t))
  eq(unknown, [], 'typ události bez větve v dispatcheru:')
  net()
  try {
    const d = db()
    for (const type of ['zcela_novy_typ', 'admin_mark_paid', 'admin_mark_paid_refused', 'payment_reversed', 'early_start', 'refund_crypto_linked']) {
      eq(await dispatch(await makeCtx(d, null, d.rows('subscriptions')[0], {}, { id: 1, type, data: {} }, null), { id: 1, type, data: {} }), 'ok')
    }
    eq([cust().length, staff().length], [0, 0])
  } finally { restore() }
})

Deno.test('finální SQL: tick_error a renewal_shortfall → jedno upozornění obsluze, zákazník nic; událost se uzavře', async () => {
  net()
  try {
    const d = db()
    raise(d, 'tick_error', { error: 'division by zero' })
    raise(d, 'renewal_shortfall', { period_no: 2, due: 17880, paid: 16450, debt: 1430 })
    await runCron(d, null); await runCron(d, null)
    const t = staff().filter((m) => String(m.subject).includes('Hodinová úloha')), s = staff().filter((m) => String(m.subject).includes('nepokrylo cenu'))
    eq([t.length, s.length, cust().length, String(t[0].raw_html).includes('division by zero'), /1[\s ]430/.test(String(s[0].raw_html)),
      done(d, 'tick_error'), done(d, 'renewal_shortfall')], [1, 1, 0, true, true, ['now'], ['now']])
  } finally { restore() }
})

function stripeOpen(open: Row[]) {
  const s = stripe()
  const calls = s.calls
  return { ...s, invoices: { list: (p: Row) => Promise.resolve({ data: p.status === 'open' ? open : [] }),
    update: (id: string, p: Row) => { calls.push(['inv.update', id, p]); return Promise.resolve({}) },
    pay: (id: string, p: Row) => { calls.push(['inv.pay', id, p]); return Promise.resolve({}) },
    voidInvoice: (id: string) => { calls.push(['inv.void', id]); return Promise.resolve({}) } } }
}

Deno.test('finální SQL: stripe_void_invoice — otevřené doklady „zaplaceno mimo“ (značka mg_oob), vyjmenované zneplatnit; switch_unbound zastaví nové Stripe předplatné', async () => {
  net()
  try {
    const d = db()
    const st = stripeOpen([{ id: 'in_open', amount_remaining: 149000, created: 1 }])
    raise(d, 'stripe_void_invoice', { invoice_ids: ['in_failed', 'x'], void_open: true, stripe_subscription_id: 'sub_A', reason: 'paid_offline' })
    await runCron(d, st)
    const c = st.calls.filter((x) => String(x[0]).startsWith('inv.'))
    eq(c.map((x) => [x[0], x[1]]), [['inv.update', 'in_open'], ['inv.pay', 'in_open'], ['inv.void', 'in_failed']])
    eq([((c[0][2] as Row).metadata as Row).mg_oob !== undefined, (c[1][2] as Row).paid_out_of_band, done(d, 'stripe_void_invoice'), cust().length], [true, true, ['now'], 0])
    // switch_unbound: zadaná karta pro další období už neplatí → její Stripe předplatné se zastaví se značkou mg_stop
    const d2 = db()
    const s2 = stripe()
    raise(d2, 'switch_unbound', { stripe_subscription_id: 'sub_NEW', restored_stripe_subscription_id: 'sub_A', reason: 'card_lost' })
    raise(d2, 'switch_unbound', { stripe_subscription_id: 'sub_A' })                      // totéž, co SQL vede jako platné → nesahat
    await runCron(d2, s2)
    eq([s2.calls.filter((x) => x[0] === 'sub.cancel').map((x) => x[1]), (s2.calls.find((x) => x[0] === 'sub.update')![2] as Row).metadata,
      done(d2, 'switch_unbound'), cust().length], [['sub_NEW'], { mg_stop: 'switch_unbound' }, ['now', 'now'], 0])
  } finally { restore() }
})

Deno.test('finální SQL: dvě částečné vratky téže platby — každá svým id a částkou; e-mail zákazníkovi jednou na vratku; opakování nic', async () => {
  net()
  try {
    const d = db({}, { subscription_payments: [{ id: 'p1', subscription_id: 's1', stripe_invoice_id: 'in_1', stripe_payment_intent_id: 'pi_x', amount: 1490, kind: 'installment', status: 'paid' }] })
    const seen = new Set<string>(), rev: Row[] = []
    const reply: Record<string, Row> = { re_1: { action: 'installment_unpaid', suspended: false }, re_2: { action: 'debt', suspended: true },
      re_own: { action: 'own_refund_settled' }, re_rec: { action: 'recorded' } }
    d.rpcs.subscription_payment_reversed = (a) => {
      const k = `${a.p_kind}:${a.p_ref}`
      if (seen.has(k)) return { data: { success: true, already: true, status: 'active' }, error: null }
      seen.add(k); rev.push(a)
      return { data: { success: true, status: 'active', amount: a.p_amount, ...reply[String(a.p_ref)] }, error: null }
    }
    const st = { ...stripe(), charges: { retrieve: (id: string) => Promise.resolve({ id }) }, refunds: { list: () => Promise.resolve({ data: [] }) } }
    const ch = (refunds: Row[]) => evt('charge.refunded', { id: 'ch_1', payment_intent: 'pi_x', invoice: 'in_1', amount_refunded: 50000, refunds: { data: refunds } })
    const two = [{ id: 're_2', amount: 20000, created: 2, metadata: {} }, { id: 're_1', amount: 30000, created: 1, metadata: {} },
      { id: 're_bad', amount: 9900, created: 3, status: 'failed', metadata: {} }]
    eq(await (await handleSubscriptionEvent(d, st, ch(two)))?.json(), { received: true, subscription: 'refunded_external', actions: ['installment_unpaid', 'debt'] })
    eq(rev.map((r) => [r.p_ref, r.p_amount, r.p_kind, r.p_stripe_invoice_id]), [['re_1', 300, 'refund', 'in_1'], ['re_2', 200, 'refund', 'in_1']])
    const c = cust()
    eq([c.length, c.map((m) => m.template_slug), c.map((m) => m.idempotency_key), staff().length],
      [2, ['subscription_payment_reversed', 'subscription_payment_reversed'], ['sub-reversed-s1-re_1-t', 'sub-reversed-s1-re_2-t'], 2])
    eq([(c[0].template_vars as Row).plan_name, /300/.test(String((c[0].template_vars as Row).amount)), String((c[1].template_vars as Row).reversed_note).length > 20,
      (c[0].template_vars as Row).reversed_note !== (c[1].template_vars as Row).reversed_note], ['Plus', true, true, true])
    // Stripe doručí událost znovu → SQL `already` → žádný další e-mail ani upozornění
    eq(await (await handleSubscriptionEvent(d, st, ch(two)))?.json(), { received: true, subscription: 'refunded_external', actions: ['already', 'already'] })
    eq([cust().length, staff().length, rev.length], [2, 2, 2])
    // naše čekající vratka provedená ručně ve Stripe (bez našich metadat) → SQL ji uzavře; nikdo nic nedostane
    clearMails()
    await handleSubscriptionEvent(d, st, ch([{ id: 're_own', amount: 10000, metadata: {} }]))
    eq([cust().length, staff().length], [0, 0])
    // předplatné už neběží → jen záznam: obsluha ví, zákazník e-mail nedostane
    await handleSubscriptionEvent(d, st, ch([{ id: 're_rec', amount: 10000, metadata: {} }]))
    eq([cust().length, staff().length, String(staff()[0].raw_html).includes('Bez e-mailu')], [0, 1, true])
  } finally { restore() }
})

Deno.test('finální SQL: zánik Stripe předplatného — `ignored` nic; `previous` jen obsluha; `next_period` e-mail zákazníkovi jednou', async () => {
  net()
  try {
    const del = (id: string) => evt('customer.subscription.deleted', { id, metadata: { mg_sub_id: 's1' } })
    const sql = (d: ReturnType<typeof db>, which: string, after: Row = {}) => (a: Row) => {
      const fresh = (d.rpcs._sub_event({ p_sub: a.p_id, p_type: 'card_lost', p_data: { stripe_subscription_id: a.p_stripe_subscription, which, reason: a.p_reason, paid_until: '2027-02-28' },
        p_dedupe: 'card_lost:' + a.p_stripe_subscription, p_notify: true }) as { data: unknown }).data
      if (!fresh) return { data: { success: true, ignored: true, reason: 'not_linked' }, error: null }
      Object.assign(d.rows('subscriptions')[0], after)
      return { data: { success: true, which, status: 'active', needs_card: which !== 'previous' }, error: null }
    }
    // netýká se řádku (jiné / nedokončené zadání karty)
    const d0 = db()
    d0.rpcs.subscription_card_lost = () => ({ data: { success: true, ignored: true, reason: 'not_linked' }, error: null })
    eq(await (await handleSubscriptionEvent(d0, stripe(), del('sub_X')))?.json(), { received: true, subscription: 'deleted', ignored: 'not_linked' })
    await runCron(d0, null)
    eq([cust().length, staff().length, lostEvents(d0).length], [0, 0, 0])
    // dosavadní předplatné po přechodu na novou kartu → zákazníka nerušit
    const d1 = db({ stripe_subscription_id: 'sub_NEW' })
    d1.rpcs.subscription_card_lost = sql(d1, 'previous')
    eq(await (await handleSubscriptionEvent(d1, stripe(), del('sub_OLD')))?.json(), { received: true, subscription: 'card_lost', which: 'previous' })
    await runCron(d1, null)
    eq([cust().length, staff().length, String(staff()[0].raw_html).includes('nic dalšího není potřeba'), lostEvents(d1).length, done(d1, 'card_lost')], [0, 1, true, 1, ['now']])
    // karta zadaná pro měsíční platbu DALŠÍHO období (roční předplatné) → e-mail „zadejte kartu znovu“, jednou
    clearMails()
    const d2 = db({ billing: 'annual', next_billing: 'monthly', next_pay_channel: 'card', stripe_subscription_id: null })
    d2.rpcs.subscription_card_lost = sql(d2, 'next_period', { next_pay_channel: null })
    eq(await (await handleSubscriptionEvent(d2, stripe(), del('sub_N')))?.json(), { received: true, subscription: 'card_lost', which: 'next_period' })
    await handleSubscriptionEvent(d2, stripe(), del('sub_N'))                              // opakované doručení → SQL `ignored`
    await runCron(d2, null); await runCron(d2, null)
    eq([cust().length, cust()[0].template_slug, staff().length, lostEvents(d2).length], [1, 'subscription_card_lost', 1, 1])
    // zákazník kartu mezitím zadal znovu (další období má zase kartu) → e-mail by mátl
    clearMails()
    const d3 = db({ billing: 'annual', next_billing: 'monthly', next_pay_channel: 'card', stripe_subscription_id: null })
    d3.rpcs.subscription_card_lost = sql(d3, 'next_period')
    await handleSubscriptionEvent(d3, stripe(), del('sub_N'))
    await runCron(d3, null)
    eq(cust().length, 0)
  } finally { restore() }
})

Deno.test('finální SQL: poznámku vratky edge nepřepisuje (úspěch beze změny, selhání připíše); přeplatek přijaté platby se vrátí hned', async () => {
  net()
  try {
    const NOTE = 'inv:in_7 sub_not_revived:auto_renew_off'
    const d = db({}, { subscription_refunds: [{ id: 'r1', subscription_id: 's1', amount: 500, method: 'card', status: 'pending', reason: 'late_payment', note: NOTE },
      { id: 'r2', subscription_id: 's1', amount: 500, method: 'card', status: 'pending', reason: 'withdrawal', note: null }] })
    await markRefund(d, 'r1', 'failed', 's1', 'Stripe: card_declined')
    const r1 = d.rows('subscription_refunds')[0]
    eq([r1.status, r1.note, parseRefundNote(r1.note)], ['failed', NOTE + ' · Stripe: card_declined', { invoice: 'in_7', error: 'sub_not_revived', code: 'auto_renew_off' }])
    await markRefund(d, 'r1', 'sent', 's1', 'vráceno kartou')
    await markRefund(d, 'r2', 'sent', 's1', 'vráceno kartou')
    eq([r1.status, r1.note, d.rows('subscription_refunds')[1].note, d.rows('subscription_events').filter((e) => e.type === 'refund_sent').length],
      ['sent', NOTE + ' · Stripe: card_declined', 'vráceno kartou', 2])
    // přijatá splátka s přeplatkem: SQL vrátí success + refund_id (reason overpayment) → vratka z téhož dokladu hned
    const d2 = db({}, { subscription_refunds: [{ id: 'ro', subscription_id: 's1', amount: 100, method: 'card', status: 'pending', reason: 'overpayment', note: 'inv:in_5 overpayment' }] })
    d2.rpcs.subscription_record_payment = () => ({ data: { success: true, refund_id: 'ro' }, error: null })
    const st = { ...stripe(), invoices: { list: () => Promise.resolve({ data: [] }), voidInvoice: () => Promise.resolve({}),
      retrieve: (id: string) => Promise.resolve({ id, payment_intent: 'pi_5', amount_paid: 159000 }) } }
    const inv = { id: 'in_5', subscription: 'sub_A', billing_reason: 'subscription_cycle', amount_paid: 159000, amount_due: 159000, currency: 'czk',
      status_transitions: { paid_at: 1765000000 }, subscription_details: { metadata: { mg_sub_id: 's1' } } }
    eq((await handleSubscriptionEvent(d2, st, evt('invoice.paid', inv)))?.status, 200)
    const ref = st.calls.filter((c) => c[0] === 'refund')
    eq([ref.length, (ref[0][1] as Row).payment_intent, (ref[0][1] as Row).amount, d2.rows('subscription_refunds')[0].status, d2.rows('subscription_refunds')[0].note],
      [1, 'pi_5', 10000, 'sent', 'inv:in_5 overpayment'])
  } finally { restore() }
})
