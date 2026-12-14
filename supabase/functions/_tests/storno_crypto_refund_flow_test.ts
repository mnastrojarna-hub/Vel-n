// ===== _tests/storno_crypto_refund_flow_test.ts =====
// Krypto platby K4 (2026-12-14): process-refund u rezervace / objednávky zaplacené kryptem —
//  C1 storno rezervace zaplacené kryptem → dobropis s textem krypto vratky (K1 §6), crypto_refund_open, mail
//     crypto_refund_address s odkazem /vratka-krypto?t=…, ŽÁDNÝ Fio příkaz, payment_status refund_pending,
//  C2 bez krypto SQL (tabulka / RPC chybí) = dnešní ruční vratka převodem beze změny,
//  C3 crypto_refund_open selže → dnešní ruční cesta + mail obsluze, Fio se u krypto platby nepouští,
//  C4 objednávka zaplacená kryptem → krypto vratka bez dobropisu; objednávka bez krypto platby → dnešní 404.
// Spouští storno_hotfix_test.ts (podproces s import mapou storno-flow-map.json).
// deno-lint-ignore-file no-explicit-any
import { BID, EMAIL, boot, bk, call, creditNotes, fresh, opsMails, rows } from './storno-harness.ts'

const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
if (MAPPED) await boot()

// zachytí šablonové maily (send-email s template_slug) — harness ukládá jen to/subject/raw_html
const tplMails: Array<{ to: string; slug: string; vars: Record<string, string> }> = []
const g = globalThis as any
const origFetch = g.fetch
// jen v podprocesu storno harnessu (MAPPED) — v běžném běhu všech testů nesmí přepsat globální fetch ostatním testům
if (MAPPED) g.fetch = (input: any, init?: any) => {
  const url = typeof input === 'string' ? input : input.url
  if (url.endsWith('/functions/v1/send-email')) {
    try { const b = JSON.parse(String(init?.body || '{}')); if (b.template_slug) tplMails.push({ to: String(b.to), slug: b.template_slug, vars: b.template_vars || {} }) } catch { /* ignore */ }
  }
  return origFetch(input, init)
}

const CRYPTO = { payment_method: 'crypto', pay_channel: 'crypto', stripe_payment_intent_id: null }
const OID = '99999999-8888-4777-8666-555555555555'
const db = () => g.__STORNO_DB
function cryptoWorld(o: { rpc?: boolean; rpcFails?: boolean } = {}) {
  fresh(10, { booking: { ...CRYPTO, status: 'cancelled' } })
  tplMails.length = 0
  rows('crypto_payment_requests').push({ id: 'req-1', booking_id: BID, status: 'paid', asset: 'btc', rate_czk: 2_000_000, paid_at: '2026-12-01T10:00:00Z' })
  const calls: any[] = []
  if (o.rpc !== false) {
    db().rpcs.crypto_refund_open = (a: any) => {
      calls.push(a)
      if (o.rpcFails) return { data: { success: false, error: 'nothing_to_refund' }, error: null }
      return { data: { success: true, reused: false, id: 'cr-1', asset: 'btc', amount_crypto: 0.0015, address_token: 'tok123',
        created_at: '2026-12-14T10:00:00Z', due_at: '2027-01-13T10:00:00Z' }, error: null }
    }
  }
  return calls
}
const fioCalls = () => rows('debug_log').filter((d: any) => String(d.action || '').startsWith('fio_refund'))

Deno.test({ name: 'K4 C1: storno rezervace zaplacené kryptem → dobropis „v kryptoměně (BTC)“, crypto_refund_open, mail s odkazem, bez Fio', ignore: !MAPPED, fn: async () => {
  const calls = cryptoWorld()
  const r = await call('process-refund', { booking_id: BID, reason: 'cancellation' }, 'admin')
  if (!r?.success || !r.crypto || r.crypto_refund_id !== 'cr-1' || r.asset !== 'btc') throw new Error('odpověď ' + JSON.stringify(r))
  const cn = creditNotes()
  if (cn.length !== 1 || Math.abs(Number(cn[0].total)) !== 3000) throw new Error('dobropis ' + JSON.stringify(cn))
  if (!String(cn[0].notes).includes('v kryptoměně (BTC) do 30 dnů')) throw new Error('text dobropisu: ' + cn[0].notes)
  if (calls.length !== 1 || calls[0].p_booking_id !== BID || calls[0].p_credit_note_id !== cn[0].id || calls[0].p_amount_czk !== 3000) throw new Error('RPC ' + JSON.stringify(calls))
  const m = tplMails.filter((x) => x.slug === 'crypto_refund_address')
  if (m.length !== 1 || m[0].to !== EMAIL || !m[0].vars.refund_url?.endsWith('/vratka-krypto?t=tok123') || m[0].vars.deadline !== '30 dnů') throw new Error('mail ' + JSON.stringify(m))
  if (bk().payment_status !== 'refund_pending') throw new Error('payment_status ' + bk().payment_status)
  if (fioCalls().length) throw new Error('Fio se u krypto platby nesmí volat')
}})

Deno.test({ name: 'K4 C2: bez krypto SQL (tabulka i RPC chybí) = dnešní ruční vratka převodem', ignore: !MAPPED, fn: async () => {
  fresh(10, { booking: { payment_method: 'qr', pay_channel: 'qr', stripe_payment_intent_id: null, status: 'cancelled' } })
  tplMails.length = 0
  const r = await call('process-refund', { booking_id: BID, reason: 'cancellation' }, 'admin')
  if (!r?.success || r.crypto || r.code !== 'manual_refund_pending') throw new Error('odpověď ' + JSON.stringify(r))
  if (!String(creditNotes()[0]?.notes).includes('převodem na účet do 14 dnů')) throw new Error('text dobropisu ' + creditNotes()[0]?.notes)
  if (tplMails.some((x) => x.slug === 'crypto_refund_address')) throw new Error('krypto mail bez krypto platby')
}})

Deno.test({ name: 'K4 C3: crypto_refund_open selže → ruční cesta + mail obsluze, Fio ne', ignore: !MAPPED, fn: async () => {
  cryptoWorld({ rpcFails: true })
  const r = await call('process-refund', { booking_id: BID, reason: 'cancellation' }, 'admin')
  if (!r?.success || r.crypto || r.code !== 'manual_refund_pending') throw new Error('odpověď ' + JSON.stringify(r))
  if (!opsMails.some((m) => m.subject.includes('Krypto vratku'))) throw new Error('chybí mail obsluze: ' + JSON.stringify(opsMails.map((m) => m.subject)))
  if (fioCalls().length) throw new Error('Fio se u krypto platby nesmí volat')
  if (tplMails.some((x) => x.slug === 'crypto_refund_address')) throw new Error('mail zákazníkovi bez založené vratky')
}})

Deno.test({ name: 'K4 C4: objednávka zaplacená kryptem → krypto vratka bez dobropisu; jiná objednávka beze změny', ignore: !MAPPED, fn: async () => {
  const calls = cryptoWorld()
  rows('shop_orders').push({ id: OID, order_number: 'OBJ-2026-01234', total: 1500, payment_status: 'paid', customer_email: 'shop@example.com', customer_id: null })
  rows('crypto_payment_requests').push({ id: 'req-2', order_id: OID, status: 'paid', asset: 'btc', rate_czk: 2_000_000, paid_at: '2026-12-02T10:00:00Z' })
  const before = creditNotes().length
  const r = await call('process-refund', { order_id: OID, amount: 1500, reason: 'crypto_order_refund' }, 'admin')
  if (!r?.success || r.code !== 'crypto_refund_pending' || r.amount !== 1500) throw new Error('odpověď ' + JSON.stringify(r))
  if (calls.length !== 1 || calls[0].p_order_id !== OID || calls[0].p_booking_id !== null) throw new Error('RPC ' + JSON.stringify(calls))
  if (creditNotes().length !== before) throw new Error('k objednávce se dobropis nevystavuje')
  const m = tplMails.find((x) => x.slug === 'crypto_refund_address')
  if (m?.to !== 'shop@example.com' || !String(m.vars.lead).startsWith('Objednávka OBJ-2026-01234')) throw new Error('mail ' + JSON.stringify(m))
  // objednávka bez krypto platby → dnešní chování (cryptoOrderRefund null)
  rows('shop_orders').push({ id: 'other-order', total: 100, payment_status: 'paid' })
  const r2 = await call('process-refund', { order_id: 'other-order', reason: 'x' }, 'admin')
  if (r2?.crypto || calls.length !== 1) throw new Error('jiná objednávka šla krypto cestou ' + JSON.stringify(r2))
}})
