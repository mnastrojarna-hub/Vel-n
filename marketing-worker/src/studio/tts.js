// Hlas: ElevenLabs — text repliky → mp3 + časování po znacích (z něj se dělají titulky).
import { http } from '../db.js'
import { env, UserError } from '../env.js'

/**
 * @returns {Promise<{audio: Buffer, seconds: number, words: {text: string, start: number, end: number}[], usd: number}>}
 */
export async function speak(text, voiceId, studio) {
  if (!env('ELEVENLABS_API_KEY')) throw new UserError('Chybí přístup k ElevenLabs (ELEVENLABS_API_KEY v GitHub Secrets).')
  const model = studio.tts_model || 'eleven_multilingual_v2'
  const body = { text, model_id: model }
  if (model !== 'eleven_multilingual_v2') body.language_code = 'cs'
  if (studio.voice_settings && typeof studio.voice_settings === 'object') body.voice_settings = studio.voice_settings
  const r = await http(`${env('ELEVENLABS_BASE_URL') || 'https://api.elevenlabs.io'}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': env('ELEVENLABS_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, 120000)
  if (r.status === 401) throw new UserError('ElevenLabs odmítl přístupový klíč (ELEVENLABS_API_KEY).')
  if (r.status === 404) throw new UserError(`ElevenLabs nezná hlas „${voiceId}“ (Marketing → Předlohy → hlas postavy).`)
  if (!r.ok || !r.data.audio_base64) throw new Error(`ElevenLabs: HTTP ${r.status} ${r.text.slice(0, 300)}`)
  const al = r.data.alignment || r.data.normalized_alignment || {}
  const words = wordsFromChars(al.characters || [], al.character_start_times_seconds || [], al.character_end_times_seconds || [])
  const seconds = words.length ? words[words.length - 1].end : Math.max(1, text.length / 14)
  return { audio: Buffer.from(r.data.audio_base64, 'base64'), seconds, words, usd: (text.length / 1000) * 0.08 }
}

/** Znaky s časy → slova s časy. */
export function wordsFromChars(chars, starts, ends) {
  const words = []
  let cur = null
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (/\s/.test(ch)) { if (cur) { words.push(cur); cur = null } continue }
    if (!cur) cur = { text: '', start: Number(starts[i]) || 0, end: Number(ends[i]) || 0 }
    cur.text += ch
    cur.end = Number(ends[i]) || cur.end
  }
  if (cur) words.push(cur)
  return words
}
