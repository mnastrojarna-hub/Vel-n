// ===== mkt-admin/ads.ts =====
// Zápis do reklam na Facebooku a Instagramu (Marketing API) pro správce kampaní — volá jen server
// (pracovník, úlohy ads_apply / ads_sync), viz index.ts. Token Meta se nikdy nevrací ani nezapisuje.
// Části (body.part):
//   context     (id = act_…) měřicí kód webu, stránka a účet Instagramu, za které reklamy běží (jen čte)
//   set_budget  (id = kampaň, daily_czk) denní rozpočet kampaně
//   set_status  (id = kampaň, to = enabled | paused)
//   image       (id = act_…, name, bytes) nahraje obrázek do knihovny účtu → hash
//   create      (id = act_…, kind = campaign | adset | creative | ad, params) založí část kampaně;
//               kampaň vždy POZASTAVENOU, sestavu a reklamu jen do pozastavené kampaně, odkaz jen na úvodní stránku
//   delete      (id = kampaň) smaže rozdělanou kampaň — jen pozastavenou a mladší 3 hodin (úklid po chybě)
// body.dry = true → jen ověření u Facebooku (validate_only), nic se nezmění; smí i při vypnutém zápisu.
// Ostrý zápis jen když je ve Velínu zapnutý zápis do reklam, režim není „shadow“ a Facebook je ve správci
// kampaní zapnutý (mkt_settings.ads.write_enabled / mode / meta_ads.enabled — mění jen majitel).
import { call, env } from '../_shared/mkt/core.ts';
import { graph } from '../_shared/mkt/net.ts';
import { clean, get, list, row, str } from './mediaLib.ts';
import { findPixel } from './conv.ts';
const HOME = /^https:\/\/(www\.)?motogo24\.cz\/?$/i;
const ACT = /^act_\d{3,30}$/, NUM = /^\d{5,30}$/;
const EDGE = {
  campaign: 'campaigns',
  adset: 'adsets',
  creative: 'adcreatives',
  ad: 'ads'
};
const ALLOW = {
  campaign: [
    'name',
    'objective',
    'special_ad_categories',
    'buying_type',
    'daily_budget',
    'bid_strategy'
  ],
  adset: [
    'name',
    'campaign_id',
    'optimization_goal',
    'billing_event',
    'is_dynamic_creative',
    'targeting',
    'destination_type',
    'promoted_object'
  ],
  creative: [
    'name',
    'url_tags',
    'object_story_spec',
    'asset_feed_spec'
  ],
  ad: [
    'name',
    'adset_id',
    'creative'
  ]
};
const OFF = 'Zápis do reklam na Facebooku je ve Velínu vypnutý.';
const bad = (error)=>({
    success: false,
    error
  });
const fail = (error, extra = {})=>({
    success: true,
    ok: false,
    error,
    ...extra
  });
function writeOn(s) {
  const a = s.ads;
  return a.write_enabled === true && str(a.mode || 'shadow') !== 'shadow' && row(a.meta_ads).enabled === true;
}
/** Denní rozpočet jedné kampaně nesmí být nad denním stropem útraty z Velínu (hlavní pojistky hlídá pracovník). */ function overCap(s, czk) {
  const cap = Number(s.ads.daily_cap_czk) || 0;
  return cap > 0 && czk > cap;
}
/** Důvod chyby tak, jak ho Facebook vysvětluje člověku (bez tokenu). */ function why(r) {
  const e = row(r.data.error);
  const t = [
    str(e.error_user_title),
    str(e.error_user_msg)
  ].filter(Boolean).join(': ');
  const code = [
    e.code,
    e.error_subcode
  ].filter((x)=>x != null).join('/');
  return clean(`${t || str(e.message) || r.text || `HTTP ${r.status}`}${code ? ` (kód ${code})` : ''}`).slice(0, 600);
}
async function post(s, path, token, params, dry = false) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params))if (v != null) body.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  if (dry) body.set('execution_options', '["validate_only"]');
  body.set('access_token', token);
  const r = await call(graph(s, path), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body
  }, 60000);
  return {
    ok: r.ok,
    data: r.data,
    error: r.ok ? '' : why(r)
  };
}
/** Všechny odkazy v podkladu reklamy smí vést jen na úvodní stránku. */ function linksHome(v) {
  if (Array.isArray(v)) return v.every(linksHome);
  if (!v || typeof v !== 'object') return true;
  return Object.entries(v).every(([k, x])=>[
      'link',
      'website_url'
    ].includes(k) ? HOME.test(str(x)) : linksHome(x));
}
async function context(s, token, id) {
  const pixel = await findPixel(s, token);
  const fixed = str(row(s.publish.facebook).page_id);
  let page = /^\d{3,30}$/.test(fixed) ? fixed : '';
  if (!page) {
    const r = await get(s, 'me/accounts?fields=id&limit=10', token);
    page = r.ok ? str(list(r.data.data)[0]?.id) : '';
  }
  const ig = page ? await get(s, `${page}?fields=instagram_business_account{id}`, token) : null;
  const acc = await get(s, `${id}?fields=currency,account_status`, token);
  if (!acc.ok) return fail(acc.error);
  return {
    success: true,
    ok: true,
    pixel_id: pixel.id,
    page_id: page,
    ig_id: ig?.ok ? str(row(ig.data.instagram_business_account).id) : '',
    currency: str(acc.data.currency)
  };
}
export async function metaAds(s, body) {
  const token = env('MKT_META_TOKEN');
  if (!token) return fail('Chybí token Facebooku (Supabase → Edge Functions → Secrets → MKT_META_TOKEN).', {
    missing: true
  });
  const part = str(body.part), id = str(body.id), dry = body.dry === true;
  if (part === 'context') return ACT.test(id) ? await context(s, token, id) : bad('invalid_id');
  if (![
    'set_budget',
    'set_status',
    'image',
    'create',
    'delete'
  ].includes(part)) return bad('unknown_part');
  if (!dry && !writeOn(s)) return fail(OFF, {
    off: true
  });
  if (part === 'set_budget' || part === 'set_status') {
    if (!NUM.test(id)) return bad('invalid_id');
    const czk = Math.round(Number(body.daily_czk)), to = str(body.to);
    if (part === 'set_budget' && !(czk >= 20 && czk <= 100000)) return bad('invalid_budget');
    if (part === 'set_budget' && overCap(s, czk)) return fail('Denní rozpočet kampaně je nad denním stropem útraty.');
    if (part === 'set_status' && ![
      'enabled',
      'paused'
    ].includes(to)) return bad('invalid_status');
    const r = await post(s, id, token, part === 'set_budget' ? {
      daily_budget: czk * 100
    } : {
      status: to === 'enabled' ? 'ACTIVE' : 'PAUSED'
    }, dry);
    return r.ok ? {
      success: true,
      ok: true,
      dry
    } : fail(r.error);
  }
  if (part === 'delete') {
    if (!NUM.test(id) || dry) return bad('invalid_id');
    const c = await get(s, `${id}?fields=status,created_time`, token);
    if (!c.ok) return fail(c.error);
    const age = Date.now() - Date.parse(str(c.data.created_time));
    if (str(c.data.status) !== 'PAUSED' || !(age >= 0 && age < 3 * 3600 * 1000)) return fail('Smazat jde jen pozastavenou kampaň založenou v posledních třech hodinách.');
    const r = await post(s, id, token, {
      status: 'DELETED'
    });
    return r.ok ? {
      success: true,
      ok: true
    } : fail(r.error);
  }
  if (!ACT.test(id)) return bad('invalid_id');
  if (part === 'image') {
    const bytes = str(body.bytes), name = str(body.name).replace(/[^\w.-]+/g, '_').slice(0, 90) || 'banner.jpg';
    if (dry || bytes.length < 2000 || bytes.length > 6_000_000 || !/^[A-Za-z0-9+/=]+$/.test(bytes)) return bad('invalid_image');
    const r = await post(s, `${id}/adimages`, token, {
      bytes,
      name
    });
    const hash = str(Object.values(row(r.data.images)).map(row)[0]?.hash);
    return r.ok && hash ? {
      success: true,
      ok: true,
      hash
    } : fail(r.ok ? 'Facebook obrázek přijal, ale nevrátil jeho označení.' : r.error);
  }
  // create
  const kind = str(body.kind), src = row(body.params);
  if (!EDGE[kind]) return bad('invalid_kind');
  if (dry && kind !== 'campaign') return bad('dry_campaign_only');
  const params = {};
  for (const k of ALLOW[kind])if (src[k] != null) params[k] = src[k];
  if (kind === 'campaign') {
    params.status = 'PAUSED';
    const czk = Number(params.daily_budget) / 100;
    if (!(czk >= 50 && czk <= 20000) || overCap(s, czk)) return fail('Denní rozpočet kampaně je mimo povolené rozmezí nebo nad denním stropem útraty.');
  } else if (kind === 'creative') {
    if (!linksHome(params)) return fail('Reklamy smí vést jen na úvodní stránku motogo24.cz.');
  } else {
    params.status = 'ACTIVE';
    const parent = kind === 'adset' ? str(params.campaign_id) : str(params.adset_id);
    if (!NUM.test(parent)) return bad('invalid_parent');
    const c = await get(s, kind === 'adset' ? `${parent}?fields=status` : `${parent}?fields=campaign{status}`, token);
    const st = kind === 'adset' ? str(c.data.status) : str(row(c.data.campaign).status);
    if (!c.ok || st !== 'PAUSED') return fail(c.ok ? 'Části kampaně jde zakládat jen do pozastavené kampaně.' : c.error);
  }
  const r = await post(s, `${id}/${EDGE[kind]}`, token, params, dry);
  if (!r.ok) return fail(r.error);
  return dry ? {
    success: true,
    ok: true,
    dry: true
  } : str(r.data.id) ? {
    success: true,
    ok: true,
    id: str(r.data.id)
  } : fail('Facebook nevrátil číslo založené části.');
}
