// Obal edge funkce pro lokální testy — funkce samotná se NEMĚNÍ (černá skříňka).
//  1) přesměruje poslech z výchozího portu (std serve → 8000) na AGENT_T_PORT,
//  2) obalí globální fetch: volání api.anthropic.com zaznamená (požadavek i odpověď vč. usage)
//     do JSONL a podle režimu ho pošle na lokální falešný endpoint (fake) nebo na skutečné API (real);
//     vše mimo lokální vrstvu a Anthropic je ZAKÁZANÉ (žádná živá služba, Stripe, cizí weby),
//  3) aktuální značku scénáře čte ze souboru AGENT_T_TAG_FILE (jeden proces = jeden worker).
// Spuštění: deno run -A launcher.ts <cesta k index.ts funkce>
const ENTRY = Deno.args[0]
const PORT = Number(Deno.env.get('AGENT_T_PORT') || 0)
const MODE = Deno.env.get('AGENT_T_MODE') || 'fake' // fake | real
const FAKE = Deno.env.get('AGENT_T_FAKE_URL') || ''
const TAP = Deno.env.get('AGENT_T_TAP_FILE') || ''
const TAG_FILE = Deno.env.get('AGENT_T_TAG_FILE') || ''
const BLOBS = Deno.env.get('AGENT_T_BLOB_DIR') || ''
const LOCAL = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '')
if (!ENTRY || !PORT || !LOCAL.startsWith('http://127.0.0.1')) {
  console.error('launcher: chybí vstup / port, nebo SUPABASE_URL není lokální — odmítám start'); Deno.exit(2)
}

const realListen = Deno.listen.bind(Deno)
// deno-lint-ignore no-explicit-any
;(Deno as any).listen = (o: any) => realListen({ ...o, port: PORT, hostname: '127.0.0.1' })

const tag = (): string => { try { return Deno.readTextFileSync(TAG_FILE).trim() } catch { return '' } }
const tap = (rec: Record<string, unknown>) => {
  if (!TAP) return
  try { Deno.writeTextFileSync(TAP, JSON.stringify({ at: new Date().toISOString(), tag: tag(), ...rec }) + '\n', { append: true }) } catch { /* jen záznam */ }
}

// system prompt a tooly jsou velké a opakují se → do záznamu jde jen odkaz, obsah jednou do blobs/<druh>-<sha>.json
async function ref(kind: string, v: unknown): Promise<unknown> {
  if (!BLOBS || v == null) return v
  const json = JSON.stringify(v)
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json)))
  const sha = Array.from(d.slice(0, 8)).map((b) => b.toString(16).padStart(2, '0')).join('')
  const file = `${BLOBS}/${kind}-${sha}.json`
  try { Deno.statSync(file) } catch { try { Deno.writeTextFileSync(file, json) } catch { return v } }
  return { $ref: sha }
}
async function slim(body: unknown): Promise<unknown> {
  if (!body || typeof body !== 'object') return body
  const b = body as Record<string, unknown>
  return { ...b, system: await ref('system', b.system), tools: await ref('tools', b.tools) }
}

const realFetch = globalThis.fetch.bind(globalThis)
globalThis.fetch = async (input: Request | URL | string, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url.startsWith(LOCAL + '/') || url.startsWith('http://127.0.0.1:')) return realFetch(input, init)
  if (url.startsWith('https://api.anthropic.com/')) {
    let body: unknown = null
    try { body = JSON.parse(String(init?.body ?? '')) } catch { /* nečitelné tělo jen zaznamenáme */ }
    const t0 = Date.now()
    const target = MODE === 'real' ? url : FAKE + new URL(url).pathname
    const headers = new Headers(init?.headers)
    if (MODE !== 'real') { headers.set('x-api-key', 'fake'); headers.set('x-agent-test-tag', encodeURIComponent(tag())) }
    try {
      const resp = await realFetch(target, { ...init, headers })
      const text = await resp.text()
      let parsed: unknown = null
      try { parsed = JSON.parse(text) } catch { parsed = { raw: text.slice(0, 2000) } }
      tap({ kind: 'anthropic', mode: MODE, ms: Date.now() - t0, status: resp.status, request: await slim(body), response: parsed })
      return new Response(text, { status: resp.status, headers: resp.headers })
    } catch (e) {
      tap({ kind: 'anthropic', mode: MODE, ms: Date.now() - t0, status: 0, request: await slim(body), error: String((e as Error).message) })
      throw e
    }
  }
  tap({ kind: 'blocked_fetch', url: url.slice(0, 300) })
  return new Response(JSON.stringify({ error: 'agent-tests: externí volání zakázáno' }), { status: 599, headers: { 'content-type': 'application/json' } })
}

await import('file://' + ENTRY)
