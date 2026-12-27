// Úlohy „produce“ (první výroba) a „reshoot“ (přetočení označených záběrů): hlas → záběry → sestřih.
// Hotové záběry se nikdy nevyrábějí znovu — platí se jen za to, co chybí nebo co majitel vrátil.
// Záběr se točí z klíčových snímků (začátek, případně prostředek, konec) v režimu, který se jich drží;
// u hotového klipu se ověří, že opravdu začíná schváleným obrázkem. Zvuk z Klingu se použije jen v záběrech
// beze slov — pod řečí ne (Kling si k pohybu rtů vymýšlí vlastní, většinou anglickou řeč).
// Video vyrábí Kling, nebo Google (studio.video_provider = 'google'; jen pro jeden díl mkt_episodes.script.video_provider).
import { buildShotPrompt, buildMotionPrompt, shotRefs } from './shotPrompt.js'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { sb, must, upload, publicUrl, sleep } from '../db.js'
import { UserError } from '../env.js'
import { updShot as upd, addCost, money, checkBudget, rewriteShots, withGuests } from './common.js'
import { speak, spokenText, subtitleWords } from './tts.js'
import { submitShot, pollTasks, lipSync, unitsPerSecond } from './kling.js'
import { submitGoogleShot, pollGoogleTasks, googleUsdPerSecond, googleSeconds } from './googleVideo.js'
import { assemble } from './assemble.js'
import { shiftPitch, pitchOf } from './pitch.js'
import { frameMatch, framesOk } from './clipCheck.js'
import { minScore } from './imageCheck.js'

const now = () => new Date().toISOString()

export async function produce(job, settings) {
  const studio = settings.studio
  const rate = Number(studio.usd_czk) || 23
  const ep = must(await sb.from('mkt_episodes').select('*').eq('id', job.episode_id).single(), 'díl')
  if (ep.status !== 'producing') return { result: { skipped: `stav ${ep.status}` } }
  const series = must(await sb.from('mkt_series').select('*').eq('id', ep.series_id).single(), 'seriál')
  // včetně předloh, které se už nepoužívají (rozepsaný díl s nimi počítá), a hostů tohoto dílu
  const assets = withGuests(Object.fromEntries(must(await sb.from('mkt_assets').select('*').eq('series_id', ep.series_id), 'předlohy').map((a) => [a.key, a])), ep.script, studio)
  let shots = must(await sb.from('mkt_episode_shots').select('*').eq('episode_id', ep.id).order('idx'), 'záběry')
  if (!shots.length) throw new UserError('Díl nemá žádné záběry.')
  const todo = shots.filter((s) => s.status !== 'done' || !s.clip_path)
  let cost = 0
  // kdo vyrábí video: volba u dílu (script.video_provider — drží i při „Zkusit znovu“) má přednost před nastavením studia
  const google = (job.payload?.provider || ep.script?.video_provider || studio.video_provider) === 'google'
  const usdPerSecond = google ? googleUsdPerSecond(studio) : unitsPerSecond(studio) * (Number(studio.kling_unit_usd) || 0.157)

  await checkBudget(studio, todo.reduce((a, s) => a + Number(s.duration_s || 5), 0) * usdPerSecond * rate)
  // přetočení: zadání vrácených záběrů upravit podle komentáře majitele (obrázek zůstává schválený)
  cost += (await rewriteShots(studio, todo.filter((s) => s.status === 'redo' && s.redo_note), (s) => s.redo_note)) * rate

  const dir = `episodes/${ep.id}/v${ep.version}`
  // 1) hlas — u všech záběrů: změna hlasu nebo jeho výšky se projeví i bez přetočení obrazu
  for (const s of shots) {
    const line = s.dialogue?.[0]
    if (!line?.text) {
      if (s.audio_path || s.meta?.voice_s || todo.includes(s)) {
        s.audio_path = null; s.meta = { ...s.meta, words: [], voice_s: 0 }
        await upd(s.id, { audio_path: null, meta: s.meta })
      }
      continue
    }
    const voice = assets[line.speaker]?.voice_id || studio.default_voice_id
    if (!voice) throw new UserError(`Postava „${line.speaker}“ nemá nastavený hlas (Marketing → Předlohy) a není vyplněný ani výchozí hlas.`)
    const said = spokenText(line, studio)
    const pitch = pitchOf(assets[line.speaker])
    // hlas z dřívějšího pokusu platí, dokud se nezmění text, hlas postavy, jeho výška nebo si majitel nevyžádá přetočení
    if (s.status !== 'redo' && s.audio_path && s.meta?.voice_s && s.meta.said === said && s.meta.voice_id === voice && (Number(s.meta.pitch) || 0) === pitch) continue
    const v = await speak(said, voice, studio)
    cost += v.usd * rate
    s.audio_path = await upload(`${dir}/shot-${s.idx}.mp3`, await shiftPitch(v.audio, pitch), 'audio/mpeg')
    s.meta = { ...s.meta, words: subtitleWords(line.text, v.words), voice_s: v.seconds, said, voice_id: voice, pitch }
    await upd(s.id, { audio_path: s.audio_path, meta: s.meta })
  }

  // 2) záběry — zadat, pak čekat
  const pending = new Map()
  // prostředek, který kontrolou neprošel o víc než bod, by video vedl přes vadný obraz — to radši rovnou ze začátku do konce
  const midUsable = (f) => f.check?.ok !== false || (f.check.score ?? 0) >= minScore(studio) - 1
  // klíčové snímky záběru v pořadí; null = starší režim bez nich (studio.video_mode 'omni' nebo záběr bez obrázku)
  const framesOf = (s) => ((google || studio.video_mode !== 'omni') && s.image_path
    ? [{ id: 'start', path: s.image_path }, ...(google ? ['end'] : ['mid', 'end']).filter((at) => s.meta?.frames?.[at]?.path && (at === 'end' || midUsable(s.meta.frames.mid))).map((at) => ({ id: at, path: s.meta.frames[at].path }))] : null)
  const picture = async (p) => { const f = await fetch(publicUrl(p)); return f.ok ? Buffer.from(await f.arrayBuffer()) : null }
  // pokus navíc (klip nezačal schváleným obrázkem, nebo se nepovedl) se počítá v tomto běhu — attempts v databázi je jen přehled
  const tries = new Map()
  const submit = async (s, strict = false) => {
    const frames = framesOf(s), line = s.dialogue?.[0]
    const wanted = Math.max(3, Math.min(15, Math.ceil(Math.max(Number(s.duration_s) || 5, (s.meta?.voice_s || 0) + 0.8))))
    const seconds = google ? googleSeconds(wanted, (frames?.length || 0) > 1) : wanted
    const job = frames
      ? { frames: frames.map((f) => ({ id: f.id, url: publicUrl(f.path) })),
        prompt: buildMotionPrompt(s, assets, series, { mid: frames.some((f) => f.id === 'mid'), end: frames.some((f) => f.id === 'end'), speak: line?.text && s.meta?.voice_s ? { name: line.speaker, seconds: s.meta.voice_s + 0.3 } : null }) }
      : { prompt: buildShotPrompt(s, assets, series, !!s.image_path), firstFrame: s.image_path ? publicUrl(s.image_path) : null, refs: shotRefs(s, assets).map((r) => ({ id: r.id, url: publicUrl(r.path) })) }
    const id = await (google ? submitGoogleShot : submitShot)({ ...job, seconds, strict, tag: `${ep.id.slice(0, 8)}-s${s.idx}-${Date.now()}` }, studio)
    pending.set(id, s)
    await upd(s.id, { status: 'generating', task_id: id, attempts: (s.attempts || 0) + 1, error: null })
    s.attempts = (s.attempts || 0) + 1
    tries.set(s.id, (tries.get(s.id) || 0) + 1)
  }
  // záběry zadané při dřívějším (přerušeném) pokusu se neplatí znovu — jen se na ně počká
  const resumable = todo.filter((s) => s.status === 'generating' && s.task_id && String(s.task_id).startsWith('g-') === google)   // úloha druhého výrobce se nedohledává
  const poll = google ? pollGoogleTasks : pollTasks
  const known = resumable.length ? await poll(resumable.map((s) => s.task_id), studio) : {}
  for (const s of todo) {
    if (resumable.includes(s) && known[s.task_id] && known[s.task_id].state !== 'failed') pending.set(s.task_id, s)
    else await submit(s)
  }
  const failed = []
  const deadline = Date.now() + 30 * 60_000
  while (pending.size && Date.now() < deadline) {
    const st = await poll([...pending.keys()], studio).catch(async (e) => { await addCost(ep, cost); e.cost = cost; throw e })   // klíč / placení u Googlu
    for (const [id, r] of Object.entries(st)) {
      const s = pending.get(id)
      if (!s || r.state === 'wait') continue
      pending.delete(id)
      if (r.state === 'failed') {
        if ((tries.get(s.id) ?? 1) < 2) { await submit(s); continue }
        await upd(s.id, { status: 'failed', error: r.message })
        failed.push(`záběr ${s.idx}: ${r.message}`)
        continue
      }
      const units = google ? 0 : r.units || (Number(s.duration_s) || 5) * unitsPerSecond(studio)
      const shotCost = (google ? r.usd : units * (Number(studio.kling_unit_usd) || 0.157)) * rate
      const file = r.data ? null : await fetch(r.url)
      if (file && !file.ok) { failed.push(`záběr ${s.idx}: video se nepodařilo stáhnout`); await upd(s.id, { status: 'failed', error: 'stažení videa selhalo' }); continue }
      let clip = r.data || Buffer.from(await file.arrayBuffer())
      cost += shotCost
      s.cost_czk = money(Number(s.cost_czk || 0) + shotCost)
      // drží se klip schválených obrázků? Jiný první snímek = nástroj si natočil vlastní obraz → jeden pokus navíc
      const frames = framesOf(s)
      let match = null
      if (frames && studio.clip_check !== false) {
        const end = frames.find((f) => f.id === 'end')
        match = await frameMatch(clip, { first: await picture(frames[0].path), last: end ? await picture(end.path) : null })
        const started = framesOk({ first: match.first }, studio)
        console.log(`  záběr ${s.idx}: shoda se schválenými obrázky — začátek ${match.first ?? '?'}, konec ${match.last ?? '?'}${started ? '' : ' → začátek nedodržen'}`)
        if (!started && (tries.get(s.id) ?? 1) < 2) { await upd(s.id, { cost_czk: s.cost_czk }); await submit(s, true); continue }   // Google: podruhé s vynuceným režimem „z obrázku“
        match = { ...match, ok: framesOk(match, studio) }
      }
      if (!google && studio.lip_sync === true && s.audio_path) {
        const synced = await lipSync({ videoUrl: r.url, audioUrl: publicUrl(s.audio_path), seconds: s.meta.voice_s }, studio)
        const f2 = synced ? await fetch(synced) : null
        if (f2?.ok) clip = Buffer.from(await f2.arrayBuffer())
      }
      s.clip_path = await upload(`${dir}/shot-${s.idx}.mp4`, clip, 'video/mp4')
      s.status = 'done'
      await upd(s.id, { status: 'done', clip_path: s.clip_path, cost_czk: s.cost_czk, redo_note: null, error: null, meta: { ...s.meta, units, clip_check: match, video_by: google ? 'google' : 'kling' } })
    }
    if (pending.size) await sleep(Number(studio.poll_ms) || 15000)
  }
  if (pending.size) failed.push(`${pending.size} záběrů se do 30 minut nedokončilo`)
  if (failed.length) {
    await addCost(ep, cost)
    const e = new Error(`Výroba se nedokončila — ${failed.join('; ')}. Hotové záběry zůstávají, další pokus dodělá jen zbytek.`)
    e.cost = cost
    throw e
  }

  // 3) sestřih
  shots = must(await sb.from('mkt_episode_shots').select('*').eq('episode_id', ep.id).order('idx'), 'záběry')
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'mkt-'))
  try {
    const local = []
    for (const s of shots) {
      const clip = path.join(tmp, `clip-${s.idx}.mp4`)
      await fs.writeFile(clip, Buffer.from(await (await fetch(publicUrl(s.clip_path))).arrayBuffer()))
      let voice = null
      if (s.audio_path) { voice = path.join(tmp, `voice-${s.idx}.mp3`); await fs.writeFile(voice, Buffer.from(await (await fetch(publicUrl(s.audio_path))).arrayBuffer())) }
      // zvuk klipu jen v záběrech beze slov (studio.clip_audio_dialogue 'keep' ho nechá i pod řečí)
      local.push({ clip, voice, voiceSeconds: s.meta?.voice_s || 0, words: s.meta?.words || [], planned: Number(s.duration_s) || 5, ambient: !s.audio_path || studio.clip_audio_dialogue === 'keep' })
    }
    const out = await assemble(local, { dir: tmp, subtitles: studio.subtitles !== false, clipVolume: Number(studio.clip_audio_volume ?? 0.35) || 0 })
    const video_path = await upload(`${dir}/final.mp4`, await fs.readFile(out.video), 'video/mp4')
    const thumb_path = await upload(`${dir}/final.jpg`, await fs.readFile(out.thumb), 'image/jpeg')
    const srt_path = await upload(`${dir}/final.srt`, await fs.readFile(out.srt), 'application/x-subrip')
    must(await sb.from('mkt_episodes').update({ video_path, thumb_path, srt_path, duration_s: out.seconds, status: 'video_review',
      error: null, cost_czk: money(Number(ep.cost_czk || 0) + cost), updated_at: now() }).eq('id', ep.id).eq('status', 'producing'), 'uložení videa')
    return { result: { shots: shots.length, made: todo.length, seconds: out.seconds, video_by: google ? 'google' : 'kling' }, cost_czk: money(cost) }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
}
