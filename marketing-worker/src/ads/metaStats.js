// Přehled reklam Meta (Facebook + Instagram) pro zálohu: kampaně, sestavy, reklamy a jejich výkon
// (útrata, zobrazení, kliky, akce) → tabulky do neveřejného balíku. Jen čte. Do protokolu běhu jdou jen počty.
import { all } from './metaAsk.js'

const STRUCT = [['campaigns', 'Kampaně'], ['adsets', 'Sestavy reklam'], ['ads', 'Reklamy']]
export const VIEWS = [['month', 'Výkon po měsících'], ['ad', 'Výkon reklam'], ['region', 'Výkon po krajích'], ['agegender', 'Výkon podle věku a pohlaví'], ['placement', 'Výkon podle umístění']]
const SCOPE = { archived: 'bez smazaných reklam', live: 'bez smazaných a archivovaných reklam' }

/** Stáhne přehled všech reklamních účtů → { campaigns, adsets, ads, month, ad, region, agegender, placement, notes }. */
export async function collectStats(ask, accounts) {
  const out = { campaigns: [], adsets: [], ads: [], notes: [] }
  for (const [v] of VIEWS) out[v] = []
  const note = (what, r) => {
    if (r.error) out.notes.push(`${what}: ${r.error}`)
    else if (r.partial) out.notes.push(`${what}: staženo jen prvních ${r.items.length} řádků`)
    else if (SCOPE[r.scope]) out.notes.push(`${what}: ${SCOPE[r.scope]}`)
  }
  for (const a of accounts) {
    for (const [part, what] of STRUCT) { const r = await all(ask, part, a.id); note(what, r); out[part].push(...r.items.map((x) => ({ ...x, account: a.name }))) }
    for (const [view, what] of VIEWS) { const r = await all(ask, 'insights', a.id, { view }); note(what, r); out[view].push(...r.items.map((x) => ({ ...x, account: a.name }))) }
  }
  return out
}

const money = (v) => (v == null || v === '' ? '' : Math.round(Number(v)) / 100)   // rozpočty a útrata účtu chodí v setinách měny
const num = (v) => (v == null || v === '' ? '' : Number(v))
const day = (v) => String(v || '').slice(0, 10)
const names = (a) => (a || []).map((x) => x?.name || x?.id || x).filter(Boolean).join(', ')
const PURCHASE = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_web_purchase']
const CHECKOUT = ['omni_initiated_checkout', 'initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout']
const LEAD = ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead']
const INSTALL = ['omni_app_install', 'mobile_app_install', 'app_install']
const pick = (list, types) => { for (const t of types) { const a = (list || []).find((x) => x.action_type === t); if (a) return Number(a.value) } return '' }
const every = (list) => (list || []).map((a) => `${a.action_type}=${a.value}`).join('; ')

/** Sloupce výkonu jednoho řádku; vybrané akce mají vlastní sloupec, všechny jsou v „akce_vse“. */
export function metrics(r) {
  return { utrata: num(r.spend), mena: r.account_currency || '', zobrazeni: num(r.impressions), dosah: num(r.reach), kliky: num(r.clicks), kliky_na_odkaz: num(r.inline_link_clicks),
    nakupy: pick(r.actions, PURCHASE), hodnota_nakupu: pick(r.action_values, PURCHASE), zahajeni_pokladny: pick(r.actions, CHECKOUT),
    zobrazeni_cilove_stranky: pick(r.actions, ['landing_page_view']), kontakty: pick(r.actions, LEAD), instalace_aplikace: pick(r.actions, INSTALL),
    zapojeni_prispevku: pick(r.actions, ['post_engagement']), zhlednuti_videa: pick(r.actions, ['video_view']), sledujici_stranky: pick(r.actions, ['like']),
    akce_vse: every(r.actions), hodnoty_vse: every(r.action_values) }
}

/** Cílení sestavy čitelně + celé v „cileni_json“. */
export function targeting(t = {}) {
  const place = (x) => `${x.name || x.address_string || x.key || [x.latitude, x.longitude].filter((v) => v != null).join(',')}${x.radius ? ` +${x.radius} ${x.distance_unit || ''}`.trimEnd() : ''}`
  const places = (g = {}) => ['regions', 'cities', 'custom_locations', 'zips', 'places', 'geo_markets'].flatMap((k) => (g[k] || []).map(place)).filter(Boolean).join(', ')
  const geo = t.geo_locations || {}, ex = t.excluded_geo_locations || {}
  const flex = (t.flexible_spec || []).flatMap((f) => Object.values(f).flatMap((v) => (Array.isArray(v) ? v.map((x) => x?.name || x?.id || x) : [])))
  const pos = ['facebook', 'instagram', 'messenger', 'audience_network', 'threads'].flatMap((p) => (t[`${p}_positions`] || []).map((x) => `${p}:${x}`))
  return { zeme: (geo.countries || []).join(', '), mista: places(geo), vyloucena_mista: [(ex.countries || []).join(', '), places(ex)].filter(Boolean).join(', '),
    vek: `${t.age_min ?? ''}–${t.age_max ?? ''}`, pohlavi: (t.genders || []).map((g) => (g === 1 ? 'muži' : g === 2 ? 'ženy' : g)).join(', ') || 'všichni',
    zajmy: flex.filter(Boolean).join(', '), okruhy: names(t.custom_audiences), vyloucene_okruhy: names(t.excluded_custom_audiences),
    platformy: (t.publisher_platforms || []).join(', '), umisteni: pos.join(', '), zarizeni: (t.device_platforms || []).join(', '),
    rozsireni_okruhu: t.targeting_automation?.advantage_audience ?? '', cileni_json: JSON.stringify(t).slice(0, 6000) }
}

/** Tabulky přehledu → [[název souboru, řádky], …]. `creativeFiles` = Map(id kreativy → názvy obrázků v balíku). */
export function statTables(st, accounts, creativeFiles = new Map()) {
  const camp = new Map(st.campaigns.map((c) => [c.id, c.name])), set = new Map(st.adsets.map((s) => [s.id, s.name])), adCreative = new Map(st.ads.map((a) => [a.id, a.creative?.id || '']))
  const state = (x) => ({ stav: x.status || '', skutecny_stav: x.effective_status || '', vytvoreno: day(x.created_time) })
  const budget = (x) => ({ denni_rozpocet: money(x.daily_budget), celkovy_rozpocet: money(x.lifetime_budget) })
  const who = (r) => ({ kampan_id: r.campaign_id || '', kampan: r.campaign_name || camp.get(r.campaign_id) || '' })
  const span = (r) => ({ od: day(r.date_start), do: day(r.date_stop) })
  return [
    ['ucty', accounts.map((a) => ({ ucet: a.name || '', mena: a.currency || '', utraceno_celkem: money(a.spent), stav: a.status || '', zalozeno: day(a.created) }))],
    ['kampane', st.campaigns.map((c) => ({ id: c.id, nazev: c.name || '', cil: c.objective || '', ...state(c), zacatek: day(c.start_time), konec: day(c.stop_time), ...budget(c),
      nakup: c.buying_type || '', strategie: c.bid_strategy || '', ucet: c.account || '' }))],
    ['sestavy', st.adsets.map((s) => ({ id: s.id, nazev: s.name || '', kampan_id: s.campaign_id || '', kampan: camp.get(s.campaign_id) || '', ...state(s), zacatek: day(s.start_time), konec: day(s.end_time),
      ...budget(s), optimalizace: s.optimization_goal || '', platba_za: s.billing_event || '', strategie: s.bid_strategy || '', kam_vede: s.destination_type || '', ...targeting(s.targeting) }))],
    ['reklamy', st.ads.map((a) => ({ id: a.id, nazev: a.name || '', kampan_id: a.campaign_id || '', kampan: camp.get(a.campaign_id) || '', sestava_id: a.adset_id || '', sestava: set.get(a.adset_id) || '',
      ...state(a), kreativa_id: a.creative?.id || '', obrazky: creativeFiles.get(a.creative?.id) || '' }))],
    ['vykon_mesice', st.month.map((r) => ({ mesic: day(r.date_start).slice(0, 7), ...span(r), ...who(r), cil: r.objective || '', ...metrics(r), ucet: r.account || '' }))],
    ['vykon_reklamy', st.ad.map((r) => ({ ...who(r), sestava_id: r.adset_id || '', sestava: r.adset_name || '', reklama_id: r.ad_id || '', reklama: r.ad_name || '',
      kreativa_id: adCreative.get(r.ad_id) || '', obrazky: creativeFiles.get(adCreative.get(r.ad_id)) || '', ...span(r), ...metrics(r) }))],
    ['vykon_kraje', st.region.map((r) => ({ ...who(r), kraj: r.region || '', ...span(r), ...metrics(r) }))],
    ['vykon_vek_pohlavi', st.agegender.map((r) => ({ ...who(r), vek: r.age || '', pohlavi: r.gender || '', ...span(r), ...metrics(r) }))],
    ['vykon_umisteni', st.placement.map((r) => ({ ...who(r), platforma: r.publisher_platform || '', umisteni: r.platform_position || '', ...span(r), ...metrics(r) }))],
  ]
}
