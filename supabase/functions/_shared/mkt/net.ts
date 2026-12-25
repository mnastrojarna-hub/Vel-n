// ===== _shared/mkt/net.ts =====
// Adresy a přihlášení k sítím: Meta Graph API (Instagram, Facebook) a YouTube (OAuth refresh token).
import { apiError, call, env, type Settings } from './core.ts'

/** Adresa Graph API. Verze jde změnit z Velínu (publish.graph_version) bez nasazení. */
export function graph(s: Settings, pathAndQuery: string): string {
  const v = String((s.publish as { graph_version?: string }).graph_version || 'v27.0')
  return `https://graph.facebook.com/${v}/${pathAndQuery.replace(/^\/+/, '')}`
}

/** Krátkodobý přístupový token YouTube z uloženého refresh tokenu. */
export async function youtubeToken(): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const id = env('MKT_YT_CLIENT_ID'), secret = env('MKT_YT_CLIENT_SECRET'), refresh = env('MKT_YT_REFRESH_TOKEN')
  if (!id || !secret || !refresh) return { ok: false, error: 'Chybí přístupy YouTube (MKT_YT_CLIENT_ID, MKT_YT_CLIENT_SECRET, MKT_YT_REFRESH_TOKEN).' }
  const r = await call('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }),
  })
  const token = String(r.data.access_token || '')
  if (!r.ok || !token) return { ok: false, error: `YouTube přihlášení selhalo: ${apiError(r)}` }
  return { ok: true, token }
}
