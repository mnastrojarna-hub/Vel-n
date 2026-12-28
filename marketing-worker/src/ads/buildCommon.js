// Společné části zakládání kampaní Google Ads (vyhledávání, Performance Max, bannery) — čistý kód bez sítě.
// Trvalá pravidla majitele, která platí pro každý typ: cíl jen úvodní stránka, jen Česko, žádné dětské
// motorky ani skútry, vzdálená velká města a sousední země vždy vyloučené, lidé, kteří v oblasti opravdu jsou.
import { FAR_CITY_IDS } from './farCities.js'

export const HOME = /^https:\/\/(www\.)?motogo24\.cz\/?$/i
export const HOME_URL = 'https://www.motogo24.cz/'
export const BRAND = /moto\s*\.?\s*go/i
const KIDS = /d[ěe]tsk|pitbike|pw\s?50/i
const SCOOTER = /sk[úu]t[rř]|scooter/i   // doplňkový sortiment se neinzeruje (majitel 2026-12-27)
export const offRange = (t) => (KIDS.test(t) ? 'dětské motorky do reklam nepatří' : SCOOTER.test(t) ? 'skútry do reklam nepatří' : '')
export const BAD_CHARS = /[,!@%^*()={};~`<>?\\|]/
export const MATCH = ['exact', 'phrase', 'broad']
export const LANG_CS = 'languageConstants/1021'
export const ABROAD = [2040, 2703, 2276, 2616]   // Rakousko, Slovensko, Německo, Polsko — vždy vyloučeno
export const SUFFIX = 'utm_source=google&utm_medium=cpc&utm_campaign={campaignid}'
export const EU_POLITICAL = 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING'

export const clean = (s) => String(s ?? '').trim().replace(/\s+/g, ' ')
export const len = (s) => [...s].length
export const words = (s) => clean(s).toLowerCase().split(' ').filter(Boolean)
export const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN)
export const ids = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => Math.trunc(num(x))).filter((x) => x >= 1000 && x <= 99999999))]
export const paths = (v) => [...new Set((Array.isArray(v) ? v : []).map(clean).filter(Boolean))]
export const micros = (czk) => String(Math.round(Number(czk) * 100) * 10000)

/** Klíčové slovo (i vylučující): úklid a pravidla — vlastní značka, dětské motorky a skútry se necílí. */
export function keyword(raw, where, bad, negative = false) {
  const text = clean(raw?.text ?? raw).toLowerCase()
  const match = MATCH.includes(raw?.match) ? raw.match : 'phrase'
  if (!text) { bad(`${where}: prázdné slovo`); return null }
  if (len(text) > 80 || words(text).length > 10) bad(`${where} „${text}“: příliš dlouhé`)
  if (BAD_CHARS.test(text)) bad(`${where} „${text}“: nepovolený znak`)
  if (!negative && BRAND.test(text)) bad(`${where} „${text}“: na vlastní značku se necílí`)
  if (!negative && offRange(text)) bad(`${where} „${text}“: ${offRange(text)}`)
  return { text, match }
}
export const unique = (list) => [...new Map(list.filter(Boolean).map((k) => [`${k.match}:${k.text}`, k])).values()]
export const kw = (k) => ({ text: k.text, matchType: k.match.toUpperCase() })

/** Seznam textů reklamy: počet, délka, žádné dětské motorky ani skútry. */
export function textList(list, { max, name, lo, hi, where, bad, noBang = false }) {
  const out = [...new Set((Array.isArray(list) ? list : []).map(clean).filter(Boolean))]
  if (out.length < lo || out.length > hi) bad(`${where}: ${name} — má jich být ${lo} až ${hi}, je jich ${out.length}`)
  for (const t of out) {
    if (len(t) > max) bad(`${where}: „${t}“ má ${len(t)} znaků, nejvýš ${max}`)
    if (offRange(t)) bad(`${where}: „${t}“ — ${offRange(t)}`)
    if (noBang && t.includes('!')) bad(`${where}: nadpis „${t}“ nesmí obsahovat vykřičník`)
  }
  return out
}
export const pathPart = (p, where, bad, max = 15) => {
  const v = clean(p)
  if (v && (len(v) > max || /\s/.test(v))) bad(`${where}: část adresy „${v}“ je dlouhá nebo má mezeru`)
  if (offRange(v)) bad(`${where}: část adresy „${v}“ — ${offRange(v)}`)
  return v
}

/** Název, rozpočet a cíl kampaně — stejná pravidla pro každý typ. */
export function basics(s, ctx, bad) {
  const ads = ctx.ads || {}
  if (ads.google_ads?.enabled !== true) bad('platforma Google Ads není zapnutá')
  const name = clean(s.name)
  if (len(name) < 3 || len(name) > 120) bad('název kampaně musí mít 3 až 120 znaků')
  else if ((ctx.names || []).some((n) => clean(n).toLowerCase() === name.toLowerCase())) bad(`kampaň „${name}“ už v účtu je`)
  if (offRange(name)) bad(`název kampaně — ${offRange(name)}`)
  const budget = Math.round(num(s.daily_budget_czk)), dailyCap = num(ads.daily_cap_czk)
  if (!(budget >= 10 && budget <= 20000)) bad('denní rozpočet musí být 10 až 20 000 Kč')
  else if (dailyCap > 0 && budget > dailyCap) bad(`denní rozpočet ${budget} Kč je nad denním stropem ${Math.round(dailyCap)} Kč`)
  if (!HOME.test(clean(s.final_url))) bad('reklamy smí vést jen na úvodní stránku motogo24.cz')
  return { name, budget }
}

/**
 * Oblast: jen Česko; sousední země a velká vzdálená města jsou vyloučené vždy.
 * @param {number[]} keep vzdálená města, která smí zůstat (jen Performance Max — to, které tam přináší zaplacené rezervace)
 */
export function geoOf(g0, bad, { keep = [], needArea = true } = {}) {
  const g = g0 || {}
  const include = ids(g.include), stay = ids(keep).filter((x) => FAR_CITY_IDS.includes(x))
  const exclude = [...new Set([...ids(g.exclude), ...ABROAD, ...FAR_CITY_IDS.filter((x) => !stay.includes(x))])].filter((x) => !include.includes(x))
  const radius = (Array.isArray(g.radius) ? g.radius : []).map((r) => ({ lat: num(r?.lat), lng: num(r?.lng), km: Math.round(num(r?.km)) }))
  if (needArea && !include.length && !radius.length) bad('chybí oblast, kde se má kampaň ukazovat')
  if (include.some((x) => ABROAD.includes(x))) bad('kampaně pro zahraničí se nezakládají')
  for (const r of radius) {
    if (!(r.lat > 48.5 && r.lat < 51.1 && r.lng > 12 && r.lng < 18.9)) bad('střed okruhu leží mimo Česko')
    if (!(r.km >= 5 && r.km <= 200)) bad('okruh musí mít 5 až 200 km')
  }
  return { include, exclude, radius }
}

/** Jazyk a oblast kampaně jako kritéria. `crit(popisek, tělo)` přidá jedno kritérium kampaně. */
export function geoOps(crit, geo) {
  crit('jazyk', { language: { languageConstant: LANG_CS } })
  for (const id of geo.include) crit(`oblast ${id}`, { location: { geoTargetConstant: `geoTargetConstants/${id}` } })
  for (const r of geo.radius) crit(`okruh ${r.km} km`, { proximity: { geoPoint: { longitudeInMicroDegrees: Math.round(r.lng * 1e6), latitudeInMicroDegrees: Math.round(r.lat * 1e6) }, radius: r.km, radiusUnits: 'KILOMETERS' } })
  for (const id of geo.exclude) crit(`vyloučená oblast ${id}`, { negative: true, location: { geoTargetConstant: `geoTargetConstants/${id}` } })
}
export const PRESENCE = { positiveGeoTargetType: 'PRESENCE', negativeGeoTargetType: 'PRESENCE' }

/** Sběrač operací: `add(popisek, operace)`; popisky slouží pro srozumitelnou chybu Googlu. */
export function collector() {
  const ops = [], labels = []
  return { ops, labels, add: (label, op) => { labels.push(label); ops.push(op) } }
}

/** Tělo podkladu podle klíče: `img:<adresa obrázku>`, `txt:<text>`, `yt:<označení videa na YouTube>`. */
export function assetBody(key, media) {
  const kind = key.slice(0, key.indexOf(':')), v = key.slice(key.indexOf(':') + 1)
  if (kind === 'txt') return { textAsset: { text: v } }
  if (kind === 'yt') return { name: `MotoGo24 video ${v}`, youtubeVideoAsset: { youtubeVideoId: v } }
  const data = media?.get(v)
  if (!data) throw new Error(`chybí obsah obrázku ${v} — reklama bez obrázku se nezakládá`)
  return { name: `MotoGo24 ${v.split('/').pop()}`, imageAsset: { data } }
}
/**
 * Podklady reklamy. Co už v účtu je (`ready`: klíč → adresa u Googlu), se použije; ostatní se založí
 * v témže zápisu pod dočasným číslem. Vrací funkci (klíč, popisek) → adresa podkladu.
 */
export function assetBank(base, add, media, ready) {
  const made = new Map()
  return (key, label) => {
    if (ready?.has(key)) return ready.get(key)
    if (!made.has(key)) {
      made.set(key, `${base}/assets/${-200 - made.size}`)
      add(label || 'podklad', { assetOperation: { create: { resourceName: made.get(key), ...assetBody(key, media) } } })
    }
    return made.get(key)
  }
}
