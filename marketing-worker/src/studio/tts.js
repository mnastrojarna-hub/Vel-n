// Hlas: ElevenLabs — text repliky → mp3 + časování po znacích (z něj se dělají titulky).
// Replika má dvě podoby: „text“ do titulku (MotoGo24) a „say“ pro hlas, psané česky tak, jak se to vysloví
// (motogou dvacet čtyři). Slovník výslovnosti z nastavení (slovo = výslovnost) se použije vždy navrch.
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
  else if (model === 'eleven_multilingual_v2') body.voice_settings = LIVELY
  const r = await http(`${env('ELEVENLABS_BASE_URL') || 'https://api.elevenlabs.io'}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': env('ELEVENLABS_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, 120000)
  if (r.status === 401) throw new UserError(`ElevenLabs odmítl požadavek (ELEVENLABS_API_KEY nebo tarif): ${String(r.data?.detail?.message || r.text).slice(0, 200)}`)
  if (r.status === 404) throw new UserError(`ElevenLabs nezná hlas „${voiceId}“ (Marketing → Předlohy → hlas postavy).`)
  if (!r.ok || !r.data.audio_base64) throw new Error(`ElevenLabs: HTTP ${r.status} ${r.text.slice(0, 300)}`)
  const al = r.data.alignment || r.data.normalized_alignment || {}
  const words = wordsFromChars(al.characters || [], al.character_start_times_seconds || [], al.character_end_times_seconds || [])
  const seconds = words.length ? words[words.length - 1].end : Math.max(1, text.length / 14)
  return { audio: Buffer.from(r.data.audio_base64, 'base64'), seconds, words, usd: (text.length / 1000) * 0.08 }
}

// živější projev a silné držení původního hlasu (tím i jeho přízvuku)
const LIVELY = { stability: 0.4, similarity_boost: 0.9, style: 0.3, use_speaker_boost: true }

/** Slovník výslovnosti: řádky „slovo = výslovnost“ (velikost písmen nerozhoduje, delší výrazy mají přednost). */
export function pronounce(text, dict) {
  const rules = String(dict || '').split('\n').map((l) => l.split('=')).filter((p) => p.length === 2 && p[0].trim() && p[1].trim())
    .map(([a, b]) => [a.trim(), b.trim()]).sort((a, b) => b[0].length - a[0].length)
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return rules.reduce((t, [a, b]) => t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(a)}(?![\\p{L}\\p{N}])`, 'giu'), b), String(text))
}
export const spokenText = (line, studio) => pronounce(line.say?.trim() || line.text, studio.say_dict ?? 'MotoGo24 = motogou dvacet čtyři\nMotoGo = motogou')

/** Časy slov z hlasu → slova titulku (v titulku je „MotoGo24“, i když hlas říká „motogou dvacet čtyři“). */
export function subtitleWords(text, spoken) {
  const shown = String(text).split(/\s+/).filter(Boolean)
  if (!spoken.length || !shown.length) return []
  if (shown.length === spoken.length) return shown.map((t, i) => ({ ...spoken[i], text: t }))
  // jiný počet slov: čas podle podílu znaků od začátku repliky
  const total = spoken.reduce((a, w) => a + w.text.length, 0)
  const at = (f) => {
    let left = f * total
    for (const w of spoken) { if (left <= w.text.length) return w.start + (w.end - w.start) * (left / w.text.length); left -= w.text.length }
    return spoken[spoken.length - 1].end
  }
  const len = shown.reduce((a, w) => a + w.length, 0)
  let pos = 0
  return shown.map((t) => { const start = at(pos / len); pos += t.length; return { text: t, start, end: at(pos / len) } })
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
