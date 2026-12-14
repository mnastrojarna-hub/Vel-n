// ===== subscription-cron/life-events.ts — konec období, volby, odstoupení, vratky, kolize (P6 §2–4, P11b 5.2–5.4, 8.3) =====
import { addDays, fmtCzk, fmtDate, type Row } from '../_shared/subscription/core.ts'
import { adminNotice } from '../_shared/subscription/mail.ts'
import { scheduleEnd, stopStripeSub, unscheduleEnd } from '../_shared/subscription/stripe.ts'
import { loadRefund, refundCardRow } from '../_shared/subscription/refund.ts'
import { cleanupPending } from '../_shared/subscription/pending.ts'
import { type H, lineOf, type Res } from './ctx.ts'

const card = (h: H) => h.sub.pay_channel === 'card' && !!h.sub.stripe_subscription_id && !!h.stripe
const sid = (h: H) => String(h.sub.stripe_subscription_id)

export async function replaced(h: H, e: Row): Promise<Res> {
  await cleanupPending(h.sb, h.stripe, String(h.sub.id), String(e.type))
  return 'ok'
}

async function planName(h: H, code: unknown): Promise<string> {
  try {
    const { data } = await h.sb.from('subscription_plans').select('name').eq('code', code).maybeSingle()
    return String(data?.name || h.sub.plan_name || '')
  } catch { return String(h.sub.plan_name || '') }
}

export async function renewalNotice(h: H, d: Row): Promise<Res> {
  if (d.will_renew === false) {
    return await h.mail('subscription_renewal_off_notice', { off_reason: lineOf(h, d.auto_renew === false ? '_off_auto' : '_off_sales') })
  }
  const nb = String(d.next_billing || h.sub.next_billing || h.sub.billing)
  const monthly = Number(d.next_price_monthly || h.sub.next_price_monthly || h.sub.monthly_price || 0)
  const disc = Number(h.cfg.annual_discount_pct || 0)
  const next = nb === 'annual' ? Math.round(monthly * 12 * (1 - disc / 100)) : monthly
  const nextPrice = fmtCzk(next, h.lang)
  const before = Number(h.cfg.renewal_charge_days_before || 3)
  const renewal = h.sub.pay_channel === 'card'
    ? lineOf(h, '_renew_card', { charge_date: fmtDate(addDays(String(h.sub.ends_at), -before), h.lang), next_price: nextPrice })
    : lineOf(h, '_renew_order', { next_price: nextPrice })
  return await h.mail('subscription_renewal_notice', { next_plan_name: await planName(h, d.next_plan || h.sub.next_plan_code || h.sub.plan_code),
    next_price_line: nb === 'annual' ? nextPrice : `${nextPrice} × 12`, renewal_line: renewal })
}

export async function renewalStop(h: H): Promise<Res> {
  if (card(h)) { try { await scheduleEnd(h.stripe, sid(h), String(h.sub.ends_at)) } catch (e) { return { error: (e as Error).message } } }
  return 'ok'
}

export async function autoRenewOn(h: H, d: Row): Promise<Res> {
  if (card(h)) { try { await unscheduleEnd(h.stripe, sid(h)) } catch (e) { return { error: (e as Error).message } } }
  return d.send_notice === true ? await renewalNotice(h, { will_renew: true }) : 'ok'
}

export async function autoRenewOff(h: H): Promise<Res> {
  const r = await renewalStop(h)
  return r === 'ok' ? await h.mail('subscription_auto_renew_off') : r
}

export async function ended(h: H): Promise<Res> {
  if (card(h)) { const r = await stopStripeSub(h.stripe, sid(h), 'ended'); if (r === 'error') return { error: 'stripe_stop' } }
  return await h.mail('subscription_ended')
}

export async function conflict(h: H, e: Row): Promise<Res> {
  const id = String(e.booking_id || ((e.data || {}) as Row).booking_id || '')
  return await h.mail('subscription_conflict', { booking_number: id.slice(-8).toUpperCase() })
}

const HOW: Record<string, string> = { card: '_how_card', bank: '_how_bank', crypto: '_how_crypto' }

export async function withdrawn(h: H, d: Row): Promise<Res> {
  const ref = await loadRefund(h.sb, d.refund_id as string | null)
  if (card(h)) { const r = await stopStripeSub(h.stripe, sid(h), 'withdrawal'); if (r === 'error') return { error: 'stripe_stop' } }
  const res = await h.mail('subscription_withdrawn', { used_amount: fmtCzk(d.used_part ?? 0, h.lang), refund_amount: fmtCzk(d.refund ?? 0, h.lang),
    refund_how: lineOf(h, HOW[String(h.sub.pay_channel)] || '_how_bank') })
  if (res !== 'ok') return res
  if (ref && ref.method === 'card' && h.stripe) await refundCardRow(h.sb, h.stripe, ref)
  await adminNotice('Odstoupení od předplatného', [['Předplatné', String(h.sub.number)], ['Vratka', fmtCzk(d.refund ?? 0)],
    ['Způsob', String(h.sub.pay_channel)], ['Co dál', ref && ref.method !== 'card' ? 'Vraťte ručně a potvrďte ve Velínu' : 'Vráceno kartou automaticky']])
  return 'ok'
}

export async function lateRefund(h: H, e: Row): Promise<Res> {
  const ref = await loadRefund(h.sb, ((e.data || {}) as Row).refund_id as string | null)
  if (!ref || !['pending', 'failed'].includes(String(ref.status))) return 'ok'
  if (ref.method === 'card') {
    // webhook vrací hned z konkrétní faktury; když to nestihl, chvíli počkat a pak obsluha
    if (Date.now() - Date.parse(String(e.created_at)) < 15 * 60e3) return 'defer'
    if (h.stripe) await refundCardRow(h.sb, h.stripe, ref)
    const again = await loadRefund(h.sb, String(ref.id))
    if (again?.status === 'sent') return 'ok'
  }
  await adminNotice('Pozdě připsaná platba předplatného — vraťte ji', [['Předplatné', String(h.sub.number)], ['Částka', fmtCzk(ref.amount)],
    ['Způsob', String(ref.method)], ['Důvod', String(ref.reason)]])
  return 'ok'
}

export async function refundSent(h: H, d: Row): Promise<Res> {
  const ref = await loadRefund(h.sb, d.refund_id as string | null)
  return await h.mail('subscription_refund_sent', { amount: fmtCzk(ref?.amount ?? d.amount ?? 0, h.lang) })
}

export async function staffOnly(h: H, e: Row, subject: string): Promise<Res> {
  await adminNotice(subject, [['Předplatné', String(h.sub.number)], ['Detail', JSON.stringify(e.data || {}).slice(0, 400)]])
  return 'ok'
}
