// ===== mkt-admin/mediaStats.ts =====
// Přehled reklam Meta a Instagramu pro zálohu (jen čtení) — volá se z media.ts, tedy jen ze serveru:
//   campaigns | adsets | ads (id = act_…)      kampaně, sestavy a reklamy včetně archivovaných
//   insights (id = act_…, body.view)           výkon za celou dostupnou dobu: month (kampaň × měsíc), ad (reklama),
//                                              region, agegender, placement (kampaň × kraj / věk a pohlaví / umístění),
//                                              day (kampaň × den; body.from / body.to = období RRRR-MM-DD),
//                                              ad_day (reklama × den — útrata po bannerech)
//   customconversions | adspixels | customaudiences (id = act_…)   měření: vlastní konverze, měřicí kódy webu, okruhy lidí
//   pixel_stats (id = měřicí kód)               které události web měřicímu kódu poslal (Facebook drží jen poslední týdny)
//   ig (id = stránka)                          účet Instagramu připojený ke stránce
//   ig_media (id = účet Instagramu)            příspěvky Instagramu
//   ig_insights (body.ids)                     ohlas příspěvků Instagramu (dosah, uložení, sdílení, zhlédnutí)
// Řádky se vrací tak, jak je dává Graph API (jen vyžádaná pole), BEZ tokenu. Co Facebook v plné podobě
// nevydá, čte se v užší (body.variant = kterou podobou se četla první stránka).
import { firstOk, get, list, page, row, str, uniq } from './mediaLib.ts';
export const STAT_PARTS = new Set([
  'campaigns',
  'adsets',
  'ads',
  'insights',
  'ig',
  'ig_media',
  'ig_insights',
  'customconversions',
  'adspixels',
  'customaudiences',
  'pixel_stats'
]);
const LONG = 60000 // výkon za celou dobu počítá Facebook déle
;
const ST_CAMPAIGN = [
  'ACTIVE',
  'PAUSED',
  'ARCHIVED',
  'IN_PROCESS',
  'WITH_ISSUES'
];
const ST_ADSET = [
  ...ST_CAMPAIGN,
  'CAMPAIGN_PAUSED'
];
const ST_AD = [
  ...ST_ADSET,
  'ADSET_PAUSED',
  'PENDING_REVIEW',
  'DISAPPROVED',
  'PREAPPROVED',
  'PENDING_BILLING_INFO'
];
const json = (v)=>encodeURIComponent(JSON.stringify(v));
const STRUCT = {
  campaigns: {
    st: ST_CAMPAIGN,
    limit: 100,
    fields: 'id,name,objective,status,effective_status,created_time,start_time,stop_time,daily_budget,lifetime_budget,buying_type,bid_strategy'
  },
  adsets: {
    st: ST_ADSET,
    limit: 50,
    fields: 'id,name,campaign_id,status,effective_status,created_time,start_time,end_time,daily_budget,lifetime_budget,optimization_goal,billing_event,bid_strategy,destination_type,promoted_object,targeting'
  },
  ads: {
    st: ST_AD,
    limit: 100,
    fields: 'id,name,campaign_id,adset_id,status,effective_status,created_time,creative{id}'
  }
};
/** Měření účtu: co se měří a na koho se cílí připomínání. Když Facebook plnou podobu nevydá, čte se jen název. */ const MEASURE = {
  customconversions: 'id,name,custom_event_type,rule,pixel{id,name},creation_time,last_fired_time,is_archived',
  adspixels: 'id,name,creation_time,last_fired_time,is_unavailable',
  customaudiences: 'id,name,subtype,description,rule,retention_days,time_created'
};
const BASE = 'campaign_id,campaign_name,objective,spend,impressions,clicks,inline_link_clicks,actions,action_values,account_currency';
const VIEWS = {
  month: {
    level: 'campaign',
    extra: '',
    q: '&time_increment=monthly',
    reach: true
  },
  ad: {
    level: 'ad',
    extra: ',adset_id,adset_name,ad_id,ad_name',
    q: '',
    reach: true
  },
  region: {
    level: 'campaign',
    extra: '',
    q: '&breakdowns=region',
    reach: false
  },
  agegender: {
    level: 'campaign',
    extra: '',
    q: '&breakdowns=age,gender',
    reach: false
  },
  placement: {
    level: 'campaign',
    extra: '',
    q: '&breakdowns=publisher_platform,platform_position',
    reach: false
  },
  day: {
    level: 'campaign',
    extra: '',
    q: '&time_increment=1',
    reach: false
  },
  ad_day: {
    level: 'ad',
    extra: ',ad_id,ad_name',
    q: '&time_increment=1',
    reach: false
  }
};
/** Bez tohoto filtru výkon vynechá smazané a archivované reklamy. */ const adsIn = (st)=>`&filtering=${json([
    {
      field: 'ad.effective_status',
      operator: 'IN',
      value: st
    }
  ])}`;
const ALL_ADS = adsIn([
  ...ST_AD,
  'DELETED'
]), KEPT_ADS = adsIn(ST_AD);
const IG_FIELDS = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count';
const IG_METRICS = [
  'reach,saved,shares,total_interactions,views',
  'reach,saved,shares,total_interactions',
  'reach,saved'
];
const LIMIT_CODES = new Set([
  4,
  17,
  32,
  613,
  80002
]) // Facebook hlásí vyčerpaný počet dotazů
;
const igPic = (m)=>str(m.media_type) === 'VIDEO' ? m.thumbnail_url : m.media_url;
function igRow(m) {
  const kids = list(row(m.children).data);
  const n = (v)=>v == null ? null : Number(v) || 0;
  return {
    id: str(m.id),
    created: str(m.timestamp),
    text: str(m.caption),
    link: str(m.permalink),
    kind: str(m.media_type),
    product: str(m.media_product_type),
    likes: n(m.like_count),
    comments: n(m.comments_count),
    images: uniq(kids.length ? kids.map(igPic) : [
      igPic(m)
    ])
  };
}
/** Ohlas jednoho příspěvku Instagramu; starší příspěvky některé údaje nemají → zkouší se užší sady. */ async function igInsight(s, token, id) {
  for (const metrics of IG_METRICS){
    const r = await get(s, `${id}/insights?metric=${metrics}`, token);
    if (r.ok) {
      const item = {
        id
      };
      for (const m of list(r.data.data))item[str(m.name)] = Number(row(list(m.values)[0]).value ?? row(m.total_value).value ?? 0) || 0;
      return {
        item,
        limited: false
      };
    }
    if (LIMIT_CODES.has(r.code)) return {
      item: {
        id
      },
      limited: true
    };
  }
  return {
    item: {
      id
    },
    limited: false
  };
}
export async function metaStats(s, token, part, id, after, body) {
  const from = Number(body.variant) || 0;
  if (part === 'ig_insights') {
    const ids = list(body.ids).map(str).filter((x)=>/^\d{3,30}$/.test(x)).slice(0, 25), items = [];
    let limited = false;
    for(let i = 0; i < ids.length && !limited; i += 5){
      const got = await Promise.all(ids.slice(i, i + 5).map((x)=>igInsight(s, token, x)));
      for (const g of got){
        if (Object.keys(g.item).length > 1) items.push(g.item);
        limited = limited || g.limited;
      }
    }
    return {
      success: true,
      ok: true,
      items,
      next: null,
      limited
    };
  }
  if (!id) return {
    success: false,
    error: 'missing_id'
  };
  if (STRUCT[part]) {
    const c = STRUCT[part], q = `${id}/${part}?limit=${c.limit}&fields=${c.fields}`;
    const { r, variant } = await firstOk(s, [
      `${q}&effective_status=${json(c.st)}`,
      q
    ], token, after, from);
    return page(r, list(r.data.data), {
      variant
    });
  }
  if (MEASURE[part]) {
    const q = `${id}/${part}?limit=100&fields=`;
    const { r, variant } = await firstOk(s, [
      q + MEASURE[part],
      `${q}id,name`
    ], token, after, from);
    return page(r, list(r.data.data), {
      variant
    });
  }
  if (part === 'pixel_stats') {
    if (!/^\d{5,30}$/.test(id)) return {
      success: false,
      error: 'missing_id'
    };
    const q = `${id}/stats?aggregation=event&limit=1000`, start = Math.floor(Date.now() / 1000) - 89 * 86400;
    const { r, variant } = await firstOk(s, [
      `${q}&start_time=${start}`,
      q
    ], token, after, from);
    return page(r, list(r.data.data), {
      variant
    });
  }
  if (part === 'insights') {
    const v = VIEWS[str(body.view)];
    if (!v) return {
      success: false,
      error: 'unknown_view'
    };
    const iso = (x)=>/^\d{4}-\d{2}-\d{2}$/.test(str(x)) ? str(x) : '';
    const span = iso(body.from) && iso(body.to) ? `time_range=${json({
      since: iso(body.from),
      until: iso(body.to)
    })}` : 'date_preset=maximum';
    const q = (fields, filter)=>`${id}/insights?level=${v.level}&${span}&limit=100${v.q}${filter}&fields=${fields}`;
    const f = BASE + v.extra, paths = [
      ...v.reach ? [
        q(`${f},reach`, ALL_ADS)
      ] : [],
      q(f, ALL_ADS),
      q(f, KEPT_ADS),
      q(f, '')
    ];
    const { r, variant } = await firstOk(s, paths, token, after, from, LONG);
    const left = paths.length - 1 - variant // 0 = jen běžící a pozastavené, 1 = i archivované, jinak vše
    ;
    return page(r, list(r.data.data), {
      variant,
      scope: left === 0 ? 'live' : left === 1 ? 'archived' : 'all'
    });
  }
  if (part === 'ig') {
    const pt = await get(s, `${id}?fields=access_token`, token);
    const r = await get(s, `${id}?fields=instagram_business_account{id,username,followers_count,media_count}`, str(pt.data.access_token) || token);
    let a = row(r.data.instagram_business_account);
    const fixed = str(row(s.publish.instagram).ig_user_id);
    if (!a.id && /^\d{3,30}$/.test(fixed)) a = (await get(s, `${fixed}?fields=id,username,followers_count,media_count`, token)).data;
    if (!r.ok && !a.id) return page(r, []);
    return {
      success: true,
      ok: true,
      next: null,
      items: a.id ? [
        {
          id: str(a.id),
          name: str(a.username),
          followers: Number(a.followers_count) || 0,
          posts: Number(a.media_count) || 0
        }
      ] : []
    };
  }
  if (part === 'ig_media') {
    const q = `${id}/media?limit=50&fields=${IG_FIELDS}`;
    const { r, variant } = await firstOk(s, [
      `${q},children{media_type,media_url,thumbnail_url}`,
      q
    ], token, after, from);
    return page(r, list(r.data.data).map(igRow), {
      variant
    });
  }
  return {
    success: false,
    error: 'unknown_part'
  };
}
