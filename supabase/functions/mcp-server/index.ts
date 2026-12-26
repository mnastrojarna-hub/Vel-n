/**
 * MotoGo24 — Edge Function: MCP Server (HTTP Transport)
 *
 * Implementuje Model Context Protocol (MCP) přes HTTP/JSON-RPC 2.0.
 * Specifikace: https://modelcontextprotocol.io/specification/
 *
 * Klient (Claude Desktop / Cursor / Cline / Smithery / vlastní agent) se
 * připojí přes HTTP transport a získá:
 *   - tools/list  → seznam dostupných nástrojů (search, quote, book...)
 *   - tools/call  → vykonat nástroj
 *   - resources/list + resources/read → veřejné MD/JSON zdroje
 *
 * Auth: anonymous pro read tools, optional X-Api-Key pro vyšší rate-limit
 * Jen pro čtení (2026-12-18): rezervaci nezakládá, `motogo_booking_link` vrací odkaz na formulář.
 *
 * URL pro registraci v Claude Desktop:
 *   {
 *     "mcpServers": {
 *       "motogo24": {
 *         "url": "https://vnwnqteskbykeucanlhk.supabase.co/functions/v1/mcp-server"
 *       }
 *     }
 *   }
 */ import { SUPPORT_HOURS_EN } from '../_shared/agent-knowledge/contact-hours.ts';
import { withTitles } from './titles.ts';
// Verze a datum nasazení serveru (pro audity) — měnit spolu s každou úpravou nástrojů.
const SERVER_RELEASED = '2026-12-21';
import { subscriptionFaq } from '../_shared/subscription/public-info.ts';
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts';
import { branchModeCs, branchPublicFieldsEn } from '../_shared/agent-knowledge/branch-facts.ts';
import { LANG_ENUM, keyFacts, dbFaq, foreignTravelCs, factsMarkdown } from './facts.ts';
import { EXPLORE_TOOLS, execExplore } from './explore.ts';
import { SERVER_INSTRUCTIONS, negotiateVersion } from './protocol.ts';
import { PUBLIC_STATUSES, DAY_KEYS, CATEGORY_ENUM, displayName, minDayPrice, licenseFits, inServiceNow, publicMoto, publicBranch, checkRange, blockedOverlaps } from './public-moto.ts';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_KEY = Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key, mcp-session-id'
};
const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
function rpcOk(id, result) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result
  };
}
function rpcErr(id, code, message, data) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code,
      message,
      ...data !== undefined ? {
        data
      } : {}
    }
  };
}
// ============================================================================
// Tool definitions (MCP tools/list)
// ============================================================================
const TOOLS = [
  {
    name: 'motogo_search_motorcycles',
    description: 'Search the full MotoGo24 rental catalog (incl. bikes in seasonal winter service — they stay bookable for future dates). license_group = the CUSTOMER\'s licence: returns every bike they may ride (A also gets A2/A1, A2 gets A1, B gets bikes marked B such as 125 cc automatic scooters in Czechia). Optional branch, power and price filters.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: CATEGORY_ENUM,
          description: 'cestovni = touring/adventure, naked, supermoto, scootery = scooters, chopper, detske = kids (no licence, off public roads)'
        },
        license_group: {
          type: 'string',
          enum: [
            'AM',
            'A1',
            'A2',
            'A',
            'B',
            'N'
          ],
          description: 'Driving licence the customer holds (N = none: kids bikes only). B → bikes marked B (125 cc automatic scooters): allowed under Czech law in Czechia only, not abroad; the binding rule is in the Czech General Terms; holders of a foreign B licence confirm with MotoGo24.'
        },
        branch_id: {
          type: 'string',
          description: 'Optional branch UUID (MotoGo24 branch id).'
        },
        start_date: {
          type: 'string',
          format: 'date',
          description: 'Optional pickup date (YYYY-MM-DD): with end_date returns only bikes free on those dates, with total price.'
        },
        end_date: {
          type: 'string',
          format: 'date',
          description: 'Optional return date (YYYY-MM-DD), inclusive.'
        },
        max_total_price: {
          type: 'number',
          description: 'Optional budget for the whole rental in CZK (needs start_date and end_date).'
        },
        include_kids: {
          type: 'boolean',
          description: 'Include kids bikes (no licence). Default false unless category=detske or license_group=N.'
        },
        kw_min: {
          type: 'number',
          description: 'Minimum engine power in kW'
        },
        kw_max: {
          type: 'number',
          description: 'Maximum engine power in kW'
        },
        price_max: {
          type: 'number',
          description: 'Maximum price per day in CZK'
        },
        language: {
          type: 'string',
          enum: LANG_ENUM,
          description: 'Language of the end customer — returned links open the website in it (default en).'
        }
      }
    }
  },
  {
    name: 'motogo_get_motorcycle',
    description: 'Public details of one motorcycle: specs, description in the customer\'s language, daily prices and pickup branch. No deposit is ever charged.',
    inputSchema: {
      type: 'object',
      properties: {
        moto_id: {
          type: 'string',
          description: 'Motorcycle UUID'
        },
        language: {
          type: 'string',
          enum: LANG_ENUM,
          description: 'Customer language (default en).'
        }
      },
      required: [
        'moto_id'
      ]
    }
  },
  {
    name: 'motogo_get_availability',
    description: 'Booked and blocked date ranges for one motorcycle (bookings, service, branch closures).',
    inputSchema: {
      type: 'object',
      properties: {
        moto_id: {
          type: 'string',
          description: 'Motorcycle UUID'
        }
      },
      required: [
        'moto_id'
      ]
    }
  },
  {
    name: 'motogo_quote',
    description: 'Exact rental price for a motorcycle and date range (per-day breakdown, optional promo code). Also reports whether the dates are blocked (booked, service, branch closed). Delivery and gear extras are priced in the booking form. Does NOT create a booking.',
    inputSchema: {
      type: 'object',
      properties: {
        moto_id: {
          type: 'string',
          description: 'Motorcycle UUID'
        },
        start_date: {
          type: 'string',
          format: 'date',
          description: 'Pickup date (YYYY-MM-DD)'
        },
        end_date: {
          type: 'string',
          format: 'date',
          description: 'Return date (YYYY-MM-DD), inclusive'
        },
        promo_code: {
          type: 'string',
          description: 'Optional promo code'
        }
      },
      required: [
        'moto_id',
        'start_date',
        'end_date'
      ]
    }
  },
  {
    name: 'motogo_booking_link',
    description: 'Read-only server: bookings are NOT created here. Returns booking_url — the MotoGo24 booking form with the motorcycle and dates prefilled, in the customer\'s language. The customer completes the form, accepts the terms and pays there (online, in advance).',
    inputSchema: {
      type: 'object',
      properties: {
        moto_id: {
          type: 'string'
        },
        start_date: {
          type: 'string',
          format: 'date'
        },
        end_date: {
          type: 'string',
          format: 'date'
        },
        language: {
          type: 'string',
          enum: LANG_ENUM,
          description: 'Language the customer speaks.'
        }
      },
      required: [
        'moto_id'
      ]
    }
  },
  {
    name: 'motogo_get_branches',
    description: 'List MotoGo24 rental branches with address, GPS, mode and opening hours. Two branches, both NONSTOP: Mezná near Pelhřimov (staffed handover at the booked time) and Velké Němčice (100 % self-service with access codes).',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'motogo_get_faq',
    description: 'Get key facts (deposit, damage cover, branches, cancellation, travel ban…) and the FAQ (questions + answers) in the requested language. Optional query filters by keyword (in that language).',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optional keyword filter'
        },
        language: {
          type: 'string',
          enum: LANG_ENUM,
          description: 'FAQ language (default en).'
        }
      }
    }
  },
  {
    name: 'motogo_validate_promo',
    description: 'Validate a promo code. Returns {valid, type, value} if active, {valid:false} otherwise.',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string'
        }
      },
      required: [
        'code'
      ]
    }
  },
  {
    name: 'motogo_validate_voucher',
    description: 'Validate a gift voucher code.',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string'
        }
      },
      required: [
        'code'
      ]
    }
  }
];
const RESOURCES = [
  {
    uri: 'motogo://about',
    name: 'About MotoGo24',
    mimeType: 'text/markdown'
  },
  {
    uri: 'motogo://motorcycles',
    name: 'Full motorcycle catalog',
    mimeType: 'application/json'
  },
  {
    uri: 'motogo://branches',
    name: 'Rental branches',
    mimeType: 'application/json'
  },
  {
    uri: 'motogo://faq',
    name: 'FAQ — rental policies',
    mimeType: 'text/markdown'
  },
  {
    uri: 'motogo://policies',
    name: 'Rental policies summary',
    mimeType: 'text/markdown'
  }
];
// ============================================================================
// Tool implementations
// ============================================================================
async function execTool(name, args) {
  switch(name){
    case 'motogo_search_motorcycles':
      {
        let q = sb.from('motorcycles').select('id, model, brand, category, engine_cc, power_kw, license_required, license_groups, status, is_trailer, color, image_url, branch_id, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun, ideal_usage, branches(is_open)').in('status', PUBLIC_STATUSES).order('sort_order', {
          ascending: true,
          nullsFirst: false
        }).order('model');
        if (args.category) q = q.eq('category', String(args.category));
        if (typeof args.branch_id === 'string' && /^[0-9a-f-]{36}$/i.test(args.branch_id)) q = q.eq('branch_id', args.branch_id);
        if (args.kw_min) q = q.gte('power_kw', Number(args.kw_min));
        if (args.kw_max) q = q.lte('power_kw', Number(args.kw_max));
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        // Trvale zavřená pobočka (is_open=false) se nikde nenabízí — ani její motorky.
        let result = (data || []).filter((m)=>m.branches?.is_open !== false && m.is_trailer !== true && (!args.license_group || licenseFits(m, String(args.license_group))) && (m.category !== 'detske' || args.include_kids === true || args.category === 'detske' || args.license_group === 'N'));
        if (args.price_max) {
          const maxP = Number(args.price_max);
          result = result.filter((m)=>{
            const mp = minDayPrice(m);
            return mp !== null && mp <= maxP;
          });
        }
        // Volitelný termín: jen volné motorky + cena za celý pronájem (a rozpočet).
        const totals = new Map();
        if (args.start_date || args.end_date) {
          const rg = checkRange(args.start_date, args.end_date ?? args.start_date);
          if (!rg.ok) return {
            success: false,
            error: {
              code: rg.code,
              message: rg.message
            }
          };
          const st = String(args.start_date), en = String(args.end_date ?? args.start_date);
          const free = await Promise.all(result.map(async (m)=>{
            const { data: booked } = await sb.rpc('get_moto_booked_dates', {
              p_moto_id: m.id
            });
            if (blockedOverlaps(booked, st, en).length) return null;
            let t = 0;
            for(const d = new Date(rg.s); d <= rg.e; d.setUTCDate(d.getUTCDate() + 1))t += Number(m[DAY_KEYS[(d.getUTCDay() + 6) % 7]] || 0);
            totals.set(m.id, t);
            return m;
          }));
          result = free.filter((x)=>x !== null);
          if (args.max_total_price) result = result.filter((m)=>(totals.get(m.id) ?? Infinity) <= Number(args.max_total_price));
          result.sort((a, b)=>(totals.get(a.id) ?? 0) - (totals.get(b.id) ?? 0));
        }
        return {
          count: result.length,
          ...totals.size ? {
            dates: {
              start_date: args.start_date,
              end_date: args.end_date ?? args.start_date
            }
          } : {},
          motorcycles: result.map((m)=>({
              ...totals.has(m.id) ? {
                total_price: totals.get(m.id),
                available_on_dates: true
              } : {},
              id: m.id,
              name: displayName(m),
              category: m.category,
              power_kw: m.power_kw,
              engine_cc: m.engine_cc,
              license: m.license_required,
              color: m.color,
              in_seasonal_service_now: inServiceNow(m),
              min_price_per_day: minDayPrice(m),
              ideal_usage: m.ideal_usage,
              image_url: m.image_url,
              url: siteUrl(normLang(args.language, 'en'), `/katalog/${m.id}`)
            }))
        };
      }
    case 'motogo_get_motorcycle':
      {
        // branches má jen gps_lat/gps_lng (latitude/longitude neexistují → dotaz padal).
        const { data, error } = await sb.from('motorcycles').select('*, branches(name, address, city, gps_lat, gps_lng, is_open)').eq('id', args.moto_id).in('status', PUBLIC_STATUSES).maybeSingle();
        if (error) throw new Error(error.message);
        // Motorka na zavřené pobočce se navenek nenabízí → jako neexistující.
        if (!data || data.is_trailer === true || data.branches?.is_open === false) {
          throw new Error('Motorcycle not found');
        }
        // Jen allowlist veřejných polí (audit 2026-12-20) — nikdy syrový řádek DB.
        const lang = normLang(args.language, 'en');
        return {
          ...publicMoto(data, lang),
          url: siteUrl(lang, `/katalog/${data.id}`)
        };
      }
    case 'motogo_get_availability':
      {
        const { data, error } = await sb.rpc('get_moto_booked_dates', {
          p_moto_id: args.moto_id
        });
        if (error) throw new Error(error.message);
        return {
          moto_id: args.moto_id,
          booked_ranges: data || []
        };
      }
    case 'motogo_quote':
      {
        const { moto_id, start_date, end_date, promo_code } = args;
        const rg = checkRange(start_date, end_date);
        if (!rg.ok) return {
          success: false,
          error: {
            code: rg.code,
            message: rg.message
          }
        };
        const { data: moto, error: mErr } = await sb.from('motorcycles').select('id, model, brand, is_trailer, price_mon, price_tue, price_wed, price_thu, price_fri, price_sat, price_sun, branches(is_open)').eq('id', moto_id).in('status', PUBLIC_STATUSES).maybeSingle();
        if (mErr) throw new Error(mErr.message);
        if (!moto || moto.is_trailer === true || moto.branches?.is_open === false) throw new Error('Motorcycle not found');
        const { data: booked } = await sb.rpc('get_moto_booked_dates', {
          p_moto_id: moto_id
        });
        const conflicts = blockedOverlaps(booked, String(start_date), String(end_date));
        const days = [
          'sun',
          'mon',
          'tue',
          'wed',
          'thu',
          'fri',
          'sat'
        ];
        const start = rg.s, end = rg.e;
        let total = 0, count = 0;
        const breakdown = [];
        const d = new Date(start);
        while(d <= end){
          const dn = days[d.getUTCDay()];
          const p = Number(moto['price_' + dn] ?? 0);
          total += p;
          count++;
          breakdown.push({
            date: d.toISOString().slice(0, 10),
            day: dn,
            price: p
          });
          d.setUTCDate(d.getUTCDate() + 1);
        }
        let discount = 0, promoMsg = null;
        if (promo_code) {
          const { data: pr } = await sb.rpc('validate_promo_code', {
            p_code: promo_code
          });
          if (pr && pr.valid) {
            const p = pr;
            if (p.type === 'percent') discount = Math.round(total * Number(p.value) / 100);
            else if (p.type === 'fixed') discount = Number(p.value);
            promoMsg = `Promo aplikováno: −${discount} Kč`;
          } else {
            promoMsg = 'Promo neplatí';
          }
        }
        return {
          success: true,
          moto_id,
          name: displayName(moto),
          available: conflicts.length === 0,
          blocked_ranges: conflicts.map((c)=>({
              start_date: c.start_date,
              end_date: c.end_date,
              reason: c.status
            })),
          days: count,
          breakdown,
          rental_total: total,
          promo_discount: discount,
          promo_message: promoMsg,
          grand_total: Math.max(0, total - discount),
          currency: 'CZK',
          deposit: 0,
          note: conflicts.length ? 'These dates are NOT available (see blocked_ranges) — suggest other dates or another motorcycle.' : 'Price of the rental itself. Delivery and gear extras are added in the booking form; final price is confirmed there.'
        };
      }
    case 'motogo_booking_link':
    case 'motogo_create_booking':
      {
        // Jen pro čtení (rozhodnutí majitele 2026-12-18): rezervaci dokončí zákazník sám ve formuláři na webu.
        const a = args;
        const q = new URLSearchParams();
        if (/^[0-9a-f-]{36}$/i.test(String(a.moto_id || ''))) q.set('moto', String(a.moto_id).toLowerCase());
        const iso = (v)=>typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
        const st = iso(a.start_date), en = iso(a.end_date);
        if (st) {
          q.set('start', st);
          q.set('end', en && en >= st ? en : st);
        }
        return {
          created: false,
          booking_url: siteUrl(normLang(a.language, 'en'), `/rezervace${q.toString() ? `?${q}` : ''}`),
          message: 'No booking was created — this server is read-only. Give the customer booking_url: the form opens with the motorcycle and dates prefilled; the customer completes it, accepts the terms and pays online there.'
        };
      }
    case 'motogo_get_branches':
      {
        const { data, error } = await sb.from('branches').select('*').order('name');
        if (error) throw new Error(error.message);
        // Neaktivní / zavřená pobočka se nikde nenabízí (stejně jako web a AI agent).
        const branches = (data || []).filter((b)=>b.active !== false && b.is_open !== false)// Režim + čitelná provozní doba místo syrového jsonb opening_hours (AI klient by četl starý seed
        // „Ne zavřeno“); obě pobočky NONSTOP (majitel 2026-10-10).
        // Jen allowlist (audit 2026-12-20): bez branch_code, poznámek a druhé sady souřadnic.
        .map((b)=>({
            ...publicBranch(b),
            ...branchPublicFieldsEn(b),
            mode_cs: branchModeCs(b.type)
          }));
        // Sezónní zavření (branch_closures): NONSTOP platí jen mimo tato období.
        const today = new Date().toISOString().slice(0, 10);
        const { data: cl } = await sb.from('branch_closures').select('branch_id, closed_from, closed_to').gte('closed_to', today).order('closed_from');
        const withSeason = branches.map((b)=>{
          const mine = (cl || []).filter((c)=>c.branch_id === b.id).map((c)=>({
              from: c.closed_from,
              to: c.closed_to
            }));
          const closedNow = mine.find((c)=>String(c.from) <= today && String(c.to) >= today);
          return {
            ...b,
            open_today: !closedNow,
            ...closedNow ? {
              reopens_after: closedNow.to
            } : {},
            seasonal_closures: mine
          };
        });
        return {
          count: withSeason.length,
          note: 'NONSTOP describes hours on open days. No pick-ups or returns during seasonal_closures; bookings for those dates are blocked.',
          branches: withSeason
        };
      }
    case 'motogo_get_faq':
      {
        // Klíčová fakta (opravená dle majitele 2026-10-10 + site.policies) + FAQ z DB v jazyce klienta
        // (dřív 11 natvrdo českých odpovědí s chybami: zahraničí bez omezení, 24/7 přes kódy, 1 pobočka…).
        const lang = normLang(args.language, 'en');
        const query = String(args.query || '').toLowerCase();
        const facts = keyFacts(lang, await foreignTravelCs(sb));
        const subFaq = await subscriptionFaq(sb);
        if (subFaq) facts.push(subFaq);
        const keyHits = query ? facts.filter((f)=>(f.q + ' ' + f.a).toLowerCase().includes(query)) : facts;
        const faqs = (await dbFaq(sb, lang, query)).slice(0, 40);
        return {
          language: lang,
          binding_language: 'cs',
          key_facts_language: 'en',
          note: 'key_facts are maintained in English as the single source of truth — translate them for the customer; faqs are in the requested language where a translation exists.',
          key_facts: keyHits,
          count: faqs.length,
          faqs
        };
      }
    case 'motogo_validate_promo':
      {
        const { data, error } = await sb.rpc('validate_promo_code', {
          p_code: args.code
        });
        if (error) throw new Error(error.message);
        return data || {
          valid: false
        };
      }
    case 'motogo_validate_voucher':
      {
        const { data, error } = await sb.rpc('validate_voucher_code', {
          p_code: args.code
        });
        if (error) throw new Error(error.message);
        return data || {
          valid: false
        };
      }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
async function readResource(uri) {
  if (uri === 'motogo://about') {
    const facts = keyFacts('en', await foreignTravelCs(sb));
    return {
      uri,
      mimeType: 'text/markdown',
      text: factsMarkdown('MotoGo24 — motorcycle rental, Czech Republic (Vysočina)', facts) + `\nContact: +420 774 256 271 (general enquiries ${SUPPORT_HOURS_EN}; SOS line 24/7) · info@motogo24.cz · Mezná 9, 393 01 Pelhřimov, CZ\nWeb: https://www.motogo24.cz (cs) · ${siteUrl('en', '/')} (en, de, es, fr, nl, pl, uk via ?lang=)\n`
    };
  }
  if (uri === 'motogo://motorcycles') {
    const { data } = await sb.from('motorcycles').select('id, model, brand, category, power_kw, engine_cc, license_required, status, is_trailer, branches(is_open)').in('status', PUBLIC_STATUSES);
    // Motorky zavřené pobočky a vozík vynech; embed branches jen pro filtr, ven se nevrací.
    const motos = (data || []).filter((m)=>m.branches?.is_open !== false && m.is_trailer !== true).map(({ branches: _b, is_trailer: _t, ...m })=>({
        ...m,
        name: displayName(m)
      }));
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(motos)
    };
  }
  if (uri === 'motogo://branches') {
    // Stejná data jako tool (režim + čitelná provozní doba), ne syrový jsonb opening_hours.
    const { branches } = await execTool('motogo_get_branches', {});
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(branches)
    };
  }
  if (uri === 'motogo://faq') {
    const faqs = await execTool('motogo_get_faq', {
      language: 'en'
    });
    let md = '# MotoGo24 FAQ\n\n';
    for (const f of [
      ...faqs.key_facts,
      ...faqs.faqs
    ])md += `## ${f.q}\n\n${f.a}\n\n`;
    return {
      uri,
      mimeType: 'text/markdown',
      text: md
    };
  }
  if (uri === 'motogo://policies') {
    return {
      uri,
      mimeType: 'text/markdown',
      text: factsMarkdown('MotoGo24 Rental Policies (summary — the Czech General Terms are binding)', keyFacts('en', await foreignTravelCs(sb)))
    };
  }
  throw new Error(`Unknown resource: ${uri}`);
}
// ============================================================================
// Logging
// ============================================================================
async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b)=>b.toString(16).padStart(2, '0')).join('');
}
async function logCall(toolName, args, statusCode, latencyMs, outcome, ip, ua, partnerId) {
  try {
    const ipHash = await sha256Hex(ip + '|motogo24');
    await sb.from('ai_traffic_log').insert({
      source: 'mcp',
      bot_name: ua.slice(0, 100) || 'mcp-client',
      user_agent: ua.slice(0, 500),
      path: `mcp://${toolName}`,
      endpoint: toolName,
      method: 'tools/call',
      ip_hash: ipHash,
      partner_id: partnerId,
      status_code: statusCode,
      latency_ms: latencyMs,
      outcome,
      details: {
        args_keys: Object.keys(args)
      }
    });
  } catch  {}
}
// ============================================================================
// Server
// ============================================================================
const CODE_WINDOW_MS = 15 * 60 * 1000, CODE_MAX = 10;
const codeAttempts = new Map();
function codeAttemptsExceeded(ip) {
  const now = Date.now();
  const list = (codeAttempts.get(ip) || []).filter((t)=>now - t < CODE_WINDOW_MS);
  list.push(now);
  codeAttempts.set(ip, list);
  if (codeAttempts.size > 5000) codeAttempts.clear();
  return list.length > CODE_MAX;
}
/** Trvalý limit napříč instancemi: pokusy z ai_traffic_log (stejný ip_hash jako logCall), max CODE_MAX / 15 min. */ async function codeAttemptsLogged(ip) {
  try {
    const ipHash = await sha256Hex(ip + '|motogo24');
    const since = new Date(Date.now() - CODE_WINDOW_MS).toISOString();
    const { count } = await sb.from('ai_traffic_log').select('ts', {
      count: 'exact',
      head: true
    }).in('path', [
      'mcp://motogo_validate_promo',
      'mcp://motogo_validate_voucher'
    ]).eq('ip_hash', ipHash).gte('ts', since);
    return (count ?? 0) >= CODE_MAX;
  } catch  {
    return false;
  }
}
serve(async (req)=>{
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const ua = req.headers.get('user-agent') || 'mcp-client';
  // Optional API key auth
  let partnerId = null;
  const apiKey = req.headers.get('x-api-key');
  if (apiKey) {
    const hash = await sha256Hex(apiKey);
    const { data } = await sb.from('api_keys').select('id, is_active, revoked_at').eq('key_hash', hash).maybeSingle();
    if (data && data.is_active && !data.revoked_at) partnerId = data.id;
  }
  // Discovery endpoint (GET / nebo /info)
  if (req.method === 'GET' && (req.headers.get('accept') || '').includes('text/event-stream')) {
    // Streamable HTTP: samostatný SSE proud nenabízíme (server nic sám neposílá) → 405 dle specifikace.
    return new Response(null, {
      status: 405,
      headers: {
        ...CORS,
        Allow: 'POST, OPTIONS'
      }
    });
  }
  // Jen kořen funkce (/mcp-server, /mcp-server/info) je popis serveru. Ostatní cesty (např. OAuth
  // /.well-known/*) = 404, aby klient (Claude, ChatGPT) správně usoudil „bez přihlášení“.
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  if (req.method === 'GET' && !/\/mcp-server(\/info)?$/.test(path)) {
    return new Response(JSON.stringify({
      error: 'not_found'
    }), {
      status: 404,
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  }
  if (req.method === 'GET') {
    return new Response(JSON.stringify({
      name: 'motogo24-mcp',
      version: '1.4.1',
      released: SERVER_RELEASED,
      description: 'MotoGo24 motorcycle rental MCP server (Streamable HTTP, POST). Read-only: catalog, availability, quotes, booking link, gear rental, routes and places.',
      protocolVersion: '2025-06-18',
      capabilities: {
        tools: {
          listChanged: false
        },
        resources: {
          listChanged: false,
          subscribe: false
        }
      },
      info: {
        provider: 'MotoGo24',
        contact: 'info@motogo24.cz',
        homepage: 'https://www.motogo24.cz',
        languages: LANG_ENUM,
        currencies: [
          'CZK'
        ],
        regions: [
          'CZ',
          'SK',
          'AT',
          'DE',
          'PL'
        ]
      }
    }, null, 2), {
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify(rpcErr(null, -32600, 'Only POST or GET allowed')), {
      status: 405,
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  }
  let request;
  try {
    request = await req.json();
  } catch  {
    return new Response(JSON.stringify(rpcErr(null, -32700, 'Parse error')), {
      status: 400,
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  }
  const { id, method, params } = request;
  // Notifikace (bez id, např. notifications/initialized) se nepotvrzují tělem — Streamable HTTP: 202 Accepted.
  if ((id === undefined || id === null) && typeof method === 'string' && method.startsWith('notifications/')) {
    return new Response(null, {
      status: 202,
      headers: CORS
    });
  }
  const startedAt = Date.now();
  try {
    let result;
    switch(method){
      case 'initialize':
        result = {
          protocolVersion: negotiateVersion(params?.protocolVersion),
          serverInfo: {
            name: 'motogo24-mcp',
            title: 'MotoGo24 — půjčovna motorek / motorcycle rental Czechia',
            version: '1.4.1',
            websiteUrl: 'https://www.motogo24.cz',
            // Ikona serveru (MCP 2025-11-25 Implementation.icons) — klienti, které ji čtou, ukážou logo MotoGo24.
            icons: [
              {
                src: 'https://www.motogo24.cz/favicon.svg',
                mimeType: 'image/svg+xml',
                sizes: [
                  'any'
                ]
              },
              {
                src: 'https://www.motogo24.cz/apple-touch-icon.png',
                mimeType: 'image/png',
                sizes: [
                  '120x120'
                ]
              }
            ]
          },
          capabilities: {
            tools: {
              listChanged: false
            },
            resources: {
              listChanged: false
            }
          },
          instructions: SERVER_INSTRUCTIONS
        };
        break;
      case 'tools/list':
        result = {
          tools: withTitles([
            ...TOOLS,
            ...EXPLORE_TOOLS
          ])
        };
        break;
      case 'tools/call':
        {
          const p = params;
          if (!p?.name) throw new Error('Missing tool name');
          const args = p.arguments || {};
          // Ověřování kódů: limit pokusů na IP (proti hromadnému zkoušení kódů a poukazů).
          if ((p.name === 'motogo_validate_promo' || p.name === 'motogo_validate_voucher' || p.name === 'motogo_quote' && args.promo_code) && !partnerId && (codeAttemptsExceeded(ip) || await codeAttemptsLogged(ip))) {
            throw new Error('Too many code checks from this client — try again in 15 minutes.');
          }
          const out = await execExplore(sb, p.name, args, execTool) ?? await execTool(p.name, args);
          result = {
            content: [
              {
                type: 'text',
                text: typeof out === 'string' ? out : JSON.stringify(out, null, 2)
              }
            ],
            isError: false
          };
          const outcome = p.name === 'motogo_quote' || p.name === 'motogo_booking_link' ? 'quote' : 'view';
          void logCall(p.name, p.arguments || {}, 200, Date.now() - startedAt, outcome, ip, ua, partnerId);
          break;
        }
      case 'resources/list':
        result = {
          resources: RESOURCES
        };
        break;
      case 'resources/read':
        {
          const p = params;
          if (!p?.uri) throw new Error('Missing resource uri');
          const r = await readResource(p.uri);
          result = {
            contents: [
              r
            ]
          };
          break;
        }
      case 'ping':
        result = {};
        break;
      default:
        return new Response(JSON.stringify(rpcErr(id, -32601, `Method not found: ${method}`)), {
          headers: {
            ...CORS,
            'Content-Type': 'application/json'
          }
        });
    }
    return new Response(JSON.stringify(rpcOk(id, result)), {
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  } catch (e) {
    const msg = e.message;
    void logCall(params?.name || method, params?.arguments || {}, 500, Date.now() - startedAt, 'error', ip, ua, partnerId);
    return new Response(JSON.stringify(rpcErr(id, -32603, msg)), {
      status: 200,
      headers: {
        ...CORS,
        'Content-Type': 'application/json'
      }
    });
  }
});
