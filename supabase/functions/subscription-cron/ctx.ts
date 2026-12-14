// ===== subscription-cron/ctx.ts — kontext jedné události (předplatné, zákazník, jazyk, e-mail) =====
import { addDays, fmtCzk, fmtDate, rpc, type Row, type Sb, type SubLang, subLang } from '../_shared/subscription/core.ts'
import { baseVars, line, type MailResult, paymentBlock, sendSubMail } from '../_shared/subscription/mail.ts'
import type { StripeLike } from '../_shared/subscription/stripe.ts'
import { createBankRequest } from '../_shared/bank-request.ts'
import type { QrLang } from '../qr-payment/texts.ts'

export type Res = 'ok' | 'defer' | { error: string }
export type H = {
  sb: Sb; stripe: StripeLike | null; sub: Row; profile: Row | null; lang: SubLang; vars: Record<string, string>; cfg: Row
  mail: (slug: string, extra?: Record<string, string>, att?: Array<{ filename: string; path: string }>) => Promise<Res>
}

const DEF_CFG: Row = { annual_discount_pct: 8, renewal_charge_days_before: 3,
  dunning: { suspend_day: 30, final_notice_day: 53, accelerate_day: 60, accelerated_due_days: 15 } }

export async function loadCfg(sb: Sb): Promise<Row> {
  const r = await rpc(sb, '_sub_cfg', {})
  const v = r.data && !r.error ? ((r.data.value ?? r.data) as Row) : {}
  return { ...DEF_CFG, ...v, dunning: { ...(DEF_CFG.dunning as Row), ...((v.dunning || {}) as Row) } }
}

export const asRes = (m: MailResult): Res => (m.ok ? 'ok' : { error: 'mail: ' + (m.error || 'failed') })

export async function makeCtx(sb: Sb, stripe: StripeLike | null, sub: Row, cfg: Row): Promise<H> {
  let profile: Row | null = null
  try {
    const { data } = await sb.from('profiles').select('id, email, full_name, phone, language, date_of_birth, street, city, zip, country')
      .eq('id', sub.user_id).maybeSingle()
    profile = (data as Row | null) ?? null
  } catch { /* bez profilu */ }
  const lang = subLang(sub.language || profile?.language)
  const vars = baseVars(sub, profile, lang)
  const h: H = { sb, stripe, sub, profile, lang, vars, cfg, mail: async () => 'ok' }
  h.mail = async (slug, extra = {}, att = []) => asRes(await sendSubMail({ slug, lang, to: String(profile?.email || ''),
    vars: { ...vars, ...extra }, attachments: att, customerId: String(sub.user_id || '') || null }))
  return h
}

/** Dny dunningu od overdue_since (P11b 5.6). */
export function dunningDates(h: H, overdue: unknown): Record<string, string> {
  const d = (h.cfg.dunning || {}) as Row
  const since = String(overdue || h.sub.overdue_since || '').slice(0, 10)
  if (!since) return {}
  const monthly = Number(h.sub.monthly_price || 0)
  const paid = Number(h.sub.installments_paid || 0)
  const months = Math.max(1, Math.ceil((Date.now() - Date.parse(since + 'T00:00:00Z')) / (30.44 * 864e5)))
  return {
    suspend_date: fmtDate(addDays(since, Number(d.suspend_day || 30)), h.lang),
    accelerate_date: fmtDate(addDays(since, Number(d.accelerate_day || 60)), h.lang),
    due_total: fmtCzk(Math.min(months, 12 - paid) * monthly, h.lang),
    remaining_total: fmtCzk(Math.max(12 - paid, 0) * monthly, h.lang),
  }
}

/** Objednávka (převod) pro úhradu + QR požadavek BEZ e-mailu e-shopu (údaje jdou do e-mailu předplatného). */
export async function bankOrder(h: H, purpose: string): Promise<{ block: string; amount: number; reused: boolean } | { error: string }> {
  const r = await rpc(h.sb, 'subscription_create_order', { p_id: h.sub.id, p_purpose: purpose, p_plan: null, p_payment_method: 'bank' })
  if (r.error || r.data?.success !== true) return { error: 'order: ' + (r.error || String(r.data?.error || 'failed')) }
  const amount = Number(r.data.amount || 0)
  const q = await createBankRequest(h.sb, { kind: 'shop_order', orderId: String(r.data.order_id), amount, lang: h.lang as QrLang,
    holdMinutes: 15 * 1440, number: String(r.data.order_number || String(r.data.order_id).slice(-8).toUpperCase()) })
  if (!q.ok) return { error: 'bank_request: ' + q.code }
  try { await h.sb.from('shop_orders').update({ payment_method: 'bank_transfer' }).eq('id', r.data.order_id).eq('payment_status', 'pending') } catch { /* ignore */ }
  return { block: paymentBlock(h.lang, q.details as unknown as Row), amount, reused: q.reused }
}

export const lineOf = (h: H, key: string, extra: Record<string, string> = {}) => line(h.lang, key, { ...h.vars, ...extra })
