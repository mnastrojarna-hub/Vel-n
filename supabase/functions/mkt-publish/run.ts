// ===== mkt-publish/run.ts =====
// Jeden běh publikace. Každá síť vrací: done (zveřejněno), pending (zpracovává se — přijde na řadu znovu
// za ~90 s) nebo failed (s důvodem pro obsluhu). Po zveřejnění všech příspěvků dílu se díl označí „published“.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { type Row, type Settings } from '../_shared/mkt/core.ts'
import { publishInstagram } from './instagram.ts'
import { publishFacebook } from './facebook.ts'
import { publishYoutube } from './youtube.ts'

export type Post = {
  id: string; episode_id: string | null; network: string; title: string; caption: string
  media_path: string; thumb_path: string | null; attempts: number; container_id: string | null
  external_id: string | null; publish_at: string
}
export type Outcome =
  | { state: 'done'; external_id: string; permalink?: string }
  | { state: 'pending'; container_id: string }
  | { state: 'failed'; error: string; retry?: boolean }

const MAX_ATTEMPTS = 3
const STUCK_MS = 45 * 60_000   // rozpracované nahrání, které se do 45 minut nedokončí, končí chybou
const RUN_MS = 90_000          // po této době si běh nebere další příspěvek (zbytek vezme příští)

/** Zapíše rozpracované nahrání HNED, jak je známé — když běh spadne, příští naváže a nenahraje video podruhé. */
export type Save = (containerId: string) => Promise<void>

export async function runPublish(sb: SupabaseClient, s: Settings): Promise<Row> {
  const t0 = Date.now()
  const out: Row[] = []
  const seen = new Set<string>()
  // Příspěvky se berou po jednom: kdyby si jich běh vzal víc najednou, ty čekající by si mezitím mohl vzít jiný běh.
  while (Date.now() - t0 < RUN_MS && out.length < 6) {
    const { data, error } = await sb.rpc('mkt_claim_due_posts', { p_limit: 1 })
    if (error) return { success: false, error: 'claim_failed', detail: error.message, posts: out }
    const p = ((data || []) as Post[])[0]
    if (!p || seen.has(p.id)) break
    seen.add(p.id)
    const save: Save = async (containerId) => {
      p.container_id = containerId || null
      await sb.from('mkt_posts').update({ container_id: containerId || null, updated_at: new Date().toISOString() }).eq('id', p.id)
    }
    let o: Outcome
    try {
      const cfg = ((s.publish as Record<string, Row>)[p.network] || {}) as Row
      if (cfg.enabled !== true) o = { state: 'failed', error: 'Síť není ve Velínu zapnutá (Marketing → Sítě).' }
      else if (!p.media_path) o = { state: 'failed', error: 'Příspěvek nemá video.' }
      else if (p.network === 'instagram') o = await publishInstagram(s, p, save)
      else if (p.network === 'facebook') o = await publishFacebook(s, p, save)
      else if (p.network === 'youtube') o = await publishYoutube(s, p, save)
      else o = { state: 'failed', error: `Neznámá síť: ${p.network}` }
    } catch (e) {
      o = { state: 'failed', error: String((e as Error).message || e).slice(0, 300), retry: true }
    }
    if (o.state === 'pending' && Date.now() - Date.parse(p.publish_at) > STUCK_MS) {
      o = { state: 'failed', error: 'Zpracování videa na síti se do 45 minut nedokončilo.' }
    }
    const now = new Date().toISOString()
    if (o.state === 'done') {
      await sb.from('mkt_posts').update({ status: 'published', external_id: o.external_id, permalink: o.permalink ?? null,
        error: null, published_at: now, updated_at: now }).eq('id', p.id)
      if (p.episode_id) await closeEpisode(sb, p.episode_id)
    } else if (o.state === 'pending') {
      await sb.from('mkt_posts').update({ container_id: o.container_id, error: null, updated_at: now }).eq('id', p.id)
    } else {
      // přechodná chyba (síť, limit) se zkusí znovu při dalším běhu, nejvýš MAX_ATTEMPTS×
      const again = o.retry === true && p.attempts < MAX_ATTEMPTS
      await sb.from('mkt_posts').update({ status: again ? 'scheduled' : 'failed', container_id: again ? p.container_id : null,
        error: o.error, updated_at: now,
        // další pokus až za chvíli — ať si ho tento běh nevezme hned znovu
        ...(again ? { publish_at: new Date(Date.now() + 4 * 60_000).toISOString() } : {}) }).eq('id', p.id)
      if (!again && p.episode_id) await closeEpisode(sb, p.episode_id)   // zbylé sítě už mohly vyjít
    }
    out.push({ id: p.id, network: p.network, state: o.state, error: o.state === 'failed' ? o.error : undefined })
  }
  return { success: true, processed: out.length, posts: out }
}

/** Díl je „published“, když už žádný jeho příspěvek nečeká a aspoň jeden vyšel. */
async function closeEpisode(sb: SupabaseClient, episodeId: string): Promise<void> {
  const { data } = await sb.from('mkt_posts').select('status').eq('episode_id', episodeId)
  const st = ((data || []) as { status: string }[]).map((r) => r.status)
  if (st.some((x) => x === 'scheduled' || x === 'publishing')) return
  if (st.includes('published')) {
    await sb.from('mkt_episodes').update({ status: 'published', updated_at: new Date().toISOString() })
      .eq('id', episodeId).eq('status', 'scheduled')
  }
}
