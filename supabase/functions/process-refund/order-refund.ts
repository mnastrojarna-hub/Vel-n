// ===== process-refund/order-refund.ts =====
// Vrácení peněz za objednávku e-shopu / poukaz zaplacenou KARTOU (Velín → E-shop → objednávka → „Vrátit peníze na kartu“;
// majitel 2026-12-29). Dřív větev objednávky četla neexistující shop_orders.total_amount a skončila vždy „nenalezeno“.
//  • Jen platba, která patří VÝHRADNĚ této objednávce. Zboží přibalené k rezervaci (jedna platba za obojí) a objednávky
//    předplatného se odmítnou: vratka by se promítla do rezervace / tarifu, ty mají vlastní postup.
//  • Vrací se nejvýš to, co na platbě ještě zbývá. „Vráceno“ (payment_status) až když nezbývá nic; po částečné vratce
//    zůstává „Zaplaceno“ a kolik se vrátilo, říkají dobropisy.
//  • Ke každé vratce dobropis k dokladu objednávky (tržby = doklady). Jedna vratka = jeden dobropis (stripe_refund_id).
//  • Vrátil-li už někdo peníze ve Stripe, chybějící dobropisy se doplní a nic dalšího se neposílá.
//  • E-mail s dobropisem posílá Velín zvlášť přes send-invoice-email (obsluha ho může vypnout); zboží a poukazy se vratkou nemění (řeší obsluha ve Velínu).
// deno-lint-ignore-file no-explicit-any
import { paymentCurrencyOk } from '../_shared/currency.ts'
import { failedRefund, failedRefundIds, isReplayOfFailed, REPLAYED_FAILED, replayedFailedRefund, retrySuffix } from './retry-key.ts'
import { creditNoteIssuer } from './credit-note-issuer.ts'

type Dlog = (action: string, status: string, extra?: Record<string, unknown>) => unknown
export interface OrderRefundDeps {
  supabase: any; stripe: any; dlog: Dlog
  nextNumber: () => Promise<string>
  renderHtml: (o: any) => string
  toPdf: (html: string) => Promise<Uint8Array | null>
  opsMail: (subject: string, html: string) => Promise<unknown>
}
type Out = { status: number; body: Record<string, unknown> }
const no = (status: number, code: string, error: string, extra: Record<string, unknown> = {}): Out =>
  ({ status, body: { success: false, code, error, ...extra } })
const kc = (h: number) => Math.round(h) / 100
const day = () => new Date().toISOString().slice(0, 10)
const czDate = (d: string) => new Date(d).toLocaleDateString('cs-CZ')
const COLS = 'id, order_number, customer_id, customer_name, customer_email, customer_phone, billing_address, customer_company, '
  + 'customer_ico, customer_dic, total, payment_status, subscription_id, stripe_payment_intent_id, stripe_session_id'

/** Zaplacený PaymentIntent objednávky (uložený, jinak ze zaplacené Checkout Session). */
async function orderIntent(d: OrderRefundDeps, o: any): Promise<string | null> {
  if (o.stripe_payment_intent_id) return o.stripe_payment_intent_id
  if (!o.stripe_session_id) return null
  try {
    const s = await d.stripe.checkout.sessions.retrieve(o.stripe_session_id)
    const pi = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id || null
    if (!pi || s.payment_status !== 'paid') return null
    await d.supabase.from('shop_orders').update({ stripe_payment_intent_id: pi }).eq('id', o.id)
    return pi
  } catch (e) { await d.dlog('order_session_pi_failed', 'error', { error: (e as Error).message }); return null }
}

/** Patří platba i něčemu jinému (rezervaci, jiné objednávce)? Chyba čtení = vyhodí (radši nevracet). */
async function sharedPayment(d: OrderRefundDeps, o: any, pi: any): Promise<boolean> {
  const md = pi.metadata || {}
  if (md.booking_id || [md.order_id, md.shop_order_id].some((x) => x && x !== o.id)) return true
  const { data: bk, error: e1 } = await d.supabase.from('bookings').select('id').eq('stripe_payment_intent_id', pi.id).limit(1)
  if (e1) throw new Error(e1.message)
  const { data: so, error: e2 } = await d.supabase.from('shop_orders').select('id').eq('stripe_payment_intent_id', pi.id).neq('id', o.id).limit(1)
  if (e2) throw new Error(e2.message)
  return !!(bk?.length || so?.length)
}

/** Dobropis k vratce (existující se jen vrátí). Selže-li zápis, dostane obsluha e-mail — peníze už odešly. */
async function creditNote(d: OrderRefundDeps, o: any, refund: any, card: any): Promise<{ id: string; number: string } | null> {
  const sb = d.supabase
  const same = () => sb.from('invoices').select('id, number').eq('stripe_refund_id', refund.id).eq('type', 'credit_note').neq('status', 'cancelled').limit(1)
  const { data: had } = await same()
  if (had?.length) return had[0]
  const czk = kc(Number(refund.amount || 0))
  const { data: docs } = await sb.from('invoices').select('id, number, type, customer_snapshot').eq('order_id', o.id)
    .in('type', ['shop_final', 'payment_receipt']).neq('status', 'cancelled').order('created_at', { ascending: false })
  const orig = (docs || []).find((x: any) => x.type === 'shop_final') || (docs || [])[0] || null
  const label = `objednávka ${o.order_number || o.id}`
  const number = await d.nextNumber(), issue = day()
  const row: Record<string, unknown> = {
    number, type: 'credit_note', customer_id: o.customer_id || null, order_id: o.id,
    items: [{ description: `Dobropis – vrácení platby zákazníkovi (${label})`, qty: 1, unit_price: -czk }],
    subtotal: -czk, tax_amount: 0, total: -czk, issue_date: issue, due_date: issue, status: 'issued', source: 'refund',
    variable_symbol: number, original_invoice_id: orig?.id || null, stripe_refund_id: refund.id,
    notes: `Vrácení platby kartou — ${label}. Stripe refund: ${refund.id}`,
  }
  let { data: cn, error } = await sb.from('invoices').insert(row).select('id, number').single()
  if (error?.code === '23505') {
    const { data: again } = await same()
    if (again?.length) return again[0]
    // druhá částečná vratka téže objednávky: uq_invoices_active_order_type (před SQL 20270107b) povolí jen jeden dobropis
    // k objednávce → bez order_id, vazba zůstává přes původní doklad a poznámku
    ;({ data: cn, error } = await sb.from('invoices').insert({ ...row, order_id: null }).select('id, number').single())
  }
  if (error || !cn) {
    await d.dlog('order_credit_note_failed', 'error', { refund_id: refund.id, error: error?.message || 'empty' })
    await d.opsMail('⚠️ Dobropis se nevystavil — peníze za objednávku se ale vrátily',
      `<p>${label}: na kartu se vrátilo <strong>${czk} Kč</strong> (Stripe <code>${refund.id}</code>), dobropis se ale nepodařilo `
      + 'vystavit. Otevřete objednávku ve Velínu a dejte znovu „Vrátit peníze na kartu“ — nic dalšího se nepošle, jen se doplní chybějící dobropis.</p>')
    return null
  }
  await sb.from('accounting_entries').insert({ type: 'expense', amount: -czk, category: 'refund', date: issue,
    description: `Dobropis ${number} – ${label}` })
  try {
    const s = orig?.customer_snapshot || {}
    const total = Number(o.total) || czk
    const html = d.renderHtml({
      number, issueDate: czDate(issue), reasonText: 'Vrácení platby zákazníkovi', motoModel: label, orderNumber: o.order_number || o.id,
      refundAmount: czk, refundPercent: Math.min(100, Math.round((czk / total) * 100)), bookingDates: '',
      customer: { full_name: s.name || o.customer_name || '', email: o.customer_email || '', phone: o.customer_phone || '',
        company: o.customer_company || null, company_address: o.billing_address || null, ico: o.customer_ico || '', dic: o.customer_dic || '' },
      originalInvoiceNumber: orig?.number || null, stripeRefundId: refund.id, cardBrand: card?.brand || null, cardLast4: card?.last4 || null,
      issuer: await creditNoteIssuer(sb, { creditNoteId: cn.id, originalInvoiceId: orig?.id || null }),
    })
    const pdf = await d.toPdf(html)
    const path = `invoices/${cn.id}.${pdf ? 'pdf' : 'html'}`
    const { error: upErr } = await sb.storage.from('documents').upload(path, pdf || new Blob([html], { type: 'text/html; charset=utf-8' }),
      { contentType: pdf ? 'application/pdf' : 'text/html; charset=utf-8', upsert: true })
    if (!upErr) await sb.from('invoices').update({ pdf_path: path }).eq('id', cn.id)
    else await d.dlog('order_credit_note_upload_failed', 'error', { credit_note_id: cn.id, error: upErr.message })
  } catch (e) { await d.dlog('order_credit_note_pdf_failed', 'error', { credit_note_id: cn.id, error: (e as Error).message }) }
  return cn
}

/** `amount` v Kč; bez něj (nebo ≥ zbytku) vše, co na platbě zbývá. */
export async function cardOrderRefund(d: OrderRefundDeps, orderId: string, amount: number | undefined): Promise<Out> {
  const sb = d.supabase
  const { data: o, error } = await sb.from('shop_orders').select(COLS).eq('id', orderId).maybeSingle()
  if (error) return no(500, 'order_read_failed', 'Objednávku se nepodařilo načíst. Zkuste to znovu.')
  if (!o) return no(404, 'not_found', 'Objednávka se nenašla.')
  if (o.subscription_id) return no(409, 'subscription_order', 'Tohle je platba předplatného — vrací se v sekci Předplatné, ne v e-shopu.')
  if (o.payment_status !== 'paid') return no(400, 'not_paid', o.payment_status === 'refunded' ? 'Peníze za objednávku už jsou vrácené.' : 'Objednávka není zaplacená — není co vracet.')
  if (amount != null && !(Number(amount) > 0)) return no(400, 'bad_amount', 'Zadejte částku větší než nula.')

  const piId = await orderIntent(d, o)
  if (!piId) return no(400, 'no_stripe_payment', 'K objednávce není platba kartou, ze které by šlo peníze vrátit. Vraťte je převodem na účet.')
  const pi = await d.stripe.paymentIntents.retrieve(piId)
  if (await sharedPayment(d, o, pi)) {
    await d.dlog('order_refund_shared_payment', 'warning', { payment_intent_id: piId })
    return no(409, 'bundled_payment', 'Zboží bylo zaplacené jednou platbou společně s rezervací. Automatická vratka by se promítla i do rezervace — vraťte peníze převodem na účet.')
  }
  if (!paymentCurrencyOk(pi.currency)) return no(409, 'foreign_currency_payment', 'Platba nebyla v korunách — vraťte ji ručně ve Stripe.')
  if (pi.status !== 'succeeded' || !(Number(pi.amount_received) > 0)) return no(400, 'no_stripe_payment', 'Platba kartou neproběhla — není co vracet.')

  // co už se vrátilo (i ručně ve Stripe) — z výpisu vratek platby
  const { data: list } = await d.stripe.refunds.list({ payment_intent: piId, limit: 100 })
  const live = (list || []).filter((r: any) => !failedRefund(r))
  const failed = failedRefundIds(list)
  const leftH = Math.max(0, Number(pi.amount_received) - live.reduce((s: number, r: any) => s + Number(r.amount || 0), 0))
  let card: any = null
  try {
    const ch = typeof pi.latest_charge === 'string' ? await d.stripe.charges.retrieve(pi.latest_charge) : pi.latest_charge
    card = ch?.payment_method_details?.card || null
  } catch { /* jen text na dobropisu */ }

  // dobropisy k dřívějším vratkám (ruční ve Stripe, nebo minule spadl zápis)
  const added: string[] = []
  for (const r of live) {
    const { data: has } = await sb.from('invoices').select('id').eq('stripe_refund_id', r.id).eq('type', 'credit_note').neq('status', 'cancelled').limit(1)
    if (has?.length) continue
    const cn = await creditNote(d, o, r, card)
    if (cn) added.push(cn.number)
  }
  if (leftH <= 0) {
    await sb.from('shop_orders').update({ payment_status: 'refunded' }).eq('id', o.id)
    await d.dlog('order_refund_noop', 'info', { payment_intent_id: piId, credit_notes_added: added })
    return { status: 200, body: { success: true, code: 'already_refunded', no_op: true, refund_amount: 0, remaining: 0, credit_notes_added: added } }
  }
  // vratka provedená mezitím ve Stripe: obsluha nemusí vědět, že část už odešla → nejdřív doplnit doklady a říct to
  if (added.length) {
    await d.dlog('order_refund_docs_added', 'warning', { payment_intent_id: piId, credit_notes_added: added, left_haleru: leftH })
    return { status: 200, body: { success: true, code: 'earlier_refund_found', no_op: true, refund_amount: 0, remaining: kc(leftH), credit_notes_added: added } }
  }

  const askH = amount != null ? Math.round(Number(amount) * 100) : leftH
  const h = Math.min(askH, leftH)
  const key = `order-refund:${o.id}:${h}:${leftH}${retrySuffix(failed)}`
  const started = Math.floor(Date.now() / 1000)
  await d.dlog('order_refund_create_pre', 'info', { payment_intent_id: piId, amount_haleru: h, left_haleru: leftH })
  const refund = await d.stripe.refunds.create({ payment_intent: piId, amount: h, reason: 'requested_by_customer',
    metadata: { mg_source: 'process-refund', mg_reason: 'shop_order_refund', mg_booking_id: '', mg_order_id: o.id } }, { idempotencyKey: key })
  if (failedRefund(refund) || isReplayOfFailed(refund.id, failed) || await replayedFailedRefund(d.stripe, refund, started)) {
    await d.dlog('order_refund_failed', 'error', { refund_id: refund.id, status: refund.status })
    return no(502, failedRefund(refund) ? 'refund_failed' : REPLAYED_FAILED, 'Banka vratku nepřijala — peníze se nevrátily. Zkuste to znovu, nebo je pošlete převodem.')
  }
  const doneH = Number(refund.amount || h), restH = Math.max(0, leftH - doneH)
  if (restH === 0) await sb.from('shop_orders').update({ payment_status: 'refunded' }).eq('id', o.id)
  const cn = await creditNote(d, o, refund, card)
  await d.dlog('order_refund_done', 'info', { refund_id: refund.id, amount_haleru: doneH, rest_haleru: restH, credit_note: cn?.number || null })
  return { status: 200, body: { success: true, refund_id: refund.id, refund_status: refund.status, refund_amount: kc(doneH), remaining: kc(restH),
    capped: askH > leftH, credit_note_id: cn?.id || null, credit_note_number: cn?.number || null } }
}
