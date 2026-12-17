// ===== _shared/subscription/mail.ts =====
// E-maily předplatného (P6): 1) DB šablona přes edge send-email (Velín → Dokumenty → E-maily; jiný jazyk přeloží
// send-email, log do sent_emails); 2) chybí-li šablona → záložní text v jazyce předplatného (texts-*.ts) přes
// send-email raw_html. Jiná chyba = výsledek `ok:false` → subscription-cron událost zkusí znovu.
import { fmtCzk, fmtDate, FN_URL, manageUrl, type Row, rpc, type Sb, type SubLang, svcHeaders } from './core.ts'
import { companyNow } from '../company.ts'
import { type SubTexts, TEXTS_CS, TEXTS_EN } from './texts-a.ts'
import { TEXTS_DE, TEXTS_ES } from './texts-b.ts'
import { TEXTS_FR, TEXTS_NL } from './texts-c.ts'
import { TEXTS_PL, TEXTS_UK } from './texts-d.ts'
import { TEXTS_EXTRA } from './texts-e.ts'
import { TEXTS_CARD } from './texts-f.ts'
import { TEXTS_REVERSED } from './texts-g.ts'

const PARTS: Array<Record<SubLang, SubTexts>> = [
  { cs: TEXTS_CS, en: TEXTS_EN, de: TEXTS_DE, es: TEXTS_ES, fr: TEXTS_FR, nl: TEXTS_NL, pl: TEXTS_PL, uk: TEXTS_UK },
  TEXTS_EXTRA, TEXTS_CARD, TEXTS_REVERSED,
]
const merged = (l: SubLang): SubTexts => Object.assign({}, ...PARTS.map((p) => p[l]))
export const TEXTS: Record<SubLang, SubTexts> = {
  cs: merged('cs'), en: merged('en'), de: merged('de'), es: merged('es'), fr: merged('fr'), nl: merged('nl'), pl: merged('pl'), uk: merged('uk'),
}

export function render(tpl: string, vars: Record<string, string>): string {
  return String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => (vars[k] ?? ''))
}
/** Věta `_key` v jazyce (s dosazením). */
export function line(lang: SubLang, key: string, vars: Record<string, string> = {}): string {
  const t = TEXTS[lang][key] || TEXTS.cs[key]
  return t ? render(t[1], vars) : ''
}

/** Proměnné společné všem e-mailům předplatného. */
export function baseVars(sub: Row, profile: Row | null, lang: SubLang): Record<string, string> {
  const full = String(profile?.full_name || '').trim()
  return {
    first_name: full.split(/\s+/)[0] || '', customer_name: full,
    plan_name: String(sub.plan_name || ''), subscription_number: String(sub.number || ''),
    starts_at: fmtDate(sub.starts_at, lang), ends_at: fmtDate(sub.ends_at, lang), usable_from: fmtDate(sub.usable_from, lang),
    max_rental_days: String(sub.max_rental_days ?? ''), pause_days: String(sub.pause_days ?? ''),
    max_future_bookings: String(sub.max_future_bookings ?? ''),
    delivery_km_rate: fmtCzk(sub.delivery_km_rate, lang), standard_km_rate: fmtCzk(40, lang),
    price_monthly: fmtCzk(sub.monthly_price, lang), price_period: fmtCzk(sub.price_period, lang),
    billing_label: String(sub.billing || ''), manage_url: manageUrl(lang),
  }
}

/** Blok s platebními údaji (účet, VS, částka, QR) — údaje vždy ze serveru (bank_payment_requests). */
export function paymentBlock(lang: SubLang, d: Row | null): string {
  if (!d || !d.vs) return ''
  const r = (k: string, v: string) => `<tr><td style="padding:4px 8px;color:#6b7280">${line(lang, k)}</td><td style="padding:4px 8px;font-weight:700">${v}</td></tr>`
  return `<br><br><strong>${line(lang, '_pay_title')}</strong><table style="border-collapse:collapse;margin:8px 0">` +
    r('_pay_amount', fmtCzk(d.amount, lang)) + r('_pay_account', String(d.account || '')) + `<tr><td style="padding:4px 8px;color:#6b7280">IBAN</td><td style="padding:4px 8px">${String(d.iban || '')}</td></tr>` +
    r('_pay_vs', String(d.vs)) + `</table>` + (d.qr_url ? `<img src="${String(d.qr_url)}" alt="QR" style="width:200px;height:200px">` : '')
}

export function fallbackHtml(slug: string, lang: SubLang, vars: Record<string, string>): { subject: string; html: string } | null {
  const t = TEXTS[lang][slug] || TEXTS.cs[slug]
  if (!t) return null
  const c = companyNow()
  const body = `<p style="margin:0 0 12px">${line(lang, '_greet', vars)}</p><p style="margin:0 0 16px;line-height:1.6">${render(t[1], vars)}</p>` +
    `<p style="margin:20px 0"><a href="${vars.manage_url || manageUrl(lang)}" style="display:inline-block;background:#74FB71;color:#0a1f15;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:18px">${line(lang, '_manage')}</a></p>` +
    `<p style="margin:16px 0 0;color:#374151">${line(lang, '_team')}</p>`
  const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8"></head><body style="margin:0;background:#f1faf7;font-family:Segoe UI,Arial,sans-serif;color:#0f1a14">` +
    `<div style="max-width:600px;margin:0 auto;padding:24px"><div style="font-size:22px;font-weight:800;margin:0 0 16px">MotoGo24</div>` +
    `<div style="background:#fff;border-radius:14px;padding:22px;font-size:14px">${body}</div>` +
    `<p style="font-size:11px;color:#6b7280;margin:14px 0 0">${c.name} · IČO ${c.ico} · ${c.address}</p></div></body></html>`
  return { subject: render(t[0], vars), html }
}

export type SubMail = {
  slug: string; lang: SubLang; to: string; vars: Record<string, string>
  attachments?: Array<{ filename: string; path: string }>; customerId?: string | null
  /** klíč idempotence (událost + šablona): opakované zpracování téže události e-mail neodešle dvakrát (P13 C4) */
  idemKey?: string | null
}
export type MailResult = { ok: boolean; via?: 'template' | 'fallback'; error?: string }

// deno-lint-ignore no-explicit-any
export async function sendSubMail(m: SubMail, fetchImpl: (u: string, i: any) => Promise<Response> = fetch): Promise<MailResult> {
  if (!m.to) return { ok: true, via: 'fallback', error: 'no_recipient' }
  const url = `${FN_URL()}/functions/v1/send-email`
  const common = { to: m.to, language: m.lang, customer_id: m.customerId ?? undefined, attachment_paths: m.attachments || [] }
  const idem = (suffix: string) => (m.idemKey ? { idempotency_key: `${m.idemKey}-${suffix}` } : {})
  // poskytovatel hlásí „tento klíč už byl použit“ = e-mail odešel při dřívějším pokusu
  const dupe = (j: Row) => /idempot/i.test(String(j.error || ''))
  try {
    const r = await fetchImpl(url, { method: 'POST', headers: svcHeaders(),
      body: JSON.stringify({ ...common, ...idem('t'), template_slug: m.slug, template_vars: m.vars }) })
    const j = await r.json().catch(() => ({})) as Row
    if ((r.ok && j.success !== false) || dupe(j)) return { ok: true, via: 'template' }
    if (!(r.status === 404 || /not found or inactive/i.test(String(j.error || '')))) return { ok: false, error: String(j.error || r.status) }
  } catch (e) { return { ok: false, error: (e as Error).message } }
  const fb = fallbackHtml(m.slug, m.lang, m.vars)
  if (!fb) return { ok: false, error: 'no_fallback_' + m.slug }
  try {
    const r = await fetchImpl(url, { method: 'POST', headers: svcHeaders(), body: JSON.stringify({ ...common, ...idem('f'), raw_html: fb.html, subject: fb.subject }) })
    const j = await r.json().catch(() => ({})) as Row
    return (r.ok && j.success !== false) || dupe(j) ? { ok: true, via: 'fallback' } : { ok: false, error: String(j.error || r.status) }
  } catch (e) { return { ok: false, error: (e as Error).message } }
}

/** Upozornění obsluze (P6 §5) — info@motogo24.cz, česky, krátká tabulka. Nikdy nevyhodí. */
export async function adminNotice(subject: string, rows: Array<[string, string]>, fetchImpl: typeof fetch = fetch): Promise<void> {
  const html = `<p>${subject}</p><table style="border-collapse:collapse">` +
    rows.map(([k, v]) => `<tr><td style="padding:3px 8px;color:#6b7280">${k}</td><td style="padding:3px 8px">${v}</td></tr>`).join('') +
    `</table><p>Velín → Předplatné</p>`
  try {
    await fetchImpl(`${FN_URL()}/functions/v1/send-email`, { method: 'POST', headers: svcHeaders(),
      body: JSON.stringify({ to: 'info@motogo24.cz', subject: '[Předplatné] ' + subject, raw_html: html }) })
  } catch { /* ignore */ }
}

/** Upozornění obsluze JEN JEDNOU na klíč (opakované doručení webhooku / opakovaný pokus neposílá další e-maily).
 *  Zámek = řádek subscription_events (dedupe_key `alert:<klíč>`, bez notify). Když zámek nejde zapsat, pošle se. */
export async function adminNoticeOnce(sb: Sb, subId: string | null, key: string, subject: string, rows: Array<[string, string]>,
  fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (subId) {
    const r = await rpc(sb, '_sub_event', { p_sub: subId, p_type: 'staff_alert', p_data: { subject, key }, p_dedupe: 'alert:' + key.slice(0, 180),
      p_notify: false, p_booking: null })
    if (!r.error && r.data && r.data.value === false) return false
  }
  await adminNotice(subject, rows, fetchImpl)
  return true
}
