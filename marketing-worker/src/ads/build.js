// Založení kampaně Google Ads ze schváleného návrhu (mkt_ad_builds) — volá se z úlohy „ads_apply“
// s payload.build_id. Postup: zápis musí být zapnutý → pojistky (buildSpec.checkBuild) → obrázky k reklamě
// (bez nich se nezakládá — buildMedia.js) → kontrola oblastí
// → zkouška nanečisto → ostrý nedělitelný zápis → kontrolní načtení (kampaň musí být POZASTAVENÁ).
// Návrh (názvy, slova, částky) je neveřejný: do protokolu běhu jdou jen počty, podrobnosti chyby jen do
// databáze (Velín → Kampaně → Nové kampaně). Zkouška „build“ (redo) pracuje s obecným vzorkem níže.
import { sb, must, pragueDay } from '../db.js'
import { UserError } from '../env.js'
import { checkBuild, toOperations, explainErrors, ABROAD } from './buildSpec.js'
import { googleAcc, normStatus, syncAll } from './sync.js'
import * as google from './google.js'
import { ensureAndRecord, ensureBrandExcluded } from './brandList.js'
import { FAR_CITY_IDS } from './farCities.js'
import { metaBuild } from './metaBuild.js'
import { rampStart } from './ramp.js'
import { allImages, checkMedia, onlyBrandErrors, solidPng } from './buildMedia.js'

const now = () => new Date().toISOString()
const HIDDEN = 'Založení kampaně se nepovedlo — důvod je ve Velínu (Marketing → Kampaně → Nové kampaně). V účtu se nic nezměnilo.'

/** Oblasti z návrhu musí existovat; cílit jde jen na Česko, vyloučit i sousední země. */
async function geoReasons(acc, geo) {
  const want = [...geo.include, ...geo.exclude]
  if (!want.length) return []
  const rows = await google.geoConstants(acc, want)
  const byId = new Map(rows.map((r) => [Number(r.geoTargetConstant?.id), r.geoTargetConstant]))
  const out = []
  for (const id of want) {
    const g = byId.get(id)
    if (!g || g.status !== 'ENABLED') out.push(`oblast ${id} Google nezná nebo ji už nenabízí`)
    else if (geo.include.includes(id) && g.countryCode !== 'CZ') out.push(`oblast ${id} (${g.name}) není v Česku`)
  }
  return out
}

/** Obrázky a logo z návrhu (úložiště „marketing“, nahrává je Velín spolu s návrhem). */
async function loadMedia(c) {
  const files = new Map()
  for (const p of new Set([...allImages(c), c.logo])) {
    const r = await sb.storage.from('marketing').download(p)
    if (!r.error && r.data) files.set(p, Buffer.from(await r.data.arrayBuffer()))
  }
  return files
}
const base64 = (files) => new Map([...files].map(([k, v]) => [k, v.toString('base64')]))

export async function adsBuild(job, settings, writeAllowed) {
  const ads = settings.ads || {}
  const b = must(await sb.from('mkt_ad_builds').select('*').eq('id', job.payload?.build_id).single(), 'návrh kampaně')
  if (b.status !== 'approved') return { result: { skipped: `stav ${b.status}` } }
  if (b.platform === 'meta_ads') return metaBuild(b, settings, writeAllowed)   // Facebook a Instagram
  writeAllowed(ads, 'google_ads')
  const save = async (patch) => must(await sb.from('mkt_ad_builds').update(patch).eq('id', b.id), 'zápis návrhu kampaně')
  must(await sb.from('mkt_ad_builds').update({ status: 'building' }).eq('id', b.id).eq('status', 'approved'), 'zamknutí návrhu kampaně')
  const fail = async (stage, reasons) => { await save({ status: 'failed', result: { stage, reasons: reasons.slice(0, 40), at: now() } }); const e = new UserError(HIDDEN); e.final = true; throw e }
  try {
    const acc = googleAcc(ads)
    const g = checkBuild(b.spec, { ads, names: (await google.campaigns(acc)).map((c) => c.name) })
    if (!g.ok) await fail('guard', g.reasons)
    const start = rampStart(ads, 'google_ads', g.clean, pragueDay())   // postupný náběh: kampaň vznikne s dnešním procentem plánu
    if (start) g.clean.daily_budget_czk = start.budget
    const files = await loadMedia(g.clean), noMedia = checkMedia(g.clean, files)
    if (noMedia.length) await fail('images', noMedia)
    const geo = await geoReasons(acc, g.clean.geo)
    if (geo.length) await fail('geo', geo)
    const media = base64(files)
    let { ops, labels } = toOperations(g.clean, acc.customer_id, media), brand = null
    try { await google.mutateAll(acc, ops, true) } catch (e) {   // nanečisto
      if (!onlyBrandErrors(e, labels)) await fail('validate', explainErrors(e, labels))
      brand = explainErrors(e, labels);   // logo a název firmy Google u účtu nepovolil: kampaň vznikne s obrázky, bez nich
      ({ ops, labels } = toOperations(g.clean, acc.customer_id, media, false))
      try { await google.mutateAll(acc, ops, true) } catch (e2) { await fail('validate', explainErrors(e2, labels)) }
    }
    let response
    try { response = await google.mutateAll(acc, ops, false) } catch (e) { await fail('write', explainErrors(e, labels)) }   // naostro
    const made = (await google.campaigns(acc)).find((c) => c.name === g.clean.name)
    const ok = !!made && normStatus(made.status) === 'paused'
    const account = must(await sb.from('mkt_ad_accounts').select('id').eq('platform', 'google_ads').eq('active', true).limit(1), 'účet')[0]
    must(await sb.from('mkt_ad_changes').insert({ account_id: account?.id ?? null, action: 'create_campaign', before: null, ok,
      after: { campaign_id: made?.id ?? null, status: made ? normStatus(made.status) : null, budget_czk: made?.budget_czk ?? null },
      response: { created: (response?.mutateOperationResponses || []).length, build_id: b.id } }), 'záznam změny')
    if (!ok) await fail('verify', ['kampaň byla odeslána, ale kontrolní načtení ji nenašlo pozastavenou — zkontrolujte účet Google Ads'])
    await save({ status: 'built', campaign_id: String(made.id), built_at: now(), result: { counts: g.counts, at: now(), ...(start ? { ramp: start.ramp } : {}), ...(brand ? { brand_refused: brand.slice(0, 5) } : {}) } })
    try { await ensureAndRecord(acc, account?.id) } catch { /* vlastní značka v celém účtu: znovu a povinně před spuštěním kampaně (apply.js) */ }
    try { await syncAll(settings, 2) } catch { /* nová kampaň se do přehledu dostane při příštím stažení */ }
    return { result: { built: true, ...g.counts } }
  } catch (e) {
    if (!e.final) {
      const cur = must(await sb.from('mkt_ad_builds').select('status').eq('id', b.id).single(), 'návrh kampaně')
      if (cur.status === 'building') await save({ status: 'failed', result: { stage: 'error', reasons: [String(e.message || e).slice(0, 300)], at: now() } })
      const hidden = new UserError(HIDDEN); hidden.final = true; throw hidden   // zápis do reklamního účtu se nikdy neopakuje sám
    }
    throw e
  }
}

// Obecný vzorek pro zkoušku nanečisto (nic tajného; do účtu se nic nezapíše — validateOnly).
// Pět sestav po čtyřech obrázcích = nejvíc, co Google v kampani bere; obrázky mají velikost skutečných fotek.
const SAMPLE_AD = { headlines: ['Půjčovna motorek bez kauce', 'Výbava v ceně', 'Rezervace online', 'Převzetí nonstop'], descriptions: ['Půjčte si motorku bez kauce. Výbava v ceně, převzetí nonstop.', 'Rezervace online za pár minut. Přistavíme po celé ČR.'], path1: 'pujcovna', path2: 'motorek' }
const SAMPLE_GROUPS = [['Obecná', 'půjčovna motorek'], ['Cestovní', 'půjčovna cestovních motorek'], ['Chopper', 'půjčovna chopperů'], ['Naked', 'půjčovna naked motorek'], ['Na víkend', 'půjčení motorky na víkend']]
const sampleImages = (i) => [1, 2, 3].map((n) => `ads/zkouska-${i + 1}-ctverec-${n}.png`).concat(`ads/zkouska-${i + 1}-sirka.png`)
const SAMPLE = {
  name: 'Zkouška nanečisto — nezakládá se', type: 'search', daily_budget_czk: 100, cpc_cap_czk: 15, final_url: 'https://www.motogo24.cz/',
  geo: { include: [2203], exclude: [], radius: [{ lat: 49.0043, lng: 16.6721, km: 70 }] },
  negatives: [{ text: 'bazar', match: 'phrase' }, { text: 'prodej', match: 'broad' }], callouts: ['Bez kauce', 'Výbava v ceně'],
  groups: SAMPLE_GROUPS.map(([name, text], i) => ({ name, keywords: [{ text, match: 'phrase' }, { text, match: 'exact' }], ads: [SAMPLE_AD], images: sampleImages(i) })),
  logo: 'ads/zkouska-logo.png', business_name: 'MotoGo24',
}
const sampleMedia = () => new Map([...SAMPLE_GROUPS.flatMap((_, i) => sampleImages(i).map((p, n) => [p, n < 3 ? solidPng(340, 340, undefined, i * 4 + n + 1) : solidPng(600, 314, undefined, i * 4 + n + 1)])),
  ['ads/zkouska-logo.png', solidPng(256, 256, [116, 251, 113])]])

/** Zkouška nanečisto: ověří přihlášení, tvar zápisu a vypíše čísla krajů Česka (veřejný číselník Googlu). */
export async function buildTest(settings) {
  const ads = settings.ads || {}, acc = googleAcc(ads)
  const g = checkBuild(SAMPLE, { ads: { ...ads, google_ads: { ...ads.google_ads, enabled: true } }, names: [] })
  const out = { guard: g.ok ? 'v pořádku' : g.reasons }
  try {   // co je teď ve Velínu — jen počty podle stavu (názvy a částky do protokolu nepatří)
    const n = {}
    for (const r of must(await sb.from('mkt_ad_builds').select('platform, status, spec').neq('status', 'rejected').limit(200), 'návrhy kampaní')) {
      const foto = r.platform === 'meta_ads' ? '' : (r.spec?.groups || []).some((x) => x?.images?.length) ? ', fotky u sestav' : r.spec?.images?.length ? ', fotky u kampaně' : ', bez fotek'
      const k = `${r.platform} ${r.status}${foto}`; n[k] = (n[k] || 0) + 1
    }
    out.builds = Object.entries(n).map(([k, v]) => `${k}: ${v}`).sort().join(' | ') || 'žádné'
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
    try { const cov = await google.imageCover(acc, 1); out.image_check = `dotaz na obrázky kampaně a sestav prošel (bez obrázku ${cov.missing} z ${cov.groups} sestav)` } catch (e) { out.image_check = String(e.message || e).replace(/\d{5,}/g, '…').slice(0, 300) }
    try {   // vlastní značka v celém účtu (i Performance Max) — jen počty a zkouška zápisu chybějících slov
      const b = await ensureBrandExcluded(acc, true)
      out.brand = `seznam ${b.created ? 'zatím není' : 'existuje'}, připojený k účtu: ${b.attached ? 'ano' : 'ne'}, slov ${b.had}, chybí ${b.added} — zkouška doplnění prošla`
    } catch (e) { out.brand = String(e.message || e).replace(/\d{5,}/g, '…').slice(0, 300) }
  } catch (e) { out.error = String(e.message || e).replace(/\d{5,}/g, '…').slice(0, 300) }
  console.log(`Zakládání kampaní — zkouška nanečisto: ${JSON.stringify(out)}`)
  return { result: { build_test: out.validate || out.error || out.guard } }
}
