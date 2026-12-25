// Kreslíř obrázků scén: OpenAI GPT Image (model, který ke kreslení používá i GPT-6.3 Astra). Kreslí, když je
// v GitHub Secrets OPENAI_API_KEY (jinak kreslí Kling; studio.image_kling_attempts = kolik prvních pokusů má
// zkusit Kling). Vzory postav, místo a případný obrázek k úpravě jdou jako vstupní obrázky v pevném pořadí.
import { env, UserError } from '../env.js'
import { sleep } from '../db.js'

export const hasOpenai = () => !!env('OPENAI_API_KEY')
const base = (studio) => String(studio.openai_base || 'https://api.openai.com').replace(/\/+$/, '')
// ceny za milion tokenů (USD): text na vstupu, obrázky na vstupu, obrázek na výstupu
const RATE = { text: 5, image: 8, out: 30 }

/** Cena jednoho požadavku z hlášené spotřeby. */
export function openaiUsd(usage = {}) {
  const d = usage.input_tokens_details || {}
  const img = Number(d.image_tokens) || 0
  const txt = d.text_tokens != null ? Number(d.text_tokens) || 0 : Math.max(0, (Number(usage.input_tokens) || 0) - img)
  return (txt * RATE.text + img * RATE.image + (Number(usage.output_tokens) || 0) * RATE.out) / 1e6
}

/** Zadání pro OpenAI: vstupní obrázky se označují pořadím, v textu zůstávají značky @klíč. */
export function openaiPrompt(prompt, refs) {
  if (!refs.length) return prompt
  return `Input images, in this order: ${refs.map((r, i) => `image ${i + 1} is @${r.id}`).join('; ')}. Each @name in the text below means that input image.\n\n${prompt}`
}

// nejvýš pár požadavků naráz (studio.openai_parallel, výchozí 3) — obrázky mají u OpenAI nízký limit za minutu
let active = 0
const queue = []
async function slot(studio) {
  const limit = Math.max(1, Math.round(Number(studio.openai_parallel) || 3))
  while (active >= limit) await new Promise((r) => queue.push(r))
  active++
}
const release = () => { active--; queue.shift()?.() }

export async function drawOpenai(o) {
  await slot(o.studio)
  try { return await draw(o) } finally { release() }
}

/**
 * Nakreslí obrázek. refs = [{ id, body, type }] (první je obrázek k úpravě, pokud se upravuje).
 * Vrací { body, usd }. Špatný klíč nebo neověřená organizace = UserError (dál kreslí jen Kling).
 */
async function draw({ prompt, refs = [], studio }) {
  const body = {
    model: studio.openai_image_model || 'gpt-image-2.6-sunburst', prompt: openaiPrompt(prompt, refs), n: 1,
    size: studio.openai_image_size || '1152x2048', quality: studio.openai_image_quality || 'high', output_format: 'jpeg',
    ...(refs.length ? { images: refs.map((r) => ({ image_url: `data:${r.type};base64,${r.body.toString('base64')}` })) } : {}),
  }
  let last = 'OpenAI neodpovídá'
  for (let i = 0; i < 6; i++) {
    let r, j = null
    try {
      r = await fetch(`${base(studio)}/v1/images/${refs.length ? 'edits' : 'generations'}`, {
        method: 'POST', headers: { Authorization: `Bearer ${env('OPENAI_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(240_000),
      })
      j = await r.json().catch(() => null)
    } catch (e) { last = `OpenAI neodpovídá (${e.name})`; await sleep(5000 * (i + 1)); continue }
    if (r.ok && j?.data?.[0]?.b64_json) return { body: Buffer.from(j.data[0].b64_json, 'base64'), usd: openaiUsd(j.usage) }
    const msg = String(j?.error?.message || `HTTP ${r.status}`).slice(0, 300), code = String(j?.error?.code || '')
    if (r.status === 401) throw new UserError('OpenAI odmítl přístupový klíč (OPENAI_API_KEY v GitHub Secrets).')
    if (r.status === 403 || /verif/i.test(msg)) throw new UserError(`OpenAI kreslení obrázků nepovolil — organizace nejspíš není ověřená (platform.openai.com → Settings → Organization → Verify). ${msg}`)
    if (r.status === 404 || code === 'model_not_found') throw new UserError(`OpenAI nezná obrázkový model „${body.model}“ (Nastavení → studio.openai_image_model). ${msg}`)
    if (code === 'insufficient_quota' || code === 'billing_hard_limit_reached') throw new UserError('Na účtu OpenAI došel kredit (platform.openai.com → Billing).')
    last = `OpenAI: ${msg}`
    if (r.status !== 429 && r.status < 500) break   // odmítnuté zadání (obsah, parametry) — opakovat nemá smysl
    await sleep((r.status === 429 ? 15000 : 8000) * (i + 1))
  }
  throw new Error(last)
}
