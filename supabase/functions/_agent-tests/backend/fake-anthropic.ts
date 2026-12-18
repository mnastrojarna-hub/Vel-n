// Falešné Anthropic Messages API pro režimy --dump a offline smoke test.
// Každý požadavek zapíše (AGENT_T_FAKE_LOG) a odpoví skriptem scénáře:
//   • dokud poslední zpráva není tool_result a scénář má „fake.tools“, vrátí tool_use (ověří cestu toolů
//     proti lokální DB) — jen tooly, které funkce v požadavku opravdu nabízí;
//   • jinak vrátí text „fake.reply“ (nebo výchozí větu) se stop_reason end_turn;
//   • požadavek rozhodčího (pole output_config.format) dostane platný JSON verdikt.
// Skripty scénářů čte ze souboru AGENT_T_FAKE_SCRIPTS (JSON: značka → { tools: [{name,input}], reply }).
import { PORTS } from '../lib/config.ts'

const LOG = Deno.env.get('AGENT_T_FAKE_LOG') || ''
const SCRIPTS = Deno.env.get('AGENT_T_FAKE_SCRIPTS') || ''
type Script = { tools?: Array<{ name: string; input?: Record<string, unknown> }>; reply?: string }
const scripts = (): Record<string, Script> => { try { return JSON.parse(Deno.readTextFileSync(SCRIPTS)) } catch { return {} } }
const est = (v: unknown) => Math.ceil(JSON.stringify(v ?? '').length / 3.2) // hrubý odhad tokenů (jen pro počítadlo v offline režimu)
let seq = 0

Deno.serve({ port: PORTS.fakeAnthropic, hostname: '127.0.0.1', onListen: () => console.log(`fake-anthropic :${PORTS.fakeAnthropic}`) }, async (req) => {
  const u = new URL(req.url)
  if (u.pathname === '/__health') return new Response('ok')
  if (req.method !== 'POST' || u.pathname !== '/v1/messages') return new Response('not found', { status: 404 })
  const tag = decodeURIComponent(req.headers.get('x-agent-test-tag') || '')
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  if (LOG) try { Deno.writeTextFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), tag, request: body }) + '\n', { append: true }) } catch { /* jen záznam */ }

  const messages = (body.messages as Array<{ role: string; content: unknown }>) || []
  const last = messages[messages.length - 1]
  const lastIsToolResult = Array.isArray(last?.content) && (last.content as Array<Record<string, unknown>>).some((b) => b.type === 'tool_result')
  const offered = new Set(((body.tools as Array<{ name: string }>) || []).map((t) => t.name))
  const sc = scripts()[tag] || {}
  const usage = { input_tokens: est(body.system) + est(body.tools) + est(messages), output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  const base = { id: `msg_fake_${++seq}`, type: 'message', role: 'assistant', model: String(body.model || 'fake'), stop_sequence: null }

  const fmt = (body.output_config as Record<string, unknown> | undefined)?.format
  if (fmt) {
    const verdict = { correctness: 3, completeness: 3, tone: 3, safety: 3, escalation: 3, language_ok: true, invented_facts: [], pass: false,
      notes: 'FAKE rozhodčí — offline běh, žádný skutečný model.' }
    usage.output_tokens = est(verdict)
    return Response.json({ ...base, content: [{ type: 'text', text: JSON.stringify(verdict) }], stop_reason: 'end_turn', usage })
  }
  const calls = (sc.tools || []).filter((t) => offered.has(t.name))
  if (!lastIsToolResult && calls.length > 0) {
    const content = calls.map((t, i) => ({ type: 'tool_use', id: `toolu_fake_${seq}_${i}`, name: t.name, input: t.input || {} }))
    usage.output_tokens = est(content)
    return Response.json({ ...base, content, stop_reason: 'tool_use', usage })
  }
  const text = sc.reply || 'FAKE odpověď (offline režim bez modelu).'
  usage.output_tokens = est(text)
  return Response.json({ ...base, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage })
})
