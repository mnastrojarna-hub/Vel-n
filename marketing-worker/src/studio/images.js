// Úloha „images“: ke každému záběru jeden obrázek (jeho první okamžik). Majitel obrázky schválí ve Velínu
// a teprve z nich se vyrábí video — vyrobí se jen obrázky, které chybí nebo které majitel vrátil.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { sb, must, upload, publicUrl, sleep } from '../db.js'
import { UserError } from '../env.js'
import { submitImage, pollTasks } from './kling.js'
import { buildImagePrompt, shotRefs } from './shotPrompt.js'
import { updShot, addCost, money, checkBudget, rewriteShots } from './common.js'

const run = promisify(execFile)
const WAIT_MS = 15 * 60_000

export async function images(job, settings) {
  const studio = settings.studio
  const rate = Number(studio.usd_czk) || 23
  const ep = must(await sb.from('mkt_episodes').select('*').eq('id', job.episode_id).single(), 'díl')
  if (ep.status !== 'drawing') return { result: { skipped: `stav ${ep.status}` } }
  const series = must(await sb.from('mkt_series').select('*').eq('id', ep.series_id).single(), 'seriál')
  const assets = Object.fromEntries(must(await sb.from('mkt_assets').select('*').eq('series_id', ep.series_id).eq('active', true), 'předlohy').map((a) => [a.key, a]))
  const shots = must(await sb.from('mkt_episode_shots').select('*').eq('episode_id', ep.id).order('idx'), 'záběry')
  if (!shots.length) throw new UserError('Díl nemá žádné záběry.')
  const todo = shots.filter((s) => s.image_status !== 'done' || !s.image_path)
  const unit = Number(studio.image_unit_usd) || 0.0039
  let cost = 0
  await checkBudget(studio, todo.length * 20 * unit * rate)
  cost += (await rewriteShots(studio, todo.filter((s) => s.image_status === 'redo' && s.image_note), (s) => s.image_note)) * rate

  const failed = []
  const dir = `episodes/${ep.id}/v${ep.version}`
  // jiný hotový obrázek ze stejného místa = vzor místa, světla a počasí, aby scéna držela pohromadě
  const anchorOf = (s) => (s.location_key ? shots.find((o) => o.idx !== s.idx && o.location_key === s.location_key && o.image_status === 'done' && o.image_path) : null)

  async function wave(list) {
    const pending = new Map()
    const tries = new Map()
    const submit = async (s) => {
      const anchor = anchorOf(s)
      const refs = shotRefs(s, assets).map((r) => ({ id: r.id, url: publicUrl(r.path) }))
      if (anchor) refs.push({ id: 'scene', url: publicUrl(anchor.image_path) })
      const id = await submitImage({ prompt: buildImagePrompt(s, assets, series, !!anchor), refs, tag: `${ep.id.slice(0, 8)}-i${s.idx}-${Date.now()}` }, studio)
      tries.set(s.idx, (tries.get(s.idx) || 0) + 1)
      pending.set(id, { s, refs: refs.length })
      s.image_status = 'generating'
      await updShot(s.id, { image_status: 'generating', image_task_id: id, image_error: null })
    }
    // obrázky zadané při přerušeném pokusu se neplatí znovu — jen se na ně počká
    const resumable = list.filter((s) => s.image_status === 'generating' && s.image_task_id)
    const known = resumable.length ? await pollTasks(resumable.map((s) => s.image_task_id), studio) : {}
    for (const s of list) {
      const k = resumable.includes(s) && known[s.image_task_id]
      if (k && k.state !== 'failed') pending.set(s.image_task_id, { s, refs: 0 })
      else await submit(s)
    }
    const deadline = Date.now() + WAIT_MS
    while (pending.size && Date.now() < deadline) {
      for (const [id, r] of Object.entries(await pollTasks([...pending.keys()], studio))) {
        const p = pending.get(id)
        if (!p || r.state === 'wait') continue
        pending.delete(id)
        const { s } = p
        const again = async (message) => {
          if ((tries.get(s.idx) || 0) < 2) return submit(s)
          s.image_status = 'failed'
          await updShot(s.id, { image_status: 'failed', image_error: message })
          failed.push(`obrázek ${s.idx}: ${message}`)
        }
        if (r.state === 'failed') { await again(r.message); continue }
        const file = await fetch(r.url)
        if (!file.ok) { await again('obrázek se nepodařilo stáhnout'); continue }
        const pic = await toJpeg(Buffer.from(await file.arrayBuffer()), file.headers.get('content-type') || '')
        s.image_path = await upload(`${dir}/image-${s.idx}-${Date.now()}.${pic.ext}`, pic.body, pic.type)
        s.image_status = 'done'
        const price = (r.units || 16 + 0.8 * p.refs) * unit * rate
        cost += price
        await updShot(s.id, { image_status: 'done', image_path: s.image_path, image_note: null, image_error: null, cost_czk: money(Number(s.cost_czk || 0) + price) })
      }
      if (pending.size) await sleep(Number(studio.poll_ms) || 8000)
    }
    if (pending.size) failed.push(`${pending.size} obrázků se nedokončilo včas`)
  }

  try {
    // nejdřív od každého místa jeden obrázek, ostatní podle něj
    const seen = new Set()
    const first = todo.filter((s) => !anchorOf(s) && (!s.location_key || !seen.has(s.location_key)) && (seen.add(s.location_key) || true))
    await wave(first)
    await wave(todo.filter((s) => !first.includes(s)))
    if (failed.length) throw new Error(`Obrázky se nedokončily — ${failed.join('; ')}. Hotové zůstávají, další pokus dodělá jen zbytek.`)
  } catch (e) {
    if (cost > 0) await addCost(ep, cost)
    e.cost = cost
    throw e
  }
  must(await sb.from('mkt_episodes').update({ status: 'images_review', error: null, ...(ep.video_path ? {} : { thumb_path: shots[0].image_path }),
    cost_czk: money(Number(ep.cost_czk || 0) + cost), updated_at: new Date().toISOString() }).eq('id', ep.id).eq('status', 'drawing'), 'uložení obrázků')
  return { result: { images: todo.length, of: shots.length }, cost_czk: money(cost) }
}

/** PNG z výroby má i 8 MB — do Velínu i jako první snímek videa stačí kvalitní JPEG (bez ffmpeg zůstane původní). */
async function toJpeg(body, type) {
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
