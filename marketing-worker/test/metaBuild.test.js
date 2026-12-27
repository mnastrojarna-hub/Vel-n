import test from 'node:test'
import assert from 'node:assert/strict'
import { checkMetaBuild, campaignParams, adsetParams, creativeParams, adParams, URL_TAGS, ABROAD } from '../src/ads/metaBuildSpec.js'
import { createAll, pickAccount } from '../src/ads/metaBuild.js'
import { liveRow } from '../src/ads/metaAds.js'

const ads = { daily_cap_czk: 20000, meta_ads: { enabled: true } }
const spec = () => ({ platform: 'meta_ads', name: 'Rezervace · jižní Morava', daily_budget_czk: 2100, final_url: 'https://www.motogo24.cz/',
  adsets: [{ name: 'Velké Němčice 80 km', geo: { lat: 48.99, lng: 16.67, km: 80 }, age: [25, 60], gender: 'men', audiences: { exclude: ['120000000000001'] } }],
  ads: [{ name: 'duvody-ducati', text: 'Půjč si motorku bez kauce.', headline: '12 důvodů, proč jezdit s námi', description: 'Výbava v ceně', image_feed: 'ads/a1.jpg', image_story: 'ads/a1s.jpg' },
    { name: 'ducati-multistrada', text: 'Ducati Multistrada od 3 033 Kč za den.', headline: 'Ducati Multistrada 1260 S', image_feed: 'ads/a4.jpg' }] })
const ok = (s = spec(), ctx = { ads, names: [] }) => checkMetaBuild(s, ctx)

test('správný návrh projde a spočítá části', () => {
  const r = ok()
  assert.equal(r.ok, true, r.reasons.join('; '))
  assert.deepEqual(r.counts, { adsets: 1, ads: 2, images: 3 })
  assert.equal(r.clean.goal, 'purchase'); assert.equal(r.clean.final_url, 'https://www.motogo24.cz/')
})
test('pojistky: vypnutá platforma, stejný název, cizí odkaz, rozpočet nad stropem', () => {
  assert.match(ok(spec(), { ads: { meta_ads: { sync: true } }, names: [] }).reasons.join(' '), /nejsou ve správci kampaní zapnuté/)
  assert.match(ok(spec(), { ads, names: ['rezervace · jižní morava'] }).reasons.join(' '), /už v účtu je/)
  assert.match(ok({ ...spec(), final_url: 'https://www.motogo24.cz/brno' }).reasons.join(' '), /jen na úvodní stránku/)
  assert.match(ok({ ...spec(), daily_budget_czk: 25000 }).reasons.join(' '), /denní rozpočet/)
  assert.match(ok({ ...spec(), daily_budget_czk: 5000 }, { ads: { ...ads, daily_cap_czk: 4000 }, names: [] }).reasons.join(' '), /nad denním stropem/)
})
test('pojistky: okruh mimo Česko a nad 80 km, věk, dětské motorky, název reklamy, obrázek', () => {
  const s = spec()
  s.adsets[0].geo = { lat: 48.2, lng: 16.37, km: 120 }; s.adsets[0].age = [16, 70]
  s.ads[0].text = 'Dětské motorky pro nejmenší'; s.ads[1].name = 'Ducati Multistrada'; s.ads[1].image_feed = 'https://jinde.cz/x.jpg'
  const t = ok(s).reasons.join(' | ')
  for (const re of [/mimo Česko/, /1 až 80 km/, /18 až 65/, /dětské motorky/, /malá písmena/, /chybí obrázek/]) assert.match(t, re)
})
test('pojistky: skútry do reklam nepatří (doplňkový sortiment)', () => {
  const s = spec(); s.ads[0].headline = 'Skútr na řidičák B'
  assert.match(ok(s).reasons.join(' | '), /skútry do reklam nepatří/)
})
test('pojistky: reklama musí mít tlačítko „Rezervovat“ a vede na úvodní stránku', () => {
  const s = spec(); s.ads[0].cta = 'LEARN_MORE'
  assert.match(ok(s).reasons.join(' | '), /tlačítko „Rezervovat“/)
  const c = ok().clean
  assert.ok(c.ads.every((a) => a.cta === 'BOOK_TRAVEL'))
  assert.equal(c.final_url, 'https://www.motogo24.cz/')
})
test('kampaň se zakládá vždy pozastavená, rozpočet v haléřích na úrovni kampaně', () => {
  const p = campaignParams(ok().clean)
  assert.equal(p.status, 'PAUSED'); assert.equal(p.daily_budget, 210000); assert.equal(p.objective, 'OUTCOME_SALES'); assert.deepEqual(p.special_ad_categories, [])
})
test('sestava: jeden okruh, jen Česko, muži 25–60 napevno, cíl zaplacená rezervace', () => {
  const c = ok().clean, p = adsetParams(c, c.adsets[0], '555', '777')
  assert.deepEqual(p.targeting.geo_locations.custom_locations, [{ latitude: 48.99, longitude: 16.67, radius: 80, distance_unit: 'kilometer' }])
  assert.deepEqual(p.targeting.excluded_geo_locations.countries, ABROAD)
  assert.deepEqual([p.targeting.age_min, p.targeting.age_max, p.targeting.genders], [25, 60, [1]])
  assert.deepEqual(p.targeting.targeting_automation, { advantage_audience: 0 })
  assert.deepEqual(p.targeting.excluded_custom_audiences, [{ id: '120000000000001' }])
  assert.deepEqual(p.promoted_object, { pixel_id: '777', custom_event_type: 'PURCHASE' })
  assert.equal(p.campaign_id, '555'); assert.equal(p.optimization_goal, 'OFFSITE_CONVERSIONS')
})
test('podklad reklamy: dva obrázky podle umístění, nebo jeden pro všechna; odkaz nese číslo kampaně a název banneru', () => {
  const c = ok().clean, h = new Map([['ads/a1.jpg', 'H1'], ['ads/a1s.jpg', 'H2'], ['ads/a4.jpg', 'H4']]), who = { page_id: '1', ig_id: '2' }
  const two = creativeParams(c, c.ads[0], h, who)
  assert.equal(two.url_tags, URL_TAGS); assert.match(URL_TAGS, /utm_campaign=\{\{campaign\.id\}\}&utm_content=\{\{ad\.name\}\}/)
  assert.deepEqual(two.asset_feed_spec.images.map((i) => i.hash), ['H1', 'H2'])
  assert.equal(two.asset_feed_spec.asset_customization_rules.length, 2)
  assert.deepEqual(two.asset_feed_spec.link_urls, [{ website_url: 'https://www.motogo24.cz/' }])
  assert.deepEqual(two.object_story_spec, { page_id: '1', instagram_user_id: '2' })
  const one = creativeParams(c, c.ads[1], h, { page_id: '1' })
  assert.equal(one.object_story_spec.link_data.image_hash, 'H4'); assert.equal(one.object_story_spec.link_data.link, 'https://www.motogo24.cz/')
  assert.equal(one.asset_feed_spec, undefined)
  assert.deepEqual(adParams(c.ads[0], '9', '8'), { name: 'duvody-ducati', adset_id: '9', status: 'ACTIVE', creative: { creative_id: '8' } })
})
test('založení: obrázky → podklady → zkouška → kampaň → sestavy a reklamy; chyba nechá číslo kampaně k úklidu', async () => {
  const c = ok().clean, calls = []
  const io = (failAt) => ({ imageBytes: async () => 'AAAA', step: async (stage, body) => {
    calls.push(`${stage}${body.dry ? ':dry' : ''}`)
    if (stage === failAt) throw new Error('stop')
    return { ok: true, id: `${stage}-${calls.length}`, hash: `h${calls.length}` }
  } })
  const made = await createAll(c, 'act_1', { page_id: '1', pixel_id: '7' }, { campaign: null, adsets: 0, ads: 0 }, io())
  assert.deepEqual(calls, ['images', 'images', 'images', 'creative', 'creative', 'validate:dry', 'campaign', 'adset', 'ad', 'ad'])
  assert.deepEqual([made.adsets, made.ads], [1, 2]); assert.match(made.campaign, /^campaign-/)
  calls.length = 0
  const half = { campaign: null, adsets: 0, ads: 0 }
  await assert.rejects(createAll(c, 'act_1', { page_id: '1', pixel_id: '7' }, half, io('adset')))
  assert.match(half.campaign, /^campaign-/)   // kampaň vznikla → volající ji smaže
  calls.length = 0
  const none = { campaign: null, adsets: 0, ads: 0 }
  await assert.rejects(createAll(c, 'act_1', { page_id: '1', pixel_id: '7' }, none, io('validate')))
  assert.equal(none.campaign, null)   // zkouška neprošla → kampaň nevznikla
  const early = { campaign: null, adsets: 0, ads: 0 }
  await assert.rejects(createAll(c, 'act_1', { page_id: '1', pixel_id: '7' }, early, io('creative')))
  assert.equal(early.campaign, null)   // chyba v podkladu reklamy → kampaň nevznikla
})
test('reklamní účet: jediný v korunách, jinak musí být v návrhu', async () => {
  const ask = (items) => async () => ({ ok: true, items })
  assert.equal((await pickAccount(null, ask([{ id: 'act_1', currency: 'CZK' }, { id: 'act_2', currency: 'EUR' }]))).id, 'act_1')
  await assert.rejects(pickAccount(null, ask([{ id: 'act_1', currency: 'CZK' }, { id: 'act_3', currency: 'CZK' }])))
  assert.equal((await pickAccount('act_3', ask([{ id: 'act_1', currency: 'CZK' }, { id: 'act_3', currency: 'CZK' }]))).id, 'act_3')
  await assert.rejects(pickAccount('act_9', ask([{ id: 'act_1', currency: 'CZK' }])))
})
test('stav kampaně z Facebooku: rozpočet v Kč, nastavený stav', () => {
  assert.deepEqual(liveRow({ id: 5, name: 'A', status: 'ACTIVE', effective_status: 'IN_PROCESS', daily_budget: '210000' }),
    { platform: 'meta_ads', id: '5', name: 'A', status: 'enabled', budget_czk: 2100, shared_budget: false, budget_id: null, type: null })
  assert.equal(liveRow({ id: 6, status: 'PAUSED' }).budget_czk, null)
})
