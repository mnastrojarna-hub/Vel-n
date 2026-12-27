import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkBuild, toOperations, negativeBlocks, explainErrors, ABROAD, SUFFIX } from '../src/ads/buildSpec.js'
import { FAR_CITIES, FAR_CITY_IDS, FAR_CITY_WORDS } from '../src/ads/farCities.js'
import { imageSize, checkMedia, onlyBrandErrors, solidPng } from '../src/ads/buildMedia.js'

const ADS = { google_ads: { enabled: true }, daily_cap_czk: 4000 }
const spec = (patch = {}) => ({
  name: 'S | Zkouška', type: 'search', daily_budget_czk: 660, cpc_cap_czk: 15, final_url: 'https://www.motogo24.cz',
  geo: { include: [20218], exclude: [20215], radius: [{ lat: 49.0043, lng: 16.6721, km: 70 }] },
  negatives: [{ text: 'Praha', match: 'phrase' }, { text: 'motogo', match: 'phrase' }], callouts: ['Bez kauce'],
  groups: [{ name: 'Brno', keywords: [{ text: 'Půjčovna  motorek Brno', match: 'phrase' }, { text: 'půjčovna motorek brno', match: 'phrase' }, 'motopůjčovna brno'],
    ads: [{ headlines: ['Půjčovna motorek u Brna', 'Bez kauce', 'Výbava v ceně'], descriptions: ['Nová samoobslužná pobočka u Brna.', 'Rezervace online za pár minut.'], path1: 'pujcovna', path2: 'brno' }] }],
  images: ['ads/moto-ctverec.png', 'ads/moto-sirka.png'], logo: 'ads/logo.png', business_name: 'MotoGo24',
  ...patch,
})
const FILES = () => new Map([['ads/moto-ctverec.png', solidPng(600, 600)], ['ads/moto-sirka.png', solidPng(1200, 628)], ['ads/logo.png', solidPng(256, 256)]])
const MEDIA = () => new Map([...FILES()].map(([k, v]) => [k, v.toString('base64')]))
const check = (patch, ctx = {}) => checkBuild(spec(patch), { ads: ADS, names: ['Stará kampaň'], ...ctx })

test('návrh v pořádku: úklid slov, vždy vyloučené sousední země, počty', () => {
  const g = check()
  assert.equal(g.ok, true, g.reasons.join('; '))
  assert.deepEqual(g.clean.groups[0].keywords, [{ text: 'půjčovna motorek brno', match: 'phrase' }, { text: 'motopůjčovna brno', match: 'phrase' }])
  assert.deepEqual(g.clean.geo.exclude, [20215, ...ABROAD, ...FAR_CITY_IDS])   // zahraničí a velká vzdálená města vždy
  assert.equal(g.clean.final_url, 'https://www.motogo24.cz/')
  assert.deepEqual(g.counts, { groups: 1, keywords: 2, ads: 1, negatives: 2, callouts: 1, areas: 2, images: 2 })
})

test('pojistky: co návrh zastaví', () => {
  const stops = (patch, word, ctx) => { const g = check(patch, ctx); assert.equal(g.ok, false); assert.match(g.reasons.join(' | '), word) }
  stops({ final_url: 'https://www.motogo24.cz/pujcovna-motorek-brno' }, /úvodní stránku/)
  stops({ final_url: 'https://motogo24.com/' }, /úvodní stránku/)
  stops({ type: 'pmax' }, /typ kampaně/)
  stops({ name: 'stará kampaň' }, /už v účtu je/)
  stops({ daily_budget_czk: 5000 }, /nad denním stropem/)
  stops({ cpc_cap_czk: 0 }, /strop ceny/)
  stops({ geo: { include: [], radius: [] } }, /chybí oblast/)
  stops({ geo: { include: [2040] } }, /zahraničí/)
  stops({ geo: { radius: [{ lat: 48.2, lng: 16.4, km: 50 }] } }, /mimo Česko/)
  stops({ negatives: [{ text: 'brno', match: 'phrase' }] }, /zastavila vlastní klíčová slova/)
  stops({ groups: [{ name: 'A', keywords: ['motogo půjčovna'], ads: spec().groups[0].ads }] }, /vlastní značku/)
  stops({ groups: [{ name: 'A', keywords: ['dětské motorky půjčovna'], ads: spec().groups[0].ads }] }, /dětské motorky/)
  // skútry jsou doplňkový sortiment — do reklam nepatří (slova, texty, název sestavy, doplňky, adresa)
  stops({ groups: [{ name: 'A', keywords: ['půjčovna skútrů brno'], ads: spec().groups[0].ads }] }, /skútry do reklam nepatří/)
  stops({ groups: [{ name: 'A', keywords: ['pujcovna skutru'], ads: spec().groups[0].ads }] }, /skútry do reklam nepatří/)
  stops({ groups: [{ name: 'Skútry 125', keywords: ['půjčovna motorek'], ads: spec().groups[0].ads }] }, /skútry do reklam nepatří/)
  stops({ groups: [{ name: 'A', keywords: ['půjčovna motorek'], ads: [{ headlines: ['Půjčovna skútrů u Brna', 'Bez kauce', 'Výbava v ceně'], descriptions: ['Jeden popisek.', 'Druhý popisek.'] }] }] }, /skútry do reklam nepatří/)
  stops({ callouts: ['Skútr na řidičák B'] }, /skútry do reklam nepatří/)
  // žádná reklama bez obrázku: obrázky, logo i název firmy jsou povinné
  stops({ images: [] }, /bez obrázku se nezakládá/)
  stops({ images: undefined }, /bez obrázku se nezakládá/)
  stops({ images: ['https://example.com/a.jpg'] }, /špatnou adresu/)
  stops({ logo: '' }, /chybí logo/)
  stops({ business_name: '' }, /chybí název firmy/)
  stops({ groups: [{ name: 'A', keywords: ['půjčovna motorek'], ads: [{ headlines: ['Jeď hned!', 'Bez kauce', 'Tento nadpis je o hodně delší než třicet znaků'], descriptions: ['Jeden popisek.'] }] }] }, /vykřičník.*|znaků/)
  stops({ groups: [{ name: 'A', keywords: [], ads: spec().groups[0].ads }] }, /žádné klíčové slovo/)
  stops({}, /není zapnutá/, { ads: { google_ads: { enabled: false } } })
})

test('vylučující slovo × klíčové slovo podle shody', () => {
  const k = { text: 'půjčovna motorek brno', match: 'phrase' }
  assert.equal(negativeBlocks({ text: 'motorek brno', match: 'phrase' }, k), true)
  assert.equal(negativeBlocks({ text: 'brno motorek', match: 'phrase' }, k), false)
  assert.equal(negativeBlocks({ text: 'brno půjčovna', match: 'broad' }, k), true)
  assert.equal(negativeBlocks({ text: 'půjčovna motorek', match: 'exact' }, k), false)
})

test('operace: kampaň je vždy pozastavená, jen vyhledávání Google, jen lidé v oblasti, vše v jednom zápisu', () => {
  const { ops, labels } = toOperations(check().clean, '123-456-7890', MEDIA())
  assert.equal(ops.length, labels.length)
  const c = ops.find((o) => o.campaignOperation).campaignOperation.create
  assert.equal(c.status, 'PAUSED')
  assert.equal(c.campaignBudget, 'customers/1234567890/campaignBudgets/-1')
  assert.deepEqual(c.networkSettings, { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false })
  assert.equal(c.geoTargetTypeSetting.positiveGeoTargetType, 'PRESENCE')
  assert.equal(c.targetSpend.cpcBidCeilingMicros, '15000000')
  assert.equal(c.finalUrlSuffix, SUFFIX)
  assert.equal(ops[0].campaignBudgetOperation.create.amountMicros, '660000000')
  const crit = ops.filter((o) => o.campaignCriterionOperation).map((o) => o.campaignCriterionOperation.create)
  assert.equal(crit.filter((x) => x.negative && x.location).length, 1 + ABROAD.length + FAR_CITY_IDS.length)
  assert.equal(crit.filter((x) => x.proximity)[0].proximity.geoPoint.latitudeInMicroDegrees, 49004300)
  assert.equal(crit.filter((x) => x.negative && x.keyword).length, 2)
  const ad = ops.find((o) => o.adGroupAdOperation).adGroupAdOperation.create
  assert.deepEqual(ad.ad.finalUrls, ['https://www.motogo24.cz/'])
  assert.equal(ad.ad.responsiveSearchAd.headlines.length, 3)
  assert.equal(ops.filter((o) => o.adGroupCriterionOperation).length, 2)
})

test('chyba Googlu se převede na popisek operace', () => {
  const { labels } = toOperations(check().clean, '1', MEDIA())
  const i = labels.findIndex((l) => l.includes('slovo „motopůjčovna brno“'))
  const out = explainErrors({ errors: [{ message: 'Keyword text is not allowed.', location: { fieldPathElements: [{ fieldName: 'mutate_operations', index: i }] } }] }, labels)
  assert.match(out[0], /sestava „Brno“, slovo „motopůjčovna brno“: Keyword text is not allowed\./)
  assert.deepEqual(explainErrors(new Error('síť'), labels), ['síť'])
})

test('velká vzdálená města: vyloučená v každé zakládané kampani, blízká města a obecná slova zůstávají', () => {
  assert.equal(new Set(FAR_CITY_IDS).size, FAR_CITY_IDS.length)
  assert.ok(FAR_CITY_IDS.every((x) => Number.isInteger(x) && x >= 1000000))   // města, ne kraje ani země
  assert.equal(new Set(FAR_CITY_WORDS).size, FAR_CITY_WORDS.length)
  // kraje s pobočkami, Praha (vlastní pravidlo) a Středočeský kraj se tu vyloučit nesmí
  for (const near of ['brno', 'znojmo', 'břeclav', 'hodonín', 'jihlava', 'pelhřimov', 'třebíč', 'tábor', 'české budějovice', 'jindřichův hradec', 'sezimovo ústí', 'praha', 'kladno', 'kolín']) {
    for (const what of ['půjčovna motorek', 'pronájem motorek', 'motopůjčovna']) {
      const kw = { text: `${what} ${near}`, match: 'phrase' }
      assert.equal(FAR_CITY_WORDS.find((w) => negativeBlocks({ text: w, match: 'phrase' }, kw)), undefined, kw.text)
    }
  }
  // hlavní slova bez města se nezastaví
  for (const text of ['půjčovna motorek', 'pronájem motorek', 'motopůjčovna', 'pronajímání motorek', 'půjčovna skútrů'])
    assert.equal(FAR_CITY_WORDS.find((w) => negativeBlocks({ text: w, match: 'phrase' }, { text, match: 'phrase' })), undefined)
  // hledání s názvem vzdáleného města se zastaví
  for (const text of ['půjčovna motorek ostrava', 'pronájem motorek plzeň', 'motopůjčovna hradec králové', 'půjčovna motorek ústí nad labem'])
    assert.ok(FAR_CITY_WORDS.some((w) => negativeBlocks({ text: w, match: 'phrase' }, { text, match: 'phrase' })), text)
  // kampaň, která na některé z měst výslovně cílí (budoucí pobočka), ho nevyloučí
  const own = check({ geo: { include: [FAR_CITIES[0].ids[0]] } })
  assert.ok(!own.clean.geo.exclude.includes(FAR_CITIES[0].ids[0]))
})

test('vylučující slovo se skútrem projde (hledání skútrů se vylučuje)', () => {
  const g = check({ negatives: [{ text: 'skútr', match: 'broad' }, { text: 'skutr', match: 'broad' }] })
  assert.equal(g.ok, true, g.reasons.join('; '))
})

test('obrázky: rozměry z hlavičky souboru a požadavky Googlu', () => {
  assert.deepEqual(imageSize(solidPng(1200, 628)), { w: 1200, h: 628 })
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x02, 0x58, 0x04, 0xb0, 3, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(imageSize(jpg), { w: 1200, h: 600 })
  assert.equal(imageSize(Buffer.from('nic')), null)
  const c = check().clean
  assert.deepEqual(checkMedia(c, FILES()), [])
  const noSquare = FILES(); noSquare.set('ads/moto-ctverec.png', solidPng(1200, 628))
  assert.match(checkMedia(c, noSquare).join(' | '), /chybí čtvercový obrázek/)
  const odd = FILES(); odd.set('ads/moto-sirka.png', solidPng(960, 1200))
  assert.match(checkMedia(c, odd).join(' | '), /960×1200/)
  const gone = FILES(); gone.delete('ads/moto-ctverec.png')
  assert.match(checkMedia(c, gone).join(' | '), /není nahraný/)
  const smallLogo = FILES(); smallLogo.set('ads/logo.png', solidPng(100, 100))
  assert.match(checkMedia(c, smallLogo).join(' | '), /logo má 100×100/)
})

test('operace: obrázky, logo a název firmy jsou připojené ke kampani; bez obsahu obrázku se nezakládá', () => {
  const c = check().clean
  const { ops, labels } = toOperations(c, '1', MEDIA())
  const links = ops.filter((o) => o.campaignAssetOperation).map((o) => o.campaignAssetOperation.create)
  assert.equal(links.filter((l) => l.fieldType === 'AD_IMAGE').length, 2)
  assert.equal(links.filter((l) => l.fieldType === 'BUSINESS_LOGO').length, 1)
  assert.equal(links.filter((l) => l.fieldType === 'BUSINESS_NAME').length, 1)
  assert.ok(links.every((l) => l.campaign === 'customers/1/campaigns/-2'))
  const assets = ops.filter((o) => o.assetOperation).map((o) => o.assetOperation.create)
  assert.equal(assets.filter((a) => a.imageAsset?.data).length, 3)
  assert.equal(assets.find((a) => a.textAsset?.text === 'MotoGo24') != null, true)
  assert.equal(new Set(assets.map((a) => a.resourceName)).size, assets.length)   // dočasná čísla se nepřekrývají
  assert.throws(() => toOperations(c, '1', new Map()), /bez obrázku se nezakládá/)
  assert.throws(() => toOperations(c, '1'), /bez obrázku se nezakládá/)
  // bez loga a názvu (jen když je Google odmítne) — obrázky zůstávají
  const bare = toOperations(c, '1', MEDIA(), false).ops.filter((o) => o.campaignAssetOperation).map((o) => o.campaignAssetOperation.create.fieldType)
  assert.deepEqual(bare.filter((f) => f !== 'CALLOUT'), ['AD_IMAGE', 'AD_IMAGE'])
  // chyba jen u loga / názvu firmy × chyba i jinde
  const at = (i) => ({ location: { fieldPathElements: [{ fieldName: 'mutate_operations', index: i }] } })
  const logo = labels.indexOf('logo'), img = labels.indexOf('obrázek 1')
  assert.equal(onlyBrandErrors({ errors: [at(logo)] }, labels), true)
  assert.equal(onlyBrandErrors({ errors: [at(logo), at(img)] }, labels), false)
  assert.equal(onlyBrandErrors({ errors: [] }, labels), false)
})

// Fotka podle toho, co člověk hledá (majitel 2026-12-28): obrázky u sestav slov
const GROUP = (name, word, images) => ({ name, keywords: [{ text: word, match: 'phrase' }], images,
  ads: [{ headlines: ['Půjčovna motorek u Brna', 'Bez kauce', 'Výbava v ceně'], descriptions: ['Nová samoobslužná pobočka u Brna.', 'Rezervace online za pár minut.'] }] })
const byGroup = (patch) => check({ images: undefined, groups: [GROUP('Chopper', 'půjčovna chopperů', ['ads/vtx-ctverec.png', 'ads/vtx-sirka.png']), GROUP('Naked', 'půjčovna naked motorek', ['ads/z900-ctverec.png'])], ...patch })
const GROUP_FILES = () => new Map([['ads/vtx-ctverec.png', solidPng(600, 600)], ['ads/vtx-sirka.png', solidPng(1200, 628)], ['ads/z900-ctverec.png', solidPng(600, 600)], ['ads/logo.png', solidPng(256, 256)]])

test('obrázky u sestav: každá sestava má vlastní, nemíchají se s obrázky kampaně a je jich nejvýš 20 na kampaň', () => {
  const g = byGroup()
  assert.equal(g.ok, true, g.reasons.join(' | '))
  assert.equal(g.counts.images, 3)
  assert.deepEqual(g.clean.groups.map((x) => x.images.length), [2, 1])
  assert.match(byGroup({ images: ['ads/moto-ctverec.png'] }).reasons.join(' | '), /u kampaně i u sestav/)
  const half = byGroup(); assert.equal(half.ok, true)
  const bare = check({ images: undefined, groups: [GROUP('Chopper', 'půjčovna chopperů', ['ads/vtx-ctverec.png']), GROUP('Naked', 'půjčovna naked motorek', [])] })
  assert.match(bare.reasons.join(' | '), /sestava „Naked“ nemá obrázky/)
  const many = (n) => Array.from({ length: n }, (_, i) => `ads/foto-${i}.png`)
  const over = check({ images: undefined, groups: [GROUP('Chopper', 'půjčovna chopperů', many(11)), GROUP('Naked', 'půjčovna naked motorek', many(11).map((p) => p.replace('foto', 'jina')))] })
  assert.match(over.reasons.join(' | '), /nejvýš 20/)
  assert.match(check({ images: undefined, groups: [GROUP('Chopper', 'půjčovna chopperů', ['http://x/a.png'])] }).reasons.join(' | '), /špatnou adresu/)
})

test('obrázky u sestav: čtverec musí mít každá sestava; operace připojí fotku k sestavě, ne ke kampani', () => {
  const c = byGroup().clean
  assert.deepEqual(checkMedia(c, GROUP_FILES()), [])
  const noSquare = GROUP_FILES(); noSquare.set('ads/z900-ctverec.png', solidPng(1200, 628))
  assert.match(checkMedia(c, noSquare).join(' | '), /sestava „Naked“: chybí čtvercový obrázek/)
  const media = new Map([...GROUP_FILES()].map(([k, v]) => [k, v.toString('base64')]))
  const { ops, labels } = toOperations(c, '1', media)
  const links = ops.filter((o) => o.adGroupAssetOperation).map((o) => o.adGroupAssetOperation.create)
  assert.deepEqual(links.map((l) => [l.adGroup, l.fieldType]), [['customers/1/adGroups/-10', 'AD_IMAGE'], ['customers/1/adGroups/-10', 'AD_IMAGE'], ['customers/1/adGroups/-11', 'AD_IMAGE']])
  assert.equal(ops.filter((o) => o.campaignAssetOperation?.create.fieldType === 'AD_IMAGE').length, 0)
  const made = ops.filter((o) => o.assetOperation?.create.imageAsset).map((o) => o.assetOperation.create.resourceName)
  assert.equal(made.length, 4)   // tři fotky a logo, každá jednou
  assert.ok(links.every((l) => made.includes(l.asset)))
  for (const l of links) assert.ok(ops.findIndex((o) => o.assetOperation?.create.resourceName === l.asset) < ops.findIndex((o) => o.adGroupAssetOperation?.create === l))   // nejdřív obrázek, pak připojení
  for (const l of links) assert.ok(ops.findIndex((o) => o.adGroupOperation?.create.resourceName === l.adGroup) < ops.findIndex((o) => o.adGroupAssetOperation?.create === l))
  assert.equal(labels.length, ops.length)
  // stejná fotka ve dvou sestavách se zakládá jednou
  const shared = check({ images: undefined, groups: [GROUP('A', 'půjčovna motorek', ['ads/vtx-ctverec.png']), GROUP('B', 'pronájem motorek', ['ads/vtx-ctverec.png'])] }).clean
  const s = toOperations(shared, '1', media).ops
  assert.equal(s.filter((o) => o.assetOperation?.create.imageAsset).length, 2)
  assert.equal(s.filter((o) => o.adGroupAssetOperation).length, 2)
})

test('zkušební obrázek se šumem má velikost skutečné fotky a správné rozměry', () => {
  const a = solidPng(340, 340, undefined, 1), b = solidPng(340, 340, undefined, 2)
  assert.deepEqual(imageSize(a), { w: 340, h: 340 })
  assert.ok(a.length > 300000)
  assert.notEqual(a.toString('base64').slice(0, 400), b.toString('base64').slice(0, 400))
})
