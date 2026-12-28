// ===== mcp-server/explore.ts =====
// Nástroje „objevování“ pro AI agenty (2026-12-20, plán .claude/plan-geo): trasy, místa, výpůjčka výbavy,
// aplikace a standardní dvojice `search` / `fetch` (ChatGPT konektory / deep research). Jen čtení veřejných
// dat (aktivní trasy a místa — stejná, která čte appka). Odkazy na trasu vedou na /app/routes/<id>
// (telefon s aplikací ji otevře rovnou, jinak stránka s odkazy do obchodů).
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts';
import { getGearRentalOffer } from '../_shared/agent-knowledge/gear-offer.ts';
const RO = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};
const LANG = {
  type: 'string',
  enum: [
    'cs',
    'en',
    'de',
    'es',
    'fr',
    'nl',
    'pl',
    'uk'
  ],
  description: 'Customer language (default en).'
};
const POI_CATS = [
  'food',
  'castle',
  'lookout',
  'water',
  'sights',
  'nature',
  'military',
  'aviation',
  'tech',
  'moto',
  'other'
];
const IOS = 'https://apps.apple.com/cz/app/id6806045151';
const ANDROID = 'https://play.google.com/store/apps/details?id=com.motogo24.app';
const APP = 'https://www.motogo24.cz/app';
export const EXPLORE_TOOLS = [
  {
    name: 'motogo_search_routes',
    annotations: RO,
    description: 'Search 1,100+ curated motorcycle routes (loops and point-to-point, Czechia and Europe) from the free MotoGo24 app. Works for riders with their own bike too. Filter by text (region, town, sight), distance, difficulty, or nearness to a point. Returns route_id, length, time and an app link.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Text in route name/description, e.g. "Vysočina", "Šumava", "Alpy", "hrad".'
        },
        near_lat: {
          type: 'number'
        },
        near_lng: {
          type: 'number'
        },
        radius_km: {
          type: 'number',
          description: 'Max distance of the route start from near_lat/lng (default 80).'
        },
        max_km: {
          type: 'number'
        },
        min_km: {
          type: 'number'
        },
        difficulty: {
          type: 'string',
          enum: [
            'easy',
            'medium',
            'hard'
          ]
        },
        limit: {
          type: 'number',
          description: 'Max results (default 10, max 25).'
        },
        language: LANG
      }
    }
  },
  {
    name: 'motogo_get_route',
    annotations: RO,
    description: 'Full detail of one route: description, waypoints in riding order, points of interest on the way, navigation link (Google Maps), app link.',
    inputSchema: {
      type: 'object',
      properties: {
        route_id: {
          type: 'string'
        },
        language: LANG
      },
      required: [
        'route_id'
      ]
    }
  },
  {
    name: 'motogo_search_places',
    annotations: RO,
    description: 'Search ~50,000 places of interest for riders (castles, lookouts, peaks, lakes and dams, sights, nature, military, aviation, technical and moto places, food) in Czechia and neighbouring countries. Filter by text, category, country or nearness.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string'
        },
        category: {
          type: 'string',
          enum: POI_CATS
        },
        country: {
          type: 'string',
          description: 'ISO code, e.g. CZ, SK, AT, DE, PL.'
        },
        near_lat: {
          type: 'number'
        },
        near_lng: {
          type: 'number'
        },
        radius_km: {
          type: 'number',
          description: 'Default 30.'
        },
        limit: {
          type: 'number',
          description: 'Default 15, max 40.'
        },
        language: LANG
      }
    }
  },
  {
    name: 'motogo_gear_rental',
    annotations: RO,
    description: 'Rent motorcycle gear WITHOUT a motorcycle (helmet, jacket, trousers, gloves, boots; single items or sets): live price list per day, branches, sizes, exact quote for dates and the order link. No driving licence needed, ID card only, 18+.',
    inputSchema: {
      type: 'object',
      properties: {
        branch_id: {
          type: 'string',
          description: 'Optional branch UUID (MotoGo24 branch id).'
        },
        start_date: {
          type: 'string',
          format: 'date',
          description: 'Optional first rental day (YYYY-MM-DD).'
        },
        end_date: {
          type: 'string',
          format: 'date',
          description: 'Optional last rental day (YYYY-MM-DD), inclusive.'
        },
        items: {
          type: 'array',
          description: 'Optional pieces [{key, size}]: key from items[].key in the price list (helmet, jacket, pants, gloves, boots), size from its sizes (boots = EU number). A set is applied automatically when cheaper.',
          items: {
            type: 'object',
            properties: {
              key: {
                type: 'string'
              },
              size: {
                type: 'string'
              }
            },
            required: [
              'key'
            ]
          }
        },
        voucher_code: {
          type: 'string',
          description: 'Optional gift voucher code.'
        },
        codes: {
          type: 'array',
          items: {
            type: 'string'
          },
          description: 'Optional promo codes or vouchers to include in the quote (the result lists accepted and rejected ones). Loyalty discount does not apply to gear.'
        },
        language: LANG
      }
    }
  },
  {
    name: 'motogo_app_info',
    annotations: RO,
    description: 'What the free MotoGo24 app (iPhone + Android) does: route planner and navigation, ride recording, places, SOS, booking management, access codes for the self-service branch, loyalty ranks. Store links.',
    inputSchema: {
      type: 'object',
      properties: {
        language: LANG
      }
    }
  },
  {
    name: 'search',
    annotations: RO,
    description: 'Search MotoGo24 content (motorcycles for rent, routes, branches, places). Returns results with id, title and url.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string'
        }
      },
      required: [
        'query'
      ]
    }
  },
  {
    name: 'fetch',
    annotations: RO,
    description: 'Full text of one MotoGo24 item by its id (id like "moto:<uuid>", "route:<uuid>", "branch:<uuid>", "place:<uuid>").',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string'
        }
      },
      required: [
        'id'
      ]
    }
  }
];
const tr = (r, lang, f)=>{
  const t = r.translations?.[lang];
  return t && typeof t[f] === 'string' && t[f] ? String(t[f]) : String(r[f] ?? '');
};
const num = (v, d, max)=>Math.min(max, Math.max(1, Number(v) > 0 ? Number(v) : d));
const kmBetween = (a, b, c, d)=>{
  const R = 6371, x = (c - a) * Math.PI / 180, y = (d - b) * Math.PI / 180;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
let routeCache = null;
async function allRoutes(sb) {
  if (routeCache && Date.now() - routeCache.at < 600_000) return routeCache.rows;
  const { data, error } = await sb.from('routes').select('id, name, description, route_type, distance_km, duration_min, difficulty, waypoints, cover_image, translations').eq('is_active', true).order('sort_order').limit(3000);
  if (error) throw new Error(error.message);
  routeCache = {
    at: Date.now(),
    rows: data || []
  };
  return routeCache.rows;
}
function routeCard(r, lang) {
  const wp = r.waypoints || [];
  const s = wp[0] || {};
  return {
    route_id: r.id,
    name: tr(r, lang, 'name'),
    type: r.route_type === 'loop' ? 'loop' : 'point-to-point',
    distance_km: r.distance_km,
    duration_min: r.duration_min,
    difficulty: r.difficulty,
    start: {
      label: String(s.label ?? '').replace(/^Start:\s*/, ''),
      lat: s.lat,
      lng: s.lng
    },
    image: r.cover_image || null,
    app_url: `${APP}/routes/${r.id}`
  };
}
async function searchRoutes(sb, a, lang) {
  const q = String(a.query ?? '').trim().toLowerCase();
  const nl = Number(a.near_lat), ng = Number(a.near_lng), hasNear = Number.isFinite(nl) && Number.isFinite(ng) && a.near_lat != null;
  const rad = Number(a.radius_km) > 0 ? Number(a.radius_km) : 80;
  let rows = (await allRoutes(sb)).filter((r)=>{
    if (a.difficulty && r.difficulty !== a.difficulty) return false;
    const km = Number(r.distance_km) || 0;
    if (Number(a.max_km) > 0 && km > Number(a.max_km)) return false;
    if (Number(a.min_km) > 0 && km < Number(a.min_km)) return false;
    if (q) {
      const hay = `${r.name} ${r.description} ${tr(r, lang, 'name')} ${JSON.stringify(r.waypoints ?? '')}`.toLowerCase();
      if (!q.split(/\s+/).every((w)=>hay.includes(w))) return false;
    }
    return true;
  });
  if (hasNear) {
    rows = rows.map((r)=>{
      const s = (r.waypoints || [])[0] || {};
      return {
        r,
        d: kmBetween(nl, ng, Number(s.lat), Number(s.lng))
      };
    }).filter((x)=>x.d <= rad).sort((x, y)=>x.d - y.d).map((x)=>({
        ...x.r,
        _d: Math.round(x.d)
      }));
  }
  const lim = num(a.limit, 10, 25);
  return {
    total: rows.length,
    routes: rows.slice(0, lim).map((r)=>({
        ...routeCard(r, lang),
        ...r._d != null ? {
          start_distance_km: r._d
        } : {}
      })),
    note: 'Routes are free in the MotoGo24 app (iPhone/Android) with turn-by-turn navigation and ride recording. Rent a bike for a route: motogo_search_motorcycles.'
  };
}
async function getRoute(sb, id, lang) {
  const { data: r, error } = await sb.from('routes').select('*').eq('id', id).eq('is_active', true).maybeSingle();
  if (error) throw new Error(error.message);
  if (!r) return {
    error: 'route_not_found'
  };
  const { data: pois } = await sb.from('route_pois').select('name, description, lat, lng, image_url, translations, sort_order').eq('route_id', id).order('sort_order');
  return {
    ...routeCard(r, lang),
    description: tr(r, lang, 'description'),
    waypoints: (r.waypoints || []).map((w)=>({
        label: w.label,
        lat: w.lat,
        lng: w.lng
      })),
    points_of_interest: (pois || []).map((p)=>({
        name: tr(p, lang, 'name'),
        description: tr(p, lang, 'description'),
        lat: p.lat,
        lng: p.lng,
        image: p.image_url
      })),
    navigation_url: r.mapy_url || null,
    app_store: IOS,
    google_play: ANDROID
  };
}
async function searchPlaces(sb, a, lang) {
  let qb = sb.from('points_of_interest').select('id, category, name, description, lat, lng, country, region, image_url, translations').eq('is_active', true);
  if (a.category) qb = qb.eq('category', String(a.category));
  if (a.country) qb = qb.eq('country', String(a.country).toUpperCase().slice(0, 2));
  const q = String(a.query ?? '').trim().replace(/[%,()]/g, ' ');
  if (q) qb = qb.or(`name.ilike.%${q}%,description.ilike.%${q}%`);
  const nl = Number(a.near_lat), ng = Number(a.near_lng), near = a.near_lat != null && Number.isFinite(nl) && Number.isFinite(ng);
  const rad = Number(a.radius_km) > 0 ? Math.min(Number(a.radius_km), 300) : 30;
  if (near) {
    const dLat = rad / 111, dLng = rad / (111 * Math.max(0.2, Math.cos(nl * Math.PI / 180)));
    qb = qb.gte('lat', nl - dLat).lte('lat', nl + dLat).gte('lng', ng - dLng).lte('lng', ng + dLng);
  }
  const lim = num(a.limit, 15, 40);
  const { data, error } = await qb.limit(near ? 400 : lim);
  if (error) throw new Error(error.message);
  let rows = data || [];
  if (near) rows = rows.map((p)=>({
      ...p,
      _d: kmBetween(nl, ng, Number(p.lat), Number(p.lng))
    })).filter((p)=>p._d <= rad).sort((x, y)=>x._d - y._d);
  return {
    places: rows.slice(0, lim).map((p)=>({
        place_id: p.id,
        category: p.category,
        name: tr(p, lang, 'name'),
        description: tr(p, lang, 'description'),
        lat: p.lat,
        lng: p.lng,
        country: p.country,
        ...p._d != null ? {
          distance_km: Math.round(p._d)
        } : {},
        image: p.image_url || null
      })),
    note: 'All places are on the map in the free MotoGo24 app, with navigation.'
  };
}
function appInfo(lang) {
  return {
    name: 'MotoGo24',
    price: 'free',
    platforms: {
      ios: IOS,
      android: ANDROID
    },
    account: 'free registration required',
    content_language: 'en',
    note: 'Translate for the customer; the app itself is available in cs, en, de, es, fr, nl, pl, uk.',
    features: [
      'Route planner and turn-by-turn navigation; 1,100+ curated routes; export to Mapy.com / Google Maps / Apple Maps',
      'Ride recording (distance, total and riding time, average/max speed, elevation gain, stop photos, works offline, sharing)',
      '~50,000 places of interest with categories, reviews and ratings; suggest new routes and places',
      'My experiences: saved routes, recorded rides, visited places marked automatically',
      'Motorcycle rental booking, changes (extend, shorten, move, time, handover place, other bike, gear), cancellation',
      'Access codes and step-by-step guide for the 24/7 self-service branch; ID upload by camera',
      'Payments: card, Apple Pay, Google Pay; bank transfer with QR and cryptocurrency where enabled',
      'SOS (accident, theft, breakdown, share location), AI assistant that reads dashboard warning lights from a photo',
      'Loyalty ranks with rental discount and monthly riders leaderboard; invoices, contracts, messages'
    ],
    web: siteUrl(lang, '/')
  };
}
async function searchAll(sb, query, execCore) {
  const q = query.trim().replace(/[%,()]/g, ' ');
  const out = [];
  // Motorky přes motogo_search_motorcycles = jen to, co je v nabídce (skryté / vozík v něm nejsou).
  const all = await execCore('motogo_search_motorcycles', {
    include_kids: true
  });
  // Relevance: počet slov dotazu v názvu/kategorii (název váží víc); přesná shoda názvu první.
  const norm = (t)=>String(t ?? '').toLowerCase().replace(/[^a-z0-9á-ž]+/g, ' ').trim();
  const words = norm(q).split(' ').filter((w)=>w.length > 1);
  const motoList = all?.motorcycles ?? all?.results ?? [];
  const scored = motoList.map((m)=>{
    const name = norm(m.name ?? `${m.brand ?? ''} ${m.model ?? ''}`), hay = `${name} ${norm(m.category)} ${norm(m.license)}`;
    const compact = name.replace(/ /g, ''), qc = norm(q).replace(/ /g, '');
    let score = words.reduce((s, w)=>s + (name.includes(w) ? 2 : hay.includes(w) ? 1 : 0), 0);
    if (qc && (compact === qc || compact.includes(qc))) score += 10;
    return {
      m,
      score,
      name
    };
  }).filter((x)=>!words.length || x.score > 0).sort((a, b)=>b.score - a.score);
  for (const { m, name } of scored.slice(0, 8)){
    out.push({
      id: `moto:${m.id}`,
      title: String(m.name ?? name),
      url: String(m.url ?? m.detail_url ?? siteUrl('en', '/katalog'))
    });
  }
  const { data: br } = await sb.from('branches').select('id, name, city').or(`name.ilike.%${q}%,city.ilike.%${q}%`).limit(5);
  for (const b of br || [])out.push({
    id: `branch:${b.id}`,
    title: `MotoGo24 branch ${b.name}`,
    url: siteUrl('en', '/pobocky')
  });
  const r = await searchRoutes(sb, {
    query: q,
    limit: 10
  }, 'en');
  for (const x of r.routes)out.push({
    id: `route:${x.route_id}`,
    title: `Route: ${x.name} (${x.distance_km} km)`,
    url: x.app_url
  });
  const p = await searchPlaces(sb, {
    query: q,
    limit: 8
  }, 'en');
  for (const x of p.places)out.push({
    id: `place:${x.place_id}`,
    title: `Place: ${x.name}`,
    url: `${APP}/routes`
  });
  return {
    results: out
  };
}
async function fetchOne(sb, id, execCore) {
  const [kind, key] = id.split(':');
  let doc, url = siteUrl('en', '/'), title = id;
  if (kind === 'moto') {
    const m = await execCore('motogo_get_motorcycle', {
      moto_id: key
    });
    doc = m;
    url = String(m?.url ?? siteUrl('en', '/katalog'));
    title = String(m?.name ?? id);
  } else if (kind === 'route') {
    const r = await getRoute(sb, key, 'en');
    doc = r;
    url = `${APP}/routes/${key}`;
    title = String(r.name ?? id);
  } else if (kind === 'branch') {
    const b = await execCore('motogo_get_branches', {});
    const one = (b.branches || []).find((x)=>x.id === key);
    doc = one;
    url = siteUrl('en', '/pobocky');
    title = String(one?.name ?? id);
  } else if (kind === 'place') {
    const { data } = await sb.from('points_of_interest').select('*').eq('id', key).eq('is_active', true).maybeSingle();
    doc = data;
    title = String(data?.name ?? id);
  } else return {
    error: 'unknown_id'
  };
  return {
    id,
    title,
    text: JSON.stringify(doc),
    url,
    metadata: {
      source: 'MotoGo24'
    }
  };
}
// Řádky kalkulace výbavy nesou štítky z DB (česky) — přepiš je štítky
// z ceníku téže odpovědi, které už jsou v jazyce zákazníka.
function localizeGearQuote(r) {
  const q = r?.quote;
  if (!q || !Array.isArray(q.lines)) return r;
  const names = new Map();
  for (const x of [
    ...r.items || [],
    ...r.sets || []
  ])if (x?.key && x?.label) names.set(String(x.key), String(x.label));
  return {
    ...r,
    quote: {
      ...q,
      lines: q.lines.map((l)=>names.has(String(l.key)) ? {
          ...l,
          label: names.get(String(l.key))
        } : l)
    }
  };
}
export async function execExplore(sb, name, a, execCore) {
  const lang = normLang(a.language, 'en');
  switch(name){
    case 'motogo_search_routes':
      return searchRoutes(sb, a, lang);
    case 'motogo_get_route':
      return getRoute(sb, String(a.route_id ?? ''), lang);
    case 'motogo_search_places':
      return searchPlaces(sb, a, lang);
    case 'motogo_gear_rental':
      return localizeGearQuote(await getGearRentalOffer(sb, {
        ...a,
        customer_language: a.customer_language ?? a.language
      }, lang));
    case 'motogo_app_info':
      return appInfo(lang);
    case 'search':
      return searchAll(sb, String(a.query ?? ''), execCore);
    case 'fetch':
      return fetchOne(sb, String(a.id ?? ''), execCore);
    default:
      return undefined;
  }
}
