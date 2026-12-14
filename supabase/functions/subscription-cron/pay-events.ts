// ===== subscription-cron/pay-events.ts — aktivace, platby, dluh, obnovení (P6 §1–2, P11b 4.6–4.8, 5.2–5.6) =====
import { addDays, fmtCzk, fmtDate, type Row } from '../_shared/subscription/core.ts'
import { adminNotice } from '../_shared/subscription/mail.ts'
import { contractFor, receiptFor } from '../_shared/subscription/docs.ts'
import { chargeRenewal, nextPeriodPrice, stopStripeSub } from '../_shared/subscription/stripe.ts'
import { htmlToPdf, wrapDocument } from '../generate-document/render.ts'
import { bankOrder, dunningDates, type H, lineOf, type Res } from './ctx.ts'

const renderPdf = (html: string, title: string) => htmlToPdf(wrapDocument(html, title, 'cs'))
const attempts = (e: Row) => Number(((e.data || {}) as Row).attempts || 0)

async function payment(h: H, kinds: string[]): Promise<Row | null> {
  try {
    const { data } = await h.sb.from('subscription_payments').select('id, kind, seq, amount, period_no, stripe_invoice_id, order_id, paid_at')
      .eq('subscription_id', h.sub.id).eq('status', 'paid').in('kind', kinds).order('paid_at', { ascending: false }).limit(1)
    return (data?.[0] as Row | undefined) ?? null
  } catch { return null }
}

async function receiptAtt(h: H, p: Row | null) {
  const r = p ? await receiptFor(h.sb, h.sub, p, h.profile, h.lang) : null
  return r?.path ? [{ filename: `Doklad-${r.number || h.sub.number}.pdf`, path: r.path }] : []
}

export async function activated(h: H, e: Row): Promise<Res> {
  const contract = await contractFor(h.sb, h.sub, h.profile, renderPdf)
  if (!contract && attempts(e) < 2) return { error: 'contract_missing' }     // šablona / PDF — zkusit znovu, pak bez smlouvy
  const att = await receiptAtt(h, await payment(h, ['annual', 'installment']))
  if (contract) att.unshift({ filename: `Smlouva-${h.sub.number}.pdf`, path: contract.path })
  const monthly = h.sub.billing === 'monthly'
  const vars: Record<string, string> = {
    next_payment_line: monthly ? lineOf(h, '_next_monthly', { next_payment_date: fmtDate(addDays(String(h.sub.paid_until || h.sub.starts_at), 1), h.lang) })
      : lineOf(h, '_paid_full'),
    start_note: h.sub.usable_from && h.sub.usable_from !== h.sub.starts_at ? lineOf(h, '_start_later') : '',
  }
  if (!contract) vars.start_note = (vars.start_note + ' ' + lineOf(h, '_contract_later')).trim()
  const res = await h.mail('subscription_confirmed', vars, att)
  if (res !== 'ok') return res
  if (!contract) await adminNotice('Smlouva předplatného se nevygenerovala — doplňte šablonu / pošlete ručně', [['Předplatné', String(h.sub.number)]])
  await adminNotice('Nové předplatné', [['Číslo', String(h.sub.number)], ['Tarif', String(h.sub.plan_name)],
    ['Platba', `${String(h.sub.billing)} / ${String(h.sub.pay_channel)}`], ['Zákazník', String(h.profile?.full_name || '')]])
  return 'ok'
}

export async function installment(h: H): Promise<Res> {
  const p = await payment(h, ['installment'])
  if (!p) return 'ok'
  return await h.mail('subscription_payment_receipt', { seq: String(p.seq ?? ''), amount: fmtCzk(p.amount, h.lang) }, await receiptAtt(h, p))
}

export async function debtPaid(h: H, e: Row): Promise<Res> {
  const p = await payment(h, ['debt', 'accelerated'])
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
  if (h.stripe && h.sub.stripe_subscription_id) await stopStripeSub(h.stripe, String(h.sub.stripe_subscription_id), 'accelerated')
  const o = await bankOrder(h, 'accelerated')
  if ('error' in o) return o
  const due = addDays(String(new Date().toISOString()).slice(0, 10), Number(((h.cfg.dunning || {}) as Row).accelerated_due_days || 15))
  return await h.mail('subscription_accelerated', { remaining_total: fmtCzk(((e.data || {}) as Row).amount ?? o.amount, h.lang),
    due_date: fmtDate(due, h.lang), payment_block: o.block })
}

async function plans(h: H): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  try {
    const { data } = await h.sb.from('subscription_plans').select('code, monthly_price, name')
    for (const p of (data || []) as Row[]) out[String(p.code)] = Number(p.monthly_price || 0)
  } catch { /* ignore */ }
  return out
}

export async function renewalCharge(h: H, e: Row): Promise<Res> {
  const ch = String(h.sub.pay_channel)
  if (ch === 'card') {
    if (!h.stripe || !h.sub.stripe_subscription_id) {
      await adminNotice('Obnovení kartou nejde stáhnout — chybí Stripe předplatné', [['Předplatné', String(h.sub.number)]])
      return 'ok'
    }
    const price = nextPeriodPrice(h.sub, await plans(h), Number(h.cfg.annual_discount_pct || 0))
    const r = await chargeRenewal(h.stripe, String(h.sub.stripe_subscription_id), Number(h.sub.period_no || 1) + 1, price)
    return r === 'error' ? { error: 'stripe_renewal_charge' } : 'ok'
  }
  // převod / krypto: výzva jen jednou za období (událost chodí denně do zaplacení)
  try {
    const { data } = await h.sb.from('subscription_events').select('id').eq('subscription_id', h.sub.id).eq('type', 'renewal_charge')
      .not('processed_at', 'is', null).like('dedupe_key', `renewal_charge:${String(h.sub.period_no)}:%`).limit(1)
    if (data?.length) return 'ok'
  } catch { /* pokračovat */ }
  if (ch === 'bank') {
    const o = await bankOrder(h, 'renewal')
    if ('error' in o) return /monthly_card_only|wrong_status|sales_closed|sub_payment_overdue/.test(o.error) ? 'ok' : o
    return await h.mail('subscription_payment_request', { amount: fmtCzk(o.amount, h.lang), due_date: h.vars.ends_at, payment_block: o.block })
  }
  const price = nextPeriodPrice(h.sub, await plans(h), Number(h.cfg.annual_discount_pct || 0))
  return await h.mail('subscription_payment_request', { amount: fmtCzk(price.amount, h.lang), due_date: h.vars.ends_at, payment_block: '' })
}

export async function renewalPaid(h: H): Promise<Res> {
  if (h.sub.pay_channel !== 'card') return 'ok'               // převod / krypto: doklad vystavilo potvrzení objednávky
  await receiptAtt(h, await payment(h, ['renewal']))
  return 'ok'
}

export async function upgraded(h: H, e: Row): Promise<Res> {
  const p = await payment(h, ['upgrade'])
  const att = h.sub.pay_channel === 'card' ? await receiptAtt(h, p) : []
  return await h.mail('subscription_upgraded', { amount: fmtCzk(((e.data || {}) as Row).amount ?? p?.amount ?? 0, h.lang) }, att)
}
