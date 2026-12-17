// Testy AI agentů — společná konfigurace (porty, cesty, lokální JWT). Nic z toho není tajné:
// „tajemství“ JWT je pevná lokální konstanta jen pro PostgREST na 127.0.0.1.
export const HARNESS_DIR = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
export const FUNCTIONS_DIR = HARNESS_DIR.replace(/\/[^/]+$/, '')
export const OUT_DIR = Deno.env.get('AGENT_T_OUT') || `${HARNESS_DIR}/out`
export const CACHE_DIR = `${HARNESS_DIR}/.cache`

const base = Number(Deno.env.get('AGENT_T_PORT_BASE') || 54410)
export const PORTS = { postgrest: base, gateway: base + 1, fakeAnthropic: base + 2, workers: base + 10 }

export const PG = {
  host: Deno.env.get('AGENT_T_PGHOST') || '/tmp',
  port: Deno.env.get('AGENT_T_PGPORT') || '54329',
  user: Deno.env.get('AGENT_T_PGUSER') || 'postgres',
  template: Deno.env.get('AGENT_T_TEMPLATE_DB') || 'agent_t',
  run: Deno.env.get('AGENT_T_RUN_DB') || 'agent_t_run',
}

export const JWT_SECRET = 'agent-tests-local-only-secret-0123456789abcdef'
export const GATEWAY_URL = `http://127.0.0.1:${PORTS.gateway}`
export const FAKE_ANTHROPIC_URL = `http://127.0.0.1:${PORTS.fakeAnthropic}`
export const ANTHROPIC_HOST = 'api.anthropic.com'
export const POSTGREST_VERSION = 'v12.2.3'

export const AGENTS = {
  web: { fn: 'ai-public-agent', entry: `${FUNCTIONS_DIR}/ai-public-agent/index.ts` },
  app: { fn: 'ai-moto-agent', entry: `${FUNCTIONS_DIR}/ai-moto-agent/index.ts` },
} as const
export type AgentKey = keyof typeof AGENTS

const enc = new TextEncoder()
const b64u = (b: Uint8Array | string) =>
  btoa(typeof b === 'string' ? b : String.fromCharCode(...b)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')

/** HS256 JWT pro lokální PostgREST (role anon / authenticated / service_role). */
export async function signJwt(claims: Record<string, unknown>): Promise<string> {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64u(enc.encode(JSON.stringify({ iss: 'agent-tests', exp: 4102444800, ...claims })))
  const key = await crypto.subtle.importKey('raw', enc.encode(JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${head}.${body}`)))
  return `${head}.${body}.${b64u(sig)}`
}

export function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const p = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p), (c) => c.charCodeAt(0))))
  } catch { return null }
}

export async function verifyJwt(token: string): Promise<Record<string, unknown> | null> {
  const [h, b, s] = token.split('.')
  if (!h || !b || !s) return null
  const key = await crypto.subtle.importKey('raw', enc.encode(JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${h}.${b}`))))
  return sig === s ? decodeJwt(token) : null
}

export async function psql(db: string, sql: string, opts: { json?: boolean } = {}): Promise<string> {
  const p = new Deno.Command('psql', {
    args: ['-h', PG.host, '-p', PG.port, '-U', PG.user, '-d', db, '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-c', sql],
    stdout: 'piped', stderr: 'piped',
  })
  const r = await p.output()
  const out = new TextDecoder().decode(r.stdout).trim()
  if (!r.success) throw new Error(`psql(${db}): ${new TextDecoder().decode(r.stderr).trim().slice(0, 500)}`)
  return opts.json ? out : out
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
export async function waitHttp(url: string, ms = 15000): Promise<boolean> {
  const t = Date.now()
  while (Date.now() - t < ms) {
    try { const r = await fetch(url); await r.body?.cancel(); return true } catch { await sleep(150) }
  }
  return false
}
