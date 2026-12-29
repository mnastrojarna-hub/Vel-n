// Co v Marketingu čeká na člověka — JEDINÝ výpočet pro Přehled, čísla u záložek i odznak v menu.
// Jedna věc k vyřešení = jedna položka: díl (i když mu selhalo víc sítí), návrh změny, nová kampaň.
import { supabase } from '../../lib/supabase'
import { isMissing } from '../accounting/bank/bankApi'
import { launchState, NETWORKS } from './mktCamp'
import { loadLaunches } from './mktApi'

const EP_TODO = {
  script_review: 'Scénář ke schválení', images_review: 'Obrázky scén ke schválení', video_review: 'Video ke schválení',
  approved: 'Schváleno — naplánovat zveřejnění', failed: 'Výroba se zastavila — zkusit znovu',
}
const OWNER_ONLY = ['script_review', 'images_review', 'video_review']   // schvaluje majitel

/** Příspěvky dílu → kde zveřejnění selhalo a jestli selhalo úplně všude. */
export function postTrouble(posts) {
  const live = (posts || []).filter(p => p.status !== 'canceled'), bad = live.filter(p => p.status === 'failed')
  return { failed: bad.map(p => p.network), all: bad.length > 0 && bad.length === live.length }
}
const nets = (list) => list.map(n => NETWORKS[n] || n).join(', ')
/** Co s dílem udělat (nebo null, když nic nečeká). `posts` = příspěvky tohoto dílu. */
export function episodeTodo(e, posts) {
  if (EP_TODO[e.status]) return EP_TODO[e.status]
  if (e.status !== 'scheduled' && e.status !== 'published') return null
  const t = postTrouble(posts)
  return t.all ? 'Zveřejnění se nepovedlo na žádné síti' : t.failed.length ? `Zveřejnění se nepovedlo: ${nets(t.failed)}` : null
}
export const byEpisode = (posts) => (posts || []).reduce((m, p) => { if (p.episode_id) (m[p.episode_id] ||= []).push(p); return m }, {})

async function read(make) {
  try {
    const { data, error, status } = await make()
    if (!error) return { data: data || [] }
    return isMissing(error, status) ? { data: [] } : { data: [], error: error.message || error.code || 'error' }
  } catch (e) { return { data: [], error: e?.message || 'network' } }
}

/**
 * → { total, items, error }. Položka = { key, tab, pohled?, dil?, title, what, n, bad, owner }.
 * Bez nasazené databázové části vrací 0 a nic nehlásí; `error` = něco se nepodařilo načíst (nula pak nic neznamená).
 * superadmin: false = bez položek, o kterých rozhoduje jen majitel (schvalování dílů, změny kampaní, nové kampaně).
 */
export async function loadMktTodo({ superadmin = true } = {}) {
  const [eps, posts, props, builds] = await Promise.all([
    read(() => supabase.from('mkt_episodes').select('id, number, title, seed, status, updated_at').in('status', [...Object.keys(EP_TODO), 'scheduled', 'published']).order('created_at', { ascending: false }).limit(400)),
    read(() => supabase.from('mkt_posts').select('id, episode_id, network, title, status').order('publish_at', { ascending: false }).limit(1000)),
    read(() => supabase.from('mkt_ad_proposals').select('id').eq('status', 'proposed').limit(1000)),
    read(() => supabase.from('mkt_ad_builds').select('id, name, status, campaign_id, created_at').in('status', ['draft', 'failed', 'built']).order('created_at')),
  ])
  const launches = builds.data.some(b => b.status === 'built') ? await loadLaunches(builds.data) : { ok: true, data: { enables: [], snaps: [] } }
  const items = [], group = byEpisode(posts.data)
  for (const e of eps.data) {
    if (!superadmin && OWNER_ONLY.includes(e.status)) continue
    const what = episodeTodo(e, group[e.id])
    if (what) items.push({ key: `e${e.id}`, tab: 'videa', dil: e.id, title: `${e.number ? `Díl ${e.number}` : 'Díl'} — ${e.title || e.seed || 'bez názvu'}`, what, n: 1, bad: e.status === 'failed' || ['scheduled', 'published'].includes(e.status) })
  }
  for (const p of posts.data) if (!p.episode_id && p.status === 'failed') items.push({ key: `p${p.id}`, tab: 'videa', pohled: 'prispevky', title: p.title || 'Příspěvek', what: `Zveřejnění se nepovedlo: ${nets([p.network])}`, n: 1, bad: true })
  if (superadmin && props.data.length) items.push({ key: 'props', tab: 'kampane', kotva: 'navrhy', title: 'Návrhy změn kampaní', what: 'Rozhodnout, co se má změnit', n: props.data.length })
  if (superadmin && launches.ok) {
    for (const b of builds.data) {
      const st = b.status === 'built' ? launchState(b, launches.data.enables, launches.data.snaps).state : null
      if (b.status === 'built' && st !== 'ready') continue
      items.push({ key: `b${b.id}`, tab: 'kampane', kotva: 'nove', title: `Nová kampaň — ${b.name}`, n: 1, owner: true, bad: b.status === 'failed',
        what: b.status === 'draft' ? 'Zkontrolovat a založit (založí se pozastavená)' : b.status === 'failed' ? 'Založení se nepovedlo — opravit nebo zahodit' : 'Založená a pozastavená — čeká na spuštění' })
    }
  }
  const error = [eps, posts, props, builds].find(r => r.error)?.error || (launches.ok ? null : launches.code) || null
  return { total: items.reduce((a, x) => a + x.n, 0), items, error }
}
/** Součet pro jednu záložku (stejná čísla jako v Přehledu). */
export const todoCount = (todo, tab) => (todo?.items || []).filter(x => x.tab === tab).reduce((a, x) => a + x.n, 0)
