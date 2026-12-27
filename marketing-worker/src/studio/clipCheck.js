// Kontrola hotového klipu: drží se video klíčových snímků? Porovná první a poslední snímek klipu se schváleným
// začátkem a koncem (SSIM na zmenšeném černobílém obrazu: 1 = stejné, pod ~0,3 = jiný obraz).
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const run = promisify(execFile)
const ff = (args) => run('ffmpeg', ['-hide_banner', '-y', ...args], { maxBuffer: 16 * 1024 * 1024 })

async function ssim(a, b) {
  const r = await ff(['-i', a, '-i', b, '-filter_complex', '[0:v]scale=180:320,format=gray[a];[1:v]scale=180:320,format=gray[b];[a][b]ssim', '-frames:v', '1', '-f', 'null', '-'])
  const m = /All:([0-9.]+)/.exec(r.stderr)
  return m ? Math.round(Number(m[1]) * 1000) / 1000 : null
}

/**
 * @param {Buffer} clip  hotový klip
 * @param {{first?: Buffer|null, last?: Buffer|null}} want  schválený začátek a konec
 * @returns {Promise<{first: number|null, last: number|null}>}  shoda 0–1 (null = neměřeno)
 */
export async function frameMatch(clip, { first = null, last = null }) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mkt-clip-'))
  const out = { first: null, last: null }
  try {
    const f = (n) => path.join(dir, n)
    await fs.writeFile(f('clip.mp4'), clip)
    if (first) {
      await fs.writeFile(f('want-first'), first)
      await ff(['-loglevel', 'error', '-i', f('clip.mp4'), '-frames:v', '1', '-q:v', '2', f('first.jpg')])
      out.first = await ssim(f('first.jpg'), f('want-first'))
    }
    if (last) {
      await fs.writeFile(f('want-last'), last)
      await ff(['-loglevel', 'error', '-sseof', '-0.25', '-i', f('clip.mp4'), '-update', '1', '-q:v', '2', f('last.jpg')])
      out.last = await ssim(f('last.jpg'), f('want-last'))
    }
  } catch { /* neměřeno — klip se přijme */ } finally { await fs.rm(dir, { recursive: true, force: true }) }
  return out
}

/** Vyhovuje klip? Prahy jdou změnit v nastavení (studio.clip_min_first / clip_min_last). */
export function framesOk(m, studio = {}) {
  const a = Number(studio.clip_min_first ?? 0.7), b = Number(studio.clip_min_last ?? 0.5)
  return (m.first == null || m.first >= a) && (m.last == null || m.last >= b)
}
