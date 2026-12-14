// ===== _tests/sub_r3_card_test.ts =====
// Předplatné — P13 oddíl F-K: e-mail při ztrátě vazby karty právě jednou (FK2) a nová karta `rebind_card` (FK1).
Deno.env.set('SUPABASE_URL', 'http://local.test')
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'svc')
import { runCron } from '../subscription-cron/run.ts'
import { handleSubscriptionEvent } from '../webhook-receiver/subscription-events.ts'
import { classifyInvoice, invoiceInfo } from '../_shared/subscription/stripe.ts'
import { TEXTS } from '../_shared/subscription/mail.ts'
import { clearMails, cust, db, eq, evt, lostEvents, net, restore, type Row, staff, stripe } from './sub_r3_helpers.ts'

Deno.test('FK2: ztracená vazba karty — webhook zapíše událost jednou, cron pošle zákazníkovi e-mail právě jednou; obsluha jedno upozornění', async () => {
  net()
  try {
    const d = db()
    const lost: Row[] = []
    d.rpcs.subscription_card_lost = (a) => { lost.push(a); return { data: { success: true }, error: null } }   // SQL událost (zatím) nezapisuje
    const del = evt('customer.subscription.deleted', { id: 'sub_A', metadata: { mg_sub_id: 's1' }, cancellation_details: { reason: 'payment_failed' } })
    eq(await (await handleSubscriptionEvent(d, stripe(), del))?.json(), { received: true, subscription: 'card_lost', which: null })
    await handleSubscriptionEvent(d, stripe(), del)                                // Stripe doručí událost podruhé
    eq([lost.length, lostEvents(d).length, lostEvents(d)[0].dedupe_key, lostEvents(d)[0].notify, cust().length, staff().length],
      [2, 1, 'card_lost:sub_A', true, 0, 1])
    await runCron(d, null)
    const m = cust()[0]
    eq([cust().length, m.to, m.template_slug, (m.template_vars as Row).paid_until, (m.template_vars as Row).plan_name, m.idempotency_key, staff().length],
      [1, 'jan@example.com', 'subscription_card_lost', '28. 2. 2027', 'Plus', `subev-${lostEvents(d)[0].id}-subscription_card_lost-t`, 1])
    eq([lostEvents(d)[0].processed_at, (lostEvents(d)[0].data as Row).mailed], ['now', ['subscription_card_lost']])
    // SQL později zapíše vlastní událost k téže ztrátě (jiný klíč) → druhý e-mail neodejde; další běh také nic
    d.rpcs._sub_event({ p_sub: 's1', p_type: 'card_lost', p_data: { stripe_subscription: 'sub_A', reason: 'x' }, p_dedupe: 'card_lost_sql:1', p_notify: true })
    await runCron(d, null); await runCron(d, null)
    eq([cust().length, staff().length, lostEvents(d).every((e) => e.processed_at)], [1, 1, true])
  } finally { restore() }
})

Deno.test('FK2: událost zapsaná SQL → webhook druhou nepřidá; bez _sub_event e-mail přímo s klíčem; roční předplatné a znovu zadaná karta bez e-mailu', async () => {
  net()
  try {
    const del = (id = 'sub_A') => evt('customer.subscription.deleted', { id, metadata: { mg_sub_id: 's1' } })
    // SQL subscription_card_lost událost zapíše samo → webhook jen spustí cron
    const d = db()
    d.rpcs.subscription_card_lost = (a) => { d.rpcs._sub_event({ p_sub: a.p_id, p_type: 'card_lost', p_data: { stripe_subscription: a.p_stripe_subscription }, p_dedupe: 'sql:' + a.p_stripe_subscription, p_notify: true })
      d.rows('subscriptions')[0].stripe_subscription_id = null; return { data: { success: true }, error: null } }
    await handleSubscriptionEvent(d, stripe(), del())
    eq(lostEvents(d).length, 1)
    await runCron(d, null)
    eq([cust().length, cust()[0].template_slug], [1, 'subscription_card_lost'])
    // _sub_event není (starší SQL) → e-mail přímo; opakované doručení nese stejný klíč idempotence (poskytovatel nezdvojí)
    const d2 = db()
    delete d2.rpcs._sub_event
    clearMails()
    await handleSubscriptionEvent(d2, stripe(), del()); await handleSubscriptionEvent(d2, stripe(), del())
    eq(cust().map((m) => m.idempotency_key), ['sub-cardlost-s1-sub_A-t', 'sub-cardlost-s1-sub_A-t'])
    // roční předplatné bez měsíční platby dalšího období: kartu znovu zadat nejde → jen obsluha
    const d3 = db({ billing: 'annual' })
    clearMails()
    await handleSubscriptionEvent(d3, stripe(), del())
    eq([lostEvents(d3).length, cust().length, staff().length], [0, 0, 1])
    // karta už je zadaná znovu (rebind doběhl dřív) → e-mail by mátl
    const d4 = db({ stripe_subscription_id: 'sub_NEW' })
    d4.rpcs._sub_event({ p_sub: 's1', p_type: 'card_lost', p_data: { stripe_subscription: 'sub_A' }, p_dedupe: 'card_lost:sub_A', p_notify: true })
    clearMails()
    await runCron(d4, null)
    eq([cust().length, lostEvents(d4)[0].processed_at], [0, 'now'])
    for (const l of ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'] as const) {
      const t = TEXTS[l].subscription_card_lost
      if (!t || !t[0].includes('{{plan_name}}') || !t[1].includes('{{paid_until}}')) throw new Error('chybí text subscription_card_lost: ' + l)
    }
  } finally { restore() }
})

Deno.test('FK1: rebind_card — vazba přes subscription_bind_card z Checkoutu i z prvního dokladu; první doklad je splátka, ne dvojí předplatné', async () => {
  net()
  try {
    const d = db()
    const binds: Row[] = []
    d.rpcs.subscription_bind_card = (a) => { binds.push(a); const again = d.rows('subscriptions')[0].stripe_subscription_id === a.p_stripe_subscription
      d.rows('subscriptions')[0].stripe_subscription_id = a.p_stripe_subscription; return { data: { success: true, already: again }, error: null } }
    const st = stripe()
    const ses = { id: 'cs_r', mode: 'subscription', subscription: 'sub_NEW', customer: 'cus_1', metadata: { type: 'subscription', purpose: 'rebind_card', subscription_id: 's1', prev_sub: 'sub_A' } }
    eq(await (await handleSubscriptionEvent(d, st, evt('checkout.session.completed', ses)))?.json(), { received: true, subscription: 'rebind_card', bind: 'bound' })
    eq([binds[0], st.calls.some((c) => c[0] === 'sub.cancel' && c[1] === 'sub_A'), st.calls.some((c) => c[0] === 'sub.cancel' && c[1] === 'sub_NEW')],
      [{ p_id: 's1', p_stripe_customer: 'cus_1', p_stripe_subscription: 'sub_NEW' }, true, false])
    eq(await (await handleSubscriptionEvent(d, st, evt('checkout.session.completed', ses)))?.json(), { received: true, subscription: 'rebind_card', bind: 'bound' }, 'opakované doručení')
    // opačné pořadí: první doklad (splátka splatná hned) dorazí dřív než checkout.session.completed
    const d2 = db()
    let bound = 0, paid: Row | null = null
    d2.rpcs.subscription_bind_card = (a) => { bound++; d2.rows('subscriptions')[0].stripe_subscription_id = a.p_stripe_subscription; return { data: { success: true }, error: null } }
    d2.rpcs.subscription_record_payment = (a) => { paid = a; return { data: { success: true }, error: null } }
    const st2 = stripe()
    const inv = { id: 'in_r', subscription: 'sub_NEW', customer: 'cus_1', billing_reason: 'subscription_create', amount_paid: 149000, amount_due: 149000, currency: 'czk',
      status_transitions: { paid_at: 1800000000 }, subscription_details: { metadata: { mg_sub_id: 's1', mg_purpose: 'rebind_card', mg_prev_sub: 'sub_A' } } }
    const r = await handleSubscriptionEvent(d2, st2, evt('invoice.paid', inv))
    eq([bound, (paid as Row | null)?.p_kind, (paid as Row | null)?.p_amount, ((await r?.json()) as Row).subscription, st2.calls.some((c) => c[0] === 'sub.cancel' && c[1] === 'sub_NEW'),
      st2.calls.some((c) => c[0] === 'refund')], [1, 'installment', 1490, 'installment', false, false])
    // klasifikace: doklad nové karty není nikdy „duplicate“ ani „activate“; cizí druhé předplatné duplicitou zůstává
    const row = { id: 's1', status: 'active', billing: 'monthly', installments_paid: 3, stripe_subscription_id: 'sub_A' }
    eq([classifyInvoice(row, invoiceInfo(inv)), classifyInvoice({ ...row, installments_paid: 12 }, invoiceInfo(inv)),
      classifyInvoice(row, invoiceInfo({ ...inv, subscription_details: { metadata: { mg_sub_id: 's1' } }, billing_reason: 'subscription_cycle' }))],
      ['installment', 'renewal', 'duplicate'])
  } finally { restore() }
})
