// ===== mkt-admin/media.ts =====
// Podklady z Facebooku pro zálohu (jen čtení): příspěvky stránky a obrázky / texty reklam z reklamních
// účtů Meta. Vrací po stránkách adresy obrázků a texty — BEZ tokenu; obrázky stahuje a balí pracovník
// do neveřejného úložiště. Volat smí jen server (pracovník), viz index.ts.
// Části (body.part): pages | posts (id = stránka) | accounts | adimages | adcreatives (id = act_…); body.after = další stránka.
import { apiError, call, env, type Row, type Settings } from '../_shared/mkt/core.ts'
import { graph } from '../_shared/mkt/net.ts'

const list = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : [])
const row = (v: unknown): Row => (v && typeof v === 'object' ? (v as Row) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const uniq = (a: unknown[]): string[] => [...new Set(a.map(str).filter((u) => /^https:\/\//.test(u)))]
/** Z hlášení chyby pryč vše, co by mohlo nést token (adresa dotazu, samotný token). */
export const clean = (t: string): string => t.replace(/access_token=[^&\s"')]+/g, 'access_token=…').replace(/\bEA[A-Za-z0-9_-]{20,}/g, '…').slice(0, 300)

type Got = { ok: boolean; data: Row; error: string }
async function get(s: Settings, path: string, token: string, after = ''): Promise<Got> {
  const q = `${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}${after ? `&after=${encodeURIComponent(after)}` : ''}`
  const r = await call(graph(s, q))
  return { ok: r.ok, data: r.data, error: r.ok ? '' : clean(apiError(r)) }
}
/** Další stránka je jen tam, kde ji Graph API ohlásí odkazem „next“. */
const next = (d: Row): string | null => (row(d.paging).next ? str(row(row(d.paging).cursors).after) || null : null)
const page = (r: Got, items: Row[]): Row => (r.ok ? { success: true, ok: true, items, next: next(r.data) } : { success: true, ok: false, error: r.error })

const POST_FIELDS = 'id,created_time,message,permalink_url,full_picture,attachments{media_type,type,media,subattachments{media_type,type,media}}'
const CREATIVE_FIELDS = 'id,name,title,body,status,object_type,call_to_action_type,image_url,thumbnail_url,object_story_spec'

function postRow(p: Row): Row {
  const atts = list(row(p.attachments).data), pics: unknown[] = []
  for (const a of atts) {
    const subs = list(row(a.subattachments).data)
    for (const x of subs.length ? subs : [a]) pics.push(row(row(x.media).image).src)
  }
  const images = uniq(pics)
  return { id: str(p.id), created: str(p.created_time), text: str(p.message), link: str(p.permalink_url),
    kind: str(atts[0]?.media_type || atts[0]?.type), images: images.length ? images : uniq([p.full_picture]) }
}
function creativeRow(c: Row): Row {
  const spec = row(c.object_story_spec), ld = row(spec.link_data), vd = row(spec.video_data)
  const pics = uniq([c.image_url, ld.picture, vd.image_url, ...list(ld.child_attachments).map((x) => x.picture)])
  return { id: str(c.id), name: str(c.name), status: str(c.status), type: str(c.object_type),
    title: str(c.title || ld.name || vd.title), body: str(c.body || ld.message || vd.message), description: str(ld.description),
    link: str(ld.link || row(row(vd.call_to_action).value).link), cta: str(c.call_to_action_type || row(ld.call_to_action).type),
    images: pics.length ? pics : uniq([c.thumbnail_url]) }
}

export async function metaMedia(s: Settings, body: Row): Promise<Row> {
  const token = env('MKT_META_TOKEN')
  if (!token) return { success: true, ok: false, missing: true, error: 'Chybí token Facebooku (Supabase → Edge Functions → Secrets → MKT_META_TOKEN).' }
  const part = str(body.part), id = str(body.id), after = str(body.after).slice(0, 600)
  if (id && !/^(act_)?\d{3,30}$/.test(id)) return { success: false, error: 'invalid_id' }

  if (part === 'pages') {   // stránka z Velínu (Sítě), jinak všechny stránky přiřazené tokenu
    const fixed = str(row((s.publish as Row).facebook).page_id)
    const r = await get(s, fixed && /^\d{3,30}$/.test(fixed) ? `${fixed}?fields=id,name` : 'me/accounts?fields=id,name&limit=100', token)
    return page(r, (r.data.data ? list(r.data.data) : [r.data]).map((p) => ({ id: str(p.id), name: str(p.name) })).filter((p) => p.id))
  }
  if (part === 'accounts') {
    const r = await get(s, 'me/adaccounts?fields=account_id,name&limit=100', token, after)
    return page(r, list(r.data.data).map((a) => ({ id: `act_${str(a.account_id)}`, name: str(a.name) })).filter((a) => a.id !== 'act_'))
  }
  if (!id) return { success: false, error: 'missing_id' }
  if (part === 'posts') {   // příspěvky čte token stránky; když ho Facebook nevydá, zkusí se uložený token
    const pt = await get(s, `${id}?fields=access_token`, token)
    const r = await get(s, `${id}/published_posts?fields=${POST_FIELDS}&limit=25`, str(pt.data.access_token) || token, after)
    return page(r, list(r.data.data).map(postRow))
  }
  if (part === 'adimages') {
    const r = await get(s, `${id}/adimages?fields=hash,name,url,permalink_url,width,height,created_time,status&limit=100`, token, after)
    return page(r, list(r.data.data).map((a) => ({ hash: str(a.hash), name: str(a.name), url: uniq([a.url, a.permalink_url])[0] || '',
      width: Number(a.width) || null, height: Number(a.height) || null, created: str(a.created_time), status: str(a.status) })))
  }
  if (part === 'adcreatives') {
    const r = await get(s, `${id}/adcreatives?fields=${CREATIVE_FIELDS}&thumbnail_width=1080&thumbnail_height=1080&limit=25`, token, after)
    return page(r, list(r.data.data).map(creativeRow))
  }
  return { success: false, error: 'unknown_part' }
}
