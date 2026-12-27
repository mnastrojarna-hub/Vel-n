// Pomocné funkce kreslení: čekání na úlohy Klingu a převod obrázku na JPEG.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { sleep } from '../db.js'
import { pollTasks } from './kling.js'

const run = promisify(execFile)

/** Společné dotazování na rozpracované úlohy Klingu: jedno volání pro všechny čekající obrázky. */
export function poller(studio, deadline) {
  const waiting = new Map()
  let loop = null
  const finish = (id, r) => { const done = waiting.get(id); waiting.delete(id); done?.(r) }
  async function work() {
    let errors = 0
    while (waiting.size) {
      await sleep(Number(studio.poll_ms) || 8000)
      if (Date.now() > deadline) { for (const id of [...waiting.keys()]) finish(id, { state: 'failed', message: 'nedokončeno včas' }); break }
      let res
      try { res = await pollTasks([...waiting.keys()], studio); errors = 0 } catch (e) {
        if (++errors >= 5) for (const id of [...waiting.keys()]) finish(id, { state: 'failed', message: e.message })
        continue
      }
      for (const [id, r] of Object.entries(res)) if (r.state !== 'wait') finish(id, r)
    }
    loop = null
  }
  return (id) => new Promise((resolve) => { waiting.set(id, resolve); loop ??= work() })
}

/** PNG z výroby má i 8 MB — do Velínu i jako první snímek videa stačí kvalitní JPEG (bez ffmpeg zůstane původní). */
export async function toJpeg(body, type) {
  const png = /png/i.test(type) || body.subarray(1, 4).toString() === 'PNG'
  const asIs = png ? { body, type: 'image/png', ext: 'png' } : { body, type: 'image/jpeg', ext: 'jpg' }
  if (!png) return asIs
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mkt-img-'))
  try {
    await fs.writeFile(path.join(dir, 'a.png'), body)
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, 'a.png'), '-q:v', '2', path.join(dir, 'a.jpg')])
    return { body: await fs.readFile(path.join(dir, 'a.jpg')), type: 'image/jpeg', ext: 'jpg' }
  } catch { return asIs } finally { await fs.rm(dir, { recursive: true, force: true }) }
}
