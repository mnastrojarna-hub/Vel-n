// Úloha „images“: ke každému záběru jeden obrázek (jeho první okamžik). Než obrázky uvidí majitel, projdou
// nezávislou kontrolou: nakreslit → porovnat se scénářem → podle výhrad upravit zadání → znovu, nejvýš
// studio.image_max_attempts pokusů (výchozí 4); zůstane nejlepší pokus i s výhradami kontroly.
// Prostředí drží obrázek PRÁZDNÉHO místa (bez postav) — hotový záběr jako vzor nejde, generátor z něj
// kopíruje i postoje a kompozici. Kreslí se jen obrázky, které chybí nebo které majitel vrátil.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { sb, must, upload, publicUrl, sleep } from '../db.js'
import { UserError } from '../env.js'
import { submitImage, pollTasks } from './kling.js'
import { buildImagePrompt, buildPlatePrompt, shotRefs } from './shotPrompt.js'
import { direct, checkShot, checkPlate } from './imageCheck.js'
import { updShot, addCost, money, checkBudget, rewriteShots } from './common.js'

const run = promisify(execFile)
const WAIT_MS = 35 * 60_000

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
  const checking = studio.image_check !== false
  const max = checking ? Math.max(1, Math.min(8, Math.round(Number(studio.image_max_attempts) || 4))) : 2
  let cost = 0
  await checkBudget(studio, todo.length * (checking ? 2.5 * (20 * unit * rate + 2) : 20 * unit * rate))
  const notes = new Map(todo.map((s) => [s.idx, s.image_status === 'redo' ? s.image_note || '' : '']))   // přání majitele platí i pro kontrolu
  cost += (await rewriteShots(studio, todo.filter((s) => notes.get(s.idx)), (s) => s.image_note)) * rate

  // výtvarná příprava: jednou na scénář (nový scénář ji zahodí i s místy)
  let art = ep.script?.art || null
  if (checking && !art && todo.length) {
    try {
      const d = await direct({ studio, ep, shots, assets })
      cost += d.usd * rate
      art = { places: d.places, plates: {} }
      for (const s of todo) if (d.prompts.has(s.idx)) { s.image_prompt = d.prompts.get(s.idx); await updShot(s.id, { image_prompt: s.image_prompt }) }
    } catch (e) { console.log(`  výtvarná příprava se nepovedla (${e.message}) — kreslí se podle scénáře`) }
  }
  const saveArt = async () => art && must(await sb.from('mkt_episodes').update({ script: { ...ep.script, art } }).eq('id', ep.id), 'uložení míst')
  await saveArt()

  const dir = `episodes/${ep.id}/v${ep.version}`
  const deadline = Date.now() + WAIT_MS
  const wait = poller(studio, deadline)

  /** Jeden obrázek: nakreslit → zkontrolovat → podle výhrad upravit zadání → znovu. Vrací nejlepší pokus. */
  async function make({ name, brief, compose, review, resume = null, onTask = null, limit = max }) {
    let best = null, scene = true, last = 'obrázek se nepodařilo vyrobit', spent = 0, n = 0
    const history = []   // výhrady předchozích pokusů — kontrolor podle nich pozná, co generátor nezvládá
    while (n < limit && Date.now() < deadline) {
      n++
      const { prompt, refs } = compose(brief, scene)
      const id = (n === 1 && resume) || await submitImage({ prompt, refs, tag: `${ep.id.slice(0, 8)}-${name}-${Date.now()}` }, studio)
      if (onTask) await onTask(id)
      const r = await wait(id)
      if (r.state !== 'done') { last = r.message || last; continue }
      const file = await fetch(r.url)
      if (!file.ok) { last = 'obrázek se nepodařilo stáhnout'; continue }
      const pic = await toJpeg(Buffer.from(await file.arrayBuffer()), file.headers.get('content-type') || '')
      const saved = await upload(`${dir}/${name}-${Date.now()}.${pic.ext}`, pic.body, pic.type)
      spent += (r.units || 16 + 0.8 * refs.length) * unit * rate
      let check = { ok: true, score: null, problems: [] }
      if (review) {
        try { check = await review(pic.body, brief, history, limit); spent += check.usd * rate } catch (e) { check = { ok: true, score: null, problems: [], skipped: String(e.message).slice(0, 200) } }
        console.log(`  ${name} pokus ${n}: ${check.skipped ? `kontrola neproběhla (${check.skipped})` : `${check.ok ? 'sedí' : 'nesedí'} ${check.score}/10${check.problems.length ? ` — ${check.problems.join(' | ')}` : ''}`}`)
      }
      const cand = { path: saved, brief, check, n }
      if (check.ok || !best || (check.score ?? 0) > (best.check.score ?? 0)) best = cand
      if (check.ok) break
      history.push({ score: check.score, problems: check.problems })
      brief = check.image_prompt || brief
      scene = check.use_scene
    }
    cost += spent
    return best ? { ...best, tries: n, spent } : { error: last, spent }
  }
  const verdict = (r) => checking && ({ ok: r.check.ok, score: r.check.score, problems: r.check.problems, tries: r.tries, kept: r.n, of: max, ...(r.check.skipped ? { skipped: r.check.skipped } : {}), at: new Date().toISOString() })

  const failed = []
  let doubtful = 0
  try {
    // 1) prázdná místa, na kterých se odehrávají kreslené záběry
    const placeOf = (s) => art?.places.find((p) => p.shots.includes(s.idx)) || null
    await Promise.all((art?.places || []).filter((p) => !art.plates[p.id] && todo.some((s) => placeOf(s) === p)).map(async (p) => {
      const loc = Object.values(assets).filter((a) => a.kind === 'location' && a.images?.length && todo.some((s) => placeOf(s) === p && s.location_key === a.key)).slice(0, 2)
      const r = await make({ name: `place-${p.id}`, brief: p.description, limit: Math.min(max, 2),
        compose: (brief) => ({ prompt: buildPlatePrompt(brief, series), refs: loc.map((a) => ({ id: a.key, url: publicUrl(a.images[0].path) })) }),
        review: checking && ((body, brief) => checkPlate({ studio, description: brief, body })) })
      if (!r.error) art.plates[p.id] = r.path   // bez obrázku místa se záběry kreslí jen podle popisu
    }))
    await saveArt()

    // 2) záběry
    await Promise.all(todo.map(async (s) => {
      const place = placeOf(s), plate = place ? art.plates[place.id] : null
      const r = await make({
        name: `image-${s.idx}`, brief: s.image_prompt || s.prompt,
        resume: s.image_status === 'generating' && s.image_task_id ? s.image_task_id : null,   // přerušený pokus se neplatí znovu
        onTask: (id) => updShot(s.id, { image_status: 'generating', image_task_id: id, image_error: null }),
        compose: (brief, scene) => {
          const refs = shotRefs(s, assets).map((x) => ({ id: x.id, url: publicUrl(x.path) }))
          if (plate && scene) refs.push({ id: 'scene', url: publicUrl(plate) })
          return { prompt: buildImagePrompt({ ...s, image_prompt: brief }, assets, series, !!(plate && scene)), refs }
        },
        review: checking && ((body, brief, history, max) => checkShot({ studio, shot: s, brief, place, plate, assets, note: notes.get(s.idx), body, history, max })),
      })
      const price = money(Number(s.cost_czk || 0) + r.spent)
      if (r.error) {
        s.image_status = 'failed'
        await updShot(s.id, { image_status: 'failed', image_error: r.error, cost_czk: price })
        return failed.push(`obrázek ${s.idx}: ${r.error}`)
      }
      Object.assign(s, { image_status: 'done', image_path: r.path })
      await updShot(s.id, { image_status: 'done', image_path: r.path, image_note: null, image_error: null, cost_czk: price,
        ...(s.image_prompt !== undefined ? { image_prompt: r.brief } : {}), meta: { ...(s.meta || {}), image_check: verdict(r) || null } })
      if (r.check.ok === false) doubtful++
    }))
    if (failed.length) throw new Error(`Obrázky se nedokončily — ${failed.join('; ')}. Hotové zůstávají, další pokus dodělá jen zbytek.`)
  } catch (e) {
    if (cost > 0) await addCost(ep, cost)
    e.cost = cost
    throw e
  }
  must(await sb.from('mkt_episodes').update({ status: 'images_review', error: null, ...(ep.video_path ? {} : { thumb_path: shots[0].image_path }),
    cost_czk: money(Number(ep.cost_czk || 0) + cost), updated_at: new Date().toISOString() }).eq('id', ep.id).eq('status', 'drawing'), 'uložení obrázků')
  return { result: { images: todo.length, of: shots.length, checked: checking, places: Object.keys(art?.plates || {}).length, with_issues: doubtful }, cost_czk: money(cost) }
}

/** Společné dotazování na rozpracované úlohy Klingu: jedno volání pro všechny čekající obrázky. */
function poller(studio, deadline) {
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
