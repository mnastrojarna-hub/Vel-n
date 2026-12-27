// Denní útrata kampaní na Facebooku a Instagramu → mkt_ad_snapshots (platforma meta_ads). Jen čte.
// Token Meta zná jen server (edge mkt-admin, akce meta_media); sem chodí jen řádky. Zapíná se ve Velínu
// (Nastavení → Kampaně → „Facebook a Instagram — stahovat denní útratu“ = mkt_settings.ads.meta_ads.sync).
// Do správce kampaní (návrhy a změny) tyto kampaně nevstupují — ten pracuje jen s platformami s „enabled“.
// Do protokolu běhu jdou jen počty řádků, nikdy názvy, čísla účtů ani částky.
import { pragueDay, addDays } from '../db.js'
import { askServer, all, hide } from './metaAsk.js'

const num = (v) => Number(v) || 0
const BUY = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase']
/** Hodnota prvního nalezeného druhu akce (druhy se překrývají — sčítat je nelze). */
export function firstAction(list, types = BUY) {
  for (const t of types) {
    const a = (Array.isArray(list) ? list : []).find((x) => x.action_type === t)
    if (a) return num(a.value)
  }
  return 0
}
const status = (c) => String(c?.effective_status || c?.status || '').toLowerCase()
const budget = (c) => (num(c?.daily_budget) > 0 ? num(c.daily_budget) / 100 : null)   // Facebook vede rozpočet v haléřích
const channel = (v) => String(v || '').toLowerCase().slice(0, 60)

/** Řádek „kampaň × den“ z výkonu Facebooku. Kliky = kliky na odkaz (všechny kliky jsou v meta). */
export function dayRow(x, byId) {
  const c = byId.get(String(x.campaign_id))
  return { external_id: String(x.campaign_id), day: String(x.date_start), name: String(x.campaign_name || c?.name || ''), status: status(c),
    channel: channel(x.objective || c?.objective), budget_czk: budget(c), impressions: num(x.impressions), clicks: num(x.inline_link_clicks),
    cost_czk: num(x.spend), conversions: firstAction(x.actions), conv_value_czk: firstAction(x.action_values), meta: { all_clicks: num(x.clicks) } }
}

/** Řádky jednoho účtu: dny s provozem + dnešní řádek běžících a pozastavených kampaní bez provozu (stav, rozpočet). */
export function accountRows(camps, days, today) {
  const byId = new Map(camps.map((c) => [String(c.id), c]))
  const rows = days.filter((x) => x.campaign_id && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date_start))).map((x) => dayRow(x, byId))
  const has = new Set(rows.filter((r) => r.day === today).map((r) => r.external_id))
  const idle = camps.filter((c) => /^(active|paused)$/.test(status(c)) && !has.has(String(c.id)))
    .map((c) => ({ external_id: String(c.id), day: today, name: String(c.name || ''), status: status(c), channel: channel(c.objective), budget_czk: budget(c) }))
  return [...rows, ...idle]
}

/**
 * Stáhne útratu všech reklamních účtů tokenu za posledních `days` dní. Účet v jiné měně než Kč se přeskočí.
 * io = { ensureAccount(platform, id, patch), saveRows(account, level, rows), mark(accountId, error|null) }.
 * Vrací jednu větu bez názvů a částek.
 */
export async function syncMeta(io, days = 35, ask = askServer, today = pragueDay()) {
  const from = addDays(today, -days)
  const accs = await all(ask, 'accounts')
  if (accs.missing) return 'chybí token Facebooku (Supabase → Edge Functions → Secrets → MKT_META_TOKEN)'
  if (accs.error) return `chyba: ${accs.error}`
  let n = 0, ok = 0, other = 0
  const errs = []
  for (const a of accs.items) {
    if (a.currency && a.currency !== 'CZK') { other++; continue }
    const acc = await io.ensureAccount('meta_ads', String(a.id), { name: String(a.name || 'Facebook a Instagram') })
    try {
      const camps = await all(ask, 'campaigns', a.id)
      if (camps.error) throw new Error(camps.error)
      const perDay = await all(ask, 'insights', a.id, { view: 'day', from, to: today })
      if (perDay.error) throw new Error(perDay.error)
      const rows = accountRows(camps.items, perDay.items.filter((x) => !x.account_currency || x.account_currency === 'CZK'), today)
      await io.saveRows(acc, 'campaign', rows)
      await io.mark(acc.id, null)
      n += rows.length; ok++
    } catch (e) {
      const t = hide(e.message)
      await io.mark(acc.id, t)
      errs.push(t)
    }
  }
  if (!accs.items.length) return 'token nemá přiřazený žádný reklamní účet'
  const tail = `${other ? `, v jiné měně přeskočeno ${other}` : ''}`
  return errs.length ? `chyba: ${errs[0]}${ok ? ` (v pořádku účtů ${ok}, řádků ${n})` : ''}` : `ok (${n} řádků, účtů ${ok}${tail})`
}
