// ===== _shared/mkt/core.ts =====
// Společný základ edge funkcí Marketingu (mkt-admin, mkt-publish): kdo volá, nastavení, odpovědi.
// Dokud databázová část (SQL 20261226a–g) neexistuje, loadSettings vrátí { missing: true } a funkce
// odpovědí „sql_missing“ — nic nedělají a nic nespadne.
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { authClassify } from '../auth.ts'

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
export const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

export type Row = Record<string, unknown>
export type Settings = { master: Row; studio: Row; publish: Row; ads: Row; measure: Row; runtime: Row }

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', (Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function sqlMissing(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false
  return /PGRST20[245]|42P01|42703|42883|could not find the (function|table)|does not exist/i
    .test(`${e.code || ''} ${e.message || ''}`)
}

/** Kdo volá: 'service' (cron / server), 'manager' (účet Velínu s přístupem do Marketingu) nebo null. */
export async function mktCaller(req: Request, sb: SupabaseClient): Promise<{ kind: 'service' | 'manager' | null; userId?: string; superadmin?: boolean }> {
  const c = await authClassify(req, { adminRoles: ['superadmin', 'manager', 'operator', 'viewer', 'admin'] })
  if (c.kind === 'service') return { kind: 'service' }
  if (c.kind !== 'admin' || !c.userId) return { kind: null }
  const { data } = await sb.from('admin_users').select('role, active, permissions').eq('id', c.userId).maybeSingle()
  const a = data as { role?: string; active?: boolean; permissions?: { sections?: unknown } } | null
  if (!a || a.active !== true) return { kind: null }
  const superadmin = a.role === 'superadmin'
  const sections = a.permissions?.sections
  // stejné pravidlo jako SQL mkt_is_manager(): superadmin, účet bez omezení sekcí, nebo se sekcí „marketing“
  const ok = superadmin || !Array.isArray(sections) || sections.includes('marketing')
  return ok ? { kind: 'manager', userId: c.userId, superadmin } : { kind: null }
}

export async function loadSettings(sb: SupabaseClient): Promise<{ missing: boolean; settings: Settings }> {
  const empty: Settings = { master: {}, studio: {}, publish: {}, ads: {}, measure: {}, runtime: {} }
  const { data, error } = await sb.from('mkt_settings').select('key, value')
  if (error) return { missing: sqlMissing(error), settings: empty }
  for (const r of (data || []) as { key: string; value: Row }[]) {
    if (r.key in empty && r.value && typeof r.value === 'object') (empty as unknown as Record<string, Row>)[r.key] = r.value
  }
  return { missing: false, settings: empty }
}

export const masterOn = (s: Settings) => s.master.enabled === true
export const env = (name: string) => (Deno.env.get(name) ?? '').trim()
export const has = (name: string) => env(name).length > 0

/** Veřejná adresa souboru v úložišti „marketing“. */
export function publicUrl(path: string): string {
  const clean = String(path || '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')
  return `${env('SUPABASE_URL')}/storage/v1/object/public/marketing/${clean}`
}

/** fetch s časovým limitem; odpověď vrací jako { ok, status, data } a nikdy nevyhazuje výjimku. */
export async function call(url: string, init: RequestInit = {}, timeoutMs = 25000): Promise<{ ok: boolean; status: number; data: Row; text: string }> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal })
    const text = await r.text()
    let data: Row = {}
    try { data = text ? JSON.parse(text) : {} } catch { /* odpověď není JSON */ }
    return { ok: r.ok, status: r.status, data, text: text.slice(0, 600) }
  } catch (e) {
    return { ok: false, status: 0, data: {}, text: (e as Error).name === 'AbortError' ? 'timeout' : String((e as Error).message || e) }
  } finally {
    clearTimeout(t)
  }
}

/** Čitelný důvod chyby z odpovědi cizího API (Meta: error.message, Google: error.message). */
export function apiError(r: { status: number; data: Row; text: string }): string {
  const e = r.data?.error as Row | string | undefined
  const msg = typeof e === 'string' ? e : (e?.message as string) || (r.data?.error_description as string) || r.text || ''
  return `HTTP ${r.status}${msg ? ` — ${String(msg).slice(0, 300)}` : ''}`
}
