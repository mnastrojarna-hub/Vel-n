// Video: Google Gemini Omni Flash (Gemini API, rozhraní Interactions) — druhý výrobce videa vedle Klingu
// (studio.video_provider = 'google', nebo jen pro jeden díl script.video_provider; klíč GEMINI_API_KEY). Záběr = jedno volání:
// první přiložený obrázek je první snímek videa, druhý poslední; prostředek tento model nebere.
// Volání vrací hotové video rovnou, bez fronty u Googlu — úlohy se proto vedou jen v paměti běhu:
// submit je spustí, poll hlásí, co doběhlo (po přerušení běhu se záběr zadá znovu).
// Napsáno podle dokumentace aistudio.google.com/docs/omni (12/2026); odpověď se čte tolerantně.
import { http, sleep } from '../db.js'
import { env, UserError } from '../env.js'

const base = (studio) => String(studio.google_base || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '')
const key = () => ({ 'x-goog-api-key': env('GEMINI_API_KEY') })
const PRICE = { '360p': 0.023, '720p': 0.07, '1080p': 0.104, '4k': 0.209 }   // USD za vteřinu videa (ceník 12/2026)
export const hasGoogle = () => !!env('GEMINI_API_KEY')
export const googleUsdPerSecond = (studio) => Number(studio.google_usd_per_s) || PRICE[String(studio.resolution || '1080p')] || PRICE['1080p']
/** Délka, kterou model vezme: celé vteřiny 3–15, se dvěma snímky (začátek + konec) nejvýš 10. */
export const googleSeconds = (seconds, twoFrames) => Math.max(3, Math.min(twoFrames ? 10 : 15, Math.round(Number(seconds) || 5)))

/** Zadání pro Google: role obrázků se říkají slovy a pořadím (pole pro ně rozhraní nemá). */
export function googlePrompt(prompt, twoFrames) {
  const lead = twoFrames
    ? 'Two images are attached. The first image is the exact first frame of the video and the second image is the exact last frame of the video: begin on the first image unchanged and end on the second image unchanged. They are frames, not style references.'
    : 'The attached image is the exact first frame of the video: begin on it unchanged. It is a frame, not a style reference.'
  return `${lead}\n\n${String(prompt).replace(/@start/g, 'the first image').replace(/@end/g, 'the second image').replace(/@mid/g, 'the middle of the shot')}`
}

/** Hotové video v odpovědi: část typu video s daty nebo s adresou souboru (kdekoli ve stromu odpovědi). */
export function findVideo(node) {
  if (!node || typeof node !== 'object') return null
  if (!Array.isArray(node) && node.type === 'video' && (node.data || node.uri || node.file_uri)) return node
  for (const v of Array.isArray(node) ? node : Object.values(node)) { const hit = findVideo(v); if (hit) return hit }
  return null
}

function fail(r) {
  const msg = String(r.data?.error?.message || r.text || '').slice(0, 300)
  if (r.status === 401 || r.status === 403 || /API key not valid|API_KEY_INVALID/i.test(msg)) throw new UserError(`Google odmítl přístupový klíč (GEMINI_API_KEY v GitHub Secrets): ${msg}`)
  if (r.status === 429 || /billing|paid tier|free tier|quota/i.test(msg)) throw new UserError(`Google video nepustil — účet nemá zapnuté placení, nebo je vyčerpaný limit (aistudio.google.com/api-keys → Billing): ${msg}`)
  throw new Error(`Google video: HTTP ${r.status} ${msg}`)
}

async function download(part, studio) {
  if (part.data) return Buffer.from(part.data, 'base64')
  // video doručené jako soubor: počkat, až je připravený, a stáhnout
  const uri = String(part.uri || part.file_uri), name = (/files\/[^/:?]+/.exec(uri) || [])[0]
  for (let i = 0; name && i < 40; i++) {
    const f = await http(`${base(studio)}/v1beta/${name}`, { headers: key() })
    const state = String(f.data?.state || f.data?.file?.state || '')
    if (state === 'FAILED') throw new Error('Google: soubor s videem se nepodařilo připravit')
    if (!f.ok || state === 'ACTIVE' || !state) break
    await sleep(3000)
  }
  const r = await fetch(name ? `${base(studio)}/v1beta/${name}:download?alt=media` : uri, { headers: key(), redirect: 'follow' })
  if (!r.ok) throw new Error(`Google: stažení videa HTTP ${r.status}`)
  return Buffer.from(await r.arrayBuffer())
}

let active = 0
const waiting = []
async function generate({ prompt, frames, seconds, strict }, studio) {
  if (active >= (Number(studio.google_parallel) || 2)) await new Promise((go) => waiting.push(go))
  active++
  try {
    const pics = []
    for (const f of frames.filter((x) => x.id !== 'mid')) {
      const r = await fetch(f.url)
      if (!r.ok) throw new Error(`obrázek záběru (${f.id}) se nepodařilo stáhnout`)
      pics.push({ type: 'image', data: Buffer.from(await r.arrayBuffer()).toString('base64'), mime_type: (r.headers.get('content-type') || 'image/jpeg').split(';')[0] })
    }
    const two = pics.length > 1, secs = googleSeconds(seconds, two)
    const body = { model: studio.google_video_model || 'gemini-omni-1.2-flash', input: [...pics, { type: 'text', text: googlePrompt(prompt, two) }],
      // video jako soubor ke stažení — vložené přímo v odpovědi je podle dokumentace jen do 4 MB
      response_format: { type: 'video', aspect_ratio: '9:16', resolution: studio.resolution || '1080p', duration: `${secs}s`, delivery: 'uri' }, store: true }
    // režim se podle dokumentace nejdřív nechává na zadání; napevno až jako pojistka při druhém pokusu
    if (strict) body.generation_config = { video_config: { task: 'image_to_video' } }
    const call = () => http(`${base(studio)}/v1beta/interactions`, { method: 'POST', headers: { ...key(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 15 * 60_000)
    let r
    for (let i = 0; ; i++) {
      r = await call()
      const busy = r.status === 0 || r.status >= 500 || (r.status === 429 && !/billing|free tier|quota/i.test(r.text))
      if (!busy || i >= 2) break
      await sleep((Number(studio.google_retry_ms) || 20_000) * (i + 1))
    }
    // doručení souborem odmítnuto (400) → totéž s videem vloženým přímo v odpovědi
    if (r.status === 400 && /deliver|store|uri/i.test(r.text)) {
      delete body.response_format.delivery; delete body.store
      r = await call()
    }
    if (!r.ok) fail(r)
    const part = findVideo(r.data)
    if (!part) throw new Error(`Google video nevrátil (${String(r.data?.status || 'bez stavu')}): ${String(r.data?.error?.message || r.data?.status_message || '').slice(0, 200) || 'nejspíš zásah pravidel obsahu'}`)
    return { data: await download(part, studio), usd: secs * googleUsdPerSecond(studio), seconds: secs }
  } finally {
    active--
    waiting.shift()?.()
  }
}

const tasks = new Map()
/**
 * Spustí výrobu záběru z klíčových snímků [{ id: 'start'|'end', url }]; vrátí id úlohy (platí jen v tomto běhu).
 * strict = druhý pokus: režim „z obrázku“ se vynutí napevno (první pokus klip nezačal schváleným obrázkem).
 */
export async function submitGoogleShot({ prompt, frames, seconds, tag, strict = false }, studio) {
  if (!hasGoogle()) throw new UserError('Video má vyrábět Google, ale chybí jeho klíč (GEMINI_API_KEY v GitHub Secrets).')
  if (!frames?.length) throw new UserError('Google vyrábí video jen ze schválených obrázků záběru.')
  const id = `g-${tag}`, t = { state: 'wait' }
  tasks.set(id, t)
  generate({ prompt, frames, seconds, strict }, studio).then((out) => Object.assign(t, { state: 'done' }, out),
    (e) => Object.assign(t, e instanceof UserError ? { state: 'fatal', error: e } : { state: 'failed', message: String(e.message || e).slice(0, 300) }))
  return id
}

/** Stav úloh ve tvaru jako u Klingu; hotová nese video v „data“ a cenu v „usd“. Neznámé id (jiný běh) vynechá. */
export async function pollGoogleTasks(ids) {
  const out = {}
  for (const id of ids) {
    const t = tasks.get(id)
    if (!t) continue
    if (t.state === 'fatal') throw t.error
    out[id] = t.state === 'wait' ? { state: 'wait' } : t
  }
  return out
}
