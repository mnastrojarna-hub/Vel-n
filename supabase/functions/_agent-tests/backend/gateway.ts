// Lokální brána kompatibilní se supabase-js: /rest/v1 → PostgREST, /auth/v1/user → testovací
// uživatelé (JWT podepsané lokálním klíčem), /functions/v1 → oba agenti (worker dle hlavičky
// x-agent-test-worker) + atrapy ostatních edge funkcí, /storage/v1 → atrapa. Nic neopouští 127.0.0.1.
// Spuštění: deno run -A gateway.ts   (env AGENT_T_STUB_LOG = kam zapisovat volání atrap)
import { company } from './stubs.ts'
import { PORTS, verifyJwt } from '../lib/config.ts'

const REST = `http://127.0.0.1:${PORTS.postgrest}`
const STUB_LOG = Deno.env.get('AGENT_T_STUB_LOG') || ''
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
const log = (rec: Record<string, unknown>) => {
  if (STUB_LOG) try { Deno.writeTextFileSync(STUB_LOG, JSON.stringify({ at: new Date().toISOString(), ...rec }) + '\n', { append: true }) } catch { /* jen záznam */ }
}
const bearer = (req: Request) => (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
const HOP = new Set(['host', 'connection', 'content-length', 'accept-encoding', 'x-agent-test-worker'])

async function proxy(req: Request, target: string): Promise<Response> {
  const headers = new Headers()
  for (const [k, v] of req.headers) if (!HOP.has(k.toLowerCase())) headers.set(k, v)
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer()
  try {
    const r = await fetch(target, { method: req.method, headers, body })
    const h = new Headers(r.headers); h.delete('content-encoding'); h.delete('content-length')
    return new Response(r.body, { status: r.status, headers: h })
  } catch (e) {
    return json({ error: `agent-tests gateway: ${(e as Error).message}` }, 502)
  }
}

async function authUser(req: Request): Promise<Response> {
  const claims = await verifyJwt(bearer(req))
  if (!claims || claims.role !== 'authenticated' || !claims.sub) return json({ code: 401, msg: 'invalid JWT (agent-tests)' }, 401)
  return json({
    id: claims.sub, aud: 'authenticated', role: 'authenticated', email: claims.email || null,
    app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  })
}

async function functions(req: Request, name: string): Promise<Response> {
  if (name === 'ai-public-agent' || name === 'ai-moto-agent') {
    const w = Number(req.headers.get('x-agent-test-worker') || 0)
    const port = PORTS.workers + w * 2 + (name === 'ai-public-agent' ? 0 : 1)
    return proxy(req, `http://127.0.0.1:${port}/`)
  }
  // atrapy ostatních edge funkcí (nic neodesílají, jen zapíšou volání)
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  log({ kind: 'function_stub', name, body })
  if (name === 'qr-payment') {
    const c = await company()
    const id = String(body.booking_id || '')
    return json({ success: true, account: c.bank_account, iban: c.bank_iban, bank: c.bank_name, vs: '2699000001',
      amount: null, due_hours: 4, invoice_number: null, booking_number: '#' + id.slice(-8).toUpperCase(), stub: true })
  }
  return json({ success: true, stub: true, function: name })
}

Deno.serve({ port: PORTS.gateway, hostname: '127.0.0.1', onListen: () => console.log(`gateway :${PORTS.gateway}`) }, async (req) => {
  const u = new URL(req.url)
  if (u.pathname === '/__health') return json({ ok: true })
  if (u.pathname.startsWith('/rest/v1')) return proxy(req, REST + (u.pathname.slice('/rest/v1'.length) || '/') + u.search)
  if (u.pathname === '/auth/v1/user') return authUser(req)
  if (u.pathname.startsWith('/auth/v1')) return json({ code: 404, msg: 'agent-tests: auth endpoint není emulován' }, 404)
  if (u.pathname.startsWith('/functions/v1/')) return functions(req, u.pathname.split('/')[3] || '')
  if (u.pathname.startsWith('/storage/v1')) { log({ kind: 'storage_stub', path: u.pathname }); return json({ statusCode: '404', error: 'not_found', message: 'agent-tests: storage je atrapa' }, 404) }
  return json({ error: 'agent-tests: neznámá cesta' }, 404)
})
