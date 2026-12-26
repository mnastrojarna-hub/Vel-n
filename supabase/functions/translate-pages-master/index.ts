/**
 * MotoGo24 — Edge Function: translate-pages-master
 *
 * Auto-překlad CS masteru velkých CMS stránek do 6 jazyků a uložení
 * do `app_settings.pages_overlay.<page>.<lang>` (JSONB strom).
 *
 * Dva módy provozu:
 *
 * 1) `{action: 'list'}` — rychle (žádné Anthropic volání): vrací pole
 *    všech kombinací {page, lang}, které je třeba přeložit.
 *    Klient (Velín) z toho udělá frontu a volá `action:'translate-one'`
 *    sekvenčně/paralelně. Tím se vyhneme timeoutu edge fn.
 *
 * 2) `{action: 'translate-one', page, lang}` — přeloží JEDNU dvojici.
 *    Trvá typicky 3-8 s. Vrací uloženou hodnotu.
 *
 * Zdroj CS masteru (priorita):
 *   1) `body.master_url` — per-call HTTP fetch (Velín ho posílat nemusí)
 *   2) `app_settings.master_url` — per-projekt HTTP fetch (přes SQL nastavitelný)
 *   (1 i 2 jen https na doménách webu motogo24.* — URL dostává cms_admin_token)
 *   3) `app_settings.pages_master_cs` — JSONB snapshot v DB (volitelný override)
 *   4) bundled `master_cs.ts` — vždy dostupný, regeneruje se přes
 *      `php motogo-web-php/scripts/build_master_json.php` po editaci CS textů
 *
 * Bezpečnost (2026-10-11): jen service_role nebo AKTIVNÍ účet Velína (is_admin) —
 * dřív stačil JWT libovolného zákazníka a body.master_url na cizí server mu
 * vynesl cms_admin_token (zápis HTML webu přes cms-save).
 * Sekret: ANTHROPIC_API_KEY.
 */ import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { MASTER_CS_BUNDLED } from './master_cs.ts';
import { bearerToken, isTrustedCaller } from '../_shared/auth.ts';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_KEY = Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};
const DEFAULT_LANGS = [
  'en',
  'de',
  'es',
  'fr',
  'nl',
  'pl',
  'uk'
];
const LANG_NAMES = {
  en: 'English',
  de: 'German (Deutsch)',
  es: 'Spanish (Español)',
  fr: 'French (Français)',
  nl: 'Dutch (Nederlands)',
  pl: 'Polish (Polski)',
  uk: 'Ukrainian (Українська)'
};
// Live HTTP master endpointy nejsou v defaultu — nasazení PHP routy je nestabilní
// (deploy lag, doménové SSL cert mismatche). Edge fn primárně čerpá z `master_cs.ts`
// (bundled snapshot z motogo-web-php) a admin si může explicitně přepnout na živý
// fetch přes `body.master_url` (jednorázové) nebo `app_settings.master_url`.
const MODEL = 'claude-haiku-4-5-20251001';
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json'
    }
  });
}
// Master URL dostává v query cms_admin_token → jen https na doménách webu (2026-10-11;
// = I18N_DOMAIN_MAP v motogo-web-php/i18n.php, vč. www. a subdomén).
const MASTER_HOSTS = [
  'motogo24.cz',
  'motogo24.com',
  'motogo24.at',
  'motogo24.es',
  'motogo24.pl',
  'motogo24.fr',
  'motogo24.nl'
];
function allowedMasterUrl(raw) {
  try {
    const u = new URL(String(raw ?? '').trim());
    const h = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    return MASTER_HOSTS.some((d)=>h === d || h.endsWith('.' + d)) ? u.toString() : null;
  } catch  {
    return null;
  }
}
/** fetch s ručním sledováním přesměrování — každý skok musí zůstat na povolené doméně. */ async function fetchMasterUrl(url) {
  let current = url;
  for(let hop = 0; hop < 5; hop++){
    const res = await fetch(current, {
      redirect: 'manual'
    });
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!loc) return res;
    await res.body?.cancel();
    const next = allowedMasterUrl(new URL(loc, current).toString());
    if (!next) throw new Error('redirect outside allowed master hosts');
    current = next;
  }
  throw new Error('too many redirects');
}
function buildSystemPrompt(targetLang, langName) {
  return [
    `You are a professional Czech-to-${langName} translator for MotoGo24 — a Czech motorcycle rental company.`,
    'Translate the provided JSON tree of Czech text values. Output STRICTLY a valid JSON object with the SAME structure (same keys, same array nesting, same array indices) and translated string values.',
    '',
    'STRICT RULES:',
    `- Output language: ${langName} (${targetLang}). Natural, native, fluent.`,
    '- Preserve ALL HTML tags, attributes, structure, inline formatting EXACTLY (e.g. <p>, <h2>, <strong>, <a href="...">, <ul>, <li>, <img>, <br>).',
    '- DO NOT translate or change: URLs (incl. /jak-pujcit/...), email addresses, phone numbers, prices in Kč/EUR, IČO, DIČ, SPZ, VIN, brand names (Honda, Yamaha, BMW, Suzuki, Kawasaki, Ducati...), product SKUs, postal codes, GPS coordinates, file paths to icons (gfx/...svg), CSS classes (btn, btndark, btngreen, gr2, gr4, pulse, ...).',
    '- ARIA labels (aria, aria-label keys) MUST be translated.',
    '- Keep the company name "MotoGo24" unchanged.',
    '- Keep currency "Kč" as is (not "CZK", not converted).',
    '- Keep Czech proper nouns and place names (Mezná, Vysočina, Praha, Pelhřimov) unchanged.',
    '- Keep template placeholders like {placeholder}, {{var}}, %s, %d unchanged.',
    '- DO NOT translate keys, only values. Keep all booleans, numbers, nulls intact.',
    '- For arrays-of-objects (e.g. process steps, FAQ items), preserve the array order and length.',
    '- Do NOT add commentary, do NOT add markdown fences. Output ONLY the raw JSON object.'
  ].join('\n');
}
async function fetchMaster(masterUrls, sb, page) {
  const errors = [];
  if (masterUrls.length > 0) {
    const { data: tokRow } = await sb.from('app_settings').select('value').eq('key', 'cms_admin_token').maybeSingle();
    const cmsAdminToken = typeof tokRow?.value === 'string' ? tokRow.value : tokRow?.value ?? '';
    if (!cmsAdminToken) {
      errors.push('cms_admin_token missing in app_settings (skipping HTTP master endpoints)');
    } else {
      for (const baseUrl of masterUrls){
        const url = `${baseUrl}?token=${encodeURIComponent(String(cmsAdminToken))}` + (page ? `&page=${encodeURIComponent(page)}` : '');
        try {
          const res = await fetchMasterUrl(url);
          if (!res.ok) {
            errors.push(`${baseUrl}: HTTP ${res.status}`);
            continue;
          }
          const json = await res.json();
          return {
            pages: json?.pages || {},
            source: baseUrl
          };
        } catch (e) {
          errors.push(`${baseUrl}: ${e.message}`);
        }
      }
    }
  }
  // Fallback 1: app_settings.pages_master_cs (admin si může nahrát aktuální snapshot
  // ručně přes SQL, když z nějakého důvodu chce přebít bundled verzi).
  try {
    const { data: snapRow } = await sb.from('app_settings').select('value').eq('key', 'pages_master_cs').maybeSingle();
    const snap = snapRow?.value;
    const snapPages = snap && typeof snap === 'object' && !Array.isArray(snap) ? snap.pages ?? snap : null;
    if (snapPages && typeof snapPages === 'object') {
      const pagesMap = snapPages;
      if (page) {
        if (pagesMap[page]) return {
          pages: {
            [page]: pagesMap[page]
          },
          source: 'app_settings.pages_master_cs'
        };
      } else {
        return {
          pages: pagesMap,
          source: 'app_settings.pages_master_cs'
        };
      }
    }
  } catch (e) {
    errors.push(`app_settings.pages_master_cs: ${e.message}`);
  }
  // Fallback 2: bundled master_cs.ts (regenerováno z motogo-web-php/scripts/build_master_json.php).
  // Edge fn vždy projde, i když je live PHP endpoint nedostupný.
  const bundledPages = MASTER_CS_BUNDLED.pages || {};
  if (page) {
    if (bundledPages[page]) return {
      pages: {
        [page]: bundledPages[page]
      },
      source: 'bundled'
    };
    throw new Error(`unknown page in bundled master: ${page} (errors before fallback: ${errors.join(' | ') || 'none'})`);
  }
  return {
    pages: bundledPages,
    source: 'bundled'
  };
}
class AnthropicError extends Error {
  status;
  code;
  raw;
  constructor(status, code, message, raw){
    super(message);
    this.status = status;
    this.code = code;
    this.raw = raw;
  }
}
/** Otisk českého masteru stránky — podle něj „Přeložit vše“ přeskočí stránky, které se nezměnily. */ async function treeHash(tree) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(tree)));
  return Array.from(new Uint8Array(d)).map((b)=>b.toString(16).padStart(2, '0')).join('');
}
async function translateTree(tree, lang) {
  const langName = LANG_NAMES[lang] || lang;
  const userPayload = JSON.stringify(tree);
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 16000,
      system: buildSystemPrompt(lang, langName),
      messages: [
        {
          role: 'user',
          content: userPayload
        }
      ]
    })
  });
  if (!response.ok) {
    const errText = await response.text();
    let code = 'anthropic_error';
    let msg = `Anthropic ${response.status}: ${errText.slice(0, 300)}`;
    const lower = errText.toLowerCase();
    if (lower.includes('credit balance') && lower.includes('too low')) {
      code = 'insufficient_credits';
      msg = 'Anthropic API: kredit vyčerpán. Doplň na console.anthropic.com → Plans & Billing.';
    } else if (response.status === 401 || lower.includes('invalid x-api-key')) {
      code = 'invalid_api_key';
      msg = 'Anthropic API: neplatný API klíč (sekret ANTHROPIC_API_KEY).';
    } else if (response.status === 429) {
      code = 'rate_limit';
      msg = 'Anthropic API: rate limit překročen, zkus to za chvíli.';
    } else if (response.status >= 500) {
      code = 'anthropic_upstream';
      msg = `Anthropic API výpadek (HTTP ${response.status}).`;
    }
    throw new AnthropicError(response.status, code, msg, errText.slice(0, 300));
  }
  const data = await response.json();
  const text = (data?.content?.[0]?.text || '').trim();
  try {
    return JSON.parse(text);
  } catch  {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error(`Invalid JSON from model (${lang}): ${text.slice(0, 200)}`);
    }
    return JSON.parse(text.slice(start, end + 1));
  }
}
serve(async (req)=>{
  if (req.method === 'OPTIONS') return new Response('ok', {
    headers: CORS
  });
  try {
    const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    // 2026-10-11: jen service_role nebo AKTIVNÍ účet Velína (dřív stačil JWT zákazníka).
    if (!bearerToken(req)) return jsonResponse({
      error: 'unauthorized'
    }, 401);
    if (!await isTrustedCaller(req)) return jsonResponse({
      error: 'forbidden: Velín account required'
    }, 403);
    const body = await req.json().catch(()=>({}));
    const action = body.action || 'list';
    // Live HTTP master se používá JEN pokud je explicitně zapnutý — body.master_url
    // (per-call) nebo app_settings.master_url (per-projekt). Jinak edge fn čerpá z
    // bundled snapshotu (master_cs.ts), který je vždy dostupný a aktualizuje se
    // commitem `php motogo-web-php/scripts/build_master_json.php`.
    let masterUrls = [];
    if (body.master_url) {
      const allowed = allowedMasterUrl(body.master_url);
      if (!allowed) return jsonResponse({
        error: 'master_url must be https on a motogo24 web domain'
      }, 400);
      masterUrls = [
        allowed
      ];
    } else {
      const { data: urlRow } = await sb.from('app_settings').select('value').eq('key', 'master_url').maybeSingle();
      const settingMasterUrl = typeof urlRow?.value === 'string' ? urlRow.value : urlRow?.value ?? '';
      const allowed = settingMasterUrl ? allowedMasterUrl(settingMasterUrl) : null;
      if (allowed) masterUrls = [
        allowed
      ];
      else if (settingMasterUrl) console.warn('translate-pages-master: app_settings.master_url mimo povolené domény — použije se snapshot');
    }
    const targetLangs = Array.isArray(body.target_langs) && body.target_langs.length ? body.target_langs.filter((l)=>LANG_NAMES[l]) : DEFAULT_LANGS;
    if (action === 'list') {
      const { pages, source } = await fetchMaster(masterUrls, sb);
      const wantPages = Array.isArray(body.pages) && body.pages.length ? body.pages : null;
      const pageKeys = wantPages ? wantPages.filter((p)=>pages[p]) : Object.keys(pages);
      const queue = [];
      // only_missing: do fronty jen stránky bez překladu nebo se změněným českým textem
      const fresh = new Set();
      if (body.only_missing === true) {
        const { data: ovRows } = await sb.from('app_settings').select('key').like('key', 'pages_overlay.%');
        const { data: srcRows } = await sb.from('app_settings').select('key, value').like('key', 'pages_overlay_src.%');
        const have = new Set((ovRows || []).map((r)=>r.key));
        const src = new Map((srcRows || []).map((r)=>[
            r.key,
            r.value
          ]));
        for (const p of pageKeys){
          const h = await treeHash(pages[p]);
          for (const l of targetLangs)if (have.has(`pages_overlay.${p}.${l}`) && src.get(`pages_overlay_src.${p}.${l}`) === h) fresh.add(`${p}.${l}`);
        }
      }
      for (const p of pageKeys)for (const l of targetLangs)if (!fresh.has(`${p}.${l}`)) queue.push({
        page: p,
        lang: l
      });
      return jsonResponse({
        success: true,
        queue,
        pages: pageKeys,
        langs: targetLangs,
        source,
        skipped: fresh.size
      });
    }
    if (action === 'translate-one') {
      if (!ANTHROPIC_API_KEY) return jsonResponse({
        error: 'ANTHROPIC_API_KEY not configured'
      }, 500);
      const page = String(body.page || '');
      const lang = String(body.lang || '');
      if (!page || !LANG_NAMES[lang]) return jsonResponse({
        error: 'invalid page or lang'
      }, 400);
      const { pages } = await fetchMaster(masterUrls, sb, page);
      const masterTree = pages[page];
      if (!masterTree) return jsonResponse({
        error: `unknown page: ${page}`
      }, 404);
      const translated = await translateTree(masterTree, lang);
      const settingKey = `pages_overlay.${page}.${lang}`;
      const { error: upErr } = await sb.from('app_settings').upsert({
        key: settingKey,
        value: translated,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'key'
      });
      if (upErr) return jsonResponse({
        error: upErr.message
      }, 500);
      const { error: srcErr } = await sb.from('app_settings').upsert({
        key: `pages_overlay_src.${page}.${lang}`,
        value: await treeHash(masterTree),
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'key'
      });
      if (srcErr) console.warn('translate-pages-master: otisk se neuložil', srcErr.message);
      return jsonResponse({
        success: true,
        page,
        lang,
        key: settingKey
      });
    }
    return jsonResponse({
      error: `unknown action: ${action}`
    }, 400);
  } catch (e) {
    if (e instanceof AnthropicError) {
      // Mapování Anthropic chyb na HTTP status, který klient pozná a může zastavit
      // smyčku — `insufficient_credits` / `invalid_api_key` jsou trvalé, opakování
      // 72× by jen spamovalo log. Pošleme `abort: true` pro klienta.
      const httpStatus = e.code === 'insufficient_credits' ? 402 : e.code === 'invalid_api_key' ? 401 : e.code === 'rate_limit' ? 429 : 502;
      const abort = e.code === 'insufficient_credits' || e.code === 'invalid_api_key';
      return jsonResponse({
        error: e.message,
        code: e.code,
        abort,
        anthropic_status: e.status,
        anthropic_raw: e.raw
      }, httpStatus);
    }
    return jsonResponse({
      error: e.message
    }, 500);
  }
});
