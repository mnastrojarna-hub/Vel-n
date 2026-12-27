// Úloha „ads_sync“ s payload.meta_media = true: záloha podkladů z Facebooku a Instagramu (jen čte, nic nemění) —
// příspěvky stránky a Instagramu s ohlasem, obrázky a texty reklam a přehled kampaní s výkonem → neveřejné úložiště.
// Token Meta zná jen server (edge mkt-admin, akce meta_media): pracovník od něj dostane řádky a adresy obrázků,
// obrázky stáhne a zabalí. Do protokolu běhu (je veřejný) jdou jen počty — žádné názvy, texty ani částky.
import { pragueDay } from '../db.js'
import { UserError } from '../env.js'
import { csv, saveImages, pack, ensureBucket, savePrivate, tmpDir, writeFile, rmDir } from './archiveFiles.js'
import { askServer, all, allPosts, igStats, hide, safe } from './metaAsk.js'
import { collectStats, statTables, VIEWS } from './metaStats.js'

export { askServer }
const MAX_IMAGES = 1500

/** Stáhne seznamy z Facebooku a Instagramu. Chybí-li token, skončí srozumitelnou chybou. */
export async function collect(ask) {
  const notes = [], note = (what, r) => { if (r.error) notes.push(`${what}: ${r.error}`); else if (r.partial) notes.push(`${what}: staženo jen prvních ${r.items.length} položek`) }
  const pages = await all(ask, 'pages')
  if (pages.missing) throw new UserError(pages.error)
  note('Stránky', pages)
  const posts = [], igAccounts = [], igPosts = []
  for (const p of pages.items) {
    const r = await allPosts(ask, p.id); note('Příspěvky', r); posts.push(...r.items.map((x) => ({ ...x, page: p.name })))
    const ig = await all(ask, 'ig', p.id); note('Účet Instagramu', ig)
    for (const a of ig.items) {
      igAccounts.push(a)
      const m = await all(ask, 'ig_media', a.id); note('Příspěvky Instagramu', m)
      const st = await igStats(ask, m.items.map((x) => x.id))
      if (st.note) notes.push(`Ohlas Instagramu: ${st.note}`)
      igPosts.push(...m.items.map((x) => ({ ...x, ...(st.by.get(x.id) || {}), account: a.name })))
    }
  }
  const accounts = await all(ask, 'accounts')
  note('Reklamní účty', accounts)
  const adImages = [], creatives = []
  for (const a of accounts.items) {
    const im = await all(ask, 'adimages', a.id); note('Obrázky reklam', im); adImages.push(...im.items.map((x) => ({ ...x, account: a.name })))
    const cr = await all(ask, 'adcreatives', a.id); note('Texty reklam', cr); creatives.push(...cr.items.map((x) => ({ ...x, account: a.name })))
  }
  const stats = await collectStats(ask, accounts.items)
  return { pages: pages.items, posts, igAccounts, igPosts, accounts: accounts.items, adImages, creatives, stats, notes: [...notes, ...stats.notes] }
}

/** Pojmenuje obrázky a připraví tabulky příspěvků a reklam. */
export function plan(got) {
  const postFiles = [], adFiles = [], igFiles = [], seen = new Set(), creativeFiles = new Map()
  const add = (to, url, name) => { if (url && !seen.has(url) && to.length < MAX_IMAGES) { seen.add(url); to.push({ url, name }); return `${name}` } return '' }
  const d10 = (v) => String(v || '').slice(0, 10), n = (v) => v ?? ''
  const postRows = got.posts.map((p) => {
    const base = `${d10(p.created) || 'bez-data'}_${safe(String(p.id).split('_').pop())}`
    const files = (p.images || []).map((u, i) => add(postFiles, u, `${base}_${i + 1}`)).filter(Boolean)
    return { datum: d10(p.created), druh: p.kind || '', text: p.text || '', odkaz: p.link || '', reakce: n(p.reactions), komentare: n(p.comments), sdileni: n(p.shares), obrazky: files.join(', '), stranka: p.page || '' }
  })
  const igRows = (got.igPosts || []).map((p) => {
    const base = `${d10(p.created) || 'bez-data'}_${safe(String(p.id)).slice(-8)}`
    const files = (p.images || []).map((u, i) => add(igFiles, u, `${base}_${i + 1}`)).filter(Boolean)
    return { datum: d10(p.created), druh: p.product || p.kind || '', text: p.text || '', odkaz: p.link || '', lajky: n(p.likes), komentare: n(p.comments), dosah: n(p.reach), ulozeni: n(p.saved),
      sdileni: n(p.shares), zhlednuti: n(p.views), interakce: n(p.total_interactions), obrazky: files.join(', '), ucet: p.account || '' }
  })
  const imageRows = got.adImages.map((a) => {
    const file = add(adFiles, a.url, `reklama_${safe(a.hash).slice(0, 12)}_${safe(a.name) || 'obrazek'}`)
    return { nazev: a.name || '', sirka: a.width ?? '', vyska: a.height ?? '', vytvoreno: d10(a.created), stav: a.status || '', obrazek: file, ucet: a.account || '' }
  })
  const creativeRows = got.creatives.map((c) => {
    const files = (c.images || []).map((u, i) => add(adFiles, u, `kreativa_${safe(c.id)}_${i + 1}`)).filter(Boolean)
    creativeFiles.set(String(c.id), files.join(', '))
    return { id: c.id || '', nazev: c.name || '', stav: c.status || '', typ: c.type || '', nadpis: c.title || '', text: c.body || '', popis: c.description || '', odkaz: c.link || '', tlacitko: c.cta || '', obrazky: files.join(', '), ucet: c.account || '' }
  })
  return { postFiles, adFiles, igFiles, postRows, igRows, imageRows, creativeRows, creativeFiles }
}

/** Stáhne obrázky jedné skupiny, přidá tabulky a zabalí → { count, parts: [{ buf, ext, type }] }. */
async function packGroup(dir, key, files, tables, fetcher) {
  for (const [name, rows] of tables) await writeFile(dir, `${key}/1/${name}.csv`, csv(rows))
  const img = await saveImages(files, `${dir}/${key}`, fetcher)
  const parts = []
  for (let p = 1; p <= Math.max(1, img.parts); p++) parts.push(await pack(`${dir}/${key}/${p}`))
  return { count: img.count, parts }
}

export async function metaMedia(job, settings, deps = {}) {
  const ask = deps.ask || askServer
  const got = await collect(ask), pl = plan(got), st = got.stats
  const stat = statTables(st, got.accounts, pl.creativeFiles).filter(([, rows]) => rows.length)
  const today = pragueDay(), at = new Date().toISOString(), base = `facebook/${at.slice(0, 19).replace(/[:T]/g, '-')}/facebook-${today}`
  const dir = await tmpDir(), files = { posts: [], ads: [], instagram: [] }
  const count = { posts: 0, ads: 0, instagram: 0 }
  try {
    const save = deps.save || savePrivate
    if (!deps.save) await ensureBucket()
    const group = async (key, label, list, tables, filled) => {
      const g = await packGroup(dir, key, list, tables, deps.fetcher)
      count[key] = g.count
      if (filled) for (const [i, p] of g.parts.entries()) files[key].push(await save(`${base}-${label}-${i + 1}.${p.ext}`, p.buf, p.type))
    }
    await group('posts', 'prispevky', pl.postFiles, [['prispevky', pl.postRows]], got.posts.length)
    await group('ads', 'reklamy', pl.adFiles, [['reklamy_obrazky', pl.imageRows], ['reklamy_texty', pl.creativeRows], ...stat], got.adImages.length || got.creatives.length || stat.length)
    await group('instagram', 'instagram', pl.igFiles, [['instagram', pl.igRows]], got.igPosts.length)
  } finally { await rmDir(dir) }
  const rows = VIEWS.reduce((a, [v]) => a + st[v].length, 0)
  const counts = { pages: got.pages.length, posts: got.posts.length, post_images: count.posts, ig_posts: got.igPosts.length, ig_images: count.instagram,
    ad_accounts: got.accounts.length, campaigns: st.campaigns.length, adsets: st.adsets.length, ads: st.ads.length, stat_rows: rows,
    ad_images: got.adImages.length, creatives: got.creatives.length, ad_files: count.ads,
    pixels: (st.adspixels || []).length, custom_conversions: (st.customconversions || []).length, audiences: (st.customaudiences || []).length }
  const text = `stránek ${counts.pages}, příspěvků ${counts.posts} (obrázků ${counts.post_images}), příspěvků Instagramu ${counts.ig_posts} (obrázků ${counts.ig_images}), `
    + `reklamních účtů ${counts.ad_accounts}, kampaní ${counts.campaigns}, sestav ${counts.adsets}, reklam ${counts.ads}, řádků výkonu ${counts.stat_rows}, `
    + `obrázků reklam ${counts.ad_images}, textů reklam ${counts.creatives} (staženo obrázků ${counts.ad_files}), měřicích kódů ${counts.pixels}, vlastních konverzí ${counts.custom_conversions}, okruhů lidí ${counts.audiences}`
  console.log(`Facebook — ${text}${got.notes.length ? `; poznámek ${got.notes.length}: ${got.notes.map((n) => hide(n)).join(' | ')}` : ''}`)   // jen počty a obecné důvody
  return { result: { note: `Záloha Facebooku a Instagramu: ${text}.`, meta_media: { at, ...counts, files, notes: got.notes } } }
}
