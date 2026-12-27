// Úlohy scenáristy: náměty (ideas), scénář (script), přepsání podle komentáře (revise).
// Scénář píše jeden model a druhé volání ho zkontroluje proti předlohám; vážnou výhradu scenárista
// jednou opraví sám, zbytek uvidí majitel ve Velínu u scénáře (zpráva kontroly).
import { sb, must, hasColumn } from '../db.js'
import { askJson } from '../claude.js'
import { loadContext, buildSystem, buildHistory, brandRule, targetSeconds, lengthRule, hardIssues, cleanGuests, SCRIPT_SCHEMA, CHECK_SCHEMA, IDEAS_SCHEMA } from './context.js'

const czk = (usd, studio) => Math.round(usd * (Number(studio.usd_czk) || 23) * 100) / 100
const clampShot = (n) => Math.max(3, Math.min(10, Math.round(Number(n) || 5)))

export async function ideas(job, settings) {
  const studio = settings.studio
  const series = must(await sb.from('mkt_series').select('id').eq('slug', job.payload?.series || 'baba-nab').single(), 'seriál')
  const ctx = await loadContext(series.id)
  const count = Math.max(1, Math.min(10, Number(job.payload?.count) || 5))
  const hint = String(job.payload?.hint || '').trim()
  const r = await askJson({
    model: studio.model_writer, effort: 'high', system: buildSystem(ctx, studio), schema: IDEAS_SCHEMA,
    user: `${buildHistory(ctx)}\n\nNavrhni ${count} námětů na další díly, které navazují na děj a neopakují to, co už bylo. Podle dosavadních dílů nejdřív urči, ve které fázi děje (viz předloha s fázemi) seriál právě je; náměty ber z ní, žádnou fázi nepřeskakuj a z pozdějších nic neprozrazuj. U každého: krátký název, jednu větu o čem díl je (logline) a zadání pro scénář (seed) — pointa a hlavní vtip ve dvou až třech větách.${hint ? `\n\nPřání majitele: ${hint}` : ''}`,
  })
  const rows = (r.data.ideas || []).slice(0, count).map((i) => ({
    series_id: series.id, status: 'idea', title: String(i.title).slice(0, 200), logline: String(i.logline).slice(0, 500),
    seed: String(i.seed).slice(0, 2000), created_by: job.created_by,
  }))
  if (rows.length) must(await sb.from('mkt_episodes').insert(rows), 'uložení námětů')
  return { result: { ideas: rows.length, model: r.model }, cost_czk: czk(r.usd, studio) }
}

export const script = (job, settings) => writeScript(job, settings, null)
export const revise = (job, settings) => writeScript(job, settings, job.payload || {})

async function writeScript(job, settings, redo) {
  const studio = settings.studio
  const ep = must(await sb.from('mkt_episodes').select('*').eq('id', job.episode_id).single(), 'díl')
  if (ep.status !== 'script_draft') return { result: { skipped: `stav ${ep.status}` } }
  const ctx = await loadContext(ep.series_id)
  const system = buildSystem(ctx, studio)
  const history = buildHistory({ ...ctx, episodes: ctx.episodes.filter((e) => e.number !== ep.number) })
  const target = targetSeconds(ep, studio)
  const task = `Díl číslo ${ep.number}. ${brandRule(ep)}\n${lengthRule(target)}\nZadání: ${ep.seed || ep.logline || 'vymysli díl, který přirozeně navazuje na děj'}\nDrž se fáze děje, ve které seriál podle dosavadních dílů je; má-li zadání majitele jiný směr, platí zadání.`
  let usd = 0

  let ask = `${history}\n\n${task}\n\nNapiš scénář dílu. Kromě záběrů připrav popisky k příspěvku (Instagram, Facebook, název a popis pro YouTube — česky, bez přehnaných hashtagů) a do „canon“ zapiš, co nového od tohoto dílu v seriálu platí (fakta, události, nové běžící vtipy).`
  if (redo) {
    const shot = redo.shot_id ? must(await sb.from('mkt_episode_shots').select('idx').eq('id', redo.shot_id).maybeSingle(), 'záběr') : null
    ask = `${history}\n\n${task}\n\nMajitel vrátil scénář k přepracování${shot ? ` (výhrada k záběru ${shot.idx})` : ''} s tímto komentářem:\n„${redo.comment}“\n\nDosavadní scénář:\n${JSON.stringify(ep.script)}\n\nPřepiš scénář podle komentáře. Co majitel nekritizoval, zachovej.`
  }
  let draft = await askJson({ model: studio.model_writer, effort: 'high', system, user: ask, schema: SCRIPT_SCHEMA })
  usd += draft.usd

  const check = async (s) => {
    const r = await askJson({
      model: studio.model_checker, effort: 'medium', system, schema: CHECK_SCHEMA, maxTokens: 16000,
      user: `${history}\n\n${task}\n\nZkontroluj tento scénář jako dramaturg, který hlídá předlohy: mluví postavy tak, jak mají? Neodporuje něco tomu, co se už stalo? Nepředbíhá díl fázi děje (pokud o to majitel v zadání nežádá)? Drží délka záběrů a celého dílu? Mluví Baba lámaně, většinou v infinitivech, a ne spisovně? Je „say“ slovo od slova tatáž replika jako „line“, jen psaná tak, jak se česky vysloví? Popisuje „image_prompt“ nehybný začátek záběru, na který „prompt“ naváže, a drží navazující záběry stejné místo a světlo? Mluví v každém záběru nejvýš jedna postava? Odpovídají klíče postav obsazení? Je dodrženo pravidlo o značce a hranice humoru? Funguje pointa? Hrají všichni s vážnou tváří — nesměje se někdo vtipu, nevysvětluje ho a neplyne humor jen z hlášky místo ze situace?\n„block“ dej jen výhradě, kvůli které by díl neměl jít do výroby; ostatní jsou „warn“. „shot“ je pořadí záběru od 1, nebo 0 pro celý díl.\n\nScénář:\n${JSON.stringify(s)}`,
    })
    usd += r.usd
    const hard = hardIssues(s, target)
    return hard.length ? { ...r.data, ok: false, issues: [...hard, ...(r.data.issues || [])] } : r.data
  }
  let report = await check(draft.data)
  if ((report.issues || []).some((i) => i.severity === 'block')) {
    draft = await askJson({ model: studio.model_writer, effort: 'high', system, schema: SCRIPT_SCHEMA,
      user: `${ask}\n\nTvůj předchozí návrh:\n${JSON.stringify(draft.data)}\n\nDramaturg k němu má tyto výhrady — oprav je:\n${JSON.stringify(report.issues)}` })
    usd += draft.usd
    report = await check(draft.data)
  }

  const s = draft.data
  const keys = new Set(ctx.assets.map((a) => a.key))
  s.guests = cleanGuests(s.guests, keys)   // hosté dílu — jejich klíče smějí do záběrů stejně jako stálé předlohy
  const cast = new Set([...keys, ...s.guests.map((g) => g.key)])
  const low = (k) => String(k || '').trim().toLowerCase()
  const withImages = await hasColumn('mkt_episode_shots', 'image_prompt')   // dokud neproběhla SQL 20261226j, bez obrázků
  const shots = (s.shots || []).map((x, i) => ({
    episode_id: ep.id, idx: i + 1, location_key: keys.has(x.location_key) ? x.location_key : '',
    characters: [...new Set((x.characters || []).map((k) => (keys.has(k) ? k : low(k))).filter((k) => cast.has(k)))], action: x.action || '', camera: x.camera || '',
    dialogue: x.line?.trim() ? [{ speaker: (keys.has(x.speaker) ? x.speaker : low(x.speaker)) || 'vypravec', text: x.line.trim(), say: x.say?.trim() || '' }] : [],
    prompt: x.prompt || '', ...(withImages ? { image_prompt: x.image_prompt || '' } : {}), duration_s: clampShot(x.duration_s), status: 'pending',
  }))
  if (!shots.length) throw new Error('Scénář nemá žádný záběr.')
  must(await sb.from('mkt_episode_shots').delete().eq('episode_id', ep.id), 'smazání starých záběrů')
  must(await sb.from('mkt_episode_shots').insert(shots), 'uložení záběrů')
  const cost = czk(usd, studio)
  must(await sb.from('mkt_episodes').update({
    title: s.title, logline: s.logline, script: s, check_report: report, status: 'script_review', error: null,
    duration_s: shots.reduce((a, x) => a + x.duration_s, 0),
    captions: { instagram: s.captions.instagram, facebook: s.captions.facebook,
      youtube: { title: s.captions.youtube_title, description: s.captions.youtube_description } },
    cost_czk: Math.round((Number(ep.cost_czk || 0) + cost) * 100) / 100, updated_at: new Date().toISOString(),
  }).eq('id', ep.id).eq('status', 'script_draft'), 'uložení scénáře')
  return { result: { shots: shots.length, check_ok: report.ok, model: draft.model }, cost_czk: cost }
}
