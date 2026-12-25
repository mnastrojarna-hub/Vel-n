// Zkouška sestřihu na umělých klipech (potřebuje ffmpeg; bez něj se přeskočí).
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { assemble, probe } from '../src/studio/assemble.js'

let hasFfmpeg = true
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }) } catch { hasFfmpeg = false }

test('sestřih: dva záběry (s hlasem a bez) → jedno video 1080×1920 s titulky', { skip: !hasFfmpeg }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-test-'))
  const ff = (a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a])
  // klip 1: 720×1280 se zvukem, 3 s; klip 2: 1920×1080 (na šířku — musí se oříznout), bez zvuku, 2 s
  ff(['-f', 'lavfi', '-i', 'testsrc=size=720x1280:rate=24:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=3', '-shortest', '-pix_fmt', 'yuv420p', path.join(dir, 'a.mp4')])
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=2', '-pix_fmt', 'yuv420p', path.join(dir, 'b.mp4')])
  ff(['-f', 'lavfi', '-i', 'sine=frequency=600:duration=3.6', path.join(dir, 'v.mp3')])
  const words = 'Baba jet do Evropa. Baba pomoci!'.split(' ').map((t, i) => ({ text: t, start: i * 0.55, end: i * 0.55 + 0.5 }))
  const out = await assemble([
    { clip: path.join(dir, 'a.mp4'), voice: path.join(dir, 'v.mp3'), voiceSeconds: 3.6, words, planned: 3 },   // hlas delší než klip → obraz se podrží
    { clip: path.join(dir, 'b.mp4'), voice: null, words: [], planned: 5 },
  ], { dir, subtitles: true, clipVolume: 0.2 })
  const info = await probe(out.video)
  assert.ok(Math.abs(info.seconds - (4.3 + 2)) < 0.25, `délka ${info.seconds}`)
  assert.equal(info.hasAudio, true)
  const dims = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', out.video]).toString().trim()
  assert.equal(dims, '1080,1920,30/1')
  assert.ok(fs.statSync(out.thumb).size > 1000)
  assert.match(fs.readFileSync(out.srt, 'utf8'), /Baba jet do Evropa\./)
  fs.rmSync(dir, { recursive: true, force: true })
})
