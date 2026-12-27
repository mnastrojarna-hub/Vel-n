import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkBuild, toOperations, negativeBlocks, explainErrors, ABROAD, SUFFIX } from '../src/ads/buildSpec.js'
import { FAR_CITIES, FAR_CITY_IDS, FAR_CITY_WORDS } from '../src/ads/farCities.js'

const ADS = { google_ads: { enabled: true }, daily_cap_czk: 4000 }
const spec = (patch = {}) => ({
  name: 'S | Zkouška', type: 'search', daily_budget_czk: 660, cpc_cap_czk: 15, final_url: 'https://www.motogo24.cz',
  geo: { include: [20218], exclude: [20215], radius: [{ lat: 49.0043, lng: 16.6721, km: 70 }] },
  negatives: [{ text: 'Praha', match: 'phrase' }, { text: 'motogo', match: 'phrase' }], callouts: ['Bez kauce'],
  groups: [{ name: 'Brno', keywords: [{ text: 'Půjčovna  motorek Brno', match: 'phrase' }, { text: 'půjčovna motorek brno', match: 'phrase' }, 'motopůjčovna brno'],
    ads: [{ headlines: ['Půjčovna motorek u Brna', 'Bez kauce', 'Výbava v ceně'], descriptions: ['Nová samoobslužná pobočka u Brna.', 'Rezervace online za pár minut.'], path1: 'pujcovna', path2: 'brno' }] }],
  ...patch,
})
const check = (patch, ctx = {}) => checkBuild(spec(patch), { ads: ADS, names: ['Stará kampaň'], ...ctx })

test('návrh v pořádku: úklid slov, vždy vyloučené sousední země, počty', () => {
  const g = check()
  assert.equal(g.ok, true, g.reasons.join('; '))
  assert.deepEqual(g.clean.groups[0].keywords, [{ text: 'půjčovna motorek brno', match: 'phrase' }, { text: 'motopůjčovna brno', match: 'phrase' }])
  assert.deepEqual(g.clean.geo.exclude, [20215, ...ABROAD, ...FAR_CITY_IDS])   // zahraničí a velká vzdálená města vždy
  assert.equal(g.clean.final_url, 'https://www.motogo24.cz/')
  assert.deepEqual(g.counts, { groups: 1, keywords: 2, ads: 1, negatives: 2, callouts: 1, areas: 2 })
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
  const { ops, labels } = toOperations(check().clean, '123-456-7890')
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
  const { labels } = toOperations(check().clean, '1')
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
