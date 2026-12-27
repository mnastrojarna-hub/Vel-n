import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildQuery, withoutRejected, runReport, findYears, collect, summary, packAll } from '../src/ads/archive.js'
import { flat, csv, imageList } from '../src/ads/archiveFiles.js'
import { STATS, STATE } from '../src/ads/archiveReports.js'

const TODAY = '2026-12-26'
const bad = (status, message) => Object.assign(new Error(`Google Ads: HTTP ${status} ${message}`), { status, errors: [{ message }] })

/** Napodobenina Google Ads: účet s provozem 2024–2026, jedno neznámé pole, jeden zakázaný přehled. */
function fake(log = []) {
  return async (query) => {
    log.push(query)
    const from = / FROM (\w+)/.exec(query)[1], year = /BETWEEN '(\d{4})/.exec(query)?.[1]
    if (query.includes('campaign.primary_status')) throw bad(400, "Unrecognized field in the query: 'campaign.primary_status'.")
    if (from === 'shopping_performance_view') throw bad(400, 'The resource is not available for this customer.')
    if (from === 'video' && query.includes('metrics.video_trueview_views')) throw bad(400, "Cannot select the following metrics: 'video_trueview_views'.")
    if (from === 'customer' && query.includes('segments.year')) return [2024, 2025, 2026].map((y) => ({ segments: { year: y }, metrics: { impressions: '10' } }))
    if (from === 'customer' && query.includes('segments.month')) return [{ customer: { id: '1' }, segments: { month: `${year}-05-01` }, metrics: { impressions: '1000', clicks: '100', costMicros: '2500000000', conversions: 4.5, conversionsValue: 30000 } }]
    if (from === 'customer' && query.includes('segments.date')) return [{ customer: { id: '1' }, segments: { date: `${year}-05-10` }, metrics: { impressions: '1000', clicks: '100', costMicros: '2500000000' } }]
    if (from === 'customer') return [{ customer: { id: '1', descriptiveName: 'Půjčovna', currencyCode: 'CZK' } }]
    if (from === 'campaign' && query.includes('segments.date')) return [{ campaign: { id: '7', name: 'Půjčovna motorek', advertisingChannelType: 'SEARCH', status: 'PAUSED' }, segments: { date: `${year}-05-10` }, metrics: { impressions: '900', clicks: '90', costMicros: '2000000000', conversions: 4, conversionsValue: 28000 } }]
    if (from === 'campaign' && !year) return [{ campaign: { id: '7', name: 'Půjčovna motorek', status: 'REMOVED' }, campaignBudget: { amountMicros: '300000000' } }]
    if (from === 'asset') return [{ asset: { id: '55', name: 'Fotka ČZ', type: 'IMAGE', imageAsset: { fullSize: { url: 'https://img.test/a' } } } }, { asset: { id: '56', type: 'YOUTUBE_VIDEO', youtubeVideoAsset: { youtubeVideoId: 'abc', youtubeVideoTitle: 'Jízda' } } }]
    if (from === 'ad_group_ad' && !year) return [{ adGroupAd: { ad: { id: '9', responsiveSearchAd: { headlines: [{ text: 'Půjčovna motorek' }, { text: '=HYPERLINK("x")' }] }, finalUrls: ['https://motogo24.cz'] } }, adGroup: { id: '3' }, campaign: { id: '7' } }]
    if (from === 'geographic_view') return [{ geographicView: { countryCriterionId: '2203' }, segments: { geoTargetRegion: 'geoTargetConstants/20215' }, campaign: { id: '7' }, metrics: { clicks: '5' } }]
    if (from === 'geo_target_constant') return [{ geoTargetConstant: { id: '2203', name: 'Czechia' } }, { geoTargetConstant: { id: '20215', name: 'Vysocina Region' } }]
    return []
  }
}

test('dotaz: období po rocích, letošek jen do dneška, historie změn s limitem', () => {
  const day = STATS.find((r) => r.n === 'kampane_den'), ch = STATE.find((r) => r.n === 'zmeny_30_dni')
  assert.match(buildQuery(day, ['metrics.clicks'], 2025, TODAY), /^SELECT campaign\.id, metrics\.clicks, segments\.date FROM campaign WHERE segments\.date BETWEEN '2025-01-01' AND '2025-12-31'$/)
  assert.match(buildQuery(day, [], 2026, TODAY), /AND '2026-12-26'$/)
  assert.match(buildQuery(ch, [], null, TODAY), />= '2026-11-27' AND change_event\.change_date_time <= '2026-12-27' ORDER BY change_event\.change_date_time DESC LIMIT 10000$/)
})

test('odmítnuté pole se vynechá, jiná chyba ne', () => {
  const f = ['campaign.name', 'campaign.primary_status', 'metrics.video_views']
  assert.deepEqual(withoutRejected(bad(400, "Unrecognized field in the query: 'campaign.primary_status'."), f), ['campaign.name', 'metrics.video_views'])
  assert.deepEqual(withoutRejected(bad(400, "Cannot select the following metrics: 'video_views'."), f), ['campaign.name', 'campaign.primary_status'])
  assert.equal(withoutRejected(bad(400, "The following field must be present in SELECT clause: 'campaign.name'."), f), null)
  assert.equal(withoutRejected(bad(403, "campaign.name"), f), null)
  assert.equal(withoutRejected(bad(400, 'Something else.'), f), null)
})

test('roky s provozem; když Google široké období odmítne, projde se rok po roce', async () => {
  assert.deepEqual(await findYears(fake(), TODAY), [2024, 2025, 2026])
  const log = []
  const q = async (query) => { log.push(query); if (query.includes('segments.year')) throw bad(400, 'DATE_RANGE_TOO_WIDE'); return /'(2023|2026)-01-01'/.test(query) ? [{ metrics: {} }] : [] }
  assert.deepEqual(await findYears(q, TODAY), [2023, 2026])
  assert.equal(log.length, 1 + 26)
})

test('přehled: neznámé pole se vynechá a stáhne se zbytek', async () => {
  const got = await runReport(fake(), STATE.find((r) => r.n === 'kampane'), [], TODAY)
  assert.equal(got.rows.length, 1)
  assert.deepEqual(got.dropped, ['campaign.primary_status'])
})

test('celá záloha: přehledy, souhrn, soubory', async () => {
  const lines = [], queries = []
  const got = await collect(fake(queries), TODAY, (l) => lines.push(l))
  assert.deepEqual(got.years, [2024, 2025, 2026])
  assert.equal(got.partial, false)
  assert.equal(got.reports.length, STATE.length + STATS.length + 1)
  assert.match(got.reports.find((r) => r.n === 'produkty_rok').error, /not available/)
  assert.deepEqual(got.reports.find((r) => r.n === 'videa_rok').dropped, ['metrics.video_trueview_views'])
  assert.equal(got.reports.find((r) => r.n === 'kampane_den').rows.length, 3)
  assert.equal(got.reports.find((r) => r.n === 'mista_cileni_rok').rows[0].rok, 2024)
  assert.equal(got.reports.find((r) => r.n === 'nazvy_mist').rows.length, 2)
  assert.ok(queries.some((q) => /geo_target_constant\.id IN \((2203, 20215|20215, 2203)\)/.test(q)))
  assert.ok(lines.every((l) => !/Půjčovna|motogo|2500/.test(l)), 'do protokolu jen počty')

  const sum = summary(got.reports)
  assert.deepEqual(sum.years.map((y) => [y.year, y.cost, y.clicks, y.conversions, y.value]), [['2024', 2500, 100, 4.5, 30000], ['2025', 2500, 100, 4.5, 30000], ['2026', 2500, 100, 4.5, 30000]])
  assert.deepEqual([sum.from, sum.to], ['2024-05-10', '2026-05-10'])
  assert.deepEqual(sum.campaigns.map((c) => [c.name, c.status, c.cost, c.conversions, c.value, c.from, c.to]), [['Půjčovna motorek', 'removed', 6000, 12, 84000, '2024-05-10', '2026-05-10']])

  assert.deepEqual(imageList(got.reports).map((i) => i.name), ['55_Fotka_CZ', 'video_abc_Jizda'])
  const packed = await packAll(got.reports, { name: 'Půjčovna', at: TODAY, from: sum.from, to: sum.to }, async () => ({ buf: Buffer.from('img'), ext: 'jpg' }))
  assert.equal(packed.images.count, 2)
  assert.equal(packed.images.parts.length, 1)
  const big = await packAll(got.reports, { name: 'P', at: TODAY }, async () => ({ buf: Buffer.alloc(30e6, 1), ext: 'jpg' }))
  assert.equal(big.images.parts.length, 2, 'velké obrázky se rozdělí do více balíků')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-test-'))
  try {
    fs.writeFileSync(path.join(dir, 't.zip'), packed.tables.buf)
    const names = execFileSync('unzip', ['-Z1', path.join(dir, 't.zip')]).toString()
    assert.match(names, /CTI_ME\.txt/); assert.match(names, /tabulky\/kampane_den\.csv/); assert.doesNotMatch(names, /produkty_rok/)
    const ads = execFileSync('unzip', ['-p', path.join(dir, 't.zip'), 'tabulky/inzeraty.csv']).toString()
    assert.match(ads, /Půjčovna motorek \| =HYPERLINK/)   // vzorec uprostřed buňky Excel nespustí
    const read = execFileSync('unzip', ['-p', path.join(dir, 't.zip'), 'CTI_ME.txt']).toString()
    assert.match(read, /produkty_rok — .* — NEDOSTUPNÉ/); assert.match(read, /kampane — .* — 1 řádků — bez polí: campaign\.primary_status/)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('tabulka: ploché sloupce, částky přepočtené, vzorce zneškodněné', () => {
  assert.deepEqual(flat({ campaign: { id: '7' }, metrics: { costMicros: '12345678' }, x: [{ text: 'a' }, { asset: 'b' }, 3] }), { 'campaign.id': '7', 'metrics.costMicros': '12345678', 'metrics.cost': 12.35, x: 'a | b | 3' })
  const out = csv([{ a: '+pujcovna +motorek', b: 'x;y' }, { a: -5, c: 'ř"' }])
  assert.equal(out, "\uFEFFa;b;c\r\n'+pujcovna +motorek;\"x;y\";\r\n-5;;\"ř\"\"\"\r\n")
})

test('denní limit Googlu: zbytek se označí jako nestažený a záloha jako neúplná', async () => {
  let calls = 0
  const q = async (query) => {
    if (query.includes('segments.year')) return [{ segments: { year: 2026 } }]
    if (++calls > 3) throw bad(429, 'RESOURCE_EXHAUSTED Retry in 3000 seconds')
    return []
  }
  const got = await collect(q, TODAY)
  assert.equal(got.partial, true)
  assert.equal(got.reports.filter((r) => r.error).length, got.reports.length - 4)   // 3 stažené + číselník míst (bez dotazu)
})

test('záloha: doplněné přehledy mají jedinečné názvy a Performance Max v nich nechybí', () => {
  const all = [...STATE, ...STATS], names = all.map((r) => r.n)
  assert.equal(new Set(names).size, names.length)
  for (const n of ['hledane_vyrazy_vsech_kampani_mesic', 'skupiny_podkladu_obsah_cisla_rok', 'umisteni_performance_max_rok', 'ucet_konverze_den', 'cile_konverzi_kampani', 'automaticka_doporuceni']) assert.ok(names.includes(n), n)
  const terms = STATS.find((r) => r.n === 'hledane_vyrazy_vsech_kampani_mesic')
  assert.match(buildQuery(terms, terms.a, 2026, TODAY), /^SELECT campaign_search_term_view\.search_term, campaign\.id, .*segments\.month FROM campaign_search_term_view WHERE segments\.date BETWEEN '2026-01-01'/)
  assert.ok(!terms.a.some((f) => /keyword|match/.test(f)))   // segmenty klíčových slov by Performance Max z přehledu vyřadily
  assert.ok(STATE.find((r) => r.n === 'kampane').a.includes('campaign.asset_automation_settings'))
})
