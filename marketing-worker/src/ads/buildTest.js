// Zkouška nanečisto: zakládání kampaní Google Ads na obecných vzorcích (redo „build“). Do účtu se NIC nezapíše
// (validateOnly) a ve vzorcích není nic tajného. Ověří přihlášení, tvar zápisu všech tří typů kampaní
// (vyhledávání, Performance Max, bannery) a vypíše, co na to řekl Google. Do protokolu jen počty.
import { sb, must } from '../db.js'
import { checkBuild, toOperations, explainErrors, ABROAD } from './buildSpec.js'
import { checkPmax, toPmaxOps, pmaxKeys, checkPmaxMedia, AUTOMATION } from './pmaxSpec.js'
import { checkDisplay, toDisplayOps, displayKeys, checkDisplayMedia } from './displaySpec.js'
import { goalState, ensureAssets, visitorLists, searchAudience } from './googleExtras.js'
import { googleAcc } from './sync.js'
import * as google from './google.js'
import { ensureBrandExcluded } from './brandList.js'
import { FAR_CITY_IDS } from './farCities.js'
import { checkMedia, onlyBrandErrors, solidPng } from './buildMedia.js'
import { base64 } from './build.js'

const HOME = 'https://www.motogo24.cz/'
const tidy = (e) => String(e?.message || e).replace(/\d{5,}/g, '…').slice(0, 300)

// ── vyhledávání: pět sestav po čtyřech obrázcích = nejvíc, co Google v kampani bere; obrázky velké jako skutečné fotky
const SAMPLE_AD = { headlines: ['Půjčovna motorek bez kauce', 'Výbava v ceně', 'Rezervace online', 'Převzetí nonstop'], descriptions: ['Půjčte si motorku bez kauce. Výbava v ceně, převzetí nonstop.', 'Rezervace online za pár minut. Přistavíme po celé ČR.'], path1: 'pujcovna', path2: 'motorek' }
const SAMPLE_GROUPS = [['Obecná', 'půjčovna motorek'], ['Cestovní', 'půjčovna cestovních motorek'], ['Chopper', 'půjčovna chopperů'], ['Naked', 'půjčovna naked motorek'], ['Na víkend', 'půjčení motorky na víkend']]
const sampleImages = (i) => [1, 2, 3].map((n) => `ads/zkouska-${i + 1}-ctverec-${n}.png`).concat(`ads/zkouska-${i + 1}-sirka.png`)
export const SAMPLE = {
  name: 'Zkouška nanečisto — nezakládá se', type: 'search', daily_budget_czk: 100, cpc_cap_czk: 15, final_url: HOME,
  geo: { include: [2203], exclude: [], radius: [{ lat: 49.0043, lng: 16.6721, km: 70 }] },
  negatives: [{ text: 'bazar', match: 'phrase' }, { text: 'prodej', match: 'broad' }], callouts: ['Bez kauce', 'Výbava v ceně'],
  groups: SAMPLE_GROUPS.map(([name, text], i) => ({ name, keywords: [{ text, match: 'phrase' }, { text, match: 'exact' }], ads: [SAMPLE_AD], images: sampleImages(i) })),
  logo: 'ads/zkouska-logo.png', business_name: 'MotoGo24',
}
const LOGO = ['ads/zkouska-logo.png', solidPng(256, 256, [116, 251, 113])]
export const sampleMedia = () => new Map([...SAMPLE_GROUPS.flatMap((_, i) => sampleImages(i).map((p, n) => [p, n < 3 ? solidPng(340, 340, undefined, i * 4 + n + 1) : solidPng(600, 314, undefined, i * 4 + n + 1)])), LOGO])

// ── Performance Max: jedna sada podkladů se všemi třemi tvary obrázků
export const PMAX_SAMPLE = {
  name: 'Zkouška nanečisto — Performance Max', type: 'pmax', daily_budget_czk: 100, final_url: HOME,
  geo: { include: [2203] }, negatives: [{ text: 'bazar', match: 'phrase' }], logo: LOGO[0], business_name: 'MotoGo24', brand_colors: { main: '#74FB71', accent: '#1A2E22' },
  asset_groups: [{ name: 'Půjčovna motorek', path1: 'pujcovna', path2: 'motorek',
    headlines: ['Půjčovna motorek bez kauce', 'Výbava v ceně', 'Rezervace online', 'Bez kauce'],
    long_headlines: ['Půjčte si motorku bez kauce, s výbavou v ceně a neomezenými kilometry'],
    descriptions: ['Motorky bez kauce. Výbava v ceně, převzetí nonstop.', 'Rezervace online za pár minut. Přistavíme po celé ČR.'],
    landscape: ['ads/zkouska-pmax-sirka.png'], square: ['ads/zkouska-pmax-ctverec.png'], portrait: ['ads/zkouska-pmax-vyska.png'],
    search_themes: ['půjčovna motorek', 'pronájem motorek'] }],
}
export const pmaxMedia = () => new Map([['ads/zkouska-pmax-sirka.png', solidPng(1200, 628, [26, 46, 34])], ['ads/zkouska-pmax-ctverec.png', solidPng(600, 600, [30, 50, 38])], ['ads/zkouska-pmax-vyska.png', solidPng(960, 1200, [34, 54, 42])], LOGO])
const MORE = ['GENERATE_VIDEOS_FROM_OTHER_ASSETS', 'AUTOMATED_VIDEO_CRAWL', 'GENERATE_LANDING_PAGE_PREVIEW', 'GENERATE_LANDING_PAGE_TEXT', 'GENERATE_DESIGN_VERSIONS_FOR_IMAGES',
  'GENERATE_ANIMATED_IMAGES_FROM_OTHER_ASSETS', 'GENERATE_VERTICAL_YOUTUBE_VIDEOS', 'GENERATE_SHORTER_YOUTUBE_VIDEOS', 'OVERLAY_TEXT_ON_VIDEOS']

// ── bannery: tři rozměry, okruh lidí podle hledání
const SIZES = [[300, 250], [728, 90], [320, 50]]
export const DISPLAY_SAMPLE = {
  name: 'Zkouška nanečisto — bannery', type: 'display', daily_budget_czk: 100, cpc_cap_czk: 5, final_url: HOME, geo: { include: [2203] },
  groups: [{ name: 'Hledají půjčení motorky', audience: { search_terms: ['půjčovna motorek', 'pronájem motorek', 'půjčení motorky'] },
    banners: SIZES.map(([w, h]) => ({ name: `zkouska-${w}x${h}`, image: `ads/zkouska-banner-${w}x${h}.png` })) }],
}
export const displayMedia = () => new Map(SIZES.map(([w, h], i) => [`ads/zkouska-banner-${w}x${h}.png`, solidPng(w, h, [26 + i * 9, 46, 34])]))

const on = (ads) => ({ ads: { ...ads, google_ads: { ...ads.google_ads, enabled: true } }, names: [] })
// důvody Googlu i s místem v zápisu (název pole není tajný) — podle něj se pozná, co přesně chybí
const where = (x) => (x.location?.fieldPathElements || []).slice(1).map((f) => `${f.fieldName}${f.index != null ? `[${f.index}]` : ''}`).join('.')
function reasons(e, labels) {
  const list = Array.isArray(e?.errors) ? e.errors : []
  return explainErrors(e, labels).map((t, i) => `${t}${list[i] && where(list[i]) ? ` @${where(list[i])}` : ''}`.replace(/\d{5,}/g, '…'))
}
async function attempt(acc, build) {   // → 'prošlo (N operací)' nebo seznam důvodů
  try { const { ops, labels } = build(); try { await google.mutateAll(acc, ops, true); return `prošlo (${ops.length} operací)` } catch (e) { return [...new Set(reasons(e, labels).map((t) => t.replace(/„[^“]*“/g, '„…“')))].slice(0, 6) } } catch (e) { return [tidy(e)] }
}
// stav návrhů ve Velínu bez názvů, slov a částek: důvod selhání jen jako obecná věta (uvozovky a čísla pryč)
const blur = (t) => String(t || '').replace(/„[^“]*“|"[^"]*"|'[^']*'/g, '…').replace(/\d+/g, 'N').slice(0, 110)

async function pmaxTest(acc, ads) {
  const g = checkPmax(PMAX_SAMPLE, on(ads)), files = pmaxMedia(), media = base64(files), out = { guard: g.ok ? 'v pořádku' : g.reasons, media: checkPmaxMedia(g.clean, files).length ? 'zkušební obrázky nesedí' : 'v pořádku' }
  try {
    const st = await goalState(acc)
    out.goal = `měřená akce „zaplacená rezervace“: ${st.action ? 'je' : 'zatím není'}, vlastní cíl: ${st.goal ? 'je' : 'zatím není'} (co chybí, založí se s kampaní)`
    const run = (x) => attempt(acc, () => toPmaxOps(g.clean, acc.customer_id, media, { ...st, ...x }))
    out.validate = await run({})
    if (Array.isArray(out.validate)) {   // co přesně Googlu vadí: zkusit bez jednotlivých částí
      out.without_goal = await run({ goal: false }); out.without_negatives = await run({ negatives: false }); out.without_automation = await run({ automation: [] })
      out.bare = await run({ goal: false, negatives: false, automation: [] })
      out.each = {}
      for (const t of AUTOMATION) { const r = await run({ goal: false, negatives: false, automation: [t] }); out.each[t] = Array.isArray(r) ? r.join(' / ').slice(0, 160) : 'ano' }
    }
    out.more = {}   // co dalšího jde Googlu vypnout (ať nic nevyrábí sám)
    for (const t of MORE) { const r = await run({ automation: [...AUTOMATION, t] }); out.more[t] = Array.isArray(r) ? `ne (${r.join(' / ').slice(0, 120)})` : 'ano' }
    try { await ensureAssets(acc, pmaxKeys(g.clean), media, true); out.assets = 'založení podkladů předem prošlo' } catch (e) { out.assets = tidy(e) }
  } catch (e) { out.error = tidy(e) }
  return out
}

async function displayTest(acc, ads) {
  const g = checkDisplay(DISPLAY_SAMPLE, on(ads)), files = displayMedia(), media = base64(files), out = { guard: g.ok ? 'v pořádku' : g.reasons, media: checkDisplayMedia(g.clean, files).length ? 'zkušební bannery nesedí' : 'v pořádku' }
  try {
    const v = await visitorLists(acc)
    out.visitors = `okruhy návštěvníků webu: ${v.all}, neprázdných ${v.nonempty}, s aspoň 100 lidmi ${v.big}, použitelných pro bannery ${v.lists.length}`
    try { const res = await searchAudience(acc, 'Zkouška nanečisto — nezakládá se', DISPLAY_SAMPLE.groups[0].audience.search_terms, true); out.search_audience = res ? 'už existuje' : 'zkouška založení prošla' } catch (e) { out.search_audience = tidy(e) }
    const any = (await google.gaql(acc, "SELECT custom_audience.resource_name FROM custom_audience WHERE custom_audience.status = 'ENABLED' LIMIT 1"))[0]?.customAudience?.resourceName
    const who = [...v.lists.slice(0, 1).map((userList) => ({ userList: { userList } })), ...(any ? [{ customAudience: { customAudience: any } }] : [])]
    out.audience_used = `okruhů ve zkoušce: ${who.length}${who.length ? '' : ' (zápis se zkouší bez okruhu lidí)'}`
    const run = (x) => attempt(acc, () => toDisplayOps(g.clean, acc.customer_id, media, { audiences: new Map([[g.clean.groups[0].name, who]]), open: true, ...x }))
    out.validate = await run({})
    if (Array.isArray(out.validate)) {   // v jakém tvaru Google nahraný banner bere
      const dims = (b) => { const [w, h] = b.name.split('-').pop().split('x').map(Number); return { pixelWidth: String(w), pixelHeight: String(h), mimeType: 'IMAGE_PNG' } }
      out.shapes = {
        s_adresou: await run({ adShape: (b, a) => ({ displayUrl: 'www.motogo24.cz', imageAd: { imageAsset: { asset: a } } }) }),
        s_rozmery: await run({ adShape: (b, a) => ({ imageAd: { imageAsset: { asset: a }, ...dims(b) } }) }),
        s_adresou_a_rozmery: await run({ adShape: (b, a) => ({ displayUrl: 'www.motogo24.cz', imageAd: { imageAsset: { asset: a }, ...dims(b) } }) }),
        obsah_primo: await run({ adShape: (b) => ({ displayUrl: 'www.motogo24.cz', imageAd: { data: media.get(b.image), ...dims(b) } }) }),
      }
      if (who.length) out.without_audience = await run({ audiences: new Map() })
    }
    try { await ensureAssets(acc, displayKeys(g.clean), media, true); out.assets = 'založení bannerů předem prošlo' } catch (e) { out.assets = tidy(e) }
  } catch (e) { out.error = tidy(e) }
  return out
}

/** Zkouška nanečisto: ověří přihlášení, tvar zápisu a vypíše čísla krajů Česka (veřejný číselník Googlu). */
export async function buildTest(settings) {
  const ads = settings.ads || {}, acc = googleAcc(ads)
  const g = checkBuild(SAMPLE, on(ads))
  const out = { guard: g.ok ? 'v pořádku' : g.reasons }
  try {   // co je teď ve Velínu — jen počty podle typu a stavu (názvy a částky do protokolu nepatří)
    const n = {}, why = {}
    for (const r of must(await sb.from('mkt_ad_builds').select('platform, status, spec, result').neq('status', 'rejected').limit(200), 'návrhy kampaní')) {
      const t = r.spec?.type === 'pmax' ? ' Performance Max' : r.spec?.type === 'display' ? ' bannery' : ''
      const foto = r.platform === 'meta_ads' || t ? '' : (r.spec?.groups || []).some((x) => x?.images?.length) ? ', fotky u sestav' : r.spec?.images?.length ? ', fotky u kampaně' : ', bez fotek'
      const k = `${r.platform}${t} ${r.status}${r.status === 'failed' && r.result?.stage ? ` v kroku ${r.result.stage}` : ''}${foto}`; n[k] = (n[k] || 0) + 1
      if (r.status === 'failed') for (const x of (r.result?.reasons || []).slice(0, 40)) { const w = `${r.platform}: ${blur(x)}`; why[w] = (why[w] || 0) + 1 }
    }
    out.builds = Object.entries(n).map(([k, v]) => `${k}: ${v}`).sort().join(' | ') || 'žádné'
    if (Object.keys(why).length) out.builds_why = Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${v}× ${k}`)
  } catch { out.builds = 'nejde zjistit' }
  try {
    const regions = await google.czRegions(acc)
    out.regions = regions.map((r) => `${r.geoTargetConstant.id}=${r.geoTargetConstant.name}`).sort()
    out.abroad = (await google.geoConstants(acc, ABROAD)).map((r) => `${r.geoTargetConstant.id}=${r.geoTargetConstant.name}`)
    const far = await google.geoConstants(acc, FAR_CITY_IDS)   // vzdálená města: Google je musí znát a nabízet, jinak by zakládání stálo
    out.far = `vzdálená města: ${far.filter((r) => r.geoTargetConstant?.status === 'ENABLED' && r.geoTargetConstant?.countryCode === 'CZ').length} z ${FAR_CITY_IDS.length} v pořádku`
    const files = sampleMedia(), { ops, labels } = toOperations(g.clean, acc.customer_id, base64(files))
    out.media = checkMedia(g.clean, files).length ? 'zkušební obrázky nesedí' : 'v pořádku'
    const mb = Math.round(ops.reduce((n, o) => n + (o.assetOperation?.create?.imageAsset?.data?.length || 0), 0) / 104857.6) / 10
    try { await google.mutateAll(acc, ops, true); out.validate = `prošlo (${ops.length} operací; ${g.counts.images} obrázků u ${g.counts.groups} sestav, logo a název firmy v tom; zápis ${mb} MB)` } catch (e) {
      out.validate = explainErrors(e, labels); out.only_brand = onlyBrandErrors(e, labels)   // true = Google odmítá jen logo a název firmy
    }
    try { const cov = await google.imageCover(acc, 1); out.image_check = `dotaz na obrázky kampaně a sestav prošel (bez obrázku ${cov.missing} z ${cov.groups} sestav)` } catch (e) { out.image_check = tidy(e) }
    try {   // vlastní značka v celém účtu (i Performance Max) — jen počty a zkouška zápisu chybějících slov
      const b = await ensureBrandExcluded(acc, true)
      out.brand = `seznam ${b.created ? 'zatím není' : 'existuje'}, připojený k účtu: ${b.attached ? 'ano' : 'ne'}, slov ${b.had}, chybí ${b.added} — zkouška doplnění prošla`
    } catch (e) { out.brand = tidy(e) }
    out.pmax = await pmaxTest(acc, ads)
    out.display = await displayTest(acc, ads)
  } catch (e) { out.error = tidy(e) }
  console.log(`Zakládání kampaní — zkouška nanečisto: ${JSON.stringify(out)}`)
  return { result: { build_test: out.validate || out.error || out.guard } }
}
