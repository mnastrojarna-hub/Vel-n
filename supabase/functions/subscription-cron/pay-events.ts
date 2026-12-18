// ===== subscription-cron/pay-events.ts — aktivace, platby, dluh, obnovení (P6 §1–2, P11b 4.6–4.8, 5.2–5.6; P13) =====
import { addDays, fmtCzk, fmtDate, type Row } from '../_shared/subscription/core.ts'
import { adminNotice } from '../_shared/subscription/mail.ts'
import { amendmentFor, contractFor, receiptFor } from '../_shared/subscription/docs.ts'
import { chargeRenewal, nextPeriodPrice } from '../_shared/subscription/stripe.ts'
import { stopAllStripeSubs } from '../_shared/subscription/stripe-sync.ts'
import { discountLabel, instalment } from '../_shared/subscription/discount.ts'
import { loadDiscountRow, syncDiscount } from '../_shared/subscription/discount-sync.ts'
import { htmlToPdf, wrapDocument } from '../generate-document/render.ts'
import { type Att, attemptOf, bankOrder, dunningDates, type H, lineOf, type Res, stripeSubs } from './ctx.ts'
import { plans, switchRequest, syncAfterPayment } from './sync-events.ts'

const renderPdf = (html: string, title: string) => htmlToPdf(wrapDocument(html, title, 'cs'))

async function payment(h: H, kinds: string[]): Promise<Row | null> {
  try {
    const { data } = await h.sb.from('subscription_payments').select('id, kind, seq, amount, period_no, stripe_invoice_id, order_id, paid_at')
      .eq('subscription_id', h.sub.id).eq('status', 'paid').in('kind', kinds).gt('amount', 0)   // ne splátky za 0 Kč pokryté slevou
      .order('paid_at', { ascending: false }).limit(1)
    return (data?.[0] as Row | undefined) ?? null
  } catch { return null }
}

async function receiptAtt(h: H, p: Row | null): Promise<Att> {
  const r = p ? await receiptFor(h.sb, h.sub, p, h.profile, h.lang) : null
  return r?.path ? [{ filename: `Doklad-${r.number || h.sub.number}.pdf`, path: r.path }] : []
}

/** Smlouva jako příloha. Potvrzení koupě NIKDY neodchází bez smlouvy (P13 A6) → null = zkusit znovu. */
async function contractAtt(h: H): Promise<Att | null> {
  const c = await contractFor(h.sb, h.sub, h.profile, renderPdf, h.cfg)
  return c ? [{ filename: `Smlouva-${h.sub.number}.${c.path.endsWith('.pdf') ? 'pdf' : 'html'}`, path: c.path }] : null
}

/** `dr` = řádek se slevou z kódu / poukazu (jinak null): e-mail řekne, jaká sleva se uplatnila a kolik bude další splátka. */
function confirmVars(h: H, dr: Row | null = null): Record<string, string> {
  const monthly = h.sub.billing === 'monthly'
  const next = monthly ? lineOf(h, '_next_monthly', { next_payment_date: fmtDate(addDays(String(h.sub.paid_until || h.sub.starts_at), 1), h.lang),
    ...(dr ? { price_monthly: fmtCzk(instalment(dr, Number(dr.installments_paid || 1) + 1).amount, h.lang) } : {}) }) : lineOf(h, '_paid_full')
  const disc = dr ? lineOf(h, '_discount_line', { discount_codes: discountLabel(dr.discount_codes), discount_total: fmtCzk(dr.discount_total, h.lang) }) : ''
  return {
    next_payment_line: [disc, next].filter(Boolean).join('<br>'),
    start_note: h.sub.usable_from && h.sub.usable_from !== h.sub.starts_at ? lineOf(h, '_start_later') : '',
  }
}

export async function activated(h: H): Promise<Res> {
  const contract = await contractAtt(h)
  if (!contract) return { error: 'contract_failed' }
  const att = [...contract, ...(await receiptAtt(h, await payment(h, ['annual', 'installment'])))]
  const dr = await loadDiscountRow(h.sb, String(h.sub.id))
  if (dr) await syncDiscount(h.sb, h.stripe, String(h.sub.id))     // pojistka k webhooku: kupón další splátky
  const res = await h.mail('subscription_confirmed', confirmVars(h, dr), att)
  if (res !== 'ok') return res
  await adminNotice('Nové předplatné', [['Číslo', String(h.sub.number)], ['Tarif', String(h.sub.plan_name)],
    ['Platba', `${String(h.sub.billing)} / ${String(h.sub.pay_channel)}`], ['Zákazník', String(h.profile?.full_name || '')]])
  return 'ok'
}

/** Opětovné odeslání z Velínu (P13 C3, E3): smlouva / potvrzení koupě / výzva k platbě. */
export async function resend(h: H, what: string): Promise<Res> {
  if (what === 'payment_request') {
    if (h.sub.status === 'defaulted') return await accelerated(h, { data: {} })
    const purpose = h.sub.overdue_since || h.sub.status === 'suspended' ? 'installments' : 'renewal'
    const o = await bankOrder(h, purpose)
    if ('error' in o) {
      await adminNotice('Výzvu k platbě nelze poslat — není co platit převodem', [['Předplatné', String(h.sub.number)], ['Důvod', o.error]])
      return 'ok'
    }
    return await h.mail('subscription_payment_request', { amount: fmtCzk(o.amount, h.lang), due_date: h.vars.ends_at, payment_block: o.block })
  }
  const contract = await contractAtt(h)
  if (!contract) return { error: 'contract_failed' }
  const att = what === 'contract' ? contract : [...contract, ...(await receiptAtt(h, await payment(h, ['annual', 'installment', 'renewal'])))]
  return await h.mail('subscription_confirmed', confirmVars(h), att)
}

export async function installment(h: H): Promise<Res> {
  const p = await payment(h, ['installment'])
  if (!p) return 'ok'
  const s = await syncAfterPayment(h, 'installment', p)
  if (s !== 'ok') return s
  await syncDiscount(h.sb, h.stripe, String(h.sub.id))     // sleva z kódu: kupón další splátky / konec slevy (nečinné bez kódu)
  return await h.mail('subscription_payment_receipt', { seq: String(p.seq ?? ''), amount: fmtCzk(p.amount, h.lang) }, await receiptAtt(h, p))
}

export async function debtPaid(h: H, e: Row): Promise<Res> {
  const p = await payment(h, ['debt', 'accelerated'])
  const s = await syncAfterPayment(h, 'debt', p)
  if (s !== 'ok') return s
  const amount = Number(((e.data || {}) as Row).amount ?? p?.amount ?? 0)
  return await h.mail('subscription_resumed', { amount: fmtCzk(amount, h.lang) }, await receiptAtt(h, p))
}

export async function paymentFailed(h: H, e: Row): Promise<Res> {
  const d = (e.data || {}) as Row
  return await h.mail('subscription_payment_failed', { amount: fmtCzk(d.amount ?? h.sub.monthly_price, h.lang), ...dunningDates(h, d.due_date) })
}

export async function dunning(h: H, e: Row): Promise<Res> {
  const d = (e.data || {}) as Row
  const day = Number(d.day || 0)
  const susp = Number(((h.cfg.dunning || {}) as Row).suspend_day || 30)
  if (day === 0 || day >= susp) return 'ok'               // den 0 = e-mail o neúspěšné platbě, den pozastavení = vlastní e-mail
  return await h.mail('subscription_reminder_2', { amount: fmtCzk(h.sub.monthly_price, h.lang), ...dunningDates(h, d.overdue_since) })
}

export async function suspended(h: H, e: Row, slug: string): Promise<Res> {
  return await h.mail(slug, dunningDates(h, ((e.data || {}) as Row).overdue_since))
}

export async function accelerated(h: H, e: Row): Promise<Res> {
  if (h.stripe) { const r = await stopAllStripeSubs(h.stripe, h.sub, h.customer, 'accelerated'); if (r.failed) return { error: 'stripe_stop' } }
  const o = await bankOrder(h, 'accelerated')
  if ('error' in o) return o
  const due = addDays(String(new Date().toISOString()).slice(0, 10), Number(((h.cfg.dunning || {}) as Row).accelerated_due_days || 15))
  return await h.mail('subscription_accelerated', { remaining_total: fmtCzk(((e.data || {}) as Row).amount ?? o.amount, h.lang),
    due_date: fmtDate(due, h.lang), payment_block: o.block })
}

/** Kartou nejde strhnout (Stripe předplatné neexistuje): roční → výzva k platbě převodem; měsíční → výzva k zadání karty. */
async function cardGone(h: H): Promise<Res> {
  await adminNotice('Obnovení kartou nejde strhnout — Stripe předplatné neexistuje', [['Předplatné', String(h.sub.number)],
    ['Co dál', 'Zákazník dostal výzvu (platba převodem / zadání karty); bez úhrady předplatné skončí s koncem období']])
  if (String(h.sub.next_billing || h.sub.billing) === 'monthly') return await switchRequest({ ...h, sub: { ...h.sub, next_pay_channel: null } })
  const o = await bankOrder(h, 'renewal')
  if ('error' in o) return 'ok'
  return await h.mail('subscription_payment_request', { amount: fmtCzk(o.amount, h.lang), due_date: h.vars.ends_at, payment_block: o.block })
}

async function askedThisPeriod(h: H, e: Row): Promise<boolean> {
  try {
    const { data } = await h.sb.from('subscription_events').select('id').eq('subscription_id', h.sub.id).eq('type', 'renewal_charge')
      .not('processed_at', 'is', null).like('dedupe_key', `renewal_charge:${String(h.sub.period_no)}:%`).limit(1)
    return !!data?.length && String(data[0].id) !== String(e.id)
  } catch { return false }
}

export async function renewalCharge(h: H, e: Row): Promise<Res> {
  if (h.sub.renewal_paid_at || h.sub.status !== 'active') return 'ok'      // mezitím zaplaceno jinak / už neběží
  const ch = String(h.sub.pay_channel)
  const switched = h.sub.next_pay_channel === 'card'
  if (ch === 'card' || switched) {
    if (!h.stripe) return 'ok'
    const { main, pending } = await stripeSubs(h)
    // karta zadaná pro měsíční platbu dalšího období strhne první splátku sama první den období (P13 B3)
    if (pending.length) return 'ok'
    if (!main || ch !== 'card') return (await askedThisPeriod(h, e)) ? 'ok' : await cardGone(h)
    const price = nextPeriodPrice(h.sub, await plans(h), Number(h.cfg.annual_discount_pct || 0))
    const r = await chargeRenewal(h.stripe, String(main.id), Number(h.sub.period_no || 1) + 1, price, attemptOf(h))
    if (r === 'gone') return (await askedThisPeriod(h, e)) ? 'ok' : await cardGone(h)
    return r === 'error' ? { error: 'stripe_renewal_charge' } : 'ok'
  }
  // převod / krypto: výzva jen jednou za období (událost chodí denně do zaplacení)
  if (await askedThisPeriod(h, e)) return 'ok'
  if (ch === 'bank') {
    const o = await bankOrder(h, 'renewal')
    if ('error' in o) return /monthly_card_only|wrong_status|sales_closed|sub_payment_overdue/.test(o.error) ? 'ok' : o
    return await h.mail('subscription_payment_request', { amount: fmtCzk(o.amount, h.lang), due_date: h.vars.ends_at, payment_block: o.block })
  }
  const price = nextPeriodPrice(h.sub, await plans(h), Number(h.cfg.annual_discount_pct || 0))
  return await h.mail('subscription_payment_request', { amount: fmtCzk(price.amount, h.lang), due_date: h.vars.ends_at, payment_block: '' })
}

export async function renewalPaid(h: H): Promise<Res> {
  const p = await payment(h, ['renewal'])
  const s = await syncAfterPayment(h, 'renewal', p)
  if (s !== 'ok') return s
  if (p?.stripe_invoice_id) await receiptAtt(h, p)              // převod / krypto: doklad vystavilo potvrzení objednávky
  return 'ok'
}

/** Nové období začalo: e-mail + Stripe podle způsobu platby nového období (převod / krypto → žádné strhávání kartou). */
export async function renewed(h: H): Promise<Res> {
  if (h.stripe && h.sub.pay_channel !== 'card') {
    const r = await stopAllStripeSubs(h.stripe, h.sub, h.customer, 'channel_changed')
    if (r.failed) return { error: 'stripe_stop' }
  }
  return await h.mail('subscription_renewed')
}

export async function upgraded(h: H, e: Row): Promise<Res> {
  const p = await payment(h, ['upgrade'])
  const s = await syncAfterPayment(h, 'upgrade', p)
  if (s !== 'ok') return s
  await syncDiscount(h.sb, h.stripe, String(h.sub.id))     // vyšší tarif slevu z kódu nepřenáší → ve Stripe ji smazat
  const att = p?.stripe_invoice_id ? await receiptAtt(h, p) : []
  // dodatek ke smlouvě (nový tarif, parametry, doplatek) — když se nevystaví, e-mail odejde bez něj
  const d = (e.data || {}) as Row
  const am = p ? await amendmentFor(h.sb, h.sub, h.profile, p, String(d.from_name || d.from || ''), renderPdf, h.cfg) : null
  if (am) att.unshift({ filename: `Dodatek-${h.sub.number}.${am.path.endsWith('.pdf') ? 'pdf' : 'html'}`, path: am.path })
  return await h.mail('subscription_upgraded', { amount: fmtCzk(((e.data || {}) as Row).amount ?? p?.amount ?? 0, h.lang) }, att)
}
