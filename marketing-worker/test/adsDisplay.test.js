import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkDisplay, checkDisplayMedia, toDisplayOps, displayKeys, BANNER_SIZES } from '../src/ads/displaySpec.js'
import { ABROAD, SUFFIX } from '../src/ads/buildSpec.js'
import { FAR_CITY_IDS } from '../src/ads/farCities.js'
import { solidPng } from '../src/ads/buildMedia.js'
import { DISPLAY_SAMPLE, displayMedia } from '../src/ads/buildTest.js'

const ADS = { google_ads: { enabled: true }, daily_cap_czk: 20000 }
const banners = () => [{ name: 'ducati-300x250', image: 'ads/ban-a.png' }, { name: 'ducati-728x90', image: 'ads/ban-b.png' }]
const group = (patch = {}) => ({ name: 'Hledají půjčení motorky', audience: { search_terms: ['Půjčovna motorek', 'pronájem motorek', 'půjčení motorky'] }, banners: banners(), ...patch })
const spec = (patch = {}) => ({ name: 'Bannery | Zkouška', type: 'display', daily_budget_czk: 658, cpc_cap_czk: 6, final_url: 'https://www.motogo24.cz/', groups: [group()], ...patch })
const FILES = () => new Map([['ads/ban-a.png', solidPng(300, 250)], ['ads/ban-b.png', solidPng(728, 90)]])
const MEDIA = () => new Map([...FILES()].map(([k, v]) => [k, v.toString('base64')]))
const check = (patch, ctx = {}) => checkDisplay(spec(patch), { ads: ADS, names: ['Stará kampaň'], ...ctx })
const stops = (patch, re) => { const g = check(patch); assert.equal(g.ok, false); assert.match(g.reasons.join(' | '), re) }
const WHO = new Map([['Hledají půjčení motorky', [{ customAudience: { customAudience: 'customers/1/customAudiences/9' } }]]])

test('bannery: návrh v pořádku — celé Česko, zahraničí a vzdálená města vyloučená, počty', () => {
  const g = check()
  assert.equal(g.ok, true, g.reasons.join('; '))
  assert.deepEqual(g.clean.geo.include, [2203])
  assert.deepEqual(g.clean.geo.exclude, [...ABROAD, ...FAR_CITY_IDS])
  assert.equal(g.clean.frequency_per_day, 5)
  assert.deepEqual(g.clean.groups[0].audience, { search_terms: ['půjčovna motorek', 'pronájem motorek', 'půjčení motorky'], visitors: false })
  assert.deepEqual(g.counts, { groups: 1, banners: 2, images: 2, areas: 1 })
})

test('bannery: pojistky', () => {
  stops({ type: 'pmax' }, /typ kampaně/)
  stops({ final_url: 'https://www.motogo24.cz/pobocky' }, /úvodní stránku/)
  stops({ cpc_cap_czk: 80 }, /strop ceny za klik/)
  stops({ frequency_per_day: 50 }, /denně/)
  stops({ geo: { include: [2276] } }, /zahraničí/)
  stops({ groups: [] }, /sestav má být/)
  stops({ groups: [group({ audience: {} })] }, /plošně neukazují/)
  stops({ groups: [group({ audience: { search_terms: ['půjčovna motorek'] } })] }, /plošně neukazují/)
  stops({ groups: [group({ audience: { search_terms: ['motogo24', 'půjčovna motorek', 'pronájem motorek'] } })] }, /vlastní značku/)
  stops({ groups: [group({ audience: { search_terms: ['půjčovna skútrů', 'půjčovna motorek', 'pronájem motorek'] } })] }, /skútry/)
  stops({ groups: [group({ banners: [] })] }, /bannerů má být/)
  stops({ groups: [group({ banners: [{ name: 'Špatný název', image: 'ads/ban-a.png' }] })] }, /malá písmena/)
  stops({ groups: [group({ banners: [{ name: 'skutr-300x250', image: 'ads/ban-a.png' }] })] }, /skútry/)
  stops({ groups: [group({ banners: [{ name: 'ducati-300x250', image: '' }] })] }, /nemá obrázek/)
  stops({ groups: [group({ banners: [...banners(), ...banners()] })] }, /dvakrát/)
  assert.equal(check({ groups: [group({ audience: { visitors: true } })] }).ok, true)   // návštěvníci webu stačí
})

test('bannery: kontrola souborů — jen rozměry, které Google bere, a nejvýš 150 kB', () => {
  const c = check().clean
  assert.deepEqual(checkDisplayMedia(c, FILES()), [])
  const f = FILES(); f.set('ads/ban-a.png', solidPng(301, 250))
  assert.match(checkDisplayMedia(c, f).join(' | '), /301×250.*nebere/)
  const g = FILES(); g.set('ads/ban-b.png', solidPng(728, 90, undefined, 7))   // šum = velký soubor
  assert.match(checkDisplayMedia(c, g).join(' | '), /nejvýš 150 kB/)
  const h = FILES(); h.delete('ads/ban-a.png')
  assert.match(checkDisplayMedia(c, h).join(' | '), /není nahraný/)
  for (const s of ['300x250', '336x280', '728x90', '160x600', '300x600', '320x50', '970x250', '300x1050', '120x600']) assert.ok(BANNER_SIZES.includes(s), s)
})

test('bannery: zápis — pozastavená, jen obsahová síť, okruh lidí, bez aplikací, odkaz nese název banneru', () => {
  const c = check().clean, { ops, labels } = toDisplayOps(c, '123-456-7890', MEDIA(), { audiences: WHO })
  assert.equal(ops.length, labels.length)
  const camp = ops.find((o) => o.campaignOperation).campaignOperation.create
  assert.equal(camp.status, 'PAUSED')
  assert.equal(camp.advertisingChannelType, 'DISPLAY')
  assert.deepEqual(camp.networkSettings, { targetGoogleSearch: false, targetSearchNetwork: false, targetContentNetwork: true, targetPartnerSearchNetwork: false })
  assert.equal(camp.frequencyCaps[0].cap, 5)
  const crit = ops.filter((o) => o.campaignCriterionOperation).map((o) => o.campaignCriterionOperation.create)
  assert.ok(crit.some((x) => x.negative && x.mobileAppCategory))
  assert.ok(crit.some((x) => x.location?.geoTargetConstant === 'geoTargetConstants/2203' && !x.negative))
  const ag = ops.find((o) => o.adGroupOperation).adGroupOperation.create
  assert.equal(ag.optimizedTargetingEnabled, false)   // Google okruh sám nerozšiřuje
  assert.equal(ag.cpcBidMicros, '6000000')
  assert.deepEqual(ag.targetingSetting.targetRestrictions, [{ targetingDimension: 'AUDIENCE', bidOnly: false }])
  assert.equal(ops.filter((o) => o.adGroupCriterionOperation).length, 1)
  const adsMade = ops.filter((o) => o.adGroupAdOperation).map((o) => o.adGroupAdOperation.create.ad)
  assert.equal(adsMade.length, 2)
  assert.deepEqual(adsMade[0].finalUrls, ['https://www.motogo24.cz/'])
  assert.equal(adsMade[0].displayUrl, 'www.motogo24.cz')
  assert.equal(adsMade[0].finalUrlSuffix, `${SUFFIX}&utm_content=ducati-300x250`)
  const assets = ops.filter((o) => o.assetOperation).map((o) => o.assetOperation.create.resourceName)
  assert.deepEqual(adsMade.map((a) => a.imageAd.imageAsset.asset), assets)
})

test('bannery: bez okruhu lidí se nezakládá; bannery založené předem se jen použijí', () => {
  const c = check().clean
  assert.throws(() => toDisplayOps(c, '1', MEDIA(), { audiences: new Map() }), /plošně neukazují/)
  const ready = new Map(displayKeys(c).map((k, i) => [k, `customers/1/assets/${50 + i}`]))
  const { ops } = toDisplayOps(c, '1', null, { audiences: WHO, ready })
  assert.equal(ops.filter((o) => o.assetOperation).length, 0)
  assert.equal(ops.find((o) => o.adGroupAdOperation).adGroupAdOperation.create.ad.imageAd.imageAsset.asset, 'customers/1/assets/50')
})

test('bannery: vzorek pro zkoušku nanečisto projde vlastními pojistkami', () => {
  const g = checkDisplay(DISPLAY_SAMPLE, { ads: ADS, names: [] })
  assert.equal(g.ok, true, g.reasons.join('; '))
  assert.deepEqual(checkDisplayMedia(g.clean, displayMedia()), [])
})
