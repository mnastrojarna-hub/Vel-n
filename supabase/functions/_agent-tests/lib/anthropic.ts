// Jediný klient Anthropic Messages API v harnessu (rozhodčí). Edge funkce volají API samy (přes
// launcher). Režim fake = lokální falešný endpoint, real = api.anthropic.com s klíčem z prostředí.
// Syrové HTTP záměrně (stejně jako edge funkce projektu; bez npm závislostí, funguje offline).
import { FAKE_ANTHROPIC_URL } from './config.ts'

export interface Usage { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number }
export interface MessageResponse { content: Array<Record<string, unknown>>; stop_reason: string; model?: string; usage?: Usage; stop_details?: Record<string, unknown> | null }

// Modely, které mohou vrátit stop_reason „refusal“ a umí serverový fallback (beta hlavička níže).
const FALLBACK_MODELS = /^claude-(opus-5|opus-5-5|sonnet-5-5|fable-5)/

export async function callMessages(body: Record<string, unknown>, mode: 'fake' | 'real', tag = ''): Promise<MessageResponse> {
  const url = (mode === 'real' ? 'https://api.anthropic.com' : FAKE_ANTHROPIC_URL) + '/v1/messages'
  const key = mode === 'real' ? (Deno.env.get('ANTHROPIC_API_KEY') || '') : 'fake-key-offline'
  if (!key) throw new Error('chybí ANTHROPIC_API_KEY v prostředí')
  const headers: Record<string, string> = { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }
  const payload = { ...body }
  if (mode === 'real' && FALLBACK_MODELS.test(String(body.model))) {
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'
    payload.fallbacks = 'default'
  }
  if (mode !== 'real') headers['x-agent-test-tag'] = encodeURIComponent(tag)
  let lastErr = ''
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(180_000) })
      if (r.ok) return await r.json() as MessageResponse
      lastErr = `${r.status} ${(await r.text()).slice(0, 300)}`
      if (r.status !== 429 && r.status < 500) break
    } catch (e) { lastErr = String((e as Error).message) }
    await new Promise((res) => setTimeout(res, 1500 * (attempt + 1) ** 2))
  }
  throw new Error(`Anthropic: ${lastErr}`)
}

// Orientační ceník (USD / 1M tokenů) pro počítadlo nákladů — ověřit proti aktuálnímu ceníku.
const PRICES: Record<string, { in: number; out: number; cacheRead: number }> = {
  'claude-sonnet-4-6': { in: 3, out: 15, cacheRead: 0.3 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01 },
  'claude-fable-5-2': { in: 8, out: 40, cacheRead: 0.2 },
}
export function costUsd(model: string, u: Usage | undefined): number {
  const p = PRICES[model] || PRICES['claude-sonnet-4-6']
  if (!u) return 0
  return ((u.input_tokens || 0) * p.in + (u.cache_creation_input_tokens || 0) * p.in * 1.25
    + (u.cache_read_input_tokens || 0) * p.cacheRead + (u.output_tokens || 0) * p.out) / 1e6
}
export function addUsage(a: Required<Usage>, u?: Usage): Required<Usage> {
  a.input_tokens += u?.input_tokens || 0; a.output_tokens += u?.output_tokens || 0
  a.cache_creation_input_tokens += u?.cache_creation_input_tokens || 0; a.cache_read_input_tokens += u?.cache_read_input_tokens || 0
  return a
}
export const zeroUsage = (): Required<Usage> => ({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 })
