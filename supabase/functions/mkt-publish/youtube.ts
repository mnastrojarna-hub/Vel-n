// ===== mkt-publish/youtube.ts =====
// YouTube: video se musí nahrát po bajtech (YouTube si ho z adresy nestáhne). Postup: přihlášení →
// stažení souboru z našeho úložiště → založení nahrání (metadata) → odeslání bajtů. Video na výšku
// do 3 minut zařadí YouTube mezi Shorts samo.
// Adresa založeného nahrání se hned uloží (container_id): po výpadku se nejdřív zeptáme, jak nahrání dopadlo,
// a teprve pak posíláme bajty do STEJNÉHO nahrání — video se tak neobjeví na kanálu dvakrát.
import { apiError, call, publicUrl, type Settings } from '../_shared/mkt/core.ts'
import { youtubeToken } from '../_shared/mkt/net.ts'
import type { Outcome, Post, Save } from './run.ts'

const MAX_BYTES = 180 * 1024 * 1024
const clean = (t: string) => t.replace(/[<>]/g, '')

export async function publishYoutube(s: Settings, p: Post, save: Save): Promise<Outcome> {
  const t = await youtubeToken()
  if (!t.ok) return { state: 'failed', error: t.error }

  const file = await fetch(publicUrl(p.media_path), { signal: AbortSignal.timeout(40000) })
  if (!file.ok) return { state: 'failed', error: `Video se nepodařilo načíst z úložiště (HTTP ${file.status}).`, retry: true }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.byteLength > MAX_BYTES) return { state: 'failed', error: 'Video je pro nahrání na YouTube příliš velké (nad 180 MB).' }

  const done = (id: string): Outcome => ({ state: 'done', external_id: id, permalink: `https://www.youtube.com/shorts/${id}` })
  const auth = { Authorization: `Bearer ${t.token}` }

  let session = p.container_id || ''
  if (session) {
    const st = await call(session, { method: 'PUT', headers: { ...auth, 'Content-Range': `bytes */${bytes.byteLength}` } })
    if (st.ok && st.data.id) return done(String(st.data.id))                    // nahrání se už dokončilo
    if (st.status === 0 || st.status >= 500) return { state: 'pending', container_id: session }
    if (st.status !== 308) { session = ''; await save('') }                     // nahrání vypršelo → založit nové
  }
  if (!session) {
    const init = await startUpload(s, p, t.token, bytes.byteLength)
    if (!init.session) return { state: 'failed', error: init.error, retry: init.retry }
    session = init.session
    await save(session)
  }

  const up = await call(session, { method: 'PUT', headers: { ...auth, 'Content-Type': 'video/mp4' }, body: bytes }, 120000)
  const id = String(up.data.id || '')
  if (up.ok && id) return done(id)
  // výpadek uprostřed: jak to dopadlo, zjistí příští běh dotazem na stejné nahrání
  if (up.status === 0 || up.status === 308 || up.status >= 500) return { state: 'pending', container_id: session }
  return { state: 'failed', error: `YouTube video nepřijal: ${apiError(up)}` }
}

/** Založí nahrání (název, popis, viditelnost, označení AI) a vrátí jeho adresu. */
async function startUpload(s: Settings, p: Post, token: string, size: number): Promise<{ session: string; error: string; retry: boolean }> {
  const cfg = ((s.publish as { youtube?: Record<string, unknown> }).youtube || {})
  const privacy = ['public', 'unlisted', 'private'].includes(String(cfg.privacy)) ? String(cfg.privacy) : 'public'
  const meta = {
    snippet: {
      title: clean(p.title || 'Baba Babu').slice(0, 100),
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
  let init: Response
  try {
    init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify(meta),
      signal: AbortSignal.timeout(25000),
    })
  } catch (e) {
    return { session: '', error: `YouTube neodpovídá: ${String((e as Error).message || e)}`, retry: true }
  }
  const session = init.headers.get('Location') || ''
  const text = (await init.text()).slice(0, 600)
  if (init.ok && session) return { session, error: '', retry: false }
  let data = {}
  try { data = JSON.parse(text) } catch { /* ne JSON */ }
  return { session: '', error: `YouTube nahrání nezaložil: ${apiError({ status: init.status, data, text })}`, retry: init.status >= 500 }
}
