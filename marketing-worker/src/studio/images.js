// Úloha „images“: ke každému záběru klíčové snímky — začátek (image_path), případně prostředek a konec
// (meta.frames) — mezi kterými pak video nástroj jen dotočí pohyb. Prostředek a konec vznikají úpravou
// začátku, aby se nezměnila kamera, místo ani postavy. Než obrázky uvidí majitel, projdou nezávislou kontrolou:
// nakreslit → porovnat se scénářem → podle výhrad opravit → znovu, nejvýš studio.image_max_attempts pokusů
// (výchozí 4); zůstane nejlepší pokus i s výhradami kontroly. Prostředí drží obrázek PRÁZDNÉHO místa (bez
// postav) — hotový záběr se jako vzor jinému záběru nedává, generátor z něj kopíruje postoje a kompozici.
// Kreslí se jen to, co chybí nebo co majitel vrátil.
import { sb, must, upload, publicUrl } from '../db.js'
import { UserError } from '../env.js'
import { submitImage } from './kling.js'
import { buildImagePrompt, buildEditPrompt, buildFramePrompt, buildPlatePrompt, buildGuestPrompt, shotRefs } from './shotPrompt.js'
import { checkShot, checkFrame, checkPlate, checkGuest, stored } from './imageCheck.js'
import { direct } from './direct.js'
import { drawOpenai, hasOpenai } from './openaiImage.js'
import { updShot, addCost, money, checkBudget, rewriteShots, withGuests } from './common.js'
import { poller, toJpeg } from './imageIo.js'

const WAIT_MS = 35 * 60_000
const FRAMES = ['mid', 'end']
const FRAME_NAME = { mid: 'prostředek', end: 'konec' }
const fresh0 = (job) => job.payload?.fresh === true

export async function images(job, settings) {
  const studio = settings.studio
  const rate = Number(studio.usd_czk) || 23
  const ep = must(await sb.from('mkt_episodes').select('*').eq('id', job.episode_id).single(), 'díl')
  if (ep.status !== 'drawing') return { result: { skipped: `stav ${ep.status}` } }
  const series = must(await sb.from('mkt_series').select('*').eq('id', ep.series_id).single(), 'seriál')
  // včetně předloh, které se už nepoužívají (rozepsaný díl s nimi počítá), a hostů tohoto dílu
  const assets = withGuests(Object.fromEntries(must(await sb.from('mkt_assets').select('*').eq('series_id', ep.series_id), 'předlohy').map((a) => [a.key, a])), fresh0(job) ? { ...ep.script, art: null } : ep.script, studio)
  const shots = must(await sb.from('mkt_episode_shots').select('*').eq('episode_id', ep.id).order('idx'), 'záběry')
  if (!shots.length) throw new UserError('Díl nemá žádné záběry.')
  const unit = Number(studio.image_unit_usd) || 0.0039
  const checking = studio.image_check !== false
  const framesOn = checking && studio.keyframes !== 'off'
  const fresh = fresh0(job)   // obsluha: všechno znovu (nová výtvarná příprava i obrázky)
  if (fresh) for (const s of shots) s.meta = { ...(s.meta || {}), frames: null, motion: null }
  const frame = (s, at) => s.meta?.frames?.[at] || null
  const lacksFrames = (s) => framesOn && (!frame(s, 'end')?.path || !!(frame(s, 'mid')?.prompt && !frame(s, 'mid').path))
  const todo = shots.filter((s) => fresh || s.image_status !== 'done' || !s.image_path)
  const max = checking ? Math.max(1, Math.min(8, Math.round(Number(studio.image_max_attempts) || 4))) : 2
  let cost = 0
  await checkBudget(studio, (todo.length + (framesOn ? 2 * shots.filter((s) => todo.includes(s) || lacksFrames(s)).length : 0)) * (checking ? 2.5 * (20 * unit * rate + 2) : 20 * unit * rate))
  const notes = new Map(todo.map((s) => [s.idx, !fresh && s.image_status === 'redo' ? s.image_note || '' : '']))   // přání majitele platí i pro kontrolu
  cost += (await rewriteShots(studio, todo.filter((s) => notes.get(s.idx)), (s) => s.image_note, { frames: framesOn })) * rate
  const polish = job.payload?.source === 'redo'   // obsluha: vylepšit, co neprošlo kontrolou
  const badFrame = (s, at) => !!frame(s, at)?.path && frame(s, at).check?.ok === false
  // první obrázek zůstává, když se ho přání netýká, nebo když prošel a obsluha vrací záběr jen kvůli dalším snímkům
  const starts = todo.filter((s) => !(s.keep_start && s.image_path)
    && !(polish && !fresh && !notes.get(s.idx) && s.image_path && s.meta?.image_check?.ok === true && FRAMES.some((at) => badFrame(s, at))))
  const work = shots.filter((s) => todo.includes(s) || lacksFrames(s))  // záběry, kde je co kreslit

  // výtvarná příprava: jednou na scénář (nový scénář ji zahodí i s místy); doplní i chybějící klíčové snímky
  let art = fresh ? null : ep.script?.art || null
  if (checking && work.length && (!art || (framesOn && work.some((s) => !frame(s, 'end')?.prompt)))) {
    try {
      const d = await direct({ studio, ep, shots, assets, keep: new Set(shots.filter((s) => !starts.includes(s) && s.image_path).map((s) => s.idx)) })
      cost += d.usd * rate
      if (!art) art = { places: d.places, plates: {} }
      for (const s of work) {
        const p = d.prompts.get(s.idx), patch = {}
        if (!p) continue
        if (starts.includes(s) && !notes.get(s.idx)) { s.image_prompt = p.image_prompt; patch.image_prompt = p.image_prompt }
        if (framesOn && p.end && !frame(s, 'end')?.prompt) {
          s.meta = { ...(s.meta || {}), motion: p.motion || null, frames: { ...(p.mid ? { mid: { prompt: p.mid } } : {}), end: { prompt: p.end } } }
          patch.meta = s.meta
        }
        if (Object.keys(patch).length) await updShot(s.id, patch)
      }
    } catch (e) {
      // bez přípravy by záběry neměly konec (a prostředek) — úloha se zopakuje, než aby šly k majiteli neúplné
      if (framesOn) { if (cost > 0) await addCost(ep, cost); throw Object.assign(new Error(`Výtvarná příprava se nepovedla (${e.message}).`), { cost }) }
      console.log(`  výtvarná příprava se nepovedla (${e.message}) — kreslí se podle scénáře`)
    }
  }
  const guests = (ep.script?.guests || []).filter((g) => assets[g.key]?.guest && work.some((s) => (s.characters || []).includes(g.key)))
  if (!art && guests.length) art = { places: [], plates: {} }
  const saveArt = async () => art && must(await sb.from('mkt_episodes').update({ script: { ...ep.script, art } }).eq('id', ep.id), 'uložení míst')
  await saveArt()

  const dir = `episodes/${ep.id}/v${ep.version}`
  const deadline = Date.now() + WAIT_MS
  const wait = poller(studio, deadline)

  // kreslí GPT Image (je-li klíč OpenAI); studio.image_kling_attempts = kolik prvních pokusů má zkusit Kling (výchozí 0)
  const klingFirst = Math.max(0, Math.round(Number(studio.image_kling_attempts ?? 0)))
  let second = hasOpenai() && studio.image_second_engine !== 'off'

  /**
   * Jeden obrázek: nakreslit → zkontrolovat → opravit → znovu. Oprava = úprava nejlepšího dosavadního pokusu
   * (když kontrola řekne, že stačí změnit detail), jinak nový obrázek podle opraveného zadání.
   * start = { best, history } navazuje na předchozí kolo. Vrací nejlepší pokus.
   */
  async function make({ name, brief, compose, review, resume = null, onTask = null, limit = max, start = null, engines = true }) {
    let best = start?.best || null, scene = true, last = 'obrázek se nepodařilo vyrobit', spent = 0, n = 0
    if (best?.check.ok) return { ...best, tries: 0, spent }   // nové posouzení obrázek uznalo — není co kreslit
    const history = [...(start?.history || [])]   // výhrady předchozích pokusů — kontrolor podle nich pozná, co kreslíř nezvládá
    const tried = new Set()                       // úpravu téhož obrázku zkouší každý kreslíř jen jednou
    while (n < limit && Date.now() < deadline) {
      n++
      const engine = engines && second && n + (start?.done || 0) > klingFirst ? 'openai' : 'kling'   // pokusy minulého kola se počítají
      const c = best?.check
      const edit = best && c && !c.ok && c.next === 'edit' && c.edit && !tried.has(`${best.path}|${engine}`) ? { path: best.path, text: c.edit } : null
      if (edit) tried.add(`${edit.path}|${engine}`)
      const { prompt, refs } = compose(brief, scene, edit)
      let raw
      if (engine === 'openai') {
        try {
          const r = await drawOpenai({ prompt, studio, refs: await Promise.all(refs.map(async (x) => ({ id: x.id, ...(await stored(x.path, x.id === 'prev' ? 2048 : 1280)) }))) })
          raw = { body: r.body, type: 'image/jpeg' }
          spent += r.usd * rate
        } catch (e) {
          last = e.message
          if (e instanceof UserError) { second = false; n--; console.log(`  kreslení přes OpenAI je pro tento běh vypnuté, kreslí Kling: ${e.message}`) }
          continue
        }
      } else {
        const id = (n === 1 && resume) || await submitImage({ prompt, refs, tag: `${ep.id.slice(0, 8)}-${name}-${Date.now()}` }, studio)
        if (onTask) await onTask(id)
        const r = await wait(id)
        if (r.state !== 'done') { last = r.message || last; continue }
        const file = await fetch(r.url)
        if (!file.ok) { last = 'obrázek se nepodařilo stáhnout'; continue }
        raw = { body: Buffer.from(await file.arrayBuffer()), type: file.headers.get('content-type') || '' }
        spent += (r.units || 16 + 0.8 * refs.length) * unit * rate
      }
      const pic = await toJpeg(raw.body, raw.type)
      const saved = await upload(`${dir}/${name}-${Date.now()}.${pic.ext}`, pic.body, pic.type)
      let check = { ok: true, score: null, problems: [] }
      const how = `${engine === 'openai' ? 'GPT' : 'Kling'}${edit ? ', úprava' : ''}`
      if (review) {
        try { check = await review(pic.body, brief, history, limit); spent += check.usd * rate } catch (e) { check = { ok: true, score: null, problems: [], skipped: String(e.message).slice(0, 200) } }
        console.log(`  ${name} pokus ${n} (${how}): ${check.skipped ? `kontrola neproběhla (${check.skipped})` : `${check.ok ? 'sedí' : 'nesedí'} ${check.score}/10${check.problems.length ? ` — ${check.problems.join(' | ')}` : ''}${!check.ok && check.next === 'edit' ? ` → úprava: ${check.edit}` : ''}`}`)
      }
      if (check.ok || !best || (check.score ?? 0) > (best.check.score ?? 0)) best = { path: saved, brief, check, n, engine }
      if (check.ok) break
      history.push({ score: check.score, problems: check.problems, mode: edit ? 'edit' : 'new', engine })
      brief = check.image_prompt || brief
      scene = check.use_scene
    }
    cost += spent
    if (best && best.n === 0 && best.check.score < 0) best = null   // obrázek, který majitel vrátil, se nikdy neponechá
    return best ? { ...best, tries: n, spent } : { error: last, spent }
  }
  // u obrázku, který neprošel, zůstává i návod na další kolo (úprava / nové zadání) — příští kreslení na něj naváže
  const verdict = (r) => checking && ({ ok: r.check.ok, score: r.check.score, problems: r.check.problems, tries: r.tries, kept: r.n, of: max, by: r.engine,
    ...(r.check.ok ? {} : { next: r.check.next, edit: r.check.edit, next_prompt: r.check.image_prompt }), ...(r.check.skipped ? { skipped: r.check.skipped } : {}), at: new Date().toISOString() })

  const failed = []
  let doubtful = 0, drawn = 0
  try {
    // 1) prázdná místa, na kterých se odehrávají kreslené záběry
    const placeOf = (s) => art?.places.find((p) => p.shots.includes(s.idx)) || null
    await Promise.all((art?.places || []).filter((p) => !art.plates[p.id] && starts.some((s) => placeOf(s) === p)).map(async (p) => {
      const loc = Object.values(assets).filter((a) => a.kind === 'location' && a.images?.length && starts.some((s) => placeOf(s) === p && s.location_key === a.key)).slice(0, 2)
      const r = await make({ name: `place-${p.id}`, brief: p.description, limit: Math.min(max, 2),
        compose: (brief) => ({ prompt: buildPlatePrompt(brief, series), refs: loc.map((a) => ({ id: a.key, path: a.images[0].path, url: publicUrl(a.images[0].path) })) }),
        review: checking && ((body, brief) => checkPlate({ studio, description: brief, body })) })
      if (!r.error) art.plates[p.id] = r.path   // bez obrázku místa se záběry kreslí jen podle popisu
    }))
    // 1b) karty hostů dílu — postava nebo věc bez stálé předlohy dostane vlastní vzor, aby vypadala ve všech záběrech stejně
    if (guests.length) art.guests = art.guests || {}
    await Promise.all(guests.filter((g) => !art.guests[g.key]).map(async (g) => {
      const r = await make({ name: `guest-${g.key}`, brief: g.look, limit: Math.min(max, 3),
        compose: (brief) => ({ prompt: buildGuestPrompt(brief, g.kind, series), refs: [] }),
        review: checking && ((body, brief) => checkGuest({ studio, look: brief, kind: g.kind, body })) })
      if (r.error) return console.log(`  karta hosta ${g.key} se nepovedla (${r.error}) — kreslí se jen podle popisu`)
      art.guests[g.key] = r.path
      assets[g.key].images = [{ path: r.path, primary: true }]
    }))
    await saveArt()

    // 2) záběry. Vrácený obrázek se nekreslí od nuly: naváže se na to, co o něm řekl majitel nebo minulá kontrola.
    const resumeFrom = (s) => {
      if (fresh || !s.image_path || s.image_status !== 'redo') return null
      const c = s.meta?.image_check, by = c?.by || 'kling'
      if (notes.get(s.idx)) {   // přání majitele: jde-li splnit úpravou, upraví se současný obrázek; ten se ale nikdy neponechá
        const check = { ok: false, score: -1, problems: [`Přání majitele: ${notes.get(s.idx)}`], next: s.image_edit ? 'edit' : 'redraw', edit: s.image_edit || '' }
        return { best: { path: s.image_path, brief: s.image_prompt, check, n: 0, engine: by }, history: [{ score: -1, problems: check.problems, mode: 'new', engine: by }] }
      }
      if (!c || (!polish && c.ok !== false)) return null   // „redo“ z obsluhy vylepšuje i obrázek, který kontrolou prošel
      const check = { ok: false, score: c.score ?? 0, problems: c.problems || [], next: c.next === 'edit' && c.edit ? 'edit' : 'redraw', edit: c.edit || '' }
      return { done: Number(c.tries) || 0, brief: c.next_prompt || s.image_prompt, best: { path: s.image_path, brief: s.image_prompt, check, n: 0, engine: by }, history: [{ score: check.score, problems: check.problems, mode: 'new', engine: by }] }
    }
    // jak končí předchozí záběr na stejném místě — kontrola hlídá návaznost stavu věcí
    const before = (s) => {
      const prev = shots.find((x) => x.idx === s.idx - 1)
      return prev && placeOf(prev) && placeOf(prev) === placeOf(s) && frame(prev, 'end')?.prompt ? `${prev.image_prompt || ''} Konec záběru: ${frame(prev, 'end').prompt}` : ''
    }
    await Promise.all(work.map(async (s) => {
      const place = placeOf(s), plate = place ? art.plates[place.id] : null
      let spent = 0, verdictNow = s.meta?.image_check || null
      const was = s.image_path
      if (starts.includes(s)) {
        const start = resumeFrom(s)
        if (start && checking && !notes.get(s.idx) && !s.meta.image_check.next) {
          // starší výsledek kontroly nemá návod na další kolo → současný obrázek se nejdřív posoudí znovu
          try {
            const f = await fetch(publicUrl(s.image_path))
            if (f.ok) {
              const chk = await checkShot({ studio, shot: s, brief: s.image_prompt || s.prompt, place, plate, assets, body: Buffer.from(await f.arrayBuffer()), before: before(s) })
              cost += chk.usd * rate
              console.log(`  image-${s.idx} nové posouzení současného obrázku: ${chk.ok ? 'sedí' : 'nesedí'} ${chk.score}/10${chk.problems.length ? ` — ${chk.problems.join(' | ')}` : ''}${!chk.ok && chk.next === 'edit' ? ` → úprava: ${chk.edit}` : ''}`)
              Object.assign(start, { brief: chk.image_prompt || start.brief, history: chk.ok ? [] : [{ score: chk.score, problems: chk.problems, mode: 'new', engine: start.best.engine }] })
              start.best.check = chk
            }
          } catch (e) { console.log(`  image-${s.idx}: nové posouzení se nepovedlo (${e.message})`) }
        }
        const r = await make({
          name: `image-${s.idx}`, brief: start?.brief || s.image_prompt || s.prompt, start,
          resume: !fresh && s.image_status === 'generating' && s.image_task_id ? s.image_task_id : null,   // přerušený pokus se neplatí znovu
          onTask: (id) => updShot(s.id, { image_status: 'generating', image_task_id: id, image_error: null }),
          compose: (brief, scene, edit) => {
            const refs = shotRefs(s, assets).map((x) => ({ id: x.id, path: x.path, url: publicUrl(x.path) }))
            if (edit) return { prompt: buildEditPrompt({ ...s, image_prompt: brief }, assets, series, edit.text), refs: [{ id: 'prev', path: edit.path, url: publicUrl(edit.path) }, ...refs.slice(0, 5)] }
            if (plate && scene) refs.push({ id: 'scene', path: plate, url: publicUrl(plate) })
            return { prompt: buildImagePrompt({ ...s, image_prompt: brief }, assets, series, !!(plate && scene)), refs }
          },
          review: checking && ((body, brief, history, max) => checkShot({ studio, shot: s, brief, place, plate, assets, note: notes.get(s.idx), body, history, max, before: before(s) })),
        })
        spent += r.spent
        if (r.error) {
          s.image_status = 'failed'
          await updShot(s.id, { image_status: 'failed', image_error: r.error, cost_czk: money(Number(s.cost_czk || 0) + spent) })
          return failed.push(`obrázek ${s.idx}: ${r.error}`)
        }
        Object.assign(s, { image_path: r.path, ...(s.image_prompt !== undefined ? { image_prompt: r.brief } : {}) })
        verdictNow = verdict(r) || null
        if (r.check.ok === false) doubtful++
        // nový první obrázek → další okamžiky záběru se kreslí znovu
        if (r.path !== was && s.meta?.frames) s.meta = { ...s.meta, frames: Object.fromEntries(FRAMES.filter((at) => frame(s, at)?.prompt).map((at) => [at, { prompt: frame(s, at).prompt }])) }
      }
      // prostředek a konec záběru = úprava jeho prvního obrázku (stejná kamera, místo i postavy)
      const frames = { ...(s.meta?.frames || {}) }
      if (framesOn) await Promise.all(FRAMES.filter((at) => frames[at]?.prompt && (!frames[at].path || (polish && todo.includes(s) && badFrame(s, at)))).map(async (at) => {
        // snímek, který minule neprošel, naváže na svůj nejlepší pokus a na to, co mu kontrola vytkla
        const c = frames[at].path ? frames[at].check : null, by = c?.by || 'openai'
        const resume = c && { brief: c.next_prompt || frames[at].prompt, history: [{ score: c.score ?? 0, problems: c.problems || [], mode: 'new', engine: by }],
          best: { path: frames[at].path, brief: frames[at].prompt, n: 0, engine: by, check: { ok: false, score: c.score ?? 0, problems: c.problems || [], next: c.next === 'edit' && c.edit ? 'edit' : 'redraw', edit: c.edit || '' } } }
        const refs = shotRefs(s, assets).slice(0, 4).map((x) => ({ id: x.id, path: x.path, url: publicUrl(x.path) }))
        const f = await make({
          name: `image-${s.idx}-${at}`, brief: resume?.brief || frames[at].prompt, start: resume || null, limit: Math.min(max, 3),
          compose: (brief, scene, edit) => (edit
            ? { prompt: buildEditPrompt({ ...s, image_prompt: `${s.image_prompt || s.prompt} Later in the same shot: ${brief}` }, assets, series, edit.text), refs: [{ id: 'prev', path: edit.path, url: publicUrl(edit.path) }, ...refs] }
            : { prompt: buildFramePrompt(s, assets, series, brief, at), refs: [{ id: 'prev', path: s.image_path, url: publicUrl(s.image_path) }, ...refs] }),
          review: checking && ((body, brief, history, max) => checkFrame({ studio, shot: s, at, brief, start: s.image_path, assets, body, history, max })),
        })
        spent += f.spent
        if (f.error) return failed.push(`obrázek ${s.idx} (${FRAME_NAME[at]}): ${f.error}`)
        frames[at] = { prompt: f.brief, path: f.path, check: verdict(f) || null }
        drawn++
        if (f.check.ok === false) doubtful++
      }))
      s.image_status = 'done'
      await updShot(s.id, { image_status: 'done', image_path: s.image_path, image_note: null, image_error: null, cost_czk: money(Number(s.cost_czk || 0) + spent),
        ...(s.image_prompt !== undefined ? { image_prompt: s.image_prompt } : {}), meta: { ...(s.meta || {}), image_check: verdictNow, ...(Object.keys(frames).length ? { frames } : {}) } })
    }))
    if (failed.length) throw new Error(`Obrázky se nedokončily — ${failed.join('; ')}. Hotové zůstávají, další pokus dodělá jen zbytek.`)
  } catch (e) {
    if (cost > 0) await addCost(ep, cost)
    e.cost = cost
    throw e
  }
  must(await sb.from('mkt_episodes').update({ status: 'images_review', error: null, ...(ep.video_path ? {} : { thumb_path: shots[0].image_path }),
    cost_czk: money(Number(ep.cost_czk || 0) + cost), updated_at: new Date().toISOString() }).eq('id', ep.id).eq('status', 'drawing'), 'uložení obrázků')
  return { result: { images: starts.length, frames: drawn, of: shots.length, checked: checking, places: Object.keys(art?.plates || {}).length, with_issues: doubtful }, cost_czk: money(cost) }
}
