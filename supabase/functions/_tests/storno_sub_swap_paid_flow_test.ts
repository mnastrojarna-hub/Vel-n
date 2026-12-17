// ===== _tests/storno_sub_swap_paid_flow_test.ts =====
// Zaplacená výměna motorky u výpůjčky z PŘEDPLATNÉHO přes webhook (celý handler nad falešným Stripe, import mapa
// storno-flow-map.json): každá cesta předá RPC skutečně zaplacenou částku + značku platby → výměna se ZAPÍŠE, nevrací se.
//   W1 payment_intent.succeeded (appka kartou)        p_paid = částka PaymentIntentu (+ opakovaná událost nic nezmění)
//   W2 checkout.session.completed (web kartou)        p_paid = částka session
//   W3 session s přibalenou objednávkou e-shopu       část výměny nejde oddělit → doplatek z dry-runu, platba ho kryje
// deno-lint-ignore-file no-explicit-any
import { BID, boot, deliver, fresh, rows, webhookStatuses, world } from './storno-harness.ts'

const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
const db = () => (globalThis as any).__STORNO_DB
const now = () => Math.floor(Date.now() / 1000)
const CHG = JSON.stringify({ _sub_swap: { m: 'moto-new', d: '2027-05-03' } })
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })

/** Rezervace z předplatného + RPC výměny: dry-run vrací doplatek `net`, zápis vyžaduje p_paid ≥ net a značku platby. */
function subBooking(net: number) {
  fresh(10, { booking: { subscription_id: 'sub-1', payment_status: 'paid', status: 'reserved', total_price: 0, modification_history: [] } })
  for (const t of ['financial_events', 'debug_log', 'invoices', 'shop_orders']) db().rows(t)
  const calls: any[] = []
  let done: string | null = null
  db().rpcs.subscription_swap_moto = (a: any) => {
    calls.push({ ...a })
    if (a.p_dry_run) return { data: { success: true, mode: 'split', net, payment_required: net > 0 }, error: null }
    if (done && done === a.p_payment_ref) return { data: { success: true, already: true, mode: 'split', net: 0 }, error: null }
    if (a.p_paid == null) return { data: { success: true, mode: 'split', net, payment_required: true }, error: null }
    if (!a.p_payment_ref || a.p_paid < net - 0.5) return { data: { success: false, error: 'paid_mismatch' }, error: null }
    done = a.p_payment_ref
    return { data: { success: true, mode: 'split', net, new_booking_id: 'b-new' }, error: null }
  }
  return { calls, commits: () => calls.filter((c) => !c.p_dry_run), applied: () => !!done }
}
const failures = () => rows('debug_log').filter((d: any) => d.action === 'paid_change_failed')
const tail = () => JSON.stringify(rows('debug_log').map((d: any) => d.action).slice(-8))
const piEv = (id: string, pi: string, md: Record<string, string>) => ({ id, type: 'payment_intent.succeeded', created: now(), data: { object: { id: pi,
  object: 'payment_intent', amount: 60000, amount_received: 60000, currency: 'czk', status: 'succeeded', metadata: md, customer: 'cus_1', created: now() - 30, latest_charge: 'ch_x' } } })

T('předplatné W1: výměna zaplacená kartou v appce (payment_intent.succeeded) → p_paid = částka platby, výměna zapsána', async () => {
  await boot()
  const s = subBooking(600)
  const md = { booking_id: BID, type: 'extension', chg: CHG }
  world().addPi('pi_sw1', 600, md, -30)
  await deliver([piEv('evt_sw1', 'pi_sw1', md)])
  const c = s.commits()
  if (webhookStatuses[0] !== 200 || c.length !== 1 || c[0].p_paid !== 600 || c[0].p_payment_ref !== 'pi_sw1' || !s.applied()) {
    throw new Error(`status ${webhookStatuses[0]}, zápisy ${JSON.stringify(c)}, log ${tail()}`)
  }
  if (failures().length || world().refunds.length) throw new Error('zaplacená výměna skončila vratkou')
  await deliver([piEv('evt_sw1b', 'pi_sw1', md)])
  if (failures().length || world().refunds.length) throw new Error('opakovaná událost skončila vratkou')
})

function session(id: string, pi: string, haleru: number, md: Record<string, string>) {
  return { id, object: 'checkout.session', mode: 'payment', payment_status: 'paid', status: 'complete', currency: 'czk', amount_total: haleru,
    payment_intent: pi, metadata: md, client_reference_id: BID, customer: null, created: now() - 30 }
}

T('předplatné W2: výměna zaplacená na webu (checkout.session.completed) → p_paid = částka session, výměna zapsána', async () => {
  await boot()
  const s = subBooking(600)
  const md = { booking_id: BID, type: 'extension', chg: CHG }
  world().addPi('pi_sw2', 600, md, -30)
  await deliver([{ id: 'evt_sw2', type: 'checkout.session.completed', created: now(), data: { object: session('cs_sw2', 'pi_sw2', 60000, md) } }])
  const c = s.commits()
  if (c.length !== 1 || c[0].p_paid !== 600 || c[0].p_payment_ref !== 'pi_sw2' || !s.applied()) throw new Error(`zápisy ${JSON.stringify(c)}, log ${tail()}`)
  if (failures().length || world().refunds.length) throw new Error('zaplacená výměna skončila vratkou')
})

T('předplatné W3: výměna zaplacená jednou platbou s objednávkou e-shopu → doplatek z dry-runu, výměna zapsána', async () => {
  await boot()
  const s = subBooking(600)
  const md = { booking_id: BID, type: 'extension', chg: CHG, shop_order_id: 'so-1' }
  db().rows('shop_orders').push({ id: 'so-1', status: 'new', payment_status: 'unpaid', total: 400 })
  world().addPi('pi_sw3', 1000, md, -30)
  await deliver([{ id: 'evt_sw3', type: 'checkout.session.completed', created: now(), data: { object: session('cs_sw3', 'pi_sw3', 100000, md) } }])
  const c = s.commits()
  if (c.length !== 1 || c[0].p_paid !== 600 || c[0].p_payment_ref !== 'pi_sw3' || !s.applied()) throw new Error(`volání ${JSON.stringify(s.calls)}, log ${tail()}`)
  if (!rows('debug_log').some((d: any) => d.action === 'sub_extra_paid_matched')) throw new Error('chybí záznam sub_extra_paid_matched')
  if (failures().length || world().refunds.length) throw new Error('zaplacená výměna skončila vratkou')
})
