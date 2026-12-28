// Úloha „ads_sync“ s payload.builds_check = true (redo „stav“): kontrola kampaní založených z Velínu.
// JEN ČTE — zeptá se přímo Googlu, jestli založené kampaně existují a jsou pozastavené, a spočítá jejich obsah
// (sestavy, reklamy, slova, vylučující slova, obrázky). Do protokolu běhu jdou jen počty — názvy, čísla
// kampaní ani částky nikdy. Stojí asi 20 dotazů z denního počtu operací účtu.
import { sb, must } from '../db.js'
import * as google from './google.js'
import { googleAcc } from './sync.js'

const tidy = (e) => String(e?.message || e).replace(/\d{5,}/g, '…').slice(0, 200)
const STATUS = { draft: 'návrh', approved: 'čeká na založení', building: 'zakládá se', built: 'založena', failed: 'nepovedlo se' }
export const kindOf = (r) => (r?.platform === 'meta_ads' ? 'Facebook a Instagram' : r?.platform === 'sklik' ? 'Sklik'
  : r?.spec?.type === 'pmax' ? 'Performance Max' : r?.spec?.type === 'display' ? 'bannery' : 'vyhledávání')

/** Počty návrhů ve Velínu podle typu a stavu (čistá funkce). */
export function tally(rows) {
  const n = {}
  for (const r of rows || []) {
    const k = `${kindOf(r)} — ${STATUS[r.status] || r.status}${r.status === 'failed' && r.result?.stage ? ` (krok ${r.result.stage})` : ''}`
    n[k] = (n[k] || 0) + 1
  }
  return Object.entries(n).map(([k, v]) => `${k}: ${v}`).sort()
}

/** Důvod selhání pro protokol běhu: bez názvů (text v uvozovkách) a bez čísel — zůstane jen obecný kód chyby. */
export const blurReason = (t) => String(t || '').replace(/„[^“]*“|"[^"]*"|'[^']*'/g, '…')
  .replace(/(kód )?\d+(\/\d+)?/g, (m, code) => (code ? m : m.replace(/\d+/g, 'N'))).slice(0, 260)
/** Nejčastější důvody selhání návrhů (čistá funkce) — „počet× typ: důvod“. */
export function whyFailed(rows) {
  const why = {}
  for (const r of rows || []) {
    if (r.status !== 'failed') continue
    for (const x of (Array.isArray(r.result?.reasons) ? r.result.reasons : []).slice(0, 20)) { const k = `${kindOf(r)}: ${blurReason(x)}`; why[k] = (why[k] || 0) + 1 }
  }
  return Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${v}× ${k}`)
}

/** Čísla kampaní Google Ads, které Velín vede jako založené — podle typu (čistá funkce). */
export function builtIds(rows) {
  const out = { all: [], search: [], pmax: [], display: [] }
  for (const r of rows || []) {
    const id = String(r?.campaign_id || '').replace(/\D/g, '')
    if (r?.platform !== 'google_ads' || r?.status !== 'built' || !id) continue
    out.all.push(id); out[r.spec?.type === 'pmax' ? 'pmax' : r.spec?.type === 'display' ? 'display' : 'search'].push(id)
  }
  return out
}

/** Stav kampaní podle odpovědi Googlu (čistá funkce): kolik existuje, kolik je pozastavených a kolik zapnutých. */
export function googleState(ids, rows) {
  const st = {}
  for (const r of rows || []) { const s = String(r.campaign?.status || '?'); st[s] = (st[s] || 0) + 1 }
  const paused = st.PAUSED || 0, enabled = st.ENABLED || 0
  return { vede_velin: ids.length, nasel_google: (rows || []).length, pozastavenych: paused, zapnutych: enabled, jiny_stav: (rows || []).length - paused - enabled }
}

export async function buildsCheck(settings) {
  const out = {}
  const rows = must(await sb.from('mkt_ad_builds').select('platform, status, spec, result, campaign_id').neq('status', 'rejected').limit(300), 'návrhy kampaní')
  out.velin = tally(rows)
  const why = whyFailed(rows)
  if (why.length) out.proc_se_nepovedlo = why
  const ids = builtIds(rows)
  if (ids.all.length) {
    try {
      const acc = googleAcc(settings.ads || {}), list = (x) => x.join(', ')
      const count = async (q) => { try { return (await google.gaql(acc, q)).length } catch (e) { return `nejde zjistit (${tidy(e)})` } }
      out.google = googleState(ids.all, await google.gaql(acc, `SELECT campaign.id, campaign.status FROM campaign WHERE campaign.id IN (${list(ids.all)})`))
      const inAll = `campaign.id IN (${list(ids.all)})`
      out.obsah = {
        vylucujicich_slov: await count(`SELECT campaign.id, campaign_criterion.criterion_id FROM campaign_criterion WHERE ${inAll} AND campaign_criterion.type = 'KEYWORD' AND campaign_criterion.negative = TRUE`),
      }
      const adGroups = [...ids.search, ...ids.display]
      if (adGroups.length) {
        const w = `campaign.id IN (${list(adGroups)})`
        out.obsah.sestav = await count(`SELECT campaign.id, ad_group.id FROM ad_group WHERE ${w} AND ad_group.status != 'REMOVED'`)
        out.obsah.reklam = await count(`SELECT campaign.id, ad_group_ad.ad.id FROM ad_group_ad WHERE ${w} AND ad_group_ad.status != 'REMOVED'`)
      }
      if (ids.search.length) {
        out.obsah.klicovych_slov = await count(`SELECT campaign.id, ad_group_criterion.criterion_id FROM ad_group_criterion WHERE campaign.id IN (${list(ids.search)}) AND ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.negative = FALSE AND ad_group_criterion.status != 'REMOVED'`)
        let groups = 0, missing = 0, bad = ''
        for (const id of ids.search) { try { const c = await google.imageCover(acc, id); groups += c.groups; missing += c.missing } catch (e) { bad = tidy(e) } }
        out.obsah.vyhledavani_sestav_bez_obrazku = bad ? `nejde zjistit (${bad})` : `${missing} z ${groups}`
      }
      if (ids.pmax.length) out.obsah.sad_podkladu_pmax = await count(`SELECT campaign.id, asset_group.id FROM asset_group WHERE campaign.id IN (${list(ids.pmax)}) AND asset_group.status != 'REMOVED'`)
    } catch (e) { out.google = `nejde zjistit (${tidy(e)})` }
  }
  console.log(`Kontrola založených kampaní (jen čte): ${JSON.stringify(out)}`)
  return { result: { builds_check: out } }
}
