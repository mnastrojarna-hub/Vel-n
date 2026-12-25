// ===== mkt-publish/facebook.ts =====
// Facebook Reel na stránce: (1) založení nahrání → (2) Facebook si video stáhne z naší veřejné adresy →
// (3) dokončení se zveřejněním. Token stránky se odvodí z uloženého tokenu (MKT_META_TOKEN).
// Reel musí mít 3–90 sekund.
import { apiError, call, env, publicUrl, type Settings } from '../_shared/mkt/core.ts'
import { graph } from '../_shared/mkt/net.ts'
import type { Outcome, Post, Save } from './run.ts'

export async function pageToken(s: Settings, pageId: string): Promise<{ token: string; error?: string }> {
  const r = await call(graph(s, `${pageId}?fields=access_token&access_token=${encodeURIComponent(env('MKT_META_TOKEN'))}`))
  const token = String(r.data.access_token || '')
  return token ? { token } : { token: '', error: `Nepodařilo se získat token stránky: ${apiError(r)}` }
}

export async function publishFacebook(s: Settings, p: Post, save: Save): Promise<Outcome> {
  const pageId = String(((s.publish as { facebook?: { page_id?: string } }).facebook?.page_id) || '')
  if (!env('MKT_META_TOKEN')) return { state: 'failed', error: 'Chybí přístup k Facebooku (MKT_META_TOKEN).' }
  if (!pageId) return { state: 'failed', error: 'Ve Velínu není vyplněné ID Facebook stránky (Marketing → Sítě).' }
  const pt = await pageToken(s, pageId)
  if (!pt.token) return { state: 'failed', error: pt.error || 'Chybí token stránky.', retry: true }

  let videoId = p.container_id || ''
  if (!videoId) {
    const start = await call(graph(s, `${pageId}/video_reels`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ upload_phase: 'start', access_token: pt.token }),
    })
    videoId = String(start.data.video_id || '')
    const uploadUrl = String(start.data.upload_url || '')
    if (!start.ok || !videoId || !uploadUrl) {
      return { state: 'failed', error: `Facebook nahrání nezaložil: ${apiError(start)}`, retry: start.status === 0 || start.status >= 500 }
    }
    const up = await call(uploadUrl, {
      method: 'POST', headers: { Authorization: `OAuth ${pt.token}`, file_url: publicUrl(p.media_path) },
    }, 60000)
    if (!up.ok || up.data.success !== true) {
      return { state: 'failed', error: `Facebook si video nestáhl: ${apiError(up)}`, retry: up.status === 0 || up.status >= 500 }
    }
    await save(videoId)
  } else {
    // navázání na dřívější pokus: nevyšlo už video, jen se to nestihlo zapsat?
    const st = await call(graph(s, `${videoId}?fields=status&access_token=${encodeURIComponent(pt.token)}`))
    const phase = ((st.data.status as Record<string, unknown>)?.publishing_phase || {}) as Record<string, unknown>
    if (phase.publish_status === 'published' || phase.status === 'complete') {
      return { state: 'done', external_id: videoId, permalink: `https://www.facebook.com/reel/${videoId}` }
    }
  }

  const q = new URLSearchParams({
    video_id: videoId, upload_phase: 'finish', video_state: 'PUBLISHED',
    description: p.caption.slice(0, 5000), access_token: pt.token,
  })
  if (p.title) q.set('title', p.title.slice(0, 100))
  if ((s.publish as { ai_label?: boolean }).ai_label !== false) q.set('is_ai_generated', 'true')
  const fin = await call(graph(s, `${pageId}/video_reels?${q.toString()}`), { method: 'POST' })
  if (!fin.ok || fin.data.success !== true) {
    // video je nahrané — přechodnou chybu dokončení zkusíme příště se stejným video_id
    if (fin.status === 0 || fin.status >= 500) return { state: 'pending', container_id: videoId }
    return { state: 'failed', error: `Facebook zveřejnění selhalo: ${apiError(fin)}` }
  }
  return { state: 'done', external_id: videoId, permalink: `https://www.facebook.com/reel/${videoId}` }
}
