// ===== _tests/sub_swap_paid_paths_test.ts =====
// Zaplacená výměna motorky u výpůjčky z předplatného: KAŽDÁ potvrzovací cesta předá RPC skutečně zaplacenou částku
// (p_paid) + značku platby, takže se výměna zapíše a nevrací se. Webhook (karta appka / web / s objednávkou e-shopu)
// má test celého handleru ve storno_sub_swap_paid_flow_test.ts; tady: complete_extension, opakování z process-payment,
// odpuštěný doplatek, krypto, převod (Fio) a pravidlo „vratka jen když platbu nejde s doplatkem spárovat“.
import { FakeDb } from './fake-supabase.ts'
import { applyPaidExtension } from '../_shared/extension-apply.ts'
import { confirmChange } from '../_shared/crypto/confirm-more.ts'
import { handleChange } from '../fio-sync/confirm-change.ts'
import { waiveExtensionFlow } from '../process-payment/pp-waiver.ts'

Deno.env.set('STRIPE_SECRET_KEY', Deno.env.get('STRIPE_SECRET_KEY') || 'sk_test_dummy')
const { handleCompleteExtension } = await import('../process-payment/complete-extension.ts')

type Row = Record<string, unknown>
function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
const CHG = JSON.stringify({ _sub_swap: { m: 'm2', d: '2027-05-03' } })
const realFetch = globalThis.fetch
const quiet = () => { globalThis.fetch = (() => Promise.resolve(new Response('{"success":true}', { status: 200 }))) as unknown as typeof fetch }
const loud = () => { globalThis.fetch = realFetch }

/** DB s RPC výměny jako SQL: dry-run = doplatek `net`; zápis chce značku platby a p_paid ≥ net − 0,5. */
function world(net: number, extra: Record<string, Row[]> = {}) {
  const d = new FakeDb({ bookings: [{ id: 'b1', user_id: 'u1', subscription_id: 's1', status: 'reserved', payment_status: 'paid', total_price: 0,
    modification_history: [] }], debug_log: [], ...extra })
  const commits: Row[] = []
  d.rpcs.subscription_swap_moto = ((a: Row) => {
    if (a.p_dry_run) return { data: { success: true, mode: 'split', net, payment_required: net > 0 }, error: null }
    commits.push({ paid: a.p_paid, ref: a.p_payment_ref })
    if (a.p_paid == null) return { data: { success: true, mode: 'split', net, payment_required: true }, error: null }
    if (!a.p_payment_ref || Number(a.p_paid) < net - 0.5) return { data: { success: false, error: 'paid_mismatch' }, error: null }
    return { data: { success: true, mode: 'split', net, new_booking_id: 'b2' }, error: null }
  }) as never
  return { d, commits }
}

Deno.test('cesta complete_extension (web po návratu ze Stripe): p_paid = částka session', async () => {
  const w = world(600)
  const stripe = {
    checkout: { sessions: { retrieve: () => Promise.resolve({ id: 'cs_1', payment_status: 'paid', status: 'complete', payment_intent: 'pi_w', currency: 'czk',
      amount_total: 60000, metadata: { type: 'extension', booking_id: 'b1', chg: CHG } }) } },
    paymentIntents: { retrieve: () => Promise.resolve({ id: 'pi_w', status: 'succeeded', metadata: {}, currency: 'czk', amount: 60000, amount_received: 60000,
      created: Math.floor(Date.now() / 1000) - 60 }), update: () => Promise.resolve({}) },
    refunds: { list: () => Promise.resolve({ data: [] }) },
  }
  const res = await handleCompleteExtension(new Request('https://x'), { action: 'complete_extension', session_id: 'cs_1' }, w.d,
    { stripe, auth: () => Promise.resolve({ kind: 'user', userId: 'u1' }) })
  const j = await res.json()
  eq(w.commits, [{ paid: 600, ref: 'pi_w' }], JSON.stringify(j))
  eq(j.state === 'applied' || j.success === true, true, JSON.stringify(j))
})

Deno.test('cesta complete_extension (appka, PaymentIntent): p_paid = částka PaymentIntentu', async () => {
  const w = world(600)
  const stripe = {
    paymentIntents: { retrieve: () => Promise.resolve({ id: 'pi_a', status: 'succeeded', currency: 'czk', amount: 60000, amount_received: 60000,
      metadata: { type: 'extension', booking_id: 'b1', chg: CHG, supabase_user_id: 'u1', attempt_id: 'att-9' }, created: Math.floor(Date.now() / 1000) - 60 }), update: () => Promise.resolve({}) },
    refunds: { list: () => Promise.resolve({ data: [] }) },
  }
  const res = await handleCompleteExtension(new Request('https://x'), { action: 'complete_extension', payment_intent_id: 'pi_a', booking_id: 'b1' }, w.d,
    { stripe, auth: () => Promise.resolve({ kind: 'user', userId: 'u1' }) })
  eq(w.commits, [{ paid: 600, ref: 'pi_a' }], JSON.stringify(await res.json()))
})

Deno.test('cesta opakování z process-payment (dřívější zaplacený pokus): p_paid = částka dřívější platby', async () => {
  const w = world(600)
  // přesně tvar volání z process-payment/index.ts (paidPrev = amount_received / 100, payRef = id platby)
  const pi = { id: 'pi_prev', amount_received: 60000, amount: 60000, created: Math.floor(Date.now() / 1000) - 600, metadata: { chg: CHG } }
  const r = await applyPaidExtension(w.d, { bookingId: 'b1', chg: pi.metadata.chg, srv: null, paidCzk: (pi.amount_received || pi.amount || 0) / 100,
    payRef: pi.id, rounding: 0, since: new Date(pi.created * 1000).toISOString(), via: 'process-payment' })
  eq([r.state, w.commits], ['applied', [{ paid: 600, ref: 'pi_prev' }]])
})

Deno.test('cesta odpuštěný doplatek do 1 Kč: počítá se jako zaplacený, výměna zapsána', async () => {
  const w = world(0.8)
  const res = await waiveExtensionFlow(w.d, { bookingId: 'b1', change: JSON.parse(CHG), srv: null, due: 0.8, saved: false, attemptId: 'att-1' })
  const j = await res.json()
  eq([j.success, w.commits.length, w.commits[0].paid], [true, 1, 0.8], JSON.stringify(j))
  eq(String(w.commits[0].ref).startsWith('waive:att-1:'), true)
})

Deno.test('cesta krypto (crypto-sync → confirmChange): p_paid = částka požadavku v Kč, značka KRYPTO …', async () => {
  const w = world(600)
  quiet()
  try {
    const out = await confirmChange({ sb: w.d, env: { url: 'http://local.test', key: 'svc' } } as never,
      { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', booking_id: 'b1', asset: 'btc', amount_czk: 600, chg: CHG, srv: null, created_at: new Date().toISOString() })
    eq(out.status, 'paid', JSON.stringify(out))
    eq(w.commits, [{ paid: 600, ref: 'KRYPTO BTC aaaaaaaabbbb' }])
  } finally { loud() }
})

Deno.test('cesta převod (fio-sync → handleChange): p_paid = částka požadavku, značka FIO <id>', async () => {
  const w = world(600, { bank_payment_requests: [{ id: 'r1', status: 'pending', booking_id: 'b1', amount: 600, chg: CHG }], admin_audit_log: [], bank_transactions: [] })
  quiet()
  try {
    const tx = { fio_id: 777, tx_date: '2027-04-30', amount: 600, currency: 'CZK', vs: '10000400', counter_account: '123', counter_bank: '0100',
      counter_name: 'Zákazník', message: null, tx_type: null }
    const req = { id: 'r1', status: 'pending', booking_id: 'b1', amount: 600, chg: CHG, srv: null, created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3600_000).toISOString() }
    const out = await handleChange({ sb: w.d, caps: {} as never, env: { url: 'http://local.test', key: 'svc' } }, tx, req, { manual: false, accept: false, vs: '10000400' })
    eq(out.status, 'confirmed_change', JSON.stringify(out))
    eq(w.commits, [{ paid: 600, ref: 'FIO 777' }])
  } finally { loud() }
})

Deno.test('částka změny nejde z platby oddělit: platba doplatek kryje → zapsat; nekryje → vratka; neznámá → obsluha', async () => {
  const ok = world(600)
  const r1 = await applyPaidExtension(ok.d, { bookingId: 'b1', chg: CHG, paidCzk: null, totalCzk: 1000, payRef: 'pi_b' })
  eq([r1.state, ok.commits], ['applied', [{ paid: 600, ref: 'pi_b' }]])
  const low = world(600)
  const r2 = await applyPaidExtension(low.d, { bookingId: 'b1', chg: CHG, paidCzk: null, totalCzk: 300, payRef: 'pi_c' })
  eq([r2.state, (r2 as Row).reason, (r2 as Row).manual, low.commits.length], ['failed', 'paid_mismatch', undefined, 0])
  const unk = world(600)
  const r3 = await applyPaidExtension(unk.d, { bookingId: 'b1', chg: CHG, paidCzk: null, payRef: 'pi_d' })
  eq([r3.state, (r3 as Row).reason, (r3 as Row).manual, unk.commits.length], ['failed', 'paid_amount_unknown', true, 0])
  // skutečně nižší platba, než doplatek (cena mezitím stoupla) → SQL odmítne → vratka (platbu nejde spárovat)
  const rise = world(900)
  const r4 = await applyPaidExtension(rise.d, { bookingId: 'b1', chg: CHG, paidCzk: 600, payRef: 'pi_e' })
  eq([r4.state, (r4 as Row).reason], ['failed', 'paid_mismatch'])
})
