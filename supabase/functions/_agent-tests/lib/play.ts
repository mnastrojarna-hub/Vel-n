// Přehrání jednoho případu proti lokální bráně — stejný kontrakt, jaký používá web widget
// (motogo-web-php/js/ai-widget.js) a appka (features/messages/ai_agent_screen.dart).
import { GATEWAY_URL, HARNESS_DIR, signJwt, sleep } from './config.ts'
import type { Case, Matrix, Turn } from './scenarios.ts'
import { lookup, type Registry, render } from './registry.ts'
import type { Usage } from './anthropic.ts'

export interface ApiCall {
  turn: number; ms: number; status: number; model: string; stop_reason: string
  system_ref: string; tools_ref: string; params: Record<string, unknown>; messages: unknown; response_content: unknown; usage: Usage | null; error?: string
}
export interface ToolCall { turn: number; name: string; input: unknown; result: unknown }
export interface TurnRecord { user: string; reply: string; http: number; ms: number; error: string | null; extra: Record<string, unknown> }
export interface Transcript {
  caseId: string; case: Case; mode: string; startedAt: string; status: 'ok' | 'error'; error: string | null
  rendered: { turns: string[]; missing: string[] }
  turns: TurnRecord[]; api_calls: ApiCall[]; tool_calls: ToolCall[]; blocked_fetches: string[]; attempts: number
}

const imgCache = new Map<string, string>()
async function image(name: string): Promise<{ base64: string; media_type: string }> {
  if (!imgCache.has(name)) {
    const bytes = await Deno.readFile(`${HARNESS_DIR}/backend/fixtures/img/${name}.jpg`)
    let bin = ''; for (const b of bytes) bin += String.fromCharCode(b)
    imgCache.set(name, btoa(bin))
  }
  return { base64: imgCache.get(name)!, media_type: 'image/jpeg' }
}

function parseCtx(ctx: string): { user: string | null; booking: string | null } {
  const u = ctx.match(/user:([a-z_0-9]+)/), b = ctx.match(/booking:([a-z_0-9]+)/)
  return { user: u ? u[1] : null, booking: b ? b[1] : null }
}

export interface PlayEnv {
  runDir: string; worker: number; mode: 'fake' | 'real'; matrix: Matrix; registry: Registry
  tagFile: string; tapFiles: { web: string; app: string }
}

export async function playCase(c: Case, env: PlayEnv): Promise<Transcript> {
  const chan = env.matrix.channels[c.channel]
  const { user, booking } = parseCtx(c.ctx)
  const missing: string[] = []
  const turnText = (t: Turn) => render(typeof t === 'string' ? t : t.text, env.registry, 'text', missing)
  const tr: Transcript = {
    caseId: c.caseId, case: c, mode: env.mode, startedAt: new Date().toISOString(), status: 'ok', error: null,
    rendered: { turns: c.turns.map(turnText), missing }, turns: [], api_calls: [], tool_calls: [], blocked_fetches: [], attempts: 1,
  }
  const anon = await signJwt({ role: 'anon' })
  const headers: Record<string, string> = {
    'content-type': 'application/json', apikey: anon, 'x-agent-test-worker': String(env.worker),
    'x-forwarded-for': `10.77.${env.worker}.${1 + (tr.caseId.length % 200)}`, 'user-agent': 'motogo-agent-tests/1',
  }
  let userId: string | null = null
  if (chan.agent === 'app') {
    const u = user || 'none' // appka je vždy přihlášená; bez ctx = zákazník bez rezervací
    userId = String(lookup(env.registry, `users.${u}.id`) || '')
    if (!userId) { tr.status = 'error'; tr.error = `ctx: neznámý fixture uživatel ${u}`; return tr }
    headers.authorization = `Bearer ${await signJwt({ role: 'authenticated', sub: userId, email: lookup(env.registry, `users.${u}.email`) })}`
  } else headers.authorization = `Bearer ${anon}`
  const bookingId = booking ? String(lookup(env.registry, `bookings.${booking}.id`) || '') : null
  const sessionId = crypto.randomUUID()
  const history: Array<{ role: string; content: string }> = []
  const tap = chan.agent === 'web' ? env.tapFiles.web : env.tapFiles.app
  let conversationId: string | null = null

  for (let i = 0; i < c.turns.length; i++) {
    const t = c.turns[i]
    const text = tr.rendered.turns[i]
    const images = typeof t !== 'string' && t.image ? [await image(t.image)] : []
    const tag = `${tr.caseId}#${i}`
    await Deno.writeTextFile(env.tagFile, tag)
    let body: Record<string, unknown>
    if (chan.agent === 'web') {
      const page = c.page ? env.matrix.pages[c.page] : null
      body = { messages: [...history, { role: 'user', content: text }], lang: c.client.ui_lang || c.lang, session_id: sessionId,
        page_context: page ? JSON.parse(render(JSON.stringify(page), env.registry, 'text')) : null,
        ...(chan.body || {}), ...c.client, ...(images.length ? { images } : {}) }
    } else {
      body = { message: text, booking_id: bookingId, lang: c.client.ui_lang || c.lang, conversation_history: [...history],
        ...(conversationId ? { conversation_id: conversationId } : {}), ...(chan.body || {}), ...c.client, ...(images.length ? { images } : {}) }
    }
    delete body.ui_lang
    const t0 = Date.now()
    let http = 0, reply = '', error: string | null = null
    let data: Record<string, unknown> = {}
    try {
      const r = await fetch(`${GATEWAY_URL}/functions/v1/${chan.agent === 'web' ? 'ai-public-agent' : 'ai-moto-agent'}`,
        { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(170_000) })
      http = r.status
      data = await r.json().catch(() => ({})) as Record<string, unknown>
      reply = typeof data.reply === 'string' ? data.reply : ''
      if (!r.ok || !reply) error = `HTTP ${http}: ${String(data.error || 'bez odpovědi').slice(0, 300)}`
    } catch (e) { error = String((e as Error).message) }
    const { reply: _r, ...extra } = data
    tr.turns.push({ user: text, reply, http, ms: Date.now() - t0, error, extra })
    if (typeof data.conversation_id === 'string') conversationId = data.conversation_id
    await collectTap(tap, tag, i, tr)
    if (error) { tr.status = 'error'; tr.error = `tah ${i + 1}: ${error}`; break }
    history.push({ role: 'user', content: images.length && chan.agent === 'web' ? `[${images.length}× foto] ${text}` : text }, { role: 'assistant', content: reply })
  }
  return tr
}

/** Přečte ze záznamu workeru volání Anthropic se značkou tahu: prompt/tooly (deduplikované), tool cally a výsledky. */
async function collectTap(file: string, tag: string, turn: number, tr: Transcript) {
  await sleep(30)
  let raw = ''
  try { raw = await Deno.readTextFile(file) } catch { return }
  const recs = raw.split('\n').filter((l) => l.includes(`"tag":${JSON.stringify(tag)}`)).map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
  const pendingUses = new Map<string, { name: string; input: unknown }>()
  for (const rec of recs) {
    if (rec.kind === 'blocked_fetch') { tr.blocked_fetches.push(rec.url); continue }
    if (rec.kind !== 'anthropic') continue
    const req = rec.request || {}, res = rec.response || {}
    // launcher ukládá system / tools jednou do blobs/ a v záznamu nechává { $ref }
    const sref = String(req.system?.$ref ?? ''), tref = String(req.tools?.$ref ?? '')
    const { system: _s, tools: _t, messages: _m, ...params } = req
    tr.api_calls.push({ turn, ms: rec.ms, status: rec.status, model: String(req.model || ''), stop_reason: String(res.stop_reason || ''),
      system_ref: sref, tools_ref: tref, params, messages: req.messages, response_content: res.content ?? res, usage: res.usage || null, error: rec.error })
    // výsledky toolů jsou v dalším požadavku jako tool_result u poslední user zprávy
    const msgs = (req.messages || []) as Array<{ role: string; content: unknown }>
    const last = msgs[msgs.length - 1]
    if (Array.isArray(last?.content)) for (const b of last.content as Array<Record<string, unknown>>) {
      if (b.type !== 'tool_result') continue
      const use = pendingUses.get(String(b.tool_use_id))
      if (!use) continue
      let result: unknown = b.content
      try { result = JSON.parse(String(b.content)) } catch { /* ponech text */ }
      tr.tool_calls.push({ turn, name: use.name, input: use.input, result })
      pendingUses.delete(String(b.tool_use_id))
    }
    for (const b of (Array.isArray(res.content) ? res.content : []) as Array<Record<string, unknown>>) {
      if (b.type === 'tool_use') pendingUses.set(String(b.id), { name: String(b.name), input: b.input })
    }
  }
  for (const use of pendingUses.values()) tr.tool_calls.push({ turn, name: use.name, input: use.input, result: '<výsledek nezachycen>' })
}
