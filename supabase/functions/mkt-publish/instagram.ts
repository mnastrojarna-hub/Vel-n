// ===== mkt-publish/instagram.ts =====
// Instagram Reels přes Graph API: (1) kontejner s adresou videa → (2) čekání na zpracování →
// (3) zveřejnění → (4) odkaz. Zpracování trvá desítky sekund až minuty, proto stav „pending“.
import { apiError, call, env, publicUrl, type Settings } from '../_shared/mkt/core.ts'
import { graph } from '../_shared/mkt/net.ts'
import type { Outcome, Post, Save } from './run.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function publishInstagram(s: Settings, p: Post, save: Save): Promise<Outcome> {
  const token = env('MKT_META_TOKEN')
  const ig = String(((s.publish as { instagram?: { ig_user_id?: string } }).instagram?.ig_user_id) || '')
  if (!token) return { state: 'failed', error: 'Chybí přístup k Instagramu (MKT_META_TOKEN).' }
  if (!ig) return { state: 'failed', error: 'Ve Velínu není vyplněné ID Instagram účtu (Marketing → Sítě).' }

  let container = p.container_id || ''
  if (!container) {
    const form = new URLSearchParams({
      media_type: 'REELS', video_url: publicUrl(p.media_path), caption: p.caption.slice(0, 2200),
      share_to_feed: 'true', access_token: token,
    })
    if (p.thumb_path) form.set('cover_url', publicUrl(p.thumb_path))
    if ((s.publish as { ai_label?: boolean }).ai_label !== false) form.set('is_ai_generated', 'true')
    const r = await call(graph(s, `${ig}/media`), { method: 'POST', body: form })
    container = String(r.data.id || '')
    if (!r.ok || !container) return { state: 'failed', error: `Instagram nepřijal video: ${apiError(r)}`, retry: r.status === 0 || r.status >= 500 }
    await save(container)
  }

  // až ~40 s čekání v tomto běhu; jinak se dokončí příště
  for (let i = 0; i < 4; i++) {
    const st = await call(graph(s, `${container}?fields=status_code,status&access_token=${encodeURIComponent(token)}`))
    const code = String(st.data.status_code || '')
    if (code === 'FINISHED') break
    if (code === 'PUBLISHED') return await latest(s, token, ig)   // zveřejněno už dřív, jen se to nestihlo zapsat
    if (code === 'ERROR' || code === 'EXPIRED') {
      return { state: 'failed', error: `Instagram video odmítl při zpracování (${code}${st.data.status ? `: ${st.data.status}` : ''}).` }
    }
    if (i === 3) return { state: 'pending', container_id: container }
    await sleep(10_000)
  }

  const pub = await call(graph(s, `${ig}/media_publish`), {
    method: 'POST', body: new URLSearchParams({ creation_id: container, access_token: token }),
  })
  const mediaId = String(pub.data.id || '')
  if (!pub.ok || !mediaId) {
    // kontejner zůstává platný 24 h — přechodnou chybu zkusíme znovu se stejným kontejnerem
    if (pub.status === 0 || pub.status >= 500) return { state: 'pending', container_id: container }
    return { state: 'failed', error: `Instagram zveřejnění selhalo: ${apiError(pub)}` }
  }
  return await permalink(s, token, mediaId)
}

async function permalink(s: Settings, token: string, mediaId: string): Promise<Outcome> {
  const r = await call(graph(s, `${mediaId}?fields=permalink&access_token=${encodeURIComponent(token)}`))
  return { state: 'done', external_id: mediaId, permalink: r.ok ? String(r.data.permalink || '') || undefined : undefined }
}

/** Kontejner hlásí „zveřejněno“, ale id příspěvku neznáme → vezmeme poslední příspěvek účtu. */
async function latest(s: Settings, token: string, ig: string): Promise<Outcome> {
  const r = await call(graph(s, `${ig}/media?fields=id,permalink&limit=1&access_token=${encodeURIComponent(token)}`))
  const m = ((r.data.data as { id?: string; permalink?: string }[]) || [])[0]
  return { state: 'done', external_id: String(m?.id || 'unknown'), permalink: m?.permalink || undefined }
}
