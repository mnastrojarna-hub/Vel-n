// Výška hlasu postavy: posun o půltóny beze změny tempa (časování titulků zůstává). Nastavuje se u postavy
// ve Velínu (Předlohy → Výška hlasu, mkt_assets.ext.voice_pitch); kladné číslo = vyšší hlas. Výchozí je 0:
// větší posun zní uměle („šmoula“, majitel 2026-12-26) — vysoký hlas se hledá přímo v ElevenLabs, tohle je jen doladění.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const run = promisify(execFile)
export const pitchOf = (asset) => Math.max(-12, Math.min(12, Number(asset?.ext?.voice_pitch ?? 0) || 0))

let rubber = null
async function hasRubberband() {
  if (rubber === null) rubber = await run('ffmpeg', ['-hide_banner', '-filters']).then((r) => /\brubberband\b/.test(r.stdout), () => false)
  return rubber
}

/** Filtr ffmpeg pro posun o „semitones“ půltónů; null = beze změny. */
export function pitchFilter(semitones, rubberband = true) {
  const n = Math.max(-12, Math.min(12, Number(semitones) || 0))
  if (!n) return null
  const k = (st) => Math.pow(2, st / 12).toFixed(5)
  if (!rubberband) return `asetrate=44100*${k(n)},aresample=44100,atempo=${(1 / Math.pow(2, n / 12)).toFixed(5)}`
  // část posunu i s barvou hlasu (menší postava), zbytek jen výška — vyšší hlas, ne helium
  const whole = Math.round(n * 0.4), rest = n - whole
  return [whole ? `rubberband=pitch=${k(whole)}:formant=shifted:pitchq=quality` : '', rest ? `rubberband=pitch=${k(rest)}:formant=preserved:pitchq=quality` : ''].filter(Boolean).join(',')
}

/** mp3 → mp3 s posunutou výškou; při chybě vrátí původní zvuk. */
export async function shiftPitch(audio, semitones) {
  const filter = pitchFilter(semitones, await hasRubberband())
  if (!filter) return audio
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mkt-pitch-'))
  try {
    await fs.writeFile(path.join(dir, 'a.mp3'), audio)
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, 'a.mp3'), '-af', `aresample=44100,${filter}`, '-c:a', 'libmp3lame', '-b:a', '128k', path.join(dir, 'b.mp3')])
    return await fs.readFile(path.join(dir, 'b.mp3'))
  } catch (e) { console.log(`  výšku hlasu se nepodařilo upravit (${String(e.message).slice(0, 120)}) — zůstává původní`); return audio } finally { await fs.rm(dir, { recursive: true, force: true }) }
}

/** Základní tón řeči v Hz (medián přes znělé úseky; muž zhruba 90–150, žena 170–250); 0 = nezměřeno. */
export async function voiceHz(audio) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mkt-hz-'))
  try {
    await fs.writeFile(path.join(dir, 'a.mp3'), audio)
    const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', path.join(dir, 'a.mp3'), '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 })
    const x = new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.length / 4))
    const N = 1024, lo = 40, hi = 228, found = []   // 400–70 Hz při 16 kHz
    for (let i = 0; i + N + hi < x.length; i += 320) {
      let e = 0
      for (let k = 0; k < N; k++) e += x[i + k] * x[i + k]
      if (Math.sqrt(e / N) < 0.03) continue
      let top = 0
      const ac = new Float64Array(hi + 1)
      for (let lag = lo; lag <= hi; lag++) { let a = 0; for (let k = 0; k < N; k++) a += x[i + k] * x[i + k + lag]; ac[lag] = a; if (a > top) top = a }
      if (top < 0.45 * e) continue
      let lag = lo
      while (ac[lag] < 0.9 * top) lag++      // nejkratší perioda blízko maxima — neplete si tón s jeho polovinou
      while (lag < hi && ac[lag + 1] > ac[lag]) lag++
      found.push(16000 / lag)
    }
    found.sort((a, b) => a - b)
    return found.length ? Math.round(found[Math.floor(found.length / 2)]) : 0
  } catch { return 0 } finally { await fs.rm(dir, { recursive: true, force: true }) }
}
