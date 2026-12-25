// Sestřih: záběry + hlas → jedno svislé video 1080×1920 s vypálenými titulky (ffmpeg).
// Každý záběr se nejdřív převede na stejný formát a délku (hlas začíná po krátké pauze, obraz se při
// kratším klipu podrží na posledním snímku), pak se segmenty spojí a nakonec se srovná hlasitost.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import path from 'node:path'
import { cuesFromWords, toAss, toSrt } from './subtitles.js'

const run = promisify(execFile)
const ff = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { maxBuffer: 16 * 1024 * 1024 })
export const VOICE_DELAY = 0.25
const TAIL = 0.45

export async function probe(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file])
  const j = JSON.parse(stdout)
  return { seconds: Number(j.format?.duration) || 0, hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio') }
}

/** Délka segmentu: plánovaná délka záběru (nejvýš délka klipu), ale vždy aspoň tolik, aby se vešel hlas s pauzami. */
export function segmentSeconds({ planned, voice, clip }) {
  const need = voice > 0 ? VOICE_DELAY + voice + TAIL : 0
  const plan = Math.min(Number(planned) || clip || 4, clip || Infinity)
  return Math.round(Math.max(need, plan, 1.5) * 100) / 100
}

/**
 * @param {{clip: string, voice?: string|null, voiceSeconds?: number, words?: any[], planned: number, ambient?: boolean}[]} shots  soubory na disku; ambient false = zvuk klipu se nepoužije
 * @param {{dir: string, subtitles?: boolean, clipVolume?: number}} o
 * @returns {Promise<{video: string, thumb: string, srt: string, seconds: number}>}
 */
export async function assemble(shots, { dir, subtitles = true, clipVolume = 0 }) {
  const segs = []
  const words = []
  let t = 0
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i]
    const info = await probe(s.clip)
    const D = segmentSeconds({ planned: s.planned, voice: s.voice ? (s.voiceSeconds || (await probe(s.voice)).seconds) : 0, clip: info.seconds })
    const out = path.join(dir, `seg-${String(i).padStart(2, '0')}.mp4`)
    const inputs = ['-i', s.clip, '-f', 'lavfi', '-t', String(D), '-i', 'anullsrc=r=44100:cl=stereo']
    const mix = ['[1:a]anull[base]']
    const labels = ['[base]']
    if (s.voice) {
      inputs.push('-i', s.voice)
      mix.push(`[2:a]aresample=44100,adelay=${Math.round(VOICE_DELAY * 1000)}:all=1[voice]`)
      labels.push('[voice]')
    }
    if (clipVolume > 0 && info.hasAudio && s.ambient !== false) {
      mix.push(`[0:a]aresample=44100,volume=${clipVolume}[amb]`)
      labels.push('[amb]')
    }
    const graph = [
      `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,tpad=stop_mode=clone:stop_duration=${Math.ceil(D)},format=yuv420p[v]`,
      ...mix,
      `${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0[a]`,
    ].join(';')
    await ff([...inputs, '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-t', String(D),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', out])
    for (const w of s.words || []) words.push({ text: w.text, start: t + VOICE_DELAY + w.start, end: t + VOICE_DELAY + w.end })
    segs.push(out)
    t += D
  }

  const list = path.join(dir, 'list.txt')
  await fs.writeFile(list, segs.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'))
  const joined = path.join(dir, 'joined.mp4')
  await ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined])

  const cues = cuesFromWords(words)
  const srt = path.join(dir, 'final.srt')
  await fs.writeFile(srt, toSrt(cues))
  const video = path.join(dir, 'final.mp4')
  const vf = []
  if (subtitles && cues.length) {
    await fs.writeFile(path.join(dir, 'subs.ass'), toAss(cues))
    vf.push('-vf', 'subtitles=subs.ass')
  }
  // cwd = dir, aby filtr titulků nemusel řešit zvláštní znaky v cestě
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', 'joined.mp4', ...vf,
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', 'final.mp4'], { cwd: dir, maxBuffer: 16 * 1024 * 1024 })
  const thumb = path.join(dir, 'final.jpg')
  await ff(['-ss', String(Math.min(1, t / 2)), '-i', video, '-frames:v', '1', '-q:v', '3', thumb])
  return { video, thumb, srt, seconds: Math.round(t * 10) / 10 }
}
