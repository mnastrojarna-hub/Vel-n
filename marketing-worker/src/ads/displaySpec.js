// Zakládání bannerové kampaně (Google Ads, obsahová síť) z návrhu (mkt_ad_builds.spec, type „display“) —
// čistý kód bez sítě (testovaný). Google ukáže naše hotové bannery přesně tak, jak je nahrajeme (nic neskládá).
// Bannery se nikdy neukazují plošně: každá sestava má okruh lidí (návštěvníci webu, nebo lidé, kteří hledají
// půjčení motorky) a rozšiřování okruhu Googlem je vypnuté. Mobilní aplikace jsou vyloučené (kliky omylem).
// Jen úvodní stránka, jen Česko, žádné dětské motorky ani skútry. Kampaň se VŽDY zakládá pozastavená.
import { IMAGE_PATH, imageSize } from './buildMedia.js'
import { clean, len, num, offRange, micros, basics, geoOf, geoOps, PRESENCE, SUFFIX, EU_POLITICAL, HOME_URL, BRAND, BAD_CHARS, collector, assetBank } from './buildCommon.js'

export const DISPLAY_LIMIT = { groups: 5, banners: 100, images: 120, terms: 50, bytes: 150 * 1024 }
// rozměry, které Google u nahraného banneru bere
export const BANNER_SIZES = ['200x200', '240x400', '250x250', '250x360', '300x250', '336x280', '580x400', '120x600', '160x600', '300x600', '300x1050',
  '468x60', '728x90', '930x180', '970x90', '970x250', '980x120', '300x50', '320x50', '320x100']
const SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/
const ALL_APPS = 'mobileAppCategoryConstants/69500'   // všechny mobilní aplikace
const SHOWN_URL = 'www.motogo24.cz'   // adresa, kterou Google u nahraného banneru vyžaduje (ověřeno zkouškou nanečisto)

/**
 * @param {object} spec návrh (viz marketing-worker/README.md → Bannery)
 * @param {{ads: object, names: string[]}} ctx nastavení reklamy a názvy kampaní, které v účtu už jsou
 * @returns {{ok: boolean, reasons: string[], clean: object, counts: object}}
 */
export function checkDisplay(spec, ctx) {
  const reasons = [], bad = (r) => { if (reasons.length < 40) reasons.push(r) }
  const s = spec && typeof spec === 'object' ? spec : {}
  if (s.type !== 'display') bad('tento typ kampaně se jako bannerová založit nedá')
  const { name, budget } = basics(s, ctx, bad)
  const cap = Math.round(num(s.cpc_cap_czk) * 100) / 100
  if (!(cap >= 1 && cap <= 50)) bad('strop ceny za klik musí být 1 až 50 Kč')
  const freq = s.frequency_per_day == null ? 5 : Math.round(num(s.frequency_per_day))
  if (!(freq >= 1 && freq <= 20)) bad('jednomu člověku se banner smí ukázat 1× až 20× denně')
  const geo = geoOf({ include: [2203], ...(s.geo || {}) }, bad)

  const raw = Array.isArray(s.groups) ? s.groups : []
  if (!raw.length || raw.length > DISPLAY_LIMIT.groups) bad(`sestav má být 1 až ${DISPLAY_LIMIT.groups}, je jich ${raw.length}`)
  const seen = new Set()
  const groups = raw.map((x, i) => {
    const gn = clean(x?.name) || `Sestava ${i + 1}`, where = `sestava „${gn}“`
    if (seen.has(gn.toLowerCase())) bad(`${where} je v návrhu dvakrát`)
    if (offRange(gn)) bad(`${where} — ${offRange(gn)}`)
    seen.add(gn.toLowerCase())
    const terms = [...new Set((Array.isArray(x?.audience?.search_terms) ? x.audience.search_terms : []).map((t) => clean(t).toLowerCase()).filter(Boolean))]
    const visitors = x?.audience?.visitors === true
    for (const t of terms) {
      if (len(t) > 80 || BAD_CHARS.test(t)) bad(`${where}: hledání „${t}“ je dlouhé nebo má nepovolený znak`)
      if (BRAND.test(t)) bad(`${where}: hledání „${t}“ — na vlastní značku se necílí`)
      if (offRange(t)) bad(`${where}: hledání „${t}“ — ${offRange(t)}`)
    }
    if (terms.length > DISPLAY_LIMIT.terms) bad(`${where}: hledání je ${terms.length}, nejvýš ${DISPLAY_LIMIT.terms}`)
    if (!visitors && terms.length < 3) bad(`${where}: chybí okruh lidí — bannery se plošně neukazují (návštěvníci webu, nebo aspoň 3 hledání)`)
    const names = new Set()
    const banners = (Array.isArray(x?.banners) ? x.banners : []).map((b) => {
      const bn = clean(b?.name).toLowerCase(), image = clean(b?.image)
      if (!SLUG.test(bn)) bad(`${where}: název banneru „${bn || '?'}“ smí mít jen malá písmena, číslice a pomlčky`)
      else if (names.has(bn)) bad(`${where}: banner „${bn}“ je tu dvakrát`)
      if (offRange(bn)) bad(`${where}: banner „${bn}“ — ${offRange(bn)}`)
      if (!IMAGE_PATH.test(image)) bad(`${where}: banner „${bn}“ nemá obrázek — nahrajte návrh ve Velínu znovu`)
      names.add(bn)
      return { name: bn, image }
    })
    if (!banners.length || banners.length > DISPLAY_LIMIT.banners) bad(`${where}: bannerů má být 1 až ${DISPLAY_LIMIT.banners}, je jich ${banners.length}`)
    return { name: gn, audience: { search_terms: terms, visitors }, banners }
  })
  const images = displayPaths({ groups }).length
  if (images > DISPLAY_LIMIT.images) bad(`různých bannerů je ${images}, nejvýš ${DISPLAY_LIMIT.images} v jedné kampani`)
  const counts = { groups: groups.length, banners: groups.reduce((a, g) => a + g.banners.length, 0), images, areas: geo.include.length + geo.radius.length }
  return { ok: reasons.length === 0, reasons, counts,
    clean: { name, type: 'display', daily_budget_czk: budget, cpc_cap_czk: cap, frequency_per_day: freq, final_url: HOME_URL, geo, groups } }
}

/** Všechny obrázky návrhu bez opakování — pořadí určuje dočasná čísla. */
export const displayPaths = (c) => [...new Set((c.groups || []).flatMap((g) => g.banners.map((b) => b.image)))]

/** Kontrola nahraných bannerů proti požadavkům Googlu. @returns {string[]} důvody (prázdné = v pořádku) */
export function checkDisplayMedia(c, files) {
  const reasons = []
  for (const p of displayPaths(c)) {
    const f = files.get(p), s = f && imageSize(f)
    if (!s) { reasons.push(`banner ${p} není nahraný nebo to není JPG ani PNG — nahrajte návrh ve Velínu znovu`); continue }
    if (!BANNER_SIZES.includes(`${s.w}x${s.h}`)) reasons.push(`banner ${p} má ${s.w}×${s.h} bodů — takový rozměr Google u nahraného banneru nebere`)
    if (f.length > DISPLAY_LIMIT.bytes) reasons.push(`banner ${p} má ${Math.round(f.length / 1024)} kB — Google bere nejvýš 150 kB`)
  }
  return reasons.slice(0, 40)
}

/** Klíče všech podkladů návrhu (pro založení předem). */
export const displayKeys = (c) => displayPaths(c).map((p) => `img:${p}`)

/**
 * Návrh po kontrole → operace pro googleAds:mutate (jeden nedělitelný zápis) + popisek každé operace.
 * @param {Map<string, string>} media obsah bannerů (adresa → base64) — jen pro ty, které v účtu ještě nejsou
 * @param {object} x ready = bannery založené předem (klíč → adresa u Googlu); audiences = sestava → okruhy lidí
 *   jako kritéria (zjišťuje googleExtras.js v účtu); open = jen zkouška nanečisto bez okruhu lidí
 */
export function toDisplayOps(c, customerId, media, x = {}) {
  const base = `customers/${String(customerId).replace(/\D/g, '')}`
  const { ops, labels, add } = collector()
  const budget = `${base}/campaignBudgets/-1`, campaign = `${base}/campaigns/-2`
  add('rozpočet', { campaignBudgetOperation: { create: { resourceName: budget, name: `${c.name} — rozpočet`, amountMicros: micros(c.daily_budget_czk), deliveryMethod: 'STANDARD', explicitlyShared: false } } })
  add('kampaň', { campaignOperation: { create: {
    resourceName: campaign, name: c.name, status: 'PAUSED', advertisingChannelType: 'DISPLAY', campaignBudget: budget, manualCpc: {},
    networkSettings: { targetGoogleSearch: false, targetSearchNetwork: false, targetContentNetwork: true, targetPartnerSearchNetwork: false },
    frequencyCaps: [{ key: { level: 'CAMPAIGN', eventType: 'IMPRESSION', timeUnit: 'DAY', timeLength: 1 }, cap: c.frequency_per_day }],
    geoTargetTypeSetting: PRESENCE, finalUrlSuffix: SUFFIX, containsEuPoliticalAdvertising: EU_POLITICAL,
  } } })
  const crit = (label, body) => add(label, { campaignCriterionOperation: { create: { campaign, ...body } } })
  geoOps(crit, c.geo)
  crit('vyloučení mobilních aplikací', { negative: true, mobileAppCategory: { mobileAppCategoryConstant: ALL_APPS } })
  const all = displayPaths(c), asset = assetBank(base, add, media, x.ready)
  all.forEach((p, i) => asset(`img:${p}`, `banner ${i + 1}`))
  c.groups.forEach((g, i) => {
    const adGroup = `${base}/adGroups/${-10 - i}`, where = `sestava „${g.name}“`, who = x.audiences?.get(g.name) || []
    if (!who.length && !x.open) throw new Error(`${where} nemá okruh lidí — bannery se plošně neukazují`)
    add(where, { adGroupOperation: { create: { resourceName: adGroup, name: g.name, campaign, status: 'ENABLED', type: 'DISPLAY_STANDARD', cpcBidMicros: micros(c.cpc_cap_czk),
      optimizedTargetingEnabled: false, targetingSetting: { targetRestrictions: [{ targetingDimension: 'AUDIENCE', bidOnly: false }] } } } })
    who.forEach((body, j) => add(`${where}, okruh lidí ${j + 1}`, { adGroupCriterionOperation: { create: { adGroup, status: 'ENABLED', ...body } } }))
    for (const b of g.banners) add(`${where}, banner „${b.name}“`, { adGroupAdOperation: { create: { adGroup, status: 'ENABLED', ad: {
      name: b.name, finalUrls: [c.final_url], finalUrlSuffix: `${SUFFIX}&utm_content=${b.name}`, displayUrl: SHOWN_URL, imageAd: { imageAsset: { asset: asset(`img:${b.image}`) } } } } } })
  })
  return { ops, labels }
}
