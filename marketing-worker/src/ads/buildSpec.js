// Zakládání kampaní Google Ads z návrhu (mkt_ad_builds.spec) — čistý kód bez sítě (testovaný).
// checkBuild = pojistky a úklid návrhu, toOperations = převod na JEDEN nedělitelný zápis (vše, nebo nic).
// Kampaň se VŽDY zakládá pozastavená; zapnutí je samostatný krok majitele, který hlídají stropy útraty.
// Trvalá pravidla majitele hlídaná kódem: cíl reklamy jen úvodní stránka, žádné zahraničí, žádná vlastní
// značka, dětské motorky ani skútry ve slovech a textech, jen lidé, kteří v oblasti opravdu jsou, a žádná
// reklama bez obrázku (obrázky motorek, logo a název firmy — buildMedia.js).
import { FAR_CITY_IDS } from './farCities.js'
import { IMAGE_PATH, MEDIA_LIMIT, mediaOps, groupMediaOps } from './buildMedia.js'

const HOME = /^https:\/\/(www\.)?motogo24\.cz\/?$/i
const BRAND = /moto\s*\.?\s*go/i
const KIDS = /d[ěe]tsk|pitbike|pw\s?50/i
const SCOOTER = /sk[úu]t[rř]|scooter/i   // doplňkový sortiment se neinzeruje (majitel 2026-12-27)
const offRange = (t) => (KIDS.test(t) ? 'dětské motorky do reklam nepatří' : SCOOTER.test(t) ? 'skútry do reklam nepatří' : '')
const BAD_CHARS = /[,!@%^*()={};~`<>?\\|]/
const MATCH = ['exact', 'phrase', 'broad']
const LANG_CS = 'languageConstants/1021'
export const ABROAD = [2040, 2703, 2276, 2616]   // Rakousko, Slovensko, Německo, Polsko — vždy vyloučeno
export const SUFFIX = 'utm_source=google&utm_medium=cpc&utm_campaign={campaignid}'
const LIMIT = { groups: 20, keywords: 600, negatives: 400, callouts: 10, headline: 30, description: 90, path: 15, callout: 25 }

const clean = (s) => String(s ?? '').trim().replace(/\s+/g, ' ')
const len = (s) => [...s].length
const words = (s) => clean(s).toLowerCase().split(' ').filter(Boolean)
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN)
const ids = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => Math.trunc(num(x))).filter((x) => x >= 1000 && x <= 99999999))]

/** Zastaví vylučující slovo hledání, na které míří klíčové slovo? (frázová = slova po sobě, volná = všechna slova) */
export function negativeBlocks(neg, kw) {
  const n = words(neg.text), k = words(kw.text)
  if (!n.length) return false
  if (neg.match === 'exact') return n.join(' ') === k.join(' ')
  if (neg.match === 'broad') return n.every((w) => k.includes(w))
  return k.some((_, i) => n.every((w, j) => k[i + j] === w))
}

function keyword(raw, where, bad, negative = false) {
  const text = clean(raw?.text ?? raw).toLowerCase()
  const match = MATCH.includes(raw?.match) ? raw.match : 'phrase'
  if (!text) { bad(`${where}: prázdné slovo`); return null }
  if (len(text) > 80 || words(text).length > 10) bad(`${where} „${text}“: příliš dlouhé`)
  if (BAD_CHARS.test(text)) bad(`${where} „${text}“: nepovolený znak`)
  if (!negative && BRAND.test(text)) bad(`${where} „${text}“: na vlastní značku se necílí`)
  if (!negative && offRange(text)) bad(`${where} „${text}“: ${offRange(text)}`)
  return { text, match }
}
const unique = (list) => [...new Map(list.filter(Boolean).map((k) => [`${k.match}:${k.text}`, k])).values()]

function adTexts(a, where, bad) {
  const texts = (list, max, name, lo, hi) => {
    const out = [...new Set((Array.isArray(list) ? list : []).map(clean).filter(Boolean))]
    if (out.length < lo || out.length > hi) bad(`${where}: ${name} — má jich být ${lo} až ${hi}, je jich ${out.length}`)
    for (const t of out) {
      if (len(t) > max) bad(`${where}: „${t}“ má ${len(t)} znaků, nejvýš ${max}`)
      if (offRange(t)) bad(`${where}: „${t}“ — ${offRange(t)}`)
    }
    return out
  }
  const headlines = texts(a?.headlines, LIMIT.headline, 'nadpisy', 3, 15)
  for (const h of headlines) if (h.includes('!')) bad(`${where}: nadpis „${h}“ nesmí obsahovat vykřičník`)
  const path = (p) => { const v = clean(p); if (v && (len(v) > LIMIT.path || /\s/.test(v))) bad(`${where}: část adresy „${v}“ je dlouhá nebo má mezeru`); if (offRange(v)) bad(`${where}: část adresy „${v}“ — ${offRange(v)}`); return v }
  return { headlines, descriptions: texts(a?.descriptions, LIMIT.description, 'popisky', 2, 4), path1: path(a?.path1), path2: path(a?.path2) }
}

/**
 * @param {object} spec návrh kampaně (viz marketing-worker/README.md → Zakládání kampaní)
 * @param {{ads: object, names: string[]}} ctx nastavení reklamy a názvy kampaní, které v účtu už jsou
 * @returns {{ok: boolean, reasons: string[], clean: object, counts: object}}
 */
export function checkBuild(spec, ctx) {
  const reasons = [], bad = (r) => { if (reasons.length < 40) reasons.push(r) }
  const ads = ctx.ads || {}, s = spec && typeof spec === 'object' ? spec : {}
  if (ads.google_ads?.enabled !== true) bad('platforma Google Ads není zapnutá')
  if (s.type !== 'search') bad('tento typ kampaně zatím založit neumím (jen vyhledávací)')
  const name = clean(s.name)
  if (len(name) < 3 || len(name) > 120) bad('název kampaně musí mít 3 až 120 znaků')
  else if ((ctx.names || []).some((n) => clean(n).toLowerCase() === name.toLowerCase())) bad(`kampaň „${name}“ už v účtu je`)
  const budget = Math.round(num(s.daily_budget_czk)), cap = Math.round(num(s.cpc_cap_czk) * 100) / 100, dailyCap = num(ads.daily_cap_czk)
  if (!(budget >= 10 && budget <= 20000)) bad('denní rozpočet musí být 10 až 20 000 Kč')
  else if (dailyCap > 0 && budget > dailyCap) bad(`denní rozpočet ${budget} Kč je nad denním stropem ${Math.round(dailyCap)} Kč`)
  if (!(cap >= 1 && cap <= 100)) bad('strop ceny za klik musí být 1 až 100 Kč')
  if (!HOME.test(clean(s.final_url))) bad('reklamy smí vést jen na úvodní stránku motogo24.cz')

  const g = s.geo || {}
  const include = ids(g.include), exclude = [...new Set([...ids(g.exclude), ...ABROAD, ...FAR_CITY_IDS])].filter((x) => !include.includes(x))   // zahraničí a velká vzdálená města vždy
  const radius = (Array.isArray(g.radius) ? g.radius : []).map((r) => ({ lat: num(r?.lat), lng: num(r?.lng), km: Math.round(num(r?.km)) }))
  if (!include.length && !radius.length) bad('chybí oblast, kde se má kampaň ukazovat')
  if (include.some((x) => ABROAD.includes(x))) bad('kampaně pro zahraničí se nezakládají')
  for (const r of radius) {
    if (!(r.lat > 48.5 && r.lat < 51.1 && r.lng > 12 && r.lng < 18.9)) bad('střed okruhu leží mimo Česko')
    if (!(r.km >= 5 && r.km <= 200)) bad('okruh musí mít 5 až 200 km')
  }

  const negatives = unique((Array.isArray(s.negatives) ? s.negatives : []).map((k) => keyword(k, 'vylučující slovo', bad, true)))
  if (negatives.length > LIMIT.negatives) bad(`vylučujících slov je ${negatives.length}, nejvýš ${LIMIT.negatives}`)
  const callouts = [...new Set((Array.isArray(s.callouts) ? s.callouts : []).map(clean).filter(Boolean))]
  if (callouts.length > LIMIT.callouts) bad(`doplňků textu je ${callouts.length}, nejvýš ${LIMIT.callouts}`)
  for (const c of callouts) { if (len(c) > LIMIT.callout) bad(`doplněk „${c}“ má ${len(c)} znaků, nejvýš ${LIMIT.callout}`); if (offRange(c)) bad(`doplněk „${c}“ — ${offRange(c)}`) }
  // žádná reklama bez obrázku: obrázky motorek, logo a název firmy jsou povinné (soubory kontroluje buildMedia.checkMedia)
  // Obrázky jsou buď u kampaně (stejné pro všechna slova), nebo u sestav (fotka podle toho, co člověk hledá) — ne obojí.
  const paths = (v) => [...new Set((Array.isArray(v) ? v : []).map(clean).filter(Boolean))]
  const images = paths(s.images), logo = clean(s.logo), business = clean(s.business_name)
  if (!IMAGE_PATH.test(logo)) bad('chybí logo k reklamě (nahrává se spolu s návrhem ve Velínu)')
  if (!business || len(business) > MEDIA_LIMIT.name) bad(`chybí název firmy k reklamě (nejvýš ${MEDIA_LIMIT.name} znaků)`)

  const raw = Array.isArray(s.groups) ? s.groups : []
  if (!raw.length || raw.length > LIMIT.groups) bad(`sestav má být 1 až ${LIMIT.groups}, je jich ${raw.length}`)
  const seen = new Set(), conflicts = []
  const groups = raw.map((x, i) => {
    const gn = clean(x?.name) || `Sestava ${i + 1}`
    if (seen.has(gn.toLowerCase())) bad(`sestava „${gn}“ je v návrhu dvakrát`)
    if (offRange(gn)) bad(`sestava „${gn}“ — ${offRange(gn)}`)
    seen.add(gn.toLowerCase())
    const keywords = unique((Array.isArray(x?.keywords) ? x.keywords : []).map((k) => keyword(k, `sestava „${gn}“, slovo`, bad)))
    if (!keywords.length) bad(`sestava „${gn}“ nemá žádné klíčové slovo`)
    for (const k of keywords) { const n = negatives.find((neg) => negativeBlocks(neg, k)); if (n) conflicts.push(`„${k.text}“ × vylučující „${n.text}“`) }
    const list = Array.isArray(x?.ads) ? x.ads : []
    if (!list.length || list.length > 3) bad(`sestava „${gn}“ má mít 1 až 3 reklamy, má ${list.length}`)
    return { name: gn, keywords, ads: list.map((a, j) => adTexts(a, `sestava „${gn}“, reklama ${j + 1}`, bad)), images: paths(x?.images) }
  })
  const own = groups.filter((x) => x.images.length), linked = images.length + own.reduce((a, x) => a + x.images.length, 0)
  if (!linked) bad('reklama bez obrázku se nezakládá — v návrhu chybí obrázky k reklamě (nahrávají se spolu s návrhem ve Velínu)')
  else if (own.length && images.length) bad('obrázky jsou u kampaně i u sestav — Google by pak mohl ukázat fotku, která k hledání nesedí; nechte je jen u sestav')
  else if (own.length && own.length < groups.length) bad(`reklama bez obrázku se nezakládá — sestava „${groups.find((x) => !x.images.length).name}“ nemá obrázky`)
  if (linked > MEDIA_LIMIT.images) bad(`obrázků k reklamě je ${linked}, Google jich v jedné kampani bere nejvýš ${MEDIA_LIMIT.images} (počítají se i obrázky sestav)`)
  if ([...images, ...own.flatMap((x) => x.images)].some((p) => !IMAGE_PATH.test(p))) bad('některý obrázek k reklamě má špatnou adresu — nahrajte návrh ve Velínu znovu')
  if (conflicts.length) bad(`vylučující slova by zastavila vlastní klíčová slova: ${conflicts.slice(0, 5).join('; ')}`)
  const counts = { groups: groups.length, keywords: groups.reduce((a, x) => a + x.keywords.length, 0), ads: groups.reduce((a, x) => a + x.ads.length, 0),
    negatives: negatives.length, callouts: callouts.length, areas: include.length + radius.length, images: linked }
  if (counts.keywords > LIMIT.keywords) bad(`klíčových slov je ${counts.keywords}, nejvýš ${LIMIT.keywords}`)
  return { ok: reasons.length === 0, reasons, counts,
    clean: { name, type: 'search', daily_budget_czk: budget, cpc_cap_czk: cap, final_url: 'https://www.motogo24.cz/', geo: { include, exclude, radius }, negatives, callouts, groups, images, logo, business_name: business } }
}

const micros = (czk) => String(Math.round(Number(czk) * 100) * 10000)
const kw = (k) => ({ text: k.text, matchType: k.match.toUpperCase() })

/**
 * Návrh po kontrole → operace pro googleAds:mutate + popisek každé operace (pro srozumitelnou chybu).
 * @param {Map<string, string>} media obsah obrázků (adresa → base64); bez nich se kampaň nezakládá
 * @param {boolean} brand false = bez loga a názvu firmy (jen když je Google u účtu odmítne)
 */
export function toOperations(c, customerId, media, brand = true) {
  const base = `customers/${String(customerId).replace(/\D/g, '')}`
  const ops = [], labels = []
  const add = (label, op) => { labels.push(label); ops.push(op) }
  const budget = `${base}/campaignBudgets/-1`, campaign = `${base}/campaigns/-2`
  add('rozpočet', { campaignBudgetOperation: { create: { resourceName: budget, name: `${c.name} — rozpočet`, amountMicros: micros(c.daily_budget_czk), deliveryMethod: 'STANDARD', explicitlyShared: false } } })
  add('kampaň', { campaignOperation: { create: {
    resourceName: campaign, name: c.name, status: 'PAUSED', advertisingChannelType: 'SEARCH', campaignBudget: budget,
    targetSpend: { cpcBidCeilingMicros: micros(c.cpc_cap_czk) },
    networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
    geoTargetTypeSetting: { positiveGeoTargetType: 'PRESENCE', negativeGeoTargetType: 'PRESENCE' },
    finalUrlSuffix: SUFFIX, containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
  } } })
  const crit = (label, body) => add(label, { campaignCriterionOperation: { create: { campaign, ...body } } })
  crit('jazyk', { language: { languageConstant: LANG_CS } })
  for (const id of c.geo.include) crit(`oblast ${id}`, { location: { geoTargetConstant: `geoTargetConstants/${id}` } })
  for (const r of c.geo.radius) crit(`okruh ${r.km} km`, { proximity: { geoPoint: { longitudeInMicroDegrees: Math.round(r.lng * 1e6), latitudeInMicroDegrees: Math.round(r.lat * 1e6) }, radius: r.km, radiusUnits: 'KILOMETERS' } })
  for (const id of c.geo.exclude) crit(`vyloučená oblast ${id}`, { negative: true, location: { geoTargetConstant: `geoTargetConstants/${id}` } })
  for (const n of c.negatives) crit(`vylučující slovo „${n.text}“`, { negative: true, keyword: kw(n) })
  c.callouts.forEach((text, i) => {
    const asset = `${base}/assets/${-100 - i}`
    add(`doplněk „${text}“`, { assetOperation: { create: { resourceName: asset, calloutAsset: { calloutText: text } } } })
    add(`doplněk „${text}“`, { campaignAssetOperation: { create: { campaign, asset, fieldType: 'CALLOUT' } } })
  })
  for (const [label, op] of mediaOps(c, base, campaign, media, brand)) add(label, op)
  c.groups.forEach((g, i) => {
    const adGroup = `${base}/adGroups/${-10 - i}`
    add(`sestava „${g.name}“`, { adGroupOperation: { create: { resourceName: adGroup, name: g.name, campaign, status: 'ENABLED', type: 'SEARCH_STANDARD' } } })
    for (const k of g.keywords) add(`sestava „${g.name}“, slovo „${k.text}“`, { adGroupCriterionOperation: { create: { adGroup, status: 'ENABLED', keyword: kw(k) } } })
    g.ads.forEach((a, j) => add(`sestava „${g.name}“, reklama ${j + 1}`, { adGroupAdOperation: { create: { adGroup, status: 'ENABLED', ad: {
      finalUrls: [c.final_url],
      responsiveSearchAd: { headlines: a.headlines.map((text) => ({ text })), descriptions: a.descriptions.map((text) => ({ text })), ...(a.path1 ? { path1: a.path1 } : {}), ...(a.path1 && a.path2 ? { path2: a.path2 } : {}) },
    } } } }))
    for (const [label, op] of groupMediaOps(c, base, g, adGroup)) add(label, op)
  })
  return { ops, labels }
}

/** Chyby Googlu → věty „co: proč“ (číslo operace z odpovědi se převede na popisek). */
export function explainErrors(e, labels) {
  const list = Array.isArray(e?.errors) ? e.errors : []
  if (!list.length) return [String(e?.message || e).slice(0, 300)]
  return list.slice(0, 15).map((x) => {
    const at = (x.location?.fieldPathElements || []).find((f) => f.fieldName === 'mutate_operations' || f.fieldName === 'mutateOperations')
    const label = at && labels[at.index] ? labels[at.index] : 'návrh'
    return `${label}: ${String(x.message || JSON.stringify(x.errorCode || {})).slice(0, 220)}`
  })
}
