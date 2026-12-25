// Volání Claude (Anthropic API) se strukturovaným výstupem (JSON podle schématu).
// - odpověď se čte proudem (dlouhé přemýšlení by jinak narazilo na časový limit spojení)
// - při odmítnutí z bezpečnostních důvodů zkusí API samo záložní model (fallbacks: "default")
// - stálá část zadání (předlohy seriálu) je v system a ukládá se do mezipaměti (cache_control)
import Anthropic from '@anthropic-ai/sdk'
import { env, UserError } from './env.js'

// USD za milion tokenů (vstup, výstup) — pro odhad nákladů ve Velínu
const PRICES = {
  'claude-fable-5-2': [8, 40], 'claude-opus-5-6': [4, 20], 'claude-sonnet-5-6': [2, 10], 'claude-haiku-5-5': [0.1, 0.5],
}
export const DEFAULT_MODEL = 'claude-opus-5-6'

let client = null
const api = () => {
  if (!env('ANTHROPIC_API_KEY')) throw new UserError('Chybí přístup ke Claude (ANTHROPIC_API_KEY v GitHub Secrets).')
  return (client ??= new Anthropic())
}

export function usageUsd(model, u = {}) {
  const [pin, pout] = PRICES[model] || PRICES[DEFAULT_MODEL]
  const input = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1
  return (input * pin + (u.output_tokens || 0) * pout) / 1e6
}

/**
 * Jedna otázka → JSON podle schématu.
 * @param {{model?: string, effort?: string, system: string, user: string | object[], schema: object, maxTokens?: number}} o
 *   user = text, nebo bloky obsahu (text a obrázky) pro kontrolu obrázků
 * @returns {Promise<{data: any, usd: number, model: string, tokens_in: number, tokens_out: number}>}
 */
export async function askJson({ model, effort = 'high', system, user, schema, maxTokens = 32000 }) {
  const m = model || DEFAULT_MODEL
  let msg
  try {
    const stream = api().beta.messages.stream({
      model: m,
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }],
      output_config: { effort, format: { type: 'json_schema', schema } },
    })
    msg = await stream.finalMessage()
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new UserError('Claude odmítl přístupový klíč (ANTHROPIC_API_KEY).')
    if (e instanceof Anthropic.BadRequestError) throw new UserError(`Claude nepřijal požadavek: ${e.message}`)
    if (e instanceof Anthropic.RateLimitError) throw new Error('Claude: překročen limit požadavků, zkusí se později.')
    if (e instanceof Anthropic.APIError) throw new Error(`Claude: chyba ${e.status}: ${e.message}`)
    throw e
  }
  const usd = usageUsd(msg.model || m, msg.usage)
  const base = { usd, model: msg.model || m, tokens_in: msg.usage?.input_tokens || 0, tokens_out: msg.usage?.output_tokens || 0 }
  if (msg.stop_reason === 'refusal') {
    throw new UserError(`Claude odmítl zadání zpracovat${msg.stop_details?.category ? ` (${msg.stop_details.category})` : ''}.`)
  }
  if (msg.stop_reason !== 'end_turn') throw new Error(`Claude nedokončil odpověď (${msg.stop_reason}).`)
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('')
  let data
  try { data = JSON.parse(text) } catch { throw new Error('Claude vrátil odpověď, která není platný JSON.') }
  return { data, ...base }
}
