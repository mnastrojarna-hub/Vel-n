// Úlohy „produce“ (první výroba) a „reshoot“ (přetočení označených záběrů): hlas → záběry → sestřih.
// Hotové záběry se nikdy nevyrábějí znovu — platí se jen za to, co chybí nebo co majitel vrátil.
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { sb, must, upload, publicUrl, sleep, pragueDay } from '../db.js'
import { UserError } from '../env.js'
import { askJson } from '../claude.js'
import { speak } from './tts.js'
import { submitShot, pollTasks, lipSync, unitsPerSecond } from './kling.js'
import { assemble } from './assemble.js'

const now = () => new Date().toISOString()
const upd = async (id, patch) => must(await sb.from('mkt_episode_shots').update({ ...patch, updated_at: now() }).eq('id', id), 'zápis záběru')

export async function produce(job, settings) {
  const studio = settings.studio
  const rate = Number(studio.usd_czk) || 23
  const ep = must(await sb.from('mkt_episodes').select('*').eq('id', job.episode_id).single(), 'díl')
  if (ep.status !== 'producing') return { result: { skipped: `stav ${ep.status}` } }
  const series = must(await sb.from('mkt_series').select('*').eq('id', ep.series_id).single(), 'seriál')
  const assets = Object.fromEntries(must(await sb.from('mkt_assets').select('*').eq('series_id', ep.series_id).eq('active', true), 'předlohy').map((a) => [a.key, a]))
  let shots = must(await sb.from('mkt_episode_shots').select('*').eq('episode_id', ep.id).order('idx'), 'záběry')
  if (!shots.length) throw new UserError('Díl nemá žádné záběry.')
  const todo = shots.filter((s) => s.status !== 'done' || !s.clip_path)
  let cost = 0

  // rozpočet: co už tento měsíc stálo + odhad této výroby
  const month = `${pragueDay().slice(0, 7)}-01T00:00:00+01:00`
  const spent = must(await sb.from('mkt_jobs').select('cost_czk').gte('created_at', month), 'útrata').reduce((a, j) => a + Number(j.cost_czk || 0), 0)
  const estimate = todo.reduce((a, s) => a + Number(s.duration_s || 5), 0) * unitsPerSecond(studio) * (Number(studio.kling_unit_usd) || 0.157) * rate
  const budget = Number(studio.monthly_budget_czk) || 0
  if (budget > 0 && spent + estimate > budget) {
    throw new UserError(`Měsíční rozpočet výroby je vyčerpaný: utraceno ${Math.round(spent)} Kč, tato výroba by stála asi ${Math.round(estimate)} Kč, strop je ${budget} Kč (Marketing → Nastavení).`)
  }

  // přetočení: zadání vrácených záběrů upravit podle komentáře majitele
  const redo = todo.filter((s) => s.status === 'redo' && s.redo_note)
  if (redo.length) {
    const r = await askJson({
      model: studio.model_writer, effort: 'medium', maxTokens: 16000,
      system: 'Upravuješ zadání záběrů animovaného seriálu podle komentáře majitele. „prompt“ je anglické zadání pro video nástroj (postavy se označují @klíč), „line“ česká replika (prázdná = beze slov). Změň jen to, co komentář žádá.',
      user: `Záběry k úpravě (u každého je komentář majitele v „comment“):\n${JSON.stringify(redo.map((s) => ({ idx: s.idx, comment: s.redo_note, prompt: s.prompt, line: s.dialogue?.[0]?.text || '', action: s.action })))}`,
      schema: { type: 'object', additionalProperties: false, required: ['shots'], properties: { shots: { type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['idx', 'prompt', 'line'],
        properties: { idx: { type: 'integer' }, prompt: { type: 'string' }, line: { type: 'string' } } } } } },
    })
    cost += r.usd * rate
    for (const x of r.data.shots || []) {
      const s = redo.find((q) => q.idx === x.idx)
      if (!s) continue
      s.prompt = x.prompt || s.prompt
      s.dialogue = x.line?.trim() ? [{ speaker: s.dialogue?.[0]?.speaker || 'vypravec', text: x.line.trim() }] : []
      await upd(s.id, { prompt: s.prompt, dialogue: s.dialogue })
    }
  }

  const dir = `episodes/${ep.id}/v${ep.version}`
  // 1) hlas
  for (const s of todo) {
    const line = s.dialogue?.[0]
    if (!line?.text) {
      s.audio_path = null; s.meta = { ...s.meta, words: [], voice_s: 0 }
      await upd(s.id, { audio_path: null, meta: s.meta })
      continue
    }
    if (s.status !== 'redo' && s.audio_path && s.meta?.voice_s) continue   // hlas už je z dřívějšího pokusu
    const voice = assets[line.speaker]?.voice_id || studio.default_voice_id
    if (!voice) throw new UserError(`Postava „${line.speaker}“ nemá nastavený hlas (Marketing → Předlohy) a není vyplněný ani výchozí hlas.`)
    const v = await speak(line.text, voice, studio)
    cost += v.usd * rate
    s.audio_path = await upload(`${dir}/shot-${s.idx}.mp3`, v.audio, 'audio/mpeg')
    s.meta = { ...s.meta, words: v.words, voice_s: v.seconds }
    await upd(s.id, { audio_path: s.audio_path, meta: s.meta })
  }

  // 2) záběry — zadat, pak čekat
  const style = `${series.style_prompt}${series.negative_prompt ? ` Avoid: ${series.negative_prompt}` : ''}`
  const pending = new Map()
  const submit = async (s) => {
    const keys = [...new Set([...(s.characters || []), s.location_key].filter(Boolean))].filter((k) => assets[k]?.images?.length).slice(0, 6)
    const refs = keys.map((k) => ({ id: k, url: publicUrl((assets[k].images.find((i) => i.primary) || assets[k].images[0]).path) }))
    const seconds = Math.max(3, Math.min(15, Math.ceil(Math.max(Number(s.duration_s) || 5, (s.meta?.voice_s || 0) + 0.8))))
    const id = await submitShot({ prompt: `${s.prompt}\n\n${style}`, refs, seconds, tag: `${ep.id.slice(0, 8)}-s${s.idx}-${Date.now()}` }, studio)
    pending.set(id, s)
    await upd(s.id, { status: 'generating', task_id: id, attempts: (s.attempts || 0) + 1, error: null })
    s.attempts = (s.attempts || 0) + 1
  }
  // záběry zadané při dřívějším (přerušeném) pokusu se neplatí znovu — jen se na ně počká
  const resumable = todo.filter((s) => s.status === 'generating' && s.task_id)
  const known = resumable.length ? await pollTasks(resumable.map((s) => s.task_id), studio) : {}
  for (const s of todo) {
    if (resumable.includes(s) && known[s.task_id] && known[s.task_id].state !== 'failed') pending.set(s.task_id, s)
    else await submit(s)
  }
  const failed = []
  const deadline = Date.now() + 30 * 60_000
  while (pending.size && Date.now() < deadline) {
    const st = await pollTasks([...pending.keys()], studio)
    for (const [id, r] of Object.entries(st)) {
      const s = pending.get(id)
      if (!s || r.state === 'wait') continue
      pending.delete(id)
      if (r.state === 'failed') {
        if (s.attempts < 2) { await submit(s); continue }
        await upd(s.id, { status: 'failed', error: r.message })
        failed.push(`záběr ${s.idx}: ${r.message}`)
        continue
      }
      let url = r.url
      const units = r.units || (Number(s.duration_s) || 5) * unitsPerSecond(studio)
      const shotCost = units * (Number(studio.kling_unit_usd) || 0.157) * rate
      if (studio.lip_sync === true && s.audio_path) url = (await lipSync({ videoUrl: url, audioUrl: publicUrl(s.audio_path), seconds: s.meta.voice_s }, studio)) || url
      const file = await fetch(url)
      if (!file.ok) { failed.push(`záběr ${s.idx}: video se nepodařilo stáhnout`); await upd(s.id, { status: 'failed', error: 'stažení videa selhalo' }); continue }
      s.clip_path = await upload(`${dir}/shot-${s.idx}.mp4`, Buffer.from(await file.arrayBuffer()), 'video/mp4')
      s.status = 'done'
      cost += shotCost
      await upd(s.id, { status: 'done', clip_path: s.clip_path, cost_czk: Math.round((Number(s.cost_czk || 0) + shotCost) * 100) / 100, redo_note: null, error: null, meta: { ...s.meta, units } })
    }
    if (pending.size) await sleep(15000)
  }
  if (pending.size) failed.push(`${pending.size} záběrů se do 30 minut nedokončilo`)
  if (failed.length) {
    await bump(ep, cost)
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
      local.push({ clip, voice, voiceSeconds: s.meta?.voice_s || 0, words: s.meta?.words || [], planned: Number(s.duration_s) || 5 })
    }
    const out = await assemble(local, { dir: tmp, subtitles: studio.subtitles !== false, clipVolume: Number(studio.clip_audio_volume) || 0 })
    const video_path = await upload(`${dir}/final.mp4`, await fs.readFile(out.video), 'video/mp4')
    const thumb_path = await upload(`${dir}/final.jpg`, await fs.readFile(out.thumb), 'image/jpeg')
    const srt_path = await upload(`${dir}/final.srt`, await fs.readFile(out.srt), 'application/x-subrip')
    must(await sb.from('mkt_episodes').update({ video_path, thumb_path, srt_path, duration_s: out.seconds, status: 'video_review',
      error: null, cost_czk: Math.round((Number(ep.cost_czk || 0) + cost) * 100) / 100, updated_at: now() }).eq('id', ep.id).eq('status', 'producing'), 'uložení videa')
    return { result: { shots: shots.length, made: todo.length, seconds: out.seconds }, cost_czk: Math.round(cost * 100) / 100 }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
}

const bump = async (ep, cost) => sb.from('mkt_episodes').update({ cost_czk: Math.round((Number(ep.cost_czk || 0) + cost) * 100) / 100, updated_at: now() }).eq('id', ep.id)
