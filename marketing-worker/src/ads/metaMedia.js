// Úloha „ads_sync“ s payload.meta_media = true: záloha podkladů z Facebooku (jen čte, nic nemění) —
// obrázky a texty příspěvků stránky a obrázky / texty reklam z reklamních účtů Meta → neveřejné úložiště.
// Token Meta zná jen server (edge mkt-admin, akce meta_media): pracovník od něj dostane adresy obrázků
// a texty, obrázky stáhne a zabalí. Do protokolu běhu (je veřejný) jdou jen počty — žádné názvy ani texty.
import { SUPABASE_URL, pragueDay } from '../db.js'
import { env, UserError } from '../env.js'
import { csv, saveImages, pack, ensureBucket, savePrivate, tmpDir, writeFile, rmDir } from './archiveFiles.js'

const MAX_PAGES = 80, MAX_IMAGES = 1500
const hide = (s) => String(s || '').replace(/\d{5,}/g, '…').slice(0, 300)
const safe = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50)

/** Dotaz na server (edge mkt-admin). Vrací { ok, items, next } nebo { ok: false, error, missing }. */
export async function askServer(body, fetcher = fetch) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const r = await fetcher(`${SUPABASE_URL}/functions/v1/mkt-admin`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify({ action: 'meta_media', ...body }) })
  const d = await r.json().catch(() => ({}))
  if (d.error === 'unknown_action') throw new UserError('Server tuto zálohu ještě neumí — funkce mkt-admin není nasazená v nové verzi.')
  if (!r.ok || d.success !== true) throw new Error(`server odpověděl ${r.status}${d.error ? ` (${hide(d.error)})` : ''}`)
  return d
}

/** Všechny stránky jedné části → { items, error?, missing?, partial? }. */
async function all(ask, part, id) {
  const items = []
  let after = '', pages = 0
  do {
    const d = await ask({ part, ...(id ? { id } : {}), ...(after ? { after } : {}) })
    if (d.ok !== true) return { items, error: hide(d.error || 'neznámá chyba'), missing: d.missing === true }
    items.push(...(d.items || [])); after = d.next || ''; pages++
  } while (after && pages < MAX_PAGES)
  return { items, partial: Boolean(after) }
}

/** Stáhne seznamy z Facebooku → { pages, posts, accounts, adImages, creatives, notes }. Chybí-li token, skončí srozumitelnou chybou. */
export async function collect(ask) {
  const notes = [], note = (what, r) => { if (r.error) notes.push(`${what}: ${r.error}`); else if (r.partial) notes.push(`${what}: staženo jen prvních ${r.items.length} položek`) }
  const pages = await all(ask, 'pages')
  if (pages.missing) throw new UserError(pages.error)
  note('Stránky', pages)
  const posts = []
  for (const p of pages.items) { const r = await all(ask, 'posts', p.id); note('Příspěvky', r); posts.push(...r.items.map((x) => ({ ...x, page: p.name }))) }
  const accounts = await all(ask, 'accounts')
  note('Reklamní účty', accounts)
  const adImages = [], creatives = []
  for (const a of accounts.items) {
    const im = await all(ask, 'adimages', a.id); note('Obrázky reklam', im); adImages.push(...im.items.map((x) => ({ ...x, account: a.name })))
    const cr = await all(ask, 'adcreatives', a.id); note('Texty reklam', cr); creatives.push(...cr.items.map((x) => ({ ...x, account: a.name })))
  }
  return { pages: pages.items, posts, accounts: accounts.items, adImages, creatives, notes }
}

/** Pojmenuje obrázky a připraví tabulky → { postFiles, adFiles, postRows, imageRows, creativeRows }. */
export function plan(got) {
  const postFiles = [], adFiles = [], seen = new Set()
  const add = (to, url, name) => { if (url && !seen.has(url) && to.length < MAX_IMAGES) { seen.add(url); to.push({ url, name }); return `${name}` } return '' }
  const postRows = got.posts.map((p) => {
    const base = `${String(p.created || '').slice(0, 10) || 'bez-data'}_${safe(String(p.id).split('_').pop())}`
    const files = (p.images || []).map((u, i) => add(postFiles, u, `${base}_${i + 1}`)).filter(Boolean)
    return { datum: String(p.created || '').slice(0, 10), druh: p.kind || '', text: p.text || '', odkaz: p.link || '', obrazky: files.join(', '), stranka: p.page || '' }
  })
  const imageRows = got.adImages.map((a) => {
    const file = add(adFiles, a.url, `reklama_${safe(a.hash).slice(0, 12)}_${safe(a.name) || 'obrazek'}`)
    return { nazev: a.name || '', sirka: a.width ?? '', vyska: a.height ?? '', vytvoreno: String(a.created || '').slice(0, 10), stav: a.status || '', obrazek: file, ucet: a.account || '' }
  })
  const creativeRows = got.creatives.map((c) => {
    const files = (c.images || []).map((u, i) => add(adFiles, u, `kreativa_${safe(c.id)}_${i + 1}`)).filter(Boolean)
    return { nazev: c.name || '', stav: c.status || '', typ: c.type || '', nadpis: c.title || '', text: c.body || '', popis: c.description || '', odkaz: c.link || '', tlacitko: c.cta || '', obrazky: files.join(', '), ucet: c.account || '' }
  })
  return { postFiles, adFiles, postRows, imageRows, creativeRows }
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
  const got = await collect(ask), pl = plan(got)
  const today = pragueDay(), at = new Date().toISOString(), base = `facebook/${at.slice(0, 19).replace(/[:T]/g, '-')}/facebook-${today}`
  const dir = await tmpDir(), files = { posts: [], ads: [] }
  let postImages = 0, adImages = 0
  try {
    const posts = await packGroup(dir, 'p', pl.postFiles, [['prispevky', pl.postRows]], deps.fetcher)
    const ads = await packGroup(dir, 'r', pl.adFiles, [['reklamy_obrazky', pl.imageRows], ['reklamy_texty', pl.creativeRows]], deps.fetcher)
    postImages = posts.count; adImages = ads.count
    const save = deps.save || savePrivate
    if (!deps.save) await ensureBucket()
    if (got.posts.length) for (const [i, p] of posts.parts.entries()) files.posts.push(await save(`${base}-prispevky-${i + 1}.${p.ext}`, p.buf, p.type))
    if (got.adImages.length || got.creatives.length) for (const [i, p] of ads.parts.entries()) files.ads.push(await save(`${base}-reklamy-${i + 1}.${p.ext}`, p.buf, p.type))
  } finally { await rmDir(dir) }
  const counts = { pages: got.pages.length, posts: got.posts.length, post_images: postImages, ad_accounts: got.accounts.length, ad_images: got.adImages.length, creatives: got.creatives.length, ad_files: adImages }
  const text = `stránek ${counts.pages}, příspěvků ${counts.posts} (obrázků ${counts.post_images}), reklamních účtů ${counts.ad_accounts}, obrázků reklam ${counts.ad_images}, textů reklam ${counts.creatives} (staženo obrázků ${counts.ad_files})`
  console.log(`Facebook — ${text}${got.notes.length ? `; poznámek ${got.notes.length}: ${got.notes.map((n) => hide(n)).join(' | ')}` : ''}`)   // jen počty a obecné důvody
  return { result: { note: `Záloha Facebooku: ${text}.`, meta_media: { at, ...counts, files, notes: got.notes } } }
}
