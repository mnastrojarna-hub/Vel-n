// ===== _tests/sub_mail_test.ts =====
// Předplatné P-2 — e-maily (záložní texty 8 jazyků, šablona → záloha), poděkování po dokončení (P-V),
// a rozhodování subscription-cron (událost → e-mail / Stripe).
import { fallbackHtml, sendSubMail, TEXTS } from '../_shared/subscription/mail.ts'
import { SUB_LANGS } from '../_shared/subscription/core.ts'
import { stripDiscountBlock, subscriptionCompletedHtml } from '../send-booking-email/completed-mail.ts'
import { dispatch } from '../subscription-cron/dispatch.ts'
import type { H, Res } from '../subscription-cron/ctx.ts'

function eq(a: unknown, b: unknown, msg = '') {
  const A = JSON.stringify(a), B = JSON.stringify(b)
  if (A !== B) throw new Error(`${msg} expected ${B}, got ${A}`)
}
type Row = Record<string, unknown>

const SLUGS = Object.keys(TEXTS.cs).filter((k) => !k.startsWith('_'))

Deno.test('sub mail: každý e-mail a věta má text ve všech 8 jazycích', () => {
  for (const l of SUB_LANGS) {
    for (const k of Object.keys(TEXTS.cs)) if (!TEXTS[l][k]) throw new Error(`chybí ${l}.${k}`)
    for (const s of SLUGS) {
      const f = fallbackHtml(s, l, { first_name: 'Jan', plan_name: 'Plus', manage_url: 'https://motogo24.cz/moje-predplatne' })
      if (!f || !f.subject || !f.html.includes('MotoGo24')) throw new Error(`záloha ${l}.${s}`)
    }
  }
})

Deno.test('sub mail: šablona chybí (404) → záložní text; jiná chyba → ok:false (opakovat)', async () => {
  const bodies: Row[] = []
  const f404 = (_u: string, i: Row) => { bodies.push(JSON.parse(String(i.body)))
    return Promise.resolve(new Response(JSON.stringify(bodies.length === 1 ? { error: 'Template x not found or inactive' } : { success: true }),
      { status: bodies.length === 1 ? 404 : 200 })) }
  const r = await sendSubMail({ slug: 'subscription_ended', lang: 'de', to: 'a@b.cz', vars: { plan_name: 'Plus' } }, f404)
  eq([r.ok, r.via, 'template_slug' in bodies[0], typeof bodies[1].raw_html], [true, 'fallback', true, 'string'])
  const f500 = () => Promise.resolve(new Response(JSON.stringify({ error: 'resend down' }), { status: 500 }))
  eq((await sendSubMail({ slug: 'subscription_ended', lang: 'cs', to: 'a@b.cz', vars: {} }, f500)).ok, false)
})

Deno.test('P-V: bez kódu VRACENI zmizí věta / blok o slevě, zbytek šablony zůstane', () => {
  const t = '<p>Děkujeme.</p><div style="x"><p>Kód <strong>{{discount_code}}</strong> na příště.</p></div><p>Faktura v příloze.</p>'
  eq(stripDiscountBlock(t), '<p>Děkujeme.</p><p>Faktura v příloze.</p>')
  eq(stripDiscountBlock('<p>Bez kódu.</p>'), '<p>Bez kódu.</p>')
})

Deno.test('předplatné: poděkování bez KF — bez věty o faktuře, s poznámkou (8 jazyků)', () => {
  const html = '<p>Hallo,</p><p>Die Schlussrechnung finden Sie im Anhang.</p><p>Wir freuen uns auf Sie!</p>'
  const out = subscriptionCompletedHtml(html, 'de', 'Plus', false)
  eq(out.includes('Schlussrechnung'), false)
  eq(out.indexOf('Abonnement') < out.indexOf('Wir freuen'), true)
  eq(subscriptionCompletedHtml(html, 'de', 'Plus', true), html, 'S KF beze změny')
})

function ctx(sub: Row, cfg: Row = {}): { h: H; mails: Array<[string, Row]>; stripe: Array<[string, unknown]> } {
  const mails: Array<[string, Row]> = [], st: Array<[string, unknown]> = []
  const stripe = {
    subscriptions: {
      retrieve: (id: string) => Promise.resolve({ id, status: 'active', cancel_at_period_end: false, current_period_end: 0, items: { data: [] } }),
      update: (id: string, p: Row) => { st.push(['update', p]); return Promise.resolve({ id }) },
      cancel: (id: string) => { st.push(['cancel', id]); return Promise.resolve({}) },
    },
    invoices: { list: () => Promise.resolve({ data: [] }), voidInvoice: () => Promise.resolve({}) },
  }
  const h: H = { sb: null, stripe, sub, profile: { email: 'a@b.cz' }, lang: 'cs', vars: { ends_at: '31. 12. 2026' },
    cfg: { annual_discount_pct: 8, renewal_charge_days_before: 3, dunning: { suspend_day: 30 }, ...cfg }, ev: null, customer: null,
    mail: (slug: string, extra: Record<string, string> = {}) => { mails.push([slug, extra]); return Promise.resolve('ok' as Res) } }
  return { h, mails, stripe: st }
}

const CARD = { id: 's1', number: 'PP-1', pay_channel: 'card', stripe_subscription_id: 'sub_A', billing: 'monthly', monthly_price: 1000,
  plan_code: 'plus', plan_name: 'Plus', ends_at: '2026-12-31', period_no: 1, installments_paid: 5, overdue_since: '2026-11-01' }

Deno.test('cron: konec období bez obnovení → Stripe cancel_at, e-mail „neobnoví se“', async () => {
  const c = ctx(CARD)
  eq(await dispatch(c.h, { type: 'renewal_notice', data: { will_renew: false, auto_renew: false } }), 'ok')
  eq(c.mails[0][0], 'subscription_renewal_off_notice')
  eq(await dispatch(c.h, { type: 'renewal_stop', data: {} }), 'ok')
  eq(c.stripe.some((x) => x[0] === 'update' && 'cancel_at' in (x[1] as Row)), true)
})

Deno.test('cron: upomínky — den 0 a den pozastavení bez e-mailu, den 10 s datem pozastavení', async () => {
  const c = ctx(CARD)
  await dispatch(c.h, { type: 'dunning_reminder', data: { day: 0, overdue_since: '2026-11-01' } })
  await dispatch(c.h, { type: 'dunning_reminder', data: { day: 30, overdue_since: '2026-11-01' } })
  eq(c.mails.length, 0)
  await dispatch(c.h, { type: 'dunning_reminder', data: { day: 10, overdue_since: '2026-11-01' } })
  eq([c.mails[0][0], c.mails[0][1].suspend_date], ['subscription_reminder_2', '1. 12. 2026'])
})

Deno.test('cron: konec předplatného zastaví Stripe; neznámá událost = hotovo', async () => {
  const c = ctx(CARD)
  eq(await dispatch(c.h, { type: 'ended', data: {} }), 'ok')
  eq([c.stripe.some((x) => x[0] === 'cancel'), c.mails[0][0]], [true, 'subscription_ended'])
  eq(await dispatch(c.h, { type: 'early_start', data: {} }), 'ok')
})
