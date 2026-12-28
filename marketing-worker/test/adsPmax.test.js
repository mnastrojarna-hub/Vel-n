import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkPmax, checkPmaxMedia, toPmaxOps, pmaxKeys, pmaxPaths, AUTOMATION, GOAL_NAME } from '../src/ads/pmaxSpec.js'
import { ABROAD, SUFFIX } from '../src/ads/buildSpec.js'
import { FAR_CITY_IDS } from '../src/ads/farCities.js'
import { solidPng } from '../src/ads/buildMedia.js'
import { PMAX_SAMPLE, pmaxMedia } from '../src/ads/buildTest.js'

const ADS = { google_ads: { enabled: true }, daily_cap_czk: 20000 }
const group = (patch = {}) => ({ name: 'Půjčovna motorek', path1: 'pujcovna',
  headlines: ['Půjčovna motorek bez kauce', 'Výbava v ceně', 'Bez kauce'], long_headlines: ['Půjčte si motorku bez kauce a s výbavou v ceně'],
  descriptions: ['Motorky bez kauce. Výbava v ceně.', 'Rezervace online za pár minut. Přistavíme po celé ČR.'],
  landscape: ['ads/sirka.png'], square: ['ads/ctverec.png'], portrait: ['ads/vyska.png'], search_themes: ['Půjčovna motorek', 'pronájem motorek'], ...patch })
const spec = (patch = {}) => ({ name: 'PMax | Zkouška', type: 'pmax', daily_budget_czk: 3289, final_url: 'https://www.motogo24.cz',
  negatives: [{ text: 'bazar', match: 'phrase' }], logo: 'ads/logo.png', business_name: 'MotoGo24', asset_groups: [group()], ...patch })
const FILES = () => new Map([['ads/sirka.png', solidPng(1200, 628)], ['ads/ctverec.png', solidPng(600, 600)], ['ads/vyska.png', solidPng(960, 1200)], ['ads/logo.png', solidPng(256, 256)]])
const MEDIA = () => new Map([...FILES()].map(([k, v]) => [k, v.toString('base64')]))
const check = (patch, ctx = {}) => checkPmax(spec(patch), { ads: ADS, names: ['Stará kampaň'], ...ctx })
const stops = (patch, re, ctx) => { const g = check(patch, ctx); assert.equal(g.ok, false); assert.match(g.reasons.join(' | '), re) }

test('Performance Max: návrh v pořádku — celé Česko, zahraničí a vzdálená města vyloučená, počty', () => {
  const g = check()
  assert.equal(g.ok, true, g.reasons.join('; '))
  assert.deepEqual(g.clean.geo.include, [2203])
  assert.deepEqual(g.clean.geo.exclude, [...ABROAD, ...FAR_CITY_IDS])
  assert.equal(g.clean.final_url, 'https://www.motogo24.cz/')
  assert.deepEqual(g.clean.asset_groups[0].search_themes, ['půjčovna motorek', 'pronájem motorek'])
  assert.deepEqual(g.counts, { groups: 1, texts: 6, images: 3, videos: 0, themes: 2, negatives: 1, areas: 1 })
})

test('Performance Max: vzdálené město smí zůstat jen výslovně (přináší-li zaplacené rezervace)', () => {
  const keep = FAR_CITY_IDS[0], g = check({ geo: { keep: [keep, 2040] } })
  assert.equal(g.ok, true, g.reasons.join('; '))
  assert.equal(g.clean.geo.exclude.includes(keep), false)
  assert.equal(g.clean.geo.exclude.includes(2040), true)   // zahraničí se „nechat“ nedá
  assert.equal(g.clean.geo.exclude.length, ABROAD.length + FAR_CITY_IDS.length - 1)
})

test('Performance Max: pojistky', () => {
  stops({ type: 'search' }, /typ kampaně/)
  stops({ final_url: 'https://www.motogo24.cz/katalog' }, /úvodní stránku/)
  stops({ daily_budget_czk: 25000 }, /rozpočet/)
  stops({ name: 'Stará kampaň' }, /už v účtu je/)
  stops({ logo: '' }, /chybí logo/)
  stops({ business_name: '' }, /název firmy/)
  stops({ geo: { include: [2040] } }, /zahraničí/)
  stops({ asset_groups: [] }, /sad podkladů/)
  stops({ asset_groups: [group({ landscape: [] })] }, /na šířku.*bez obrázku se nezakládá/)
  stops({ asset_groups: [group({ square: [] })] }, /čtvercový obrázek/)
  stops({ asset_groups: [group({ headlines: ['Jeden', 'Dva'] })] }, /nadpisy — má jich být 3 až 15/)
  stops({ asset_groups: [group({ long_headlines: [] })] }, /dlouhé nadpisy/)
  stops({ asset_groups: [group({ descriptions: ['Rezervace online za pár minut. Přistavíme po celé České republice.', 'Půjčte si motorku bez kauce. Výbava v ceně, převzetí nonstop, přistavení.'] })] }, /nejvýš 60 znaků/)
  stops({ asset_groups: [group({ headlines: ['Půjčovna skútrů', 'Bez kauce', 'Výbava v ceně'] })] }, /skútry do reklam nepatří/)
  stops({ asset_groups: [group({ descriptions: ['Dětské motorky pro nejmenší.', 'Rezervace online.'] })] }, /dětské motorky/)
  stops({ asset_groups: [group({ search_themes: ['motogo24 půjčovna'] })] }, /vlastní značku/)
  stops({ asset_groups: [group({ search_themes: ['bazar motorek'] })] }, /zastavilo vylučující slovo „bazar“/)
  stops({ asset_groups: [group({ search_themes: ['půjčovna skútrů'] })] }, /skútry/)
  stops({ asset_groups: [group({ videos: ['není to video'] })] }, /YouTube/)
  stops({ asset_groups: [group(), group()] }, /dvakrát/)
  stops({ brand_colors: { main: 'zelená', accent: '#000000' } }, /barvy značky/)
  stops({}, /není zapnutá/, { ads: { google_ads: { enabled: false } } })
})

test('Performance Max: kontrola obrázků — tvar, velikost, logo', () => {
  const c = check().clean
  assert.deepEqual(checkPmaxMedia(c, FILES()), [])
  const f = FILES(); f.set('ads/sirka.png', solidPng(600, 600))
  assert.match(checkPmaxMedia(c, f).join(' | '), /sirka\.png má 600×600.*na šířku/)
  const g = FILES(); g.delete('ads/vyska.png'); g.set('ads/logo.png', solidPng(300, 100))
  assert.match(checkPmaxMedia(c, g).join(' | '), /vyska\.png není nahraný.*logo má 300×100/)
})

test('Performance Max: zápis — pozastavená, jen naše podklady, cíl zaplacená rezervace, vše v jednom', () => {
  const c = check().clean, { ops, labels } = toPmaxOps(c, '123-456-7890', MEDIA())
  assert.equal(ops.length, labels.length)
  const camp = ops.find((o) => o.campaignOperation).campaignOperation.create
  assert.equal(camp.status, 'PAUSED')
  assert.equal(camp.advertisingChannelType, 'PERFORMANCE_MAX')
  assert.equal(camp.finalUrlSuffix, SUFFIX)
  assert.equal(camp.brandGuidelinesEnabled, true)
  assert.deepEqual(camp.assetAutomationSettings.map((a) => a.assetAutomationType), AUTOMATION)
  assert.ok(camp.assetAutomationSettings.every((a) => a.assetAutomationStatus === 'OPTED_OUT'))   // Google nic nevyrábí sám
  for (const t of ['TEXT_ASSET_AUTOMATION', 'FINAL_URL_EXPANSION_TEXT_ASSET_AUTOMATION', 'GENERATE_IMAGE_ENHANCEMENT', 'GENERATE_IMAGE_EXTRACTION', 'GENERATE_DESIGN_VERSIONS_FOR_IMAGES', 'AUTOMATED_VIDEO_CRAWL']) assert.ok(AUTOMATION.includes(t), t)
  // cíl: měřená akce → vlastní cíl → nastavení kampaně, vše před kampaní nebo hned za ní
  const action = ops.find((o) => o.conversionActionOperation).conversionActionOperation.create
  assert.equal(action.primaryForGoal, false)
  const goal = ops.find((o) => o.customConversionGoalOperation).customConversionGoalOperation.create
  assert.equal(goal.name, GOAL_NAME)
  assert.deepEqual(goal.conversionActions, [action.resourceName])
  const cfg = ops.find((o) => o.conversionGoalCampaignConfigOperation).conversionGoalCampaignConfigOperation
  assert.equal(cfg.update.customConversionGoal, goal.resourceName)
  assert.equal(cfg.update.goalConfigLevel, 'CAMPAIGN')
  // logo a název firmy u kampaně; sada podkladů vede jen na úvodní stránku
  assert.deepEqual(ops.filter((o) => o.campaignAssetOperation).map((o) => o.campaignAssetOperation.create.fieldType), ['BUSINESS_NAME', 'LOGO'])
  const ag = ops.find((o) => o.assetGroupOperation).assetGroupOperation.create
  assert.deepEqual(ag.finalUrls, ['https://www.motogo24.cz/'])
  const types = ops.filter((o) => o.assetGroupAssetOperation).map((o) => o.assetGroupAssetOperation.create.fieldType)
  assert.deepEqual(types, ['HEADLINE', 'HEADLINE', 'HEADLINE', 'LONG_HEADLINE', 'DESCRIPTION', 'DESCRIPTION', 'MARKETING_IMAGE', 'SQUARE_MARKETING_IMAGE', 'PORTRAIT_MARKETING_IMAGE'])
  assert.equal(ops.filter((o) => o.assetGroupSignalOperation).length, 2)
  // každý podklad se zakládá jednou a dřív, než se použije
  const made = ops.filter((o) => o.assetOperation).map((o) => o.assetOperation.create.resourceName)
  assert.equal(new Set(made).size, made.length)
  assert.equal(made.length, pmaxKeys(c).length)
  const firstUse = ops.findIndex((o) => o.campaignAssetOperation || o.assetGroupAssetOperation), lastMade = ops.map((o) => !!o.assetOperation).lastIndexOf(true)
  assert.ok(lastMade < firstUse)
  // oblast: Česko, vyloučené zahraničí; vylučující slovo
  const crit = ops.filter((o) => o.campaignCriterionOperation).map((o) => o.campaignCriterionOperation.create)
  assert.ok(crit.some((x) => x.location?.geoTargetConstant === 'geoTargetConstants/2203' && !x.negative))
  assert.equal(crit.filter((x) => x.negative && x.location).length, ABROAD.length + FAR_CITY_IDS.length)
  assert.ok(crit.some((x) => x.negative && x.keyword?.text === 'bazar'))
})

test('Performance Max: podklady založené předem a cíl, který už v účtu je, se jen použijí', () => {
  const c = check().clean, ready = new Map(pmaxKeys(c).map((k, i) => [k, `customers/1234567890/assets/${900 + i}`]))
  const { ops } = toPmaxOps(c, '1234567890', null, { ready, action: '77', goal: 'customers/1234567890/customConversionGoals/5' })
  assert.equal(ops.filter((o) => o.assetOperation || o.conversionActionOperation || o.customConversionGoalOperation).length, 0)
  assert.equal(ops.find((o) => o.conversionGoalCampaignConfigOperation).conversionGoalCampaignConfigOperation.update.customConversionGoal, 'customers/1234567890/customConversionGoals/5')
  assert.equal(ops.find((o) => o.campaignAssetOperation).campaignAssetOperation.create.asset, ready.get('txt:MotoGo24'))
  // akce je, cíl ne → založí se jen cíl
  const half = toPmaxOps(c, '1234567890', null, { ready, action: '77' }).ops
  assert.equal(half.filter((o) => o.conversionActionOperation).length, 0)
  assert.deepEqual(half.find((o) => o.customConversionGoalOperation).customConversionGoalOperation.create.conversionActions, ['customers/1234567890/conversionActions/77'])
  assert.throws(() => toPmaxOps(c, '1', new Map()), /chybí obsah obrázku/)   // bez obrázku se nezakládá
  assert.equal(pmaxPaths(c)[0], 'ads/logo.png')
})

test('Performance Max: vzorek pro zkoušku nanečisto projde vlastními pojistkami', () => {
  const g = checkPmax(PMAX_SAMPLE, { ads: ADS, names: [] })
  assert.equal(g.ok, true, g.reasons.join('; '))
  assert.deepEqual(checkPmaxMedia(g.clean, pmaxMedia()), [])
})
