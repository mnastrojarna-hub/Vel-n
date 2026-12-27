import test from 'node:test'
import assert from 'node:assert/strict'
import { collect, plan, metaMedia } from '../src/ads/metaMedia.js'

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
  return { ok: false, error: 'neznámá část' }
}

test('collect: projde všechny stránky a části', async () => {
  const got = await collect(server())
  assert.deepEqual([got.pages.length, got.posts.length, got.accounts.length, got.adImages.length, got.creatives.length, got.notes], [1, 2, 1, 1, 1, []])
  assert.equal(got.posts[1].page, 'Stránka')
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
    assert.equal(saved.length, 2)
    assert.ok(saved.every((f) => /^facebook\/[\d-]+\/facebook-\d{4}-\d{2}-\d{2}-(prispevky|reklamy)-1\.(zip|tar\.gz)$/.test(f)))
    assert.deepEqual([m.files.posts.length, m.files.ads.length], [1, 1])
  } finally { console.log = log }
  assert.equal(lines.length, 1)
  assert.match(lines[0], /^Facebook — stránek 1, příspěvků 2 \(obrázků 3\), reklamních účtů 1, obrázků reklam 1, textů reklam 1 \(staženo obrázků 2\)$/)
  assert.ok(!/Stránka|Účet|Nadpis|První|cdn|podepsany/.test(lines.join(' ')))
})
