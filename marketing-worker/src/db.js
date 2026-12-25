// Přístup do databáze a úložiště (service role — jen v GitHub Actions, nikdy v prohlížeči).
import { createClient } from '@supabase/supabase-js'
import { env } from './env.js'

export const SUPABASE_URL = env('SUPABASE_URL') || 'https://vnwnqteskbykeucanlhk.supabase.co'
export const sb = createClient(SUPABASE_URL, env('SUPABASE_SERVICE_ROLE_KEY') || 'missing', {
  auth: { persistSession: false, autoRefreshToken: false },
})
const BUCKET = 'marketing'

/** Výsledek dotazu nebo výjimka s textem chyby. */
export function must({ data, error }, what = 'dotaz') {
  if (error) throw new Error(`${what}: ${error.message || error.code}`)
  return data
}
export const isMissingSql = (e) =>
  /PGRST20[245]|42P01|42883|could not find the (function|table)|does not exist/i.test(`${e?.code || ''} ${e?.message || ''}`)

export async function hasColumn(table, column) {
  const { error } = await sb.from(table).select(column).limit(1)
  return !error
}

export async function loadSettings() {
  const { data, error } = await sb.from('mkt_settings').select('key, value')
  if (error) return { missing: isMissingSql(error), error, settings: null }
  const s = { master: {}, studio: {}, publish: {}, ads: {}, measure: {}, runtime: {} }
  for (const r of data || []) s[r.key] = r.value || {}
  return { missing: false, settings: s }
}
export async function saveSetting(key, value) {
  must(await sb.from('mkt_settings').upsert({ key, value, updated_at: new Date().toISOString() }), `uložení ${key}`)
}

export const publicUrl = (path) =>
  `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${String(path).split('/').map(encodeURIComponent).join('/')}`

export async function upload(path, body, contentType) {
  must(await sb.storage.from(BUCKET).upload(path, body, { contentType, upsert: true }), `nahrání ${path}`)
  return path
}
export async function download(path) {
  const r = await fetch(publicUrl(path))
  if (!r.ok) throw new Error(`stažení ${path}: HTTP ${r.status}`)
  return Buffer.from(await r.arrayBuffer())
}

/** Dnešní den v Praze (YYYY-MM-DD) a posun o dny. */
export const pragueDay = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(d)
export const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** fetch → { ok, status, data, text }; nevyhazuje výjimku, má časový limit. */
export async function http(url, init = {}, timeoutMs = 60000) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal })
    const text = await r.text()
    let data = {}
    try { data = text ? JSON.parse(text) : {} } catch { /* odpověď není JSON */ }
    return { ok: r.ok, status: r.status, data, text: text.slice(0, 800), headers: r.headers }
  } catch (e) {
    return { ok: false, status: 0, data: {}, text: e.name === 'AbortError' ? 'timeout' : String(e.message || e), headers: new Headers() }
  } finally {
    clearTimeout(t)
  }
}
