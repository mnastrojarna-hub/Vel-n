// Úloha „ads_sync“: stáhne stav kampaní z Google Ads a Skliku do mkt_ad_accounts / mkt_ad_snapshots.
// Jen čte. Platforma bez zapnutí nebo bez přístupu se přeskočí (důvod se zapíše k účtu / do výsledku).
import { sb, must, pragueDay, addDays } from '../db.js'
import { env, hasGoogleAds } from '../env.js'
import * as google from './google.js'
import * as sklik from './sklik.js'
import { adsArchive } from './archive.js'
import { buildTest } from './buildTest.js'
import { metaMedia } from './metaMedia.js'
import { syncMeta } from './metaSync.js'
import { hide } from './metaAsk.js'
import { metaBuildTest } from './metaBuild.js'
import { buildsCheck } from './buildsCheck.js'

export const googleAcc = (ads) => ({ customer_id: ads.google_ads?.customer_id, login_customer_id: ads.google_ads?.login_customer_id })
/** Sjednocení stavů: enabled / paused / other. */
export const normStatus = (s) => (/^(enabled|active)$/.test(s) ? 'enabled' : /^(paused|suspend)/.test(s) ? 'paused' : s || 'other')

async function ensureAccount(platform, external_id, patch = {}) {
  must(await sb.from('mkt_ad_accounts').upsert({ platform, external_id, ...patch }, { onConflict: 'platform,external_id' }), 'účet')
  return must(await sb.from('mkt_ad_accounts').select('*').eq('platform', platform).eq('external_id', external_id).single(), 'účet')
}
async function saveRows(account, level, rows) {
  const data = rows.map((r) => ({ account_id: account.id, day: r.day, level, external_id: r.external_id, parent_id: r.parent_id ?? null,
    name: r.name || '', status: normStatus(r.status || ''), channel: r.channel || '', budget_czk: r.budget_czk ?? null,
    impressions: r.impressions || 0, clicks: r.clicks || 0, cost_czk: r.cost_czk || 0, conversions: r.conversions || 0,
    conv_value_czk: r.conv_value_czk || 0, meta: r.meta || {}, fetched_at: new Date().toISOString() }))
  for (let i = 0; i < data.length; i += 500) {
    must(await sb.from('mkt_ad_snapshots').upsert(data.slice(i, i + 500), { onConflict: 'account_id,day,level,external_id' }), 'uložení čísel kampaní')
  }
}
const mark = (id, error) => sb.from('mkt_ad_accounts').update(error ? { last_error: String(error).slice(0, 500) } : { last_sync_at: new Date().toISOString(), last_error: null }).eq('id', id)
/** Denní útrata z Facebooku a Instagramu (jen čte): ads.meta_ads.sync; se správcem kampaní (ads.meta_ads.enabled) se stahuje vždy. */
export const metaSpend = (days = 35) => syncMeta({ ensureAccount, saveRows, mark }, days)
/** Dnešní řádek pro každou kampaň (i bez provozu), aby byl vždy znát aktuální stav a rozpočet. */
const todayRows = (list, days, today) => list.filter((c) => !days.some((d) => d.id === c.id && d.day === today)).map((c) => ({ ...c, day: today }))

/** Jedna věta „běží kampaně?“ — jen počty a obecné kódy stavu, žádné názvy ani částky. */
export function healthText(h, rows, today) {
  if (!h) return ''
  const shown = (day) => new Set(rows.filter((r) => r.day === day && Number(r.impressions) > 0).map((r) => r.id)).size
  const why = Object.entries(h.reasons || {}).map(([k, n]) => `${String(k).toLowerCase()} ${n}×`).join(', ')
  return `zapnutých kampaní ${h.enabled}, z toho se smí zobrazovat ${h.eligible}, omezených ${h.limited}, jiný stav ${h.other}${why ? ` (${why})` : ''}; `
    + `se zobrazením dnes ${shown(today)}, včera ${shown(addDays(today, -1))}`
}

export async function syncAll(settings, days = 35) {
  const ads = settings.ads || {}
  const today = pragueDay(), from = addDays(today, -days)
  const out = {}

  if (ads.google_ads?.enabled === true) {
    if (!hasGoogleAds()) out.google_ads = 'chybí přístup (GOOGLE_ADS_SA_JSON nebo trojice GOOGLE_ADS_CLIENT_ID / _SECRET / _REFRESH_TOKEN)'
    else if (!google.digits(ads.google_ads.customer_id)) out.google_ads = 've Velínu není vyplněné číslo účtu Google Ads'
    else {
      const acc = googleAcc(ads)
      let row = await ensureAccount('google_ads', google.digits(acc.customer_id))
      try {
        row = await ensureAccount('google_ads', row.external_id, await google.account(acc))
        const rows = await google.campaignDays(acc, from, today)
        // podíl zobrazení a ztráta kvůli rozpočtu — navíc; když je Google nevydá, stahuje se dál bez nich
        const shares = await google.campaignShares(acc, addDays(today, -14), today).catch(() => [])
        for (const x of shares) { const r = rows.find((d) => d.id === x.id && d.day === x.day); if (r) r.meta = { ...r.meta, is: { share: x.share, lost_budget: x.lost_budget, lost_rank: x.lost_rank } } }
        const all = [...rows, ...todayRows(await google.campaigns(acc), rows, today)]
        await saveRows(row, 'campaign', all.map((r) => ({ ...r, external_id: r.id })))
        const terms = await google.searchTerms(acc, addDays(today, -14), today)
        await saveRows(row, 'search_term', terms.map((t) => ({ ...t, day: today, external_id: `${t.campaign_id}|${t.term}`.slice(0, 300), parent_id: t.campaign_id, name: t.term })))
        await sb.from('mkt_ad_accounts').update({ last_sync_at: new Date().toISOString(), last_error: null }).eq('id', row.id)
        out.google_ads = `ok (${all.length} řádků, ${terms.length} hledaných výrazů)`
        try {   // jen počty a obecné kódy stavu — čísla účtů se v hlášení chyby skrývají
          const h = await google.campaignHealth(acc), health = healthText(h, all, today)
          out.google_ads += ` · ${health}`
          console.log(`Google Ads — ${health}${h.note ? ` [podrobný stav nedostupný: ${h.note}]` : ''}`)
        } catch (e) { console.log(`Google Ads — stav kampaní se nepodařilo zjistit: ${String(e.message || e).replace(/\d{5,}/g, '…').slice(0, 200)}`) }
      } catch (e) {
        await sb.from('mkt_ad_accounts').update({ last_error: String(e.message).slice(0, 500) }).eq('id', row.id)
        out.google_ads = `chyba: ${e.message}`
      }
    }
  }

  // do protokolu běhu jen výsledek bez čísel účtu (počty řádků smí, názvy a částky ne)
  if (out.google_ads && !out.google_ads.startsWith('ok')) console.log(`Google Ads — ${out.google_ads.replace(/\d{5,}/g, '…').slice(0, 300)}`)
  else if (!out.google_ads) console.log('Google Ads — ve Velínu není zapnuté (Marketing → Kampaně).')

  if (ads.sklik?.enabled === true) {
    if (!env('SKLIK_API_KEY')) out.sklik = 'chybí přístup (SKLIK_API_KEY)'
    else {
      const row = await ensureAccount('sklik', 'default', { name: 'Sklik' })
      try {
        const rows = await sklik.campaignDays(from, today)
        const all = [...rows, ...todayRows(await sklik.campaigns(), rows, today)]
        await saveRows(row, 'campaign', all.map((r) => ({ ...r, external_id: r.id })))
        await sb.from('mkt_ad_accounts').update({ last_sync_at: new Date().toISOString(), last_error: null }).eq('id', row.id)
        out.sklik = `ok (${all.length} řádků)`
      } catch (e) {
        await sb.from('mkt_ad_accounts').update({ last_error: String(e.message).slice(0, 500) }).eq('id', row.id)
        out.sklik = `chyba: ${e.message}`
      }
    }
  }
  if (ads.meta_ads?.sync === true || ads.meta_ads?.enabled === true) {
    out.meta_ads = await metaSpend(days).catch((e) => `chyba: ${hide(e.message)}`)
    console.log(`Facebook a Instagram — ${hide(out.meta_ads)}`)
  }
  return out
}

export async function adsSync(job, settings) {
  if (job?.payload?.builds_check === true) return buildsCheck(settings)   // kontrola kampaní založených z Velínu (jen čte, jen počty)
  if (job?.payload?.build_test === true) return buildTest(settings)   // zkouška zakládání kampaní nanečisto (nic nezapisuje)
  if (job?.payload?.meta_build_test === true) return metaBuildTest(settings)   // zkouška zakládání kampaní na Facebooku nanečisto
  if (job?.payload?.meta_media === true) return metaMedia(job, settings)   // záloha podkladů z Facebooku (příspěvky, bannery reklam; jen čte)
  if (job?.payload?.archive === true) return adsArchive(job, settings)   // záloha celé historie Google Ads (Kampaně → Záloha historie)
  const result = await syncAll(settings)
  if (!Object.keys(result).length) return { result: { note: 'Žádná reklamní platforma není zapnutá (Marketing → Kampaně).' } }
  return { result }
}
