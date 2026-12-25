// ===== mkt-publish/youtube.ts =====
// YouTube: video se musí nahrát po bajtech (YouTube si ho z adresy nestáhne). Postup: přihlášení →
// stažení souboru z našeho úložiště → založení nahrání (metadata) → odeslání bajtů. Video na výšku
// do 3 minut zařadí YouTube mezi Shorts samo.
import { apiError, call, publicUrl, type Settings } from '../_shared/mkt/core.ts'
import { youtubeToken } from '../_shared/mkt/net.ts'
import type { Outcome, Post } from './run.ts'

const MAX_BYTES = 180 * 1024 * 1024
const clean = (t: string) => t.replace(/[<>]/g, '')

export async function publishYoutube(s: Settings, p: Post): Promise<Outcome> {
  const t = await youtubeToken()
  if (!t.ok) return { state: 'failed', error: t.error }
  const cfg = ((s.publish as { youtube?: Record<string, unknown> }).youtube || {})

  const file = await fetch(publicUrl(p.media_path))
  if (!file.ok) return { state: 'failed', error: `Video se nepodařilo načíst z úložiště (HTTP ${file.status}).`, retry: true }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.byteLength > MAX_BYTES) return { state: 'failed', error: 'Video je pro nahrání na YouTube příliš velké (nad 180 MB).' }

  const privacy = ['public', 'unlisted', 'private'].includes(String(cfg.privacy)) ? String(cfg.privacy) : 'public'
  const meta = {
    snippet: {
      title: clean(p.title || 'Baba Nab').slice(0, 100),
      description: clean(p.caption).slice(0, 5000),
      categoryId: String(cfg.category_id || '2'),
      defaultLanguage: 'cs',
    },
    status: {
      privacyStatus: privacy,
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: (s.publish as { ai_label?: boolean }).ai_label !== false,
    },
  }
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${t.token}`, 'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(bytes.byteLength), 'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify(meta),
  })
  const session = init.headers.get('Location') || ''
  if (!init.ok || !session) {
    const text = (await init.text()).slice(0, 600)
    let data = {}
    try { data = JSON.parse(text) } catch { /* ne JSON */ }
    return { state: 'failed', error: `YouTube nahrání nezaložil: ${apiError({ status: init.status, data, text })}`, retry: init.status >= 500 }
  }
  await init.body?.cancel()

  const up = await call(session, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${t.token}`, 'Content-Type': 'video/mp4' },
    body: bytes,
  }, 120000)
  const id = String(up.data.id || '')
  if (!up.ok || !id) return { state: 'failed', error: `YouTube video nepřijal: ${apiError(up)}`, retry: up.status === 0 || up.status >= 500 }
  return { state: 'done', external_id: id, permalink: `https://www.youtube.com/shorts/${id}` }
}
