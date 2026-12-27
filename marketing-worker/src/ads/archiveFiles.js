// Záloha historie Google Ads — soubory: tabulky CSV (pro Excel), úplná data JSON, obrázky z inzerátů,
// zabalení do .zip a uložení do NEVEŘEJNÉHO úložiště (odkaz ke stažení je časově omezený a jen pro Velín).
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { sb } from '../db.js'

const run = promisify(execFile)
export const BUCKET = 'marketing-private'
const YEAR_S = 365 * 24 * 3600

/** Vnořený řádek z Google Ads → ploché sloupce; částky v miliontinách dostanou i sloupec v měně účtu. */
export function flat(row, out = {}, prefix = '') {
  for (const [k, v] of Object.entries(row || {})) {
    const key = prefix ? `${prefix}.${k}` : k
    if (Array.isArray(v)) out[key] = v.map((x) => (x && typeof x === 'object' ? (x.text ?? x.asset ?? JSON.stringify(x)) : x)).join(' | ')
    else if (v && typeof v === 'object') flat(v, out, key)
    else out[key] = v
    if (/Micros$/.test(k) && v != null && v !== '' && !Array.isArray(v) && typeof v !== 'object') out[key.replace(/Micros$/, '')] = Math.round(Number(v) / 10000) / 100
  }
  return out
}

/** CSV pro český Excel: středník, BOM; text začínající znakem vzorce dostane apostrof (ať ho Excel nespustí). */
export function csv(rows) {
  const flatRows = rows.map((r) => flat(r)), cols = []
  const seen = new Set()
  for (const r of flatRows) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); cols.push(k) }
  const cell = (v) => {
    if (v == null) return ''
    let s = String(v)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return `\uFEFF${[cols.join(';'), ...flatRows.map((r) => cols.map((c) => cell(r[c])).join(';'))].join('\r\n')}\r\n`
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' }
const safeName = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60)

/** Obrázky použité v reklamách (podklady, obrázkové inzeráty, náhledy videí) → seznam {name, url}. */
export function imageList(reports) {
  const out = new Map()
  const rowsOf = (n) => reports.find((r) => r.n === n)?.rows || []
  for (const r of rowsOf('podklady')) {
    const a = r.asset || {}
    if (a.imageAsset?.fullSize?.url) out.set(a.imageAsset.fullSize.url, `${a.id}_${safeName(a.name) || 'obrazek'}`)
    if (a.youtubeVideoAsset?.youtubeVideoId) out.set(`https://i.ytimg.com/vi/${a.youtubeVideoAsset.youtubeVideoId}/hqdefault.jpg`, `video_${a.youtubeVideoAsset.youtubeVideoId}_${safeName(a.youtubeVideoAsset.youtubeVideoTitle)}`)
  }
  for (const r of rowsOf('inzeraty')) {
    const ad = r.adGroupAd?.ad
    if (ad?.imageAd?.imageUrl) out.set(ad.imageAd.imageUrl, `inzerat_${ad.id}_${safeName(ad.imageAd.name || ad.name)}`)
  }
  return [...out].map(([url, name]) => ({ url, name })).slice(0, 800)
}

async function fetchImage(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000)
  try {
    const r = await fetch(url, { signal: ctl.signal })
    if (!r.ok) return null
    const buf = Buffer.from(await r.arrayBuffer())
    const type = (r.headers.get('content-type') || '').split(';')[0].trim()
    return buf.length && buf.length < 20e6 && EXT[type] ? { buf, ext: EXT[type] } : null
  } catch { return null } finally { clearTimeout(t) }
}

const PART_BYTES = 38e6   // úložiště nepřijme soubor nad ~50 MB → obrázky jdou do více balíků

/** Stáhne obrázky (6 souběžně) do složek <dir>/<číslo balíku>/obrazky → { count, parts }. */
export async function saveImages(list, dir, fetcher = fetchImage) {
  let i = 0, count = 0, part = 1, used = 0
  const worker = async () => {
    while (i < list.length) {
      const item = list[i++], got = await fetcher(item.url)
      if (!got) continue
      if (used && used + got.buf.length > PART_BYTES) { part++; used = 0 }
      used += got.buf.length; count++
      const target = path.join(dir, String(part), 'obrazky')
      await fs.mkdir(target, { recursive: true })
      await fs.writeFile(path.join(target, `${item.name}.${got.ext}`), got.buf)
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return { count, parts: count ? part : 0 }
}

/** Zabalí složku do .zip (bez programu zip do .tar.gz) → { buf, ext }. */
export async function pack(dir) {
  const out = path.join(os.tmpdir(), `mkt-pack-${process.pid}-${Date.now()}`)
  try {
    try { await run('zip', ['-q', '-r', '-9', `${out}.zip`, '.'], { cwd: dir, maxBuffer: 1e7 }); return { buf: await fs.readFile(`${out}.zip`), ext: 'zip', type: 'application/zip' } }
    catch (e) { if (e.code !== 'ENOENT') throw e }
    await run('tar', ['-czf', `${out}.tar.gz`, '-C', dir, '.'], { maxBuffer: 1e7 })
    return { buf: await fs.readFile(`${out}.tar.gz`), ext: 'tar.gz', type: 'application/gzip' }
  } finally { await fs.rm(`${out}.zip`, { force: true }); await fs.rm(`${out}.tar.gz`, { force: true }) }
}

/** Neveřejné úložiště: založí se při první záloze; kdyby bylo veřejné, nic se do něj neuloží. */
export async function ensureBucket() {
  const made = await sb.storage.createBucket(BUCKET, { public: false })
  if (made.error && !/exist|duplicate|409/i.test(`${made.error.message} ${made.error.statusCode || ''}`)) throw new Error(`Založení neveřejného úložiště selhalo: ${made.error.message}`)
  const got = await sb.storage.getBucket(BUCKET)
  if (got.error || !got.data) throw new Error(`Neveřejné úložiště není dostupné: ${got.error?.message || 'nenalezeno'}`)
  if (got.data.public !== false) throw new Error(`Úložiště „${BUCKET}“ je veřejné — záloha se do něj neuloží. Přepněte ho v Supabase na neveřejné.`)
}

/** Uloží soubor do neveřejného úložiště a vrátí odkaz platný rok (uvidí ho jen přihlášený správce ve Velínu). */
export async function savePrivate(file, buf, contentType) {
  const up = await sb.storage.from(BUCKET).upload(file, buf, { contentType, upsert: true })
  if (up.error) throw new Error(`Uložení zálohy selhalo (${Math.round(buf.length / 1e5) / 10} MB): ${up.error.message}`)
  const signed = await sb.storage.from(BUCKET).createSignedUrl(file, YEAR_S)
  return { path: file, bytes: buf.length, url: signed.data?.signedUrl || null, url_until: new Date(Date.now() + YEAR_S * 1000).toISOString() }
}

export const tmpDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'mkt-ads-archive-'))
export const writeFile = async (dir, name, body) => { await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true }); await fs.writeFile(path.join(dir, name), body) }
export const rmDir = (dir) => fs.rm(dir, { recursive: true, force: true })
