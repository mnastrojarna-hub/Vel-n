// Zakládání kampaně Performance Max z návrhu (mkt_ad_builds.spec, type „pmax“) — čistý kód bez sítě (testovaný).
// Majitel: Googlu se nenechává nic náhodě. Kampaň dostane jen naše texty, bannery, fotky, logo a název firmy;
// přepisování textů, výběr jiné stránky webu, úpravy obrázků a obrázky z webu jsou vypnuté (AUTOMATION).
// Učí se jen ze zaplacených rezervací (vlastní cíl — build.js), vede jen na úvodní stránku, jen v Česku.
// Praha v ní smí zůstat; velké vzdálené město jen to, které návrh výslovně nechá (geo.keep — přináší-li rezervace).
// Kampaň se VŽDY zakládá pozastavená.
import { IMAGE_PATH, MEDIA_LIMIT, imageSize } from './buildMedia.js'
import { clean, len, offRange, paths, micros, keyword, unique, kw, textList, pathPart, basics, geoOf, geoOps, PRESENCE, SUFFIX, EU_POLITICAL, HOME_URL, BRAND, collector, assetBank } from './buildCommon.js'
import { PAID_ACTION_NAME, uploadActionBody } from './google.js'

export const GOAL_NAME = 'MotoGo24 – jen zaplacená rezervace'

export const PMAX_LIMIT = { groups: 10, headline: 30, long: 90, description: 90, images: 20, videos: 5, themes: 25, theme: 80, negatives: 400, bytes: 5 * 1024 * 1024 }
// Co má Google sám vyrábět: nic. (FINAL_URL_EXPANSION… = výběr jiné stránky webu, TEXT_ASSET… = přepisování textů.)
// Další dvě (hledání videí Googlem, grafické verze obrázků) Google u Performance Max také přijímá — ověřeno zkouškou nanečisto.
// Video složené z našich obrázků vypnout nejde (Google to u tohoto typu kampaně nenabízí) — zabrání mu jen vlastní video.
export const AUTOMATION = ['FINAL_URL_EXPANSION_TEXT_ASSET_AUTOMATION', 'TEXT_ASSET_AUTOMATION', 'GENERATE_IMAGE_ENHANCEMENT', 'GENERATE_IMAGE_EXTRACTION', 'GENERATE_ENHANCED_YOUTUBE_VIDEOS',
  'AUTOMATED_VIDEO_CRAWL', 'GENERATE_DESIGN_VERSIONS_FOR_IMAGES']
const HEX = /^#[0-9a-f]{6}$/i
const VIDEO = /^[A-Za-z0-9_-]{11}$/
const KINDS = [['landscape', 'MARKETING_IMAGE', 'na šířku'], ['square', 'SQUARE_MARKETING_IMAGE', 'čtverec'], ['portrait', 'PORTRAIT_MARKETING_IMAGE', 'na výšku']]

/**
 * @param {object} spec návrh (viz marketing-worker/README.md → Performance Max)
 * @param {{ads: object, names: string[]}} ctx nastavení reklamy a názvy kampaní, které v účtu už jsou
 * @returns {{ok: boolean, reasons: string[], clean: object, counts: object}}
 */
export function checkPmax(spec, ctx) {
  const reasons = [], bad = (r) => { if (reasons.length < 40) reasons.push(r) }
  const s = spec && typeof spec === 'object' ? spec : {}
  if (s.type !== 'pmax') bad('tento typ kampaně se jako Performance Max založit nedá')
  const { name, budget } = basics(s, ctx, bad)
  const geo = geoOf({ include: [2203], ...(s.geo || {}) }, bad, { keep: s.geo?.keep })
  const negatives = unique((Array.isArray(s.negatives) ? s.negatives : []).map((k) => keyword(k, 'vylučující slovo', bad, true)))
  if (negatives.length > PMAX_LIMIT.negatives) bad(`vylučujících slov je ${negatives.length}, nejvýš ${PMAX_LIMIT.negatives}`)
  const logo = clean(s.logo), business = clean(s.business_name)
  if (!IMAGE_PATH.test(logo)) bad('chybí logo (nahrává se spolu s návrhem ve Velínu)')
  if (!business || len(business) > MEDIA_LIMIT.name) bad(`chybí název firmy (nejvýš ${MEDIA_LIMIT.name} znaků)`)
  const colors = s.brand_colors && HEX.test(clean(s.brand_colors.main)) && HEX.test(clean(s.brand_colors.accent))
    ? { main: clean(s.brand_colors.main).toUpperCase(), accent: clean(s.brand_colors.accent).toUpperCase() } : null
  if (s.brand_colors && !colors) bad('barvy značky musí být dvě, zapsané jako #RRGGBB')

  const raw = Array.isArray(s.asset_groups) ? s.asset_groups : []
  if (!raw.length || raw.length > PMAX_LIMIT.groups) bad(`sad podkladů má být 1 až ${PMAX_LIMIT.groups}, je jich ${raw.length}`)
  const seen = new Set()
  const groups = raw.map((x, i) => {
    const gn = clean(x?.name) || `Sada ${i + 1}`, where = `sada „${gn}“`
    if (seen.has(gn.toLowerCase())) bad(`${where} je v návrhu dvakrát`)
    if (offRange(gn)) bad(`${where} — ${offRange(gn)}`)
    seen.add(gn.toLowerCase())
    const g = { name: gn,
      headlines: textList(x?.headlines, { max: PMAX_LIMIT.headline, name: 'nadpisy', lo: 3, hi: 15, where, bad, noBang: true }),
      long_headlines: textList(x?.long_headlines, { max: PMAX_LIMIT.long, name: 'dlouhé nadpisy', lo: 1, hi: 5, where, bad }),
      descriptions: textList(x?.descriptions, { max: PMAX_LIMIT.description, name: 'popisy', lo: 2, hi: 5, where, bad }),
      path1: pathPart(x?.path1, where, bad), path2: pathPart(x?.path2, where, bad),
      landscape: paths(x?.landscape), square: paths(x?.square), portrait: paths(x?.portrait),
      videos: paths(x?.videos), search_themes: [...new Set((Array.isArray(x?.search_themes) ? x.search_themes : []).map((t) => clean(t).toLowerCase()).filter(Boolean))] }
    if (g.descriptions.length && !g.descriptions.some((t) => len(t) <= 60)) bad(`${where}: aspoň jeden popis musí mít nejvýš 60 znaků`)
    // žádná reklama bez obrázku: Google potřebuje aspoň jeden obrázek na šířku a jeden čtverec
    if (!g.landscape.length) bad(`${where}: chybí obrázek na šířku (1,91:1) — reklama bez obrázku se nezakládá`)
    if (!g.square.length) bad(`${where}: chybí čtvercový obrázek — reklama bez obrázku se nezakládá`)
    for (const [key, , label] of KINDS) {
      if (g[key].length > PMAX_LIMIT.images) bad(`${where}: obrázků „${label}“ je ${g[key].length}, nejvýš ${PMAX_LIMIT.images}`)
      if (g[key].some((p) => !IMAGE_PATH.test(p))) bad(`${where}: některý obrázek má špatnou adresu — nahrajte návrh ve Velínu znovu`)
    }
    if (g.videos.length > PMAX_LIMIT.videos || g.videos.some((v) => !VIDEO.test(v))) bad(`${where}: videa se zadávají jako označení z YouTube (11 znaků), nejvýš ${PMAX_LIMIT.videos}`)
    if (g.search_themes.length > PMAX_LIMIT.themes) bad(`${where}: témat hledání je ${g.search_themes.length}, nejvýš ${PMAX_LIMIT.themes}`)
    for (const t of g.search_themes) {
      if (len(t) > PMAX_LIMIT.theme) bad(`${where}: téma hledání „${t}“ je příliš dlouhé`)
      if (BRAND.test(t)) bad(`${where}: téma hledání „${t}“ — na vlastní značku se necílí`)
      if (offRange(t)) bad(`${where}: téma hledání „${t}“ — ${offRange(t)}`)
      const n = negatives.find((neg) => neg.match !== 'exact' && neg.text.split(' ').every((w) => t.split(' ').includes(w)))
      if (n) bad(`${where}: téma hledání „${t}“ by zastavilo vylučující slovo „${n.text}“`)
    }
    return g
  })
  const images = pmaxPaths({ logo, asset_groups: groups }).length - 1
  const counts = { groups: groups.length, texts: groups.reduce((a, g) => a + g.headlines.length + g.long_headlines.length + g.descriptions.length, 0), images,
    videos: groups.reduce((a, g) => a + g.videos.length, 0), themes: groups.reduce((a, g) => a + g.search_themes.length, 0), negatives: negatives.length, areas: geo.include.length + geo.radius.length }
  return { ok: reasons.length === 0, reasons, counts,
    clean: { name, type: 'pmax', daily_budget_czk: budget, final_url: HOME_URL, geo, negatives, logo, business_name: business, brand_colors: colors, asset_groups: groups } }
}

/** Všechny obrázky návrhu bez opakování (logo první) — pořadí určuje dočasná čísla. */
export const pmaxPaths = (c) => [...new Set([c.logo, ...(c.asset_groups || []).flatMap((g) => [...g.landscape, ...g.square, ...g.portrait])])]

const near = (a, b, tol) => Math.abs(a - b) <= tol
const FITS = { landscape: (s) => near(s.w / s.h, 1.91, 0.03) && s.w >= 600 && s.h >= 314, square: (s) => near(s.w / s.h, 1, 0.02) && s.w >= 300, portrait: (s) => near(s.w / s.h, 0.8, 0.02) && s.w >= 480 && s.h >= 600 }
const WANT = { landscape: 'na šířku 1,91:1 (nejméně 600×314)', square: 'čtverec (nejméně 300×300)', portrait: 'na výšku 4:5 (nejméně 480×600)' }

/** Kontrola nahraných souborů proti požadavkům Googlu. @returns {string[]} důvody (prázdné = v pořádku) */
export function checkPmaxMedia(c, files) {
  const reasons = [], seen = new Set()
  for (const g of c.asset_groups) for (const [key] of KINDS) for (const p of g[key]) {
    if (seen.has(`${key}:${p}`)) continue
    seen.add(`${key}:${p}`)
    const f = files.get(p), s = f && imageSize(f)
    if (!s) reasons.push(`obrázek ${p} není nahraný nebo to není JPG ani PNG — nahrajte návrh ve Velínu znovu`)
    else if (f.length > PMAX_LIMIT.bytes) reasons.push(`obrázek ${p} je větší než 5 MB`)
    else if (!FITS[key](s)) reasons.push(`obrázek ${p} má ${s.w}×${s.h} bodů — tady má být ${WANT[key]}`)
  }
  const l = files.get(c.logo), ls = l && imageSize(l)
  if (!ls) reasons.push('logo není nahrané nebo to není JPG ani PNG — nahrajte návrh ve Velínu znovu')
  else if (!near(ls.w / ls.h, 1, 0.02) || ls.w < 128 || l.length > PMAX_LIMIT.bytes) reasons.push(`logo má ${ls.w}×${ls.h} bodů — má to být čtverec nejméně 128×128 do 5 MB`)
  return reasons.slice(0, 40)
}

/** Klíče všech podkladů návrhu (pro založení předem): logo, obrázky, název firmy, texty, videa. */
export function pmaxKeys(c) {
  const g = c.asset_groups || []
  return [...new Set([...pmaxPaths(c).map((p) => `img:${p}`), `txt:${c.business_name}`,
    ...g.flatMap((x) => [...x.headlines, ...x.long_headlines, ...x.descriptions]).map((t) => `txt:${t}`), ...g.flatMap((x) => x.videos).map((v) => `yt:${v}`)])]
}

/**
 * Návrh po kontrole → operace pro googleAds:mutate (jeden nedělitelný zápis) + popisek každé operace.
 * @param {Map<string, string>} media obsah obrázků (adresa → base64) — jen pro podklady, které v účtu ještě nejsou
 * @param {object} x ready = podklady založené předem (klíč → adresa u Googlu); action / goal = měřená akce
 *   „zaplacená rezervace“ a vlastní cíl nad ní, pokud už v účtu jsou (jinak se založí spolu s kampaní);
 *   goal: false = bez cíle; negatives: false = bez vylučujících slov; automation = co Googlu vypnout
 */
export function toPmaxOps(c, customerId, media, x = {}) {
  const base = `customers/${String(customerId).replace(/\D/g, '')}`
  const { ops, labels, add } = collector()
  const budget = `${base}/campaignBudgets/-1`, campaign = `${base}/campaigns/-2`
  let goal = x.goal || null
  if (x.goal !== false && !goal) {   // učí se jen ze zaplacených rezervací: vlastní cíl s jedinou měřenou akcí
    let action = x.action ? `${base}/conversionActions/${x.action}` : null
    if (!action) { action = `${base}/conversionActions/-900`; add('měřená akce „zaplacená rezervace“', { conversionActionOperation: { create: { resourceName: action, ...uploadActionBody(PAID_ACTION_NAME) } } }) }
    goal = `${base}/customConversionGoals/-901`
    add('cíl „jen zaplacená rezervace“', { customConversionGoalOperation: { create: { resourceName: goal, name: GOAL_NAME, conversionActions: [action], status: 'ENABLED' } } })
  }
  add('rozpočet', { campaignBudgetOperation: { create: { resourceName: budget, name: `${c.name} — rozpočet`, amountMicros: micros(c.daily_budget_czk), deliveryMethod: 'STANDARD', explicitlyShared: false } } })
  add('kampaň', { campaignOperation: { create: {
    resourceName: campaign, name: c.name, status: 'PAUSED', advertisingChannelType: 'PERFORMANCE_MAX', campaignBudget: budget,
    maximizeConversions: {}, brandGuidelinesEnabled: true, ...(c.brand_colors ? { brandGuidelines: { mainColor: c.brand_colors.main, accentColor: c.brand_colors.accent } } : {}),
    assetAutomationSettings: (x.automation || AUTOMATION).map((assetAutomationType) => ({ assetAutomationType, assetAutomationStatus: 'OPTED_OUT' })),
    geoTargetTypeSetting: PRESENCE, finalUrlSuffix: SUFFIX, containsEuPoliticalAdvertising: EU_POLITICAL,
  } } })
  if (goal) add('cíl kampaně (zaplacená rezervace)', { conversionGoalCampaignConfigOperation: { updateMask: 'goal_config_level,custom_conversion_goal',
    update: { resourceName: `${base}/conversionGoalCampaignConfigs/-2`, goalConfigLevel: 'CAMPAIGN', customConversionGoal: goal } } })
  const crit = (label, body) => add(label, { campaignCriterionOperation: { create: { campaign, ...body } } })
  geoOps(crit, c.geo)
  if (x.negatives !== false) for (const n of c.negatives) crit(`vylučující slovo „${n.text}“`, { negative: true, keyword: kw(n) })

  const all = pmaxPaths(c), asset = assetBank(base, add, media, x.ready)
  const label = (key) => (key.startsWith('img:') ? (key === `img:${c.logo}` ? 'logo' : `obrázek ${all.indexOf(key.slice(4))}`) : key.startsWith('yt:') ? `video ${key.slice(3)}` : `text „${key.slice(4)}“`)
  for (const key of pmaxKeys(c)) asset(key, label(key))   // podklady se zakládají před kampaní a sadami
  // logo a název firmy patří při zapnutých „pravidlech značky“ ke kampani, ne k sadě podkladů
  add('název firmy', { campaignAssetOperation: { create: { campaign, asset: asset(`txt:${c.business_name}`), fieldType: 'BUSINESS_NAME' } } })
  add('logo', { campaignAssetOperation: { create: { campaign, asset: asset(`img:${c.logo}`), fieldType: 'LOGO' } } })
  c.asset_groups.forEach((g, i) => {
    const group = `${base}/assetGroups/${-10 - i}`, where = `sada „${g.name}“`
    const link = (what, key, fieldType) => add(`${where}, ${what}`, { assetGroupAssetOperation: { create: { assetGroup: group, asset: asset(key), fieldType } } })
    add(where, { assetGroupOperation: { create: { resourceName: group, campaign, name: g.name, finalUrls: [c.final_url], status: 'ENABLED', ...(g.path1 ? { path1: g.path1 } : {}), ...(g.path1 && g.path2 ? { path2: g.path2 } : {}) } } })
    for (const t of g.headlines) link(`nadpis „${t}“`, `txt:${t}`, 'HEADLINE')
    for (const t of g.long_headlines) link(`dlouhý nadpis „${t}“`, `txt:${t}`, 'LONG_HEADLINE')
    for (const t of g.descriptions) link(`popis „${t}“`, `txt:${t}`, 'DESCRIPTION')
    for (const [key, type, kind] of KINDS) for (const p of g[key]) link(`obrázek ${all.indexOf(p)} (${kind})`, `img:${p}`, type)
    for (const v of g.videos) link(`video ${v}`, `yt:${v}`, 'YOUTUBE_VIDEO')
    for (const t of g.search_themes) add(`${where}, téma hledání „${t}“`, { assetGroupSignalOperation: { create: { assetGroup: group, searchTheme: { text: t } } } })
  })
  return { ops, labels }
}
