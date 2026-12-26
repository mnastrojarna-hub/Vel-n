// ===== _shared/mkt/core.ts =====
// Společný základ edge funkcí Marketingu (mkt-admin, mkt-publish): kdo volá, nastavení, odpovědi.
// Dokud databázová část (SQL 20261226a–g) neexistuje, loadSettings vrátí { missing: true } a funkce
// odpovědí „sql_missing“ — nic nedělají a nic nespadne.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { authClassify } from '../auth.ts';
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};
export const json = (o, status = 200)=>new Response(JSON.stringify(o), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json'
    }
  });
export function serviceClient() {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? '', {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}
export function sqlMissing(e) {
  if (!e) return false;
  return /PGRST20[245]|42P01|42703|42883|could not find the (function|table)|does not exist/i.test(`${e.code || ''} ${e.message || ''}`);
}
/** Kdo volá: 'service' (cron / server), 'manager' (účet Velínu s přístupem do Marketingu) nebo null. */ export async function mktCaller(req, sb) {
  const c = await authClassify(req, {
    adminRoles: [
      'superadmin',
      'manager',
      'operator',
      'viewer',
      'admin'
    ]
  });
  if (c.kind === 'service') return {
    kind: 'service'
  };
  if (c.kind !== 'admin' || !c.userId) return {
    kind: null
  };
  const { data } = await sb.from('admin_users').select('role, active, permissions').eq('id', c.userId).maybeSingle();
  const a = data;
  if (!a || a.active !== true) return {
    kind: null
  };
  const superadmin = a.role === 'superadmin';
  const sections = a.permissions?.sections;
  // stejné pravidlo jako SQL mkt_is_manager(): superadmin, účet bez omezení sekcí, nebo se sekcí „marketing“
  const ok = superadmin || !Array.isArray(sections) || sections.includes('marketing');
  return ok ? {
    kind: 'manager',
    userId: c.userId,
    superadmin
  } : {
    kind: null
  };
}
export async function loadSettings(sb) {
  const empty = {
    master: {},
    studio: {},
    publish: {},
    ads: {},
    measure: {},
    runtime: {}
  };
  const { data, error } = await sb.from('mkt_settings').select('key, value');
  if (error) return {
    missing: sqlMissing(error),
    settings: empty
  };
  for (const r of data || []){
    if (r.key in empty && r.value && typeof r.value === 'object') empty[r.key] = r.value;
  }
  return {
    missing: false,
    settings: empty
  };
}
export const masterOn = (s)=>s.master.enabled === true;
export const env = (name)=>(Deno.env.get(name) ?? '').trim();
export const has = (name)=>env(name).length > 0;
/** Veřejná adresa souboru v úložišti „marketing“. */ export function publicUrl(path) {
  const clean = String(path || '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
  return `${env('SUPABASE_URL')}/storage/v1/object/public/marketing/${clean}`;
}
/** fetch s časovým limitem; odpověď vrací jako { ok, status, data } a nikdy nevyhazuje výjimku. */ export async function call(url, init = {}, timeoutMs = 25000) {
  const ctl = new AbortController();
  const t = setTimeout(()=>ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      ...init,
      signal: ctl.signal
    });
    const text = await r.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch  {}
    return {
      ok: r.ok,
      status: r.status,
      data,
      text: text.slice(0, 600)
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      data: {},
      text: e.name === 'AbortError' ? 'timeout' : String(e.message || e)
    };
  } finally{
    clearTimeout(t);
  }
}
/** Čitelný důvod chyby z odpovědi cizího API (Meta: error.message, Google: error.message). */ export function apiError(r) {
  const e = r.data?.error;
  const msg = typeof e === 'string' ? e : e?.message || r.data?.error_description || r.text || '';
  return `HTTP ${r.status}${msg ? ` — ${String(msg).slice(0, 300)}` : ''}`;
}
