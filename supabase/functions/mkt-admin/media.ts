// ===== mkt-admin/media.ts =====
// Podklady z Facebooku pro zálohu (jen čtení): příspěvky stránky a obrázky / texty reklam z reklamních
// účtů Meta. Vrací po stránkách adresy obrázků a texty — BEZ tokenu; obrázky stahuje a balí pracovník
// do neveřejného úložiště. Volat smí jen server (pracovník), viz index.ts.
// Části (body.part): pages | posts (id = stránka; body.until = starší než) | accounts | adimages | adcreatives (id = act_…);
// přehled kampaní, výkon a Instagram viz mediaStats.ts. body.after = další stránka.
import { env } from '../_shared/mkt/core.ts';
import { firstOk, get, list, page, row, str, uniq } from './mediaLib.ts';
import { metaStats, STAT_PARTS } from './mediaStats.ts';
export { clean } from './mediaLib.ts';
const POST_FIELDS = 'id,created_time,message,permalink_url,full_picture,attachments{media_type,type,media,subattachments{media_type,type,media}}';
/** Ohlas příspěvku (reakce, komentáře, sdílení); když ho Facebook nevydá, čte se příspěvek bez něj. */ const POST_ENGAGE = ',shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
const CREATIVE_FIELDS = 'id,name,title,body,status,object_type,call_to_action_type,image_url,thumbnail_url,object_story_spec';
function postRow(p) {
  const atts = list(row(p.attachments).data), pics = [];
  for (const a of atts){
    const subs = list(row(a.subattachments).data);
    for (const x of subs.length ? subs : [
      a
    ])pics.push(row(row(x.media).image).src);
  }
  const images = uniq(pics);
  const n = (v)=>v == null ? null : Number(v) || 0;
  return {
    id: str(p.id),
    created: str(p.created_time),
    text: str(p.message),
    link: str(p.permalink_url),
    kind: str(atts[0]?.media_type || atts[0]?.type),
    images: images.length ? images : uniq([
      p.full_picture
    ]),
    reactions: n(row(row(p.reactions).summary).total_count),
    comments: n(row(row(p.comments).summary).total_count),
    shares: n(row(p.shares).count)
  };
}
function creativeRow(c) {
  const spec = row(c.object_story_spec), ld = row(spec.link_data), vd = row(spec.video_data);
  const pics = uniq([
    c.image_url,
    ld.picture,
    vd.image_url,
    ...list(ld.child_attachments).map((x)=>x.picture)
  ]);
  return {
    id: str(c.id),
    name: str(c.name),
    status: str(c.status),
    type: str(c.object_type),
    title: str(c.title || ld.name || vd.title),
    body: str(c.body || ld.message || vd.message),
    description: str(ld.description),
    link: str(ld.link || row(row(vd.call_to_action).value).link),
    cta: str(c.call_to_action_type || row(ld.call_to_action).type),
    images: pics.length ? pics : uniq([
      c.thumbnail_url
    ])
  };
}
export async function metaMedia(s, body) {
  const token = env('MKT_META_TOKEN');
  if (!token) return {
    success: true,
    ok: false,
    missing: true,
    error: 'Chybí token Facebooku (Supabase → Edge Functions → Secrets → MKT_META_TOKEN).'
  };
  const part = str(body.part), id = str(body.id), after = str(body.after).slice(0, 4000);
  if (id && !/^(act_)?\d{3,30}$/.test(id)) return {
    success: false,
    error: 'invalid_id'
  };
  if (STAT_PARTS.has(part)) return metaStats(s, token, part, id, after, body);
  if (part === 'pages') {
    const fixed = str(row(s.publish.facebook).page_id);
    const r = await get(s, fixed && /^\d{3,30}$/.test(fixed) ? `${fixed}?fields=id,name` : 'me/accounts?fields=id,name&limit=100', token);
    return page(r, (r.data.data ? list(r.data.data) : [
      r.data
    ]).map((p)=>({
        id: str(p.id),
        name: str(p.name)
      })).filter((p)=>p.id));
  }
  if (part === 'accounts') {
    const q = 'me/adaccounts?limit=100&fields=account_id,name';
    const { r, variant } = await firstOk(s, [
      `${q},currency,amount_spent,account_status,created_time`,
      q
    ], token, after, Number(body.variant) || 0);
    return page(r, list(r.data.data).map((a)=>({
        id: `act_${str(a.account_id)}`,
        name: str(a.name),
        currency: str(a.currency),
        spent: str(a.amount_spent),
        status: str(a.account_status),
        created: str(a.created_time)
      })).filter((a)=>a.id !== 'act_'), {
      variant
    });
  }
  if (!id) return {
    success: false,
    error: 'missing_id'
  };
  if (part === 'posts') {
    const pt = await get(s, `${id}?fields=access_token`, token);
    const until = /^\d{9,11}$/.test(str(body.until)) ? `&until=${str(body.until)}` : '';
    const base = `${id}/published_posts?limit=25${until}&fields=${POST_FIELDS}`;
    const { r, variant } = await firstOk(s, [
      base + POST_ENGAGE,
      base
    ], str(pt.data.access_token) || token, after, Number(body.variant) || 0);
    return page(r, list(r.data.data).map(postRow), {
      variant
    });
  }
  if (part === 'adimages') {
    const r = await get(s, `${id}/adimages?fields=hash,name,url,permalink_url,width,height,created_time,status&limit=100`, token, after);
    return page(r, list(r.data.data).map((a)=>({
        hash: str(a.hash),
        name: str(a.name),
        url: uniq([
          a.url,
          a.permalink_url
        ])[0] || '',
        width: Number(a.width) || null,
        height: Number(a.height) || null,
        created: str(a.created_time),
        status: str(a.status)
      })));
  }
  if (part === 'adcreatives') {
    const r = await get(s, `${id}/adcreatives?fields=${CREATIVE_FIELDS}&thumbnail_width=1080&thumbnail_height=1080&limit=25`, token, after);
    return page(r, list(r.data.data).map(creativeRow));
  }
  return {
    success: false,
    error: 'unknown_part'
  };
}
