import test from 'node:test'
import assert from 'node:assert/strict'
import { collect, plan, metaMedia } from '../src/ads/metaMedia.js'
import { pixelDays, statTables } from '../src/ads/metaStats.js'

// napodobený server: dvě stránky příspěvků, jeden reklamní účet
const server = (over = {}) => async (b) => {
  if (over[b.part]) return over[b.part](b)
  if (b.part === 'pages') return { ok: true, items: [{ id: '111222333', name: 'Stránka' }], next: null }
  if (b.part === 'posts') return b.after
    ? { ok: true, items: [{ id: '111222333_9', created: '2026-05-01T10:00:00+0000', text: 'Druhý', link: 'https://fb/9', kind: 'photo', images: ['https://cdn/c.jpg'] }], next: null }
    : { ok: true, items: [{ id: '111222333_8', created: '2026-06-01T10:00:00+0000', text: 'První', link: 'https://fb/8', kind: 'album', images: ['https://cdn/a.jpg', 'https://cdn/b.jpg'] }], next: 'C2' }
  if (b.part === 'accounts') return { ok: true, items: [{ id: 'act_987654321', name: 'Účet' }], next: null }
  if (b.part === 'adimages') return { ok: true, items: [{ hash: 'abcdef', name: 'Půjč si motorku.png', url: 'https://cdn/ad.png', width: 1200, height: 628, status: 'ACTIVE' }], next: null }
  if (b.part === 'adcreatives') return { ok: true, items: [{ id: '55', name: 'K', title: 'Nadpis', body: 'Text', images: ['https://cdn/ad.png', 'https://cdn/k.jpg'] }], next: null }
  if (b.part === 'ig') return { ok: true, items: [{ id: '17841400000000001', name: 'moto', followers: 1500, posts: 2 }], next: null }
  if (b.part === 'ig_media') return { ok: true, variant: 0, next: null, items: [
    { id: '9001', created: '2026-06-02T08:00:00+0000', text: 'Fotka', link: 'https://ig/p/1', kind: 'IMAGE', product: 'FEED', likes: 40, comments: 2, images: ['https://cdn/i1.jpg'] },
    { id: '9002', created: '2026-06-03T08:00:00+0000', kind: 'VIDEO', product: 'REELS', likes: 9, comments: 0, images: ['https://cdn/v.jpg'] }] }
  if (b.part === 'ig_insights') return { ok: true, items: [{ id: '9001', reach: 500, saved: 7, views: 900 }], limited: false }
  if (b.part === 'campaigns') return { ok: true, variant: 0, next: null, items: [{ id: '1001', name: 'Kampaň A', objective: 'OUTCOME_SALES', status: 'PAUSED', daily_budget: '50000', created_time: '2026-03-01T00:00:00+0100' }] }
  if (b.part === 'adsets') return { ok: true, variant: 0, next: null, items: [{ id: '2001', name: 'Sestava', campaign_id: '1001', optimization_goal: 'OFFSITE_CONVERSIONS',
    targeting: { age_min: 25, age_max: 55, genders: [1], geo_locations: { countries: ['CZ'], cities: [{ name: 'Jihlava', radius: 40, distance_unit: 'kilometer' }] },
      flexible_spec: [{ interests: [{ id: '6003', name: 'Motorcycles' }] }], publisher_platforms: ['facebook', 'instagram'], instagram_positions: ['stream'] } }] }
  if (b.part === 'ads') return { ok: true, variant: 0, next: null, items: [{ id: '3001', name: 'Reklama', campaign_id: '1001', adset_id: '2001', creative: { id: '55' } }] }
  if (b.part === 'insights') {
    const m = { spend: '1234.56', account_currency: 'CZK', impressions: '9000', clicks: '300', inline_link_clicks: '250', actions: [{ action_type: 'purchase', value: '3' }, { action_type: 'landing_page_view', value: '200' }], action_values: [{ action_type: 'purchase', value: '9000' }] }
    const row = { campaign_id: '1001', campaign_name: 'Kampaň A', date_start: '2026-05-01', date_stop: '2026-05-31', ...m }
    return { ok: true, variant: 1, scope: b.view === 'region' ? 'live' : 'all', next: null, items: [{ ...row, ...(b.view === 'ad' ? { ad_id: '3001', ad_name: 'Reklama', adset_id: '2001' } : {}),
      ...(b.view === 'region' ? { region: 'Vysočina' } : {}), ...(b.view === 'agegender' ? { age: '25-34', gender: 'male' } : {}), ...(b.view === 'placement' ? { publisher_platform: 'instagram', platform_position: 'feed' } : {}) }] }
  }
  if (b.part === 'adspixels') return { ok: true, variant: 0, next: null, items: [{ id: '777000111', name: 'Kód webu', creation_time: '2026-05-01T08:00:00+0000', last_fired_time: '2026-12-20T08:00:00+0000' }] }
  if (b.part === 'customconversions') return { ok: true, variant: 0, next: null, items: [{ id: '888000222', name: 'Poptávka', custom_event_type: 'LEAD', rule: '{"url":{"i_contains":"dekujeme"}}', pixel: { id: '777000111', name: 'Kód webu' } }] }
  if (b.part === 'customaudiences') return { ok: true, variant: 0, next: null, items: [{ id: '999000333', name: 'Návštěvníci 30', subtype: 'WEBSITE', retention_days: 30, time_created: 1780000000 }] }
  if (b.part === 'pixel_stats') return { ok: true, variant: 0, next: null, items: [
    { start_time: '2026-12-20T08:00:00+0000', data: [{ value: 'PageView', count: 40 }, { value: 'Lead', count: 1 }] }, { start_time: '2026-12-20T09:00:00+0000', data: [{ value: 'PageView', count: 10 }] }] }
  return { ok: false, error: 'neznámá část' }
}

test('collect: projde všechny stránky a části', async () => {
  const got = await collect(server())
  assert.deepEqual([got.pages.length, got.posts.length, got.accounts.length, got.adImages.length, got.creatives.length], [1, 2, 1, 1, 1])
  assert.deepEqual(got.notes, ['Výkon po krajích: bez smazaných a archivovaných reklam'])
  assert.deepEqual([got.igAccounts.length, got.igPosts.length, got.igPosts[0].reach, got.igPosts[1].reach], [1, 2, 500, undefined])
  assert.deepEqual([got.stats.campaigns.length, got.stats.adsets.length, got.stats.ads.length, got.stats.month.length, got.stats.placement.length], [1, 1, 1, 1, 1])
  assert.equal(got.posts[1].page, 'Stránka')
  assert.deepEqual([got.stats.adspixels.length, got.stats.customconversions.length, got.stats.customaudiences.length, got.stats.pixelEvents.length], [1, 1, 1, 2])
  assert.deepEqual(pixelDays(got.stats.pixelEvents), [{ kod: 'Kód webu', den: '2026-12-20', udalost: 'PageView', pocet: 50 }, { kod: 'Kód webu', den: '2026-12-20', udalost: 'Lead', pocet: 1 }])
  const tables = new Map(statTables(got.stats, got.accounts))
  assert.equal(tables.get('mereni_vlastni_konverze')[0].druh_udalosti, 'LEAD'); assert.equal(tables.get('okruhy_lidi')[0].dni, 30); assert.equal(tables.get('mereni_kody')[0].naposledy_prijal_udalost, '2026-12-20')
  assert.ok('mereny_cil' in tables.get('sestavy')[0])
})

test('collect: chybějící token = srozumitelná chyba bez opakování', async () => {
  await assert.rejects(collect(server({ pages: () => ({ ok: false, missing: true, error: 'Chybí token Facebooku (…MKT_META_TOKEN).' }) })),
    (e) => e.name === 'UserError' && e.final === true && /MKT_META_TOKEN/.test(e.message))
})

test('collect: reklamy bez oprávnění nezastaví příspěvky; čísla v důvodu se skryjí', async () => {
  const got = await collect(server({ accounts: () => ({ ok: false, error: 'HTTP 403 — (#200) chybí oprávnění ads_read pro účet 987654321' }) }))
  assert.equal(got.posts.length, 2)
  assert.deepEqual(got.notes, ['Reklamní účty: HTTP 403 — (#200) chybí oprávnění ads_read pro účet …'])
})

test('plan: jména souborů, stejný obrázek jen jednou, tabulky', async () => {
  const pl = plan(await collect(server()))
  assert.deepEqual(pl.postFiles.map((f) => f.name), ['2026-06-01_8_1', '2026-06-01_8_2', '2026-05-01_9_1'])
  assert.deepEqual(pl.adFiles.map((f) => f.name), ['reklama_abcdef_Pujc_si_motorku.png', 'kreativa_55_2'])
  assert.equal(pl.postRows[0].obrazky, '2026-06-01_8_1, 2026-06-01_8_2')
  assert.deepEqual([pl.imageRows[0].sirka, pl.creativeRows[0].nadpis, pl.creativeRows[0].obrazky], [1200, 'Nadpis', 'kreativa_55_2'])
})

test('metaMedia: uloží balíky do neveřejného úložiště, do protokolu jen počty', async () => {
  const saved = [], lines = [], log = console.log
  console.log = (t) => lines.push(String(t))
  try {
    const out = await metaMedia({}, {}, { ask: server(), fetcher: async () => ({ buf: Buffer.from('obrazek'), ext: 'jpg' }),
      save: async (file, buf) => { saved.push(file); return { path: file, bytes: buf.length, url: 'https://podepsany/odkaz' } } })
    const m = out.result.meta_media
    assert.deepEqual([m.pages, m.posts, m.post_images, m.ad_accounts, m.ad_images, m.creatives, m.ad_files], [1, 2, 3, 1, 1, 1, 2])
    assert.deepEqual([m.ig_posts, m.ig_images, m.campaigns, m.adsets, m.ads, m.stat_rows], [2, 2, 1, 1, 1, 5])
    assert.equal(saved.length, 3)
    assert.ok(saved.every((f) => /^facebook\/[\d-]+\/facebook-\d{4}-\d{2}-\d{2}-(prispevky|reklamy|instagram)-1\.(zip|tar\.gz)$/.test(f)))
    assert.deepEqual([m.files.posts.length, m.files.ads.length, m.files.instagram.length], [1, 1, 1])
  } finally { console.log = log }
  assert.equal(lines.length, 1)
  assert.match(lines[0], /^Facebook — stránek 1, příspěvků 2 \(obrázků 3\), příspěvků Instagramu 2 \(obrázků 2\), reklamních účtů 1, kampaní 1, sestav 1, reklam 1, řádků výkonu 5, obrázků reklam 1, textů reklam 1 \(staženo obrázků 2\), měřicích kódů 1, vlastních konverzí 1, okruhů lidí 1; poznámek 1: Výkon po krajích: bez smazaných a archivovaných reklam$/)
  assert.ok(!/Stránka|Účet|Nadpis|První|cdn|podepsany|Kampaň A|1234|Jihlava|moto\b|Kód webu|Poptávka|Návštěvníci/.test(lines.join(' ')))
})

test('příspěvky: odmítnutá značka další stránky → pokračuje se podle data, bez opakování', async () => {
  const asked = []
  const got = await collect(server({ posts: (b) => {
    asked.push(b.until || b.after || 'první')
    const p = (id, day) => ({ id: `111222333_${id}`, created: `2026-0${day}-01T10:00:00+0000`, images: [] })
    if (b.after) return { ok: false, error: 'HTTP 400 — (#100) Invalid cursor' }
    if (!b.until) return { ok: true, variant: 0, items: [p(1, 6), p(2, 5)], next: 'C2' }
    return Number(b.until) > Date.parse('2026-04-15') / 1000 ? { ok: true, items: [p(3, 4)], next: 'C3' } : { ok: true, items: [], next: null }
  } }))
  assert.deepEqual(got.posts.map((p) => p.id), ['111222333_1', '111222333_2', '111222333_3'])
  assert.deepEqual(asked, ['první', 'C2', String(Date.parse('2026-05-01T10:00:00+0000') / 1000 - 1), String(Date.parse('2026-04-01T10:00:00+0000') / 1000 - 1)])
  assert.ok(!got.notes.some((n) => /Příspěvky/.test(n)))
})

test('další stránky se čtou stejnou podobou dotazu jako první', async () => {
  const seen = []
  await collect(server({ campaigns: (b) => { seen.push([b.after || '', b.variant ?? null]); return b.after ? { ok: true, items: [], next: null } : { ok: true, variant: 1, items: [{ id: '1001', name: 'A' }], next: 'K2' } } }))
  assert.deepEqual(seen, [['', null], ['K2', 1]])
})

test('tabulky přehledu: rozpočty v měně, akce ve sloupcích, cílení čitelně, vazba reklamy na obrázky', async () => {
  const { statTables } = await import('../src/ads/metaStats.js')
  const got = await collect(server()), pl = plan(got)
  const t = Object.fromEntries(statTables(got.stats, [{ name: 'Účet', currency: 'CZK', spent: '12345678' }], pl.creativeFiles))
  assert.equal(t.ucty[0].utraceno_celkem, 123456.78)
  assert.deepEqual([t.kampane[0].denni_rozpocet, t.kampane[0].stav, t.kampane[0].vytvoreno], [500, 'PAUSED', '2026-03-01'])
  assert.deepEqual([t.sestavy[0].kampan, t.sestavy[0].zeme, t.sestavy[0].mista, t.sestavy[0].vek, t.sestavy[0].pohlavi, t.sestavy[0].zajmy, t.sestavy[0].umisteni],
    ['Kampaň A', 'CZ', 'Jihlava +40 kilometer', '25–55', 'muži', 'Motorcycles', 'instagram:stream'])
  assert.deepEqual([t.reklamy[0].sestava, t.reklamy[0].kreativa_id, t.reklamy[0].obrazky], ['Sestava', '55', 'kreativa_55_2'])
  const m = t.vykon_mesice[0]
  assert.deepEqual([m.mesic, m.kampan, m.utrata, m.mena, m.zobrazeni, m.kliky_na_odkaz, m.nakupy, m.hodnota_nakupu, m.zobrazeni_cilove_stranky, m.kontakty], ['2026-05', 'Kampaň A', 1234.56, 'CZK', 9000, 250, 3, 9000, 200, ''])
  assert.equal(m.akce_vse, 'purchase=3; landing_page_view=200')
  assert.deepEqual([t.vykon_reklamy[0].reklama, t.vykon_reklamy[0].obrazky, t.vykon_kraje[0].kraj, t.vykon_vek_pohlavi[0].vek, t.vykon_umisteni[0].platforma], ['Reklama', 'kreativa_55_2', 'Vysočina', '25-34', 'instagram'])
  assert.deepEqual([pl.igRows[0].dosah, pl.igRows[0].lajky, pl.igRows[1].druh, pl.igRows[1].dosah, pl.igFiles.length], [500, 40, 'REELS', '', 2])
})
