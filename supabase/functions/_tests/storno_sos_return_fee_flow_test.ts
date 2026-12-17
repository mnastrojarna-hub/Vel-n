// ===== _tests/storno_sos_return_fee_flow_test.ts =====
// SOS náhradní motorka (SQL 20261215b8c): zákazník na NÁHRADNÍ rezervaci zruší odvoz → SQL sníží cenu a delivery_fee
// PŮVODNÍ rezervace (už `completed`, s konečnou fakturou) a zavolá process-refund pro původní rezervaci
// {amount, reason:'edit', source:'edit'} pod service role. Ověřuje celý handler nad falešným Stripe:
//   S1 vratka proběhne z platby původní rezervace + jeden dobropis na přesnou částku; stav rezervace beze změny
//   S2 opakované volání (retry pg_net / dvojí dispatch) nevrátí ani nedobropisuje podruhé
//   S3 webhook charge.refunded k téže vratce nevystaví druhý dobropis
//   S4 původní rezervace z předplatného (nájem 0 Kč, zaplacený jen odvoz): vratka se nezastaví na „není co vracet“
// deno-lint-ignore-file no-explicit-any
import { BID, boot, call, creditNotes, deliver, fresh, refundedKc, rows, TOTAL, world } from './storno-harness.ts'

const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/stripe@14').startsWith('file:') } catch { return false } })()
const db = () => (globalThis as any).__STORNO_DB
const bk = () => rows('bookings')[0]
const T = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !MAPPED, sanitizeOps: false, sanitizeResources: false, fn })
const FEE = 300

/** Původní rezervace po SOS: dokončená, konečná faktura na původní cenu, SQL už snížilo cenu o poplatek za odvoz. */
function original() {
  fresh(-5, { booking: { status: 'completed', total_price: TOTAL - FEE, delivery_fee: 0, ended_by_sos: true,
    modification_history: [{ at: new Date().toISOString(), type: 'sos_return_fee_refunded', source: 'sos', amount: FEE, replacement_booking_id: 'b-repl' }] } })
  rows('invoices').push({ id: crypto.randomUUID(), booking_id: BID, type: 'final', status: 'issued', total: TOTAL, number: 'KF-2026-0001',
    issue_date: '2026-12-10', created_at: new Date(Date.now() - 3600_000).toISOString() })
  for (const t of ['financial_events', 'debug_log']) db().rows(t)
}
const body = { booking_id: BID, amount: FEE, reason: 'edit', source: 'edit' }
const state = () => `vráceno ${refundedKc()} Kč, dobropisy ${JSON.stringify(creditNotes().map((c: any) => c.total))}, stav ${bk().status}/${bk().payment_status}, log ${JSON.stringify(rows('debug_log').map((d: any) => d.action).slice(-8))}`

T('SOS S1: vratka poplatku za odvoz z dokončené původní rezervace s konečnou fakturou — vratka + jeden dobropis, stav beze změny', async () => {
  await boot(); original()
  const r = await call('process-refund', body, 'service')
  if (r.success !== true) throw new Error(`odmítnuto: ${JSON.stringify(r)} — ${state()}`)
  const cn = creditNotes()
  if (refundedKc() !== FEE || cn.length !== 1 || Math.abs(Number(cn[0].total)) !== FEE) throw new Error(state())
  if (bk().status !== 'completed' || Number(bk().total_price) !== TOTAL - FEE) throw new Error(`rezervace změněna: ${state()}`)
  // částečná vratka úpravy značí rezervaci 'partial_refund' (stejně jako každá jiná úprava s vratkou) — nikdy 'refunded'
  if (!['paid', 'partial_refund'].includes(bk().payment_status)) throw new Error(`payment_status ${bk().payment_status}`)
  if (!/Úprava rezervace/.test(String(cn[0].items?.[0]?.description || ''))) throw new Error(`text dobropisu: ${JSON.stringify(cn[0].items)}`)
})

T('SOS S2: opakované volání téže vratky nevrátí ani nedobropisuje podruhé', async () => {
  await boot(); original()
  await call('process-refund', body, 'service')
  const r2 = await call('process-refund', body, 'service')
  if (refundedKc() !== FEE || creditNotes().length !== 1) throw new Error(`podruhé: ${JSON.stringify(r2)} — ${state()}`)
})

T('SOS S3: webhook k téže vratce (charge.refunded / refund.updated) nevystaví druhý dobropis', async () => {
  await boot(); original()
  await call('process-refund', body, 'service')
  await deliver(world().takeEvents(), 2)
  if (refundedKc() !== FEE || creditNotes().length !== 1) throw new Error(state())
  if (bk().status !== 'completed') throw new Error(state())
})

T('SOS S4: původní rezervace z předplatného (cena po snížení 0 Kč, zaplacen byl jen odvoz) — vratka proběhne, dobropis říká proč', async () => {
  await boot()
  fresh(-5, { booking: { status: 'completed', total_price: 0, delivery_fee: 0, subscription_id: 'sub-1', payment_method: 'subscription', subscription_extra_paid: 0,
    modification_history: [{ at: new Date().toISOString(), type: 'sos_return_fee_refunded', source: 'sos', amount: TOTAL, replacement_booking_id: 'b-repl' }] } })
  db().rows('subscriptions').push({ id: 'sub-1', plan_name: 'STANDARD', plan_code: 'standard' })
  for (const t of ['financial_events', 'debug_log']) db().rows(t)
  const r = await call('process-refund', { ...body, amount: TOTAL }, 'service')
  const cn = creditNotes()
  if (r.success !== true || r.code === 'subscription_nothing_paid' || refundedKc() !== TOTAL || cn.length !== 1 || Math.abs(Number(cn[0].total)) !== TOTAL) {
    throw new Error(`${JSON.stringify(r)} — ${state()}`)
  }
  if (bk().status !== 'completed') throw new Error(state())
  if (!/předplatného \(tarif STANDARD\)/.test(String(cn[0].items?.[0]?.description || ''))) throw new Error(`text dobropisu: ${JSON.stringify(cn[0].items)}`)
})
