// ===== mkt-publish/metrics.ts =====
// Denní čísla zveřejněných příspěvků (posledních 60 dní) → mkt_post_metrics (jeden řádek na příspěvek a den).
// Metriky se u Mety žádají po jedné a chyba jedné metriky nevadí — názvy se u Mety často mění.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { call, env, type Row, type Settings } from '../_shared/mkt/core.ts'
import { graph, youtubeToken } from '../_shared/mkt/net.ts'
import { pageToken } from './facebook.ts'

type Pub = { id: string; network: string; external_id: string }
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v))

export async function runMetrics(sb: SupabaseClient, s: Settings): Promise<Row> {
  const since = new Date(Date.now() - 60 * 86400_000).toISOString()
  const { data } = await sb.from('mkt_posts').select('id, network, external_id')
    .eq('status', 'published').gte('published_at', since).not('external_id', 'is', null).limit(200)
  const posts = (data || []) as Pub[]
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date())
  let saved = 0
  const yt = posts.filter((p) => p.network === 'youtube')
  const rows: Row[] = []

  if (yt.length) {
    const t = await youtubeToken()
    if (t.ok) {
      for (let i = 0; i < yt.length; i += 50) {
        const ids = yt.slice(i, i + 50).map((p) => p.external_id).join(',')
        const r = await call(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids}`, {
          headers: { Authorization: `Bearer ${t.token}` },
        })
        for (const it of ((r.data.items as { id: string; statistics?: Row }[]) || [])) {
          const p = yt.find((x) => x.external_id === it.id)
          if (!p) continue
          rows.push({ post_id: p.id, day, views: num(it.statistics?.viewCount), likes: num(it.statistics?.likeCount),
            comments: num(it.statistics?.commentCount), raw: it.statistics ?? {} })
        }
      }
    }
  }

  const token = env('MKT_META_TOKEN')
  if (token) {
    for (const p of posts.filter((x) => x.network === 'instagram')) {
      const raw: Row = {}
      for (const m of ['views', 'reach', 'likes', 'comments', 'shares', 'saved', 'ig_reels_avg_watch_time']) {
        const r = await call(graph(s, `${p.external_id}/insights?metric=${m}&access_token=${encodeURIComponent(token)}`))
        const v = ((r.data.data as { values?: { value?: unknown }[] }[]) || [])[0]?.values?.[0]?.value
        if (r.ok && v !== undefined) raw[m] = v
      }
      if (Object.keys(raw).length) {
        rows.push({ post_id: p.id, day, views: num(raw.views), reach: num(raw.reach), likes: num(raw.likes),
          comments: num(raw.comments), shares: num(raw.shares), saves: num(raw.saved),
          watch_s: num(raw.ig_reels_avg_watch_time) === null ? null : Number(raw.ig_reels_avg_watch_time) / 1000, raw })
      }
    }
    const fb = posts.filter((x) => x.network === 'facebook')
    const pageId = String(((s.publish as { facebook?: { page_id?: string } }).facebook?.page_id) || '')
    const pt = fb.length && pageId ? await pageToken(s, pageId) : { token: '' }
    for (const p of pt.token ? fb : []) {
      const raw: Row = {}
      for (const m of ['fb_reels_total_plays', 'blue_reels_play_count', 'post_video_avg_time_watched', 'post_video_social_actions']) {
        const r = await call(graph(s, `${p.external_id}/video_insights?metric=${m}&access_token=${encodeURIComponent(pt.token)}`))
        const v = ((r.data.data as { values?: { value?: unknown }[] }[]) || [])[0]?.values?.[0]?.value
        if (r.ok && v !== undefined) raw[m] = v
      }
      if (Object.keys(raw).length) {
        const soc = (raw.post_video_social_actions || {}) as Record<string, unknown>
        rows.push({ post_id: p.id, day, views: num(raw.fb_reels_total_plays ?? raw.blue_reels_play_count),
          comments: num(soc.COMMENT), shares: num(soc.SHARE),
          watch_s: num(raw.post_video_avg_time_watched) === null ? null : Number(raw.post_video_avg_time_watched) / 1000, raw })
      }
    }
  }

  if (rows.length) {
    const { error } = await sb.from('mkt_post_metrics').upsert(rows.map((r) => ({ ...r, fetched_at: new Date().toISOString() })),
      { onConflict: 'post_id,day' })
    if (!error) saved = rows.length
  }
  return { success: true, posts: posts.length, saved }
}
