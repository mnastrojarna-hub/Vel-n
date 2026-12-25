// ===== _shared/subscription/core.ts =====
// MotoGo24 Předplatné (fáze P-2) — společné pomůcky edge funkcí. Bez vzdálených importů (testovatelné).
// NEČINNOST: dokud SQL předplatného (návrhy p01–p16 → migrace) není nasazené, `subAvailable` vrací false
// a každá nová cesta se chová jako dnes (žádná funkce nic nezapisuje ani neodmítá navíc).

// deno-lint-ignore no-explicit-any
export type Sb = any
export type Row = Record<string, unknown>

export const SUB_LANGS = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'] as const
export type SubLang = typeof SUB_LANGS[number]
export const subLang = (v: unknown): SubLang => {
  const l = String(v || '').toLowerCase().slice(0, 2)
  return (SUB_LANGS as readonly string[]).includes(l) ? l as SubLang : 'cs'
}

/** Chybí tabulka / sloupec / funkce (SQL ještě nenasazené) — stejný vzor jako fio-sync/util.ts. */
export function isMissing(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false
  return /PGRST20[245]|42P01|42703|42883|could not find the (function|table|'?\w+'? column)|does not exist/i
    .test(`${e.code || ''} ${e.message || ''}`)
}

const availCache = new WeakMap<object, boolean>()
/** Je nasazené SQL předplatného (tabulka subscriptions + RPC)? Chyba spojení = false (fail closed = dnešní chování). */
export async function subAvailable(sb: Sb): Promise<boolean> {
  if (sb && typeof sb === 'object' && availCache.has(sb)) return availCache.get(sb) as boolean
  let ok = false
  try {
    const { error } = await sb.from('subscriptions').select('id').limit(1)
    ok = !error
  } catch { ok = false }
  if (sb && typeof sb === 'object') availCache.set(sb, ok)
  return ok
}

export const SUB_SELECT = 'id, number, user_id, plan_code, plan_name, billing, pay_channel, status, period_no, starts_at, ends_at, ' +
  'paid_until, installments_paid, overdue_since, auto_renew, next_plan_code, next_billing, next_price_monthly, renewal_paid_at, ' +
  'renewal_failed_at, monthly_price, price_period, annual_discount_pct, max_rental_days, pause_days, max_future_bookings, ' +
  'delivery_km_rate, delivery_base_fee, staffed_branches, usable_from, early_start_at, contract_at, order_id, stripe_subscription_id, ' +
  'language, source, contract_doc_id, cancel_reason'

/** Sloupce z P13 (přechod na měsíční platbu). Chybí-li v DB (starší SQL), čte se bez nich. */
const SUB_SELECT_P13 = SUB_SELECT + ', next_pay_channel'

async function subBy(sb: Sb, col: string, val: string): Promise<Row | null> {
  for (const cols of [SUB_SELECT_P13, SUB_SELECT]) {
    try {
      const { data, error } = await sb.from('subscriptions').select(cols).eq(col, val).maybeSingle()
      if (!error) return (data as Row | null) ?? null
      if (!isMissing(error)) return null
    } catch { return null }
  }
  return null
}

export const loadSub = (sb: Sb, id: string): Promise<Row | null> => subBy(sb, 'id', id)
export const loadSubByStripe = (sb: Sb, stripeSubId: string): Promise<Row | null> => subBy(sb, 'stripe_subscription_id', stripeSubId)

/** Živé předplatné uživatele (běží / pozastavené / zesplatněné), nejnovější. */
export async function liveSubOf(sb: Sb, userId: string): Promise<Row | null> {
  for (const cols of [SUB_SELECT_P13, SUB_SELECT]) {
    try {
      const { data, error } = await sb.from('subscriptions').select(cols).eq('user_id', userId)
        .in('status', ['active', 'suspended', 'defaulted']).order('created_at', { ascending: false }).limit(1)
      if (!error) return ((data || [])[0] as Row | undefined) ?? null
      if (!isMissing(error)) return null
    } catch { return null }
  }
  return null
}

export async function subLog(sb: Sb, action: string, status: string, data: Row, err?: string | null): Promise<void> {
  try {
    await sb.from('debug_log').insert({ source: 'subscription', action, component: 'edge', status,
      request_data: data, error_message: err ?? null })
  } catch { /* jen log */ }
}

/** RPC volané jako služba. `missing` = funkce neexistuje (SQL nenasazené). */
export async function rpc(sb: Sb, fn: string, args: Row): Promise<{ data: Row | null; error: string | null; missing: boolean }> {
  try {
    const { data, error } = await sb.rpc(fn, args)
    if (error) return { data: null, error: String(error.message || error.code || 'rpc_error'), missing: isMissing(error) }
    return { data: (data && typeof data === 'object' ? data : { value: data }) as Row, error: null, missing: false }
  } catch (e) { return { data: null, error: (e as Error).message, missing: false } }
}

/** Roční cena = 12 měsíců se slevou za roční platbu (stejně jako SQL _sub_annual_price). */
export const annualOf = (monthly: number, discPct: number) => Math.round(monthly * 12 * (1 - (Number(discPct) || 0) / 100))

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/** Datum v Praze YYYY-MM-DD. */
export function pragueDay(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** Půlnoc dne `ymd` (konec dne = začátek následujícího) v Praze jako Unix sekundy. */
export function pragueMidnightTs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0)
  // posun Prahy vůči UTC v daný den (CET +1 / CEST +2)
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', hour12: false }).format(new Date(guess))
  const off = Number(parts) || 0
  return Math.floor((guess - off * 3600_000) / 1000)
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

const LOCALES: Record<SubLang, string> = { cs: 'cs-CZ', en: 'en-GB', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', nl: 'nl-NL', pl: 'pl-PL', uk: 'uk-UA' }
/** `1 234 Kč` — měnu nikdy natvrdo v textech (P11b 4.5). */
export function fmtCzk(n: unknown, lang: SubLang = 'cs'): string {
  const v = Math.round(Number(n) || 0)
  const s = new Intl.NumberFormat(LOCALES[lang] || 'cs-CZ', { maximumFractionDigits: 0 }).format(v).replace(/\s/g, ' ')
  return lang === 'cs' || lang === 'pl' || lang === 'uk' ? `${s} Kč` : `${s} CZK`
}
export function fmtDate(v: unknown, lang: SubLang = 'cs'): string {
  const s = String(v || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''
  const [y, m, d] = s.split('-').map(Number)
  if (lang === 'cs' || lang === 'pl' || lang === 'uk' || lang === 'de') return `${d}. ${m}. ${y}`
  if (lang === 'en' || lang === 'fr' || lang === 'es') return `${d}/${m}/${y}`
  return `${d}-${m}-${y}`
}

export const FN_URL = () => Deno.env.get('SUPABASE_URL') ?? ''
export const SVC_KEY = () => (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? ''
export const svcHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${SVC_KEY()}`, apikey: SVC_KEY() })

/** Web `/moje-predplatne` v doméně jazyka (cs → .cz, ostatní → .com). */
export function manageUrl(lang: SubLang): string {
  return (lang === 'cs' ? 'https://www.motogo24.cz' : 'https://motogo24.com') + '/moje-predplatne' + (lang === 'cs' || lang === 'en' ? '' : `?lang=${lang}`)
}

/** Návratová adresa od klienta jen na naše domény (https) nebo do appky (schéma motogo24 / com.motogo24.*). */
export function safeReturn(u: unknown, fallback: string): string {
  if (typeof u !== 'string' || !u) return fallback
  try {
    const x = new URL(u)
    const h = x.hostname.toLowerCase()
    const ours = ['motogo24.cz', 'motogo24.com'].some((d) => h === d || h.endsWith('.' + d))
    if ((x.protocol === 'https:' && ours) || /^(motogo24|com\.motogo24\.[a-z]+):$/.test(x.protocol)) return u
  } catch { /* neplatná */ }
  return fallback
}

/** Spustí subscription-cron hned (e-maily a kroky ve Stripe nečekají na hodinový tick). Nikdy nevyhodí,
 *  čeká nejvýš `ms`; souběh s tickem řeší cron sám (zabírání událostí). */
export async function kickCron(ms = 2500): Promise<void> {
  if (!FN_URL() || !SVC_KEY()) return
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), ms)
  try {
    await fetch(`${FN_URL()}/functions/v1/subscription-cron`, { method: 'POST', headers: svcHeaders(), body: '{}', signal: ac.signal })
  } catch { /* zpracuje hodinový tick */ } finally { clearTimeout(t) }
}

/** Krátký stabilní otisk (FNV-1a) — klíče idempotence podle obsahu požadavku. */
export function fnv(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(36)
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
export function json(body: Row, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}
