// Zakládání kampaní na Facebooku a Instagramu z návrhu (mkt_ad_builds.spec, platform „meta_ads“) — čistý
// kód bez sítě (testovaný). checkMetaBuild = pojistky a úklid návrhu; campaignParams / adsetParams /
// creativeParams = pole pro Marketing API. Kampaň se VŽDY zakládá pozastavená (sestavy a reklamy uvnitř
// jsou připravené, takže je Facebook schválí předem); spuštění je samostatný krok majitele přes stropy útraty.
// Trvalá pravidla majitele hlídaná kódem: reklamy vedou jen na úvodní stránku, jen Česko (sousední země
// vyloučené), žádné dětské motorky v textech. Jeden okruh na sestavu (víc okruhů v jedné Facebook odmítá).

const HOME = /^https:\/\/(www\.)?motogo24\.cz\/?$/i
const KIDS = /d[ěe]tsk|pitbike|pw\s?50/i
const SCOOTER = /sk[úu]t[rř]|scooter/i   // doplňkový sortiment se neinzeruje (majitel 2026-12-27)
const IMAGE = /^ads\/[a-z0-9][a-z0-9._-]{1,90}\.(jpg|jpeg|png)$/
const ID = /^\d{5,30}$/
export const ABROAD = ['AT', 'SK', 'DE', 'PL']   // vždy vyloučeno
/** Označení odkazu: číslo kampaně (páruje útratu s rezervacemi) a název reklamy (který banner rezervaci přivedl). */
export const URL_TAGS = 'utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.name}}'
const CTA = ['BOOK_TRAVEL', 'BOOK_NOW']   // tlačítko „Rezervovat“ — jiné reklama mít nesmí (majitel 2026-12-28); BOOK_TRAVEL účet používal loni
const GOALS = {
  purchase: { objective: 'OUTCOME_SALES', optimization_goal: 'OFFSITE_CONVERSIONS', pixel: true },
  link_clicks: { objective: 'OUTCOME_TRAFFIC', optimization_goal: 'LINK_CLICKS', pixel: false },
}
/** Kde se reklama ukazuje: hlavní výpis, příběhy a krátká videa. Obrázek na výšku 4:5 / přes celou obrazovku 9:16. */
const FEED = { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed'], instagram_positions: ['stream'] }
const STORY = { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['story', 'facebook_reels'], instagram_positions: ['story', 'reels'] }
const LIMIT = { adsets: 6, ads: 10, name: 120, text: 600, headline: 60, description: 60, audiences: 20 }

const clean = (s) => String(s ?? '').trim().replace(/[ \t]+/g, ' ')
const len = (s) => [...s].length
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN)
const ids = (list, bad, what) => [...new Set((Array.isArray(list) ? list : []).map((x) => clean(x)).filter((x) => { if (!ID.test(x)) { bad(`${what}: „${x}“ není číslo okruhu lidí`); return false } return true }))]

/**
 * @param {object} spec návrh kampaně (viz marketing-worker/README.md → Kampaně na Facebooku)
 * @param {{ads: object, names: string[]}} ctx nastavení reklamy a názvy kampaní, které v účtu už jsou
 * @returns {{ok: boolean, reasons: string[], clean: object, counts: object}}
 */
export function checkMetaBuild(spec, ctx) {
  const reasons = [], bad = (r) => { if (reasons.length < 40) reasons.push(r) }
  const ads = ctx.ads || {}, s = spec && typeof spec === 'object' ? spec : {}
  if (ads.meta_ads?.enabled !== true) bad('Facebook a Instagram nejsou ve správci kampaní zapnuté')
  const name = clean(s.name)
  if (len(name) < 3 || len(name) > LIMIT.name) bad('název kampaně musí mít 3 až 120 znaků')
  else if ((ctx.names || []).some((n) => clean(n).toLowerCase() === name.toLowerCase())) bad(`kampaň „${name}“ už v účtu je`)
  const budget = Math.round(num(s.daily_budget_czk)), dailyCap = num(ads.daily_cap_czk)
  if (!(budget >= 50 && budget <= 20000)) bad('denní rozpočet musí být 50 až 20 000 Kč')
  else if (dailyCap > 0 && budget > dailyCap) bad(`denní rozpočet ${budget} Kč je nad denním stropem ${Math.round(dailyCap)} Kč`)
  const goal = GOALS[s.goal || 'purchase'] ? (s.goal || 'purchase') : null
  if (!goal) bad('cíl kampaně musí být „purchase“ (zaplacená rezervace) nebo „link_clicks“ (prokliky)')
  if (!HOME.test(clean(s.final_url))) bad('reklamy smí vést jen na úvodní stránku motogo24.cz')
  const account = clean(s.account)
  if (account && !/^act_\d{3,30}$/.test(account)) bad('reklamní účet má být ve tvaru act_ a číslo')

  const rawSets = Array.isArray(s.adsets) ? s.adsets : []
  if (!rawSets.length || rawSets.length > LIMIT.adsets) bad(`sestav má být 1 až ${LIMIT.adsets}, je jich ${rawSets.length}`)
  const seenSets = new Set()
  const adsets = rawSets.map((x, i) => {
    const n = clean(x?.name) || `Sestava ${i + 1}`, where = `sestava „${n}“`
    if (len(n) > LIMIT.name) bad(`${where}: název je delší než 120 znaků`)
    if (seenSets.has(n.toLowerCase())) bad(`${where}: název se opakuje`)
    seenSets.add(n.toLowerCase())
    const g = { lat: num(x?.geo?.lat), lng: num(x?.geo?.lng), km: Math.round(num(x?.geo?.km)) }
    if (!(g.lat > 48.5 && g.lat < 51.1 && g.lng > 12 && g.lng < 18.9)) bad(`${where}: střed okruhu leží mimo Česko`)
    if (!(g.km >= 1 && g.km <= 80)) bad(`${where}: okruh musí mít 1 až 80 km`)
    const age = [Math.round(num(x?.age?.[0] ?? 18)), Math.round(num(x?.age?.[1] ?? 65))]
    if (!(age[0] >= 18 && age[1] <= 65 && age[0] <= age[1])) bad(`${where}: věk musí být v rozmezí 18 až 65`)
    const gender = ['men', 'women', 'all'].includes(x?.gender) ? x.gender : 'all'
    return { name: n, geo: g, age, gender, include: ids(x?.audiences?.include, bad, where), exclude: ids(x?.audiences?.exclude, bad, where) }
  })
  for (const a of adsets) if (a.include.length > LIMIT.audiences || a.exclude.length > LIMIT.audiences) bad(`sestava „${a.name}“: okruhů lidí je nejvýš ${LIMIT.audiences}`)

  const rawAds = Array.isArray(s.ads) ? s.ads : []
  if (!rawAds.length || rawAds.length > LIMIT.ads) bad(`reklam má být 1 až ${LIMIT.ads}, je jich ${rawAds.length}`)
  const seenAds = new Set()
  const list = rawAds.map((x, i) => {
    const n = clean(x?.name) || `reklama-${i + 1}`, where = `reklama „${n}“`
    if (!/^[a-z0-9][a-z0-9-]{2,60}$/.test(n)) bad(`${where}: název smí mít jen malá písmena bez háčků, číslice a pomlčky (3 až 61 znaků) — podle něj se měří, který banner přivedl rezervaci`)
    if (seenAds.has(n)) bad(`${where}: název se opakuje`)
    seenAds.add(n)
    const text = String(x?.text ?? '').trim(), headline = clean(x?.headline), description = clean(x?.description)
    if (!text || len(text) > LIMIT.text) bad(`${where}: text má mít 1 až ${LIMIT.text} znaků`)
    if (!headline || len(headline) > LIMIT.headline) bad(`${where}: nadpis má mít 1 až ${LIMIT.headline} znaků`)
    if (len(description) > LIMIT.description) bad(`${where}: popisek má nejvýš ${LIMIT.description} znaků`)
    for (const t of [text, headline, description]) { if (KIDS.test(t)) bad(`${where}: dětské motorky do reklam nepatří`); if (SCOOTER.test(t)) bad(`${where}: skútry do reklam nepatří`) }
    const feed = clean(x?.image_feed), story = clean(x?.image_story)
    if (!IMAGE.test(feed)) bad(`${where}: chybí obrázek do výpisu (nahrává se spolu s návrhem ve Velínu)`)
    if (story && !IMAGE.test(story)) bad(`${where}: obrázek pro příběhy má špatnou adresu`)
    const cta = clean(x?.cta) || 'BOOK_TRAVEL'
    if (!CTA.includes(cta)) bad(`${where}: reklama musí mít tlačítko „Rezervovat“ (BOOK_TRAVEL), ne „${cta}“`)
    return { name: n, text, headline, description, image_feed: feed, image_story: story || null, cta }
  })

  const out = { name, account: account || null, daily_budget_czk: budget, goal: goal || 'purchase', final_url: 'https://www.motogo24.cz/', adsets, ads: list }
  return { ok: reasons.length === 0, reasons, clean: out, counts: { adsets: adsets.length, ads: list.length, images: new Set(list.flatMap((a) => [a.image_feed, a.image_story]).filter(Boolean)).size } }
}

/** Kampaň: vždy pozastavená, rozpočet na úrovni kampaně (Facebook ho sám dělí mezi sestavy). */
export function campaignParams(c) {
  return { name: c.name, objective: GOALS[c.goal].objective, status: 'PAUSED', special_ad_categories: [], buying_type: 'AUCTION',
    daily_budget: c.daily_budget_czk * 100, bid_strategy: 'LOWEST_COST_WITHOUT_CAP' }
}

/** Sestava: jeden okruh, jen Česko, pevně daný věk a pohlaví (bez automatického rozšiřování okruhu lidí). */
export function adsetParams(c, set, campaignId, pixelId) {
  const g = GOALS[c.goal]
  const targeting = {
    geo_locations: { custom_locations: [{ latitude: set.geo.lat, longitude: set.geo.lng, radius: set.geo.km, distance_unit: 'kilometer' }], location_types: ['home', 'recent'] },
    excluded_geo_locations: { countries: ABROAD },
    age_min: set.age[0], age_max: set.age[1], ...(set.gender === 'all' ? {} : { genders: [set.gender === 'men' ? 1 : 2] }),
    ...(set.include.length ? { custom_audiences: set.include.map((id) => ({ id })) } : {}),
    ...(set.exclude.length ? { excluded_custom_audiences: set.exclude.map((id) => ({ id })) } : {}),
    publisher_platforms: ['facebook', 'instagram'], facebook_positions: [...FEED.facebook_positions, ...STORY.facebook_positions],
    instagram_positions: [...FEED.instagram_positions, ...STORY.instagram_positions],
    targeting_automation: { advantage_audience: 0 },
  }
  return { name: set.name, campaign_id: String(campaignId), status: 'ACTIVE', optimization_goal: g.optimization_goal, billing_event: 'IMPRESSIONS',
    is_dynamic_creative: false, targeting, ...(g.pixel ? { destination_type: 'WEBSITE', promoted_object: { pixel_id: String(pixelId), custom_event_type: 'PURCHASE' } } : {}) }
}

/** Podklad reklamy. hashes = Map(adresa obrázku → označení obrázku ve Facebooku). */
export function creativeParams(c, ad, hashes, who) {
  const story = { page_id: String(who.page_id), ...(who.ig_id ? { instagram_user_id: String(who.ig_id) } : {}) }
  const feed = hashes.get(ad.image_feed), tall = ad.image_story ? hashes.get(ad.image_story) : null
  if (!tall) {   // jeden obrázek pro všechna umístění
    return { name: ad.name, url_tags: URL_TAGS, object_story_spec: { ...story, link_data: { link: c.final_url, message: ad.text, name: ad.headline,
      ...(ad.description ? { description: ad.description } : {}), image_hash: feed, call_to_action: { type: ad.cta, value: { link: c.final_url } } } } }
  }
  return { name: ad.name, url_tags: URL_TAGS, object_story_spec: story, asset_feed_spec: {
    images: [{ hash: feed, adlabels: [{ name: 'vypis' }] }, { hash: tall, adlabels: [{ name: 'pribeh' }] }],
    bodies: [{ text: ad.text }], titles: [{ text: ad.headline }], ...(ad.description ? { descriptions: [{ text: ad.description }] } : {}),
    link_urls: [{ website_url: c.final_url }], call_to_action_types: [ad.cta], ad_formats: ['SINGLE_IMAGE'], optimization_type: 'PLACEMENT',
    asset_customization_rules: [{ customization_spec: FEED, image_label: { name: 'vypis' } }, { customization_spec: STORY, image_label: { name: 'pribeh' } }] } }
}

export const adParams = (ad, adsetId, creativeId) => ({ name: ad.name, adset_id: String(adsetId), status: 'ACTIVE', creative: { creative_id: String(creativeId) } })
