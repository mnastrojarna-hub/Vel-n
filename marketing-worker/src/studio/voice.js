// Úloha „voice“: najde v knihovně ElevenLabs hlas pro postavu, vyzkouší ho na české větě a uloží jako
// výchozí i s ukázkou. Hledá mluvčí s pákistánským (nebo aspoň jihoasijským) přízvukem — přízvuk si hlas drží
// i v češtině. Srozumitelnost ověřuje přepisem ukázky zpět do textu.
// payload: { key: 'baba' } = najít JINÝ hlas pro tuto postavu; bez klíče = doplnit hlasy, které chybí;
// { key: 'baba', sample: true } = jen nová ukázka stávajícího hlasu (po změně výšky hlasu);
// { key: 'baba', audition: true } = „konkurz“: několik přirozeně vysokých hlasů bez ohledu na přízvuk, každý
// s ukázkou a změřenou výškou — majitel si vybere poslechem ve Velínu (hlas postavy se sám nemění).
// { catalog: true } = jen načíst seznam hlasů knihovny pro výběr ve Velínu (voiceCatalog.js).
import { sb, must, upload, http, saveSetting, loadSettings } from '../db.js'
import { env, UserError } from '../env.js'
import { speak, spokenText } from './tts.js'
import { shiftPitch, pitchOf, voiceHz } from './pitch.js'
import { voiceCatalog } from './voiceCatalog.js'

const ROLES = {
  baba: { gender: 'male', ages: ['middle_aged', 'middle-aged', 'old'], text: 'Hele, brácho, já být Baba Babu. Ty mít problém? Výborný! Já opravit. Jeden šroubovák, celý motor. Proč ty kupovat nový?' },
  rany: { gender: 'female', ages: ['middle_aged', 'middle-aged', 'young'], text: 'Baba, ty zase rozebrat motor? Koza hladová, děti hladový. Ty nejdřív jíst, potom opravit.' },
}
// od nejbližšího přízvuku k nejvzdálenějšímu
const SEARCHES = [{ accent: 'pakistani' }, { search: 'pakistani' }, { language: 'ur' }, { accent: 'punjabi' }, { language: 'pa' }, { accent: 'indian' }, { language: 'hi' }]
// Klíč bez práva „Voices“ hledat nesmí — pak se vybírá z těchto hlasů knihovny (veřejná stránka
// elevenlabs.io/text-to-speech/pakistani-accent, 12/2026; paňdžábština = nejrozšířenější jazyk Pákistánu).
const PICKED = {
  male: [['HkrBPy9A2svfb9tZ9YaL', 'Sufi'], ['EQyuUD4RSoXnvNrRCvfZ', 'Maal Singh'], ['fBXc7vfuym7wUXyB57Eo', 'Jaskirat'], ['1PuVf16QHAMH3JccjqB0', 'Raqib'], ['or7B7ER8jJv0zLEHTMQu', 'Mitul']],
  female: [['vT0wMbLG5dssaBsksrb6', 'Noor']],
}
// konkurz: co hledat v knihovně, když má být hlas vysoký a komický (přízvuk nerozhoduje)
const HIGH = ['high pitched', 'cartoon', 'squeaky', 'goblin', 'funny old man', 'nasal', 'quirky character']
const picked = (role, tried) => PICKED[role.gender].filter(([id]) => !tried.includes(id)).map(([voice_id, name]) => ({ voice_id, name, accent: 'paňdžábský' }))
const base = () => env('ELEVENLABS_BASE_URL') || 'https://api.elevenlabs.io'
const key = () => ({ 'xi-api-key': env('ELEVENLABS_API_KEY') })
const denied = (r) => r.status === 401 || r.status === 403
const reason = (r) => String(r.data?.detail?.message || r.data?.detail?.status || r.text || `HTTP ${r.status}`).slice(0, 200)

/** Známka hlasu: přízvuk rozhoduje, pak věk, použití pro postavy, živost a oblíbenost. */
export function scoreVoice(v, tier, role) {
  const text = `${v.name} ${v.descriptive} ${v.description} ${v.use_case}`.toLowerCase()
  return -tier * 100 + (role.ages.includes(String(v.age || '').toLowerCase()) ? 25 : 0)
    + (/character|animation/.test(text) ? 20 : /conversational|narrat|story/.test(text) ? 10 : 0)
    + (/energetic|expressive|lively|raspy|hoarse|nasal|warm|funny|friendly/.test(text) ? 12 : 0)
    + ((v.verified_languages || []).some((l) => l.language === 'cs') ? 15 : 0) + Math.log10(1 + (Number(v.usage_character_count_1y) || 0)) * 3
}

/** Podobnost dvou textů bez diakritiky a interpunkce (0–1, dvojice písmen). */
export function similarity(a, b) {
  const pairs = (t) => { const s = t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, ''); return Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)) }
  const x = pairs(a), y = pairs(b), n = x.length + y.length
  let hit = 0
  for (const p of x) { const i = y.indexOf(p); if (i >= 0) { y.splice(i, 1); hit++ } }
  return n ? (2 * hit) / n : 0
}

async function candidates(role, tried) {
  const found = new Map()
  for (const [tier, q] of SEARCHES.entries()) {
    const p = new URLSearchParams({ ...q, gender: role.gender, page_size: '60', sort: 'usage_character_count_1y', include_custom_rates: 'false', include_live_moderated: 'false' })
    const r = await http(`${base()}/v1/shared-voices?${p}`, { headers: key() })
    if (denied(r)) {
      const list = picked(role, tried)
      if (list.length) { console.log('  klíč nesmí hledat hlasy — vybírá se z připraveného seznamu'); return list }
      throw new UserError(`ElevenLabs nedovolil hledat hlasy (${reason(r)}). U klíče na elevenlabs.io → Developers → API Keys zapni oprávnění „Voices“ (čtení i zápis) a „Text to Speech“, nebo vypni „Restrict Key“.`)
    }
    for (const v of r.ok ? r.data.voices || [] : []) {
      if (found.has(v.voice_id) || tried.includes(v.voice_id) || v.live_moderation_enabled || Number(v.rate ?? 1) > 1) continue
      if (v.gender && String(v.gender).toLowerCase() !== role.gender) continue
      found.set(v.voice_id, { ...v, score: scoreVoice(v, tier, role) })
    }
    if (found.size >= 12) break   // blízkých přízvuků je dost, vzdálenější netřeba
  }
  return [...found.values()].sort((a, b) => b.score - a.score)
}

/** Přidat hlas z knihovny do účtu (bez toho nemusí jít použít natrvalo). Vrací id, nebo null. */
async function addToAccount(v, name) {
  if (!v.public_owner_id) return null
  const r = await http(`${base()}/v1/voices/add/${encodeURIComponent(v.public_owner_id)}/${encodeURIComponent(v.voice_id)}`, {
    method: 'POST', headers: { ...key(), 'Content-Type': 'application/json' }, body: JSON.stringify({ new_name: `${name} — ${v.name}`.slice(0, 90) }) })
  return r.ok ? r.data.voice_id || v.voice_id : null
}

/** Jméno a popis hlasu podle Voice ID (hlas vložený ve Velínu ručně); nejde-li přečíst, zůstane jen ID. */
async function voiceInfo(id) {
  const r = await http(`${base()}/v1/voices/${encodeURIComponent(id)}`, { headers: key() })
  const l = (r.ok && r.data.labels) || {}
  return { name: (r.ok && r.data.name) || id, accent: [l.age, l.accent].filter(Boolean).join(', ').replace(/_/g, ' ') }
}

/** Rozumí ukázce přepis řeči? null = nejde ověřit (klíč na to nemá právo). */
async function understood(audio, text) {
  const form = new FormData()
  form.append('model_id', 'scribe_v2')
  form.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'ukazka.mp3')
  const r = await http(`${base()}/v1/speech-to-text`, { method: 'POST', headers: key(), body: form }, 90000)
  return r.ok && r.data.text ? { score: similarity(r.data.text, text), lang: r.data.language_code || '' } : null
}

export async function voice(job, settings) {
  if (!env('ELEVENLABS_API_KEY')) throw new UserError('Chybí přístup k ElevenLabs (ELEVENLABS_API_KEY v GitHub Secrets).')
  if (job.payload?.catalog) return voiceCatalog(job)
  const studio = settings.studio
  const wanted = job.payload?.key ? [job.payload.key] : Object.keys(ROLES)
  const assets = must(await sb.from('mkt_assets').select('*').eq('kind', 'character').in('key', wanted), 'postavy')
  const result = {}
  let usd = 0
  for (const a of assets) {
    if (a.voice_id && !job.payload?.key) continue
    const role = ROLES[a.key] || { ...ROLES.baba, gender: /dcera/.test(a.key) ? 'female' : 'male', ages: ['young'] }
    if (job.payload?.audition) {
      const found = new Map()
      for (const search of HIGH) {
        const p = new URLSearchParams({ search, page_size: '30', sort: 'usage_character_count_1y', include_custom_rates: 'false', include_live_moderated: 'false' })
        const r = await http(`${base()}/v1/shared-voices?${p}`, { headers: key() })
        if (denied(r)) throw new UserError(`ElevenLabs nedovolil hledat hlasy (${reason(r)}). U klíče na elevenlabs.io → Developers → API Keys zapni oprávnění „Voices“ (čtení), nebo vypni „Restrict Key“. Jinak jde hlas vybrat poslechem přímo na elevenlabs.io (Voices) a jeho Voice ID vložit u postavy do pole „Hlas“.`)
        let n = 0
        for (const v of r.ok ? r.data.voices || [] : []) {
          if (n >= 3) break
          if (found.has(v.voice_id) || v.live_moderation_enabled || Number(v.rate ?? 1) > 1) continue
          found.set(v.voice_id, v); n++
        }
      }
      const said = spokenText({ text: role.text }, studio), list = []
      for (const v of found.values()) {
        let id = v.voice_id, s = null
        try { s = await speak(said, id, studio) } catch { id = await addToAccount(v, a.name); if (id) { try { s = await speak(said, id, studio) } catch { /* hlas nejde použít */ } } }
        if (!s) { console.log(`  ${v.name}: nejde použít`); continue }
        usd += s.usd
        const hz = await voiceHz(s.audio)
        list.push({ voice_id: id, library_id: v.voice_id, name: v.name, note: [v.gender, v.age, v.accent, v.descriptive].filter(Boolean).join(', ').replace(/_/g, ' '), hz, sample: await upload(`voices/konkurz/${a.key}-${v.voice_id}-${Date.now()}.mp3`, s.audio, 'audio/mpeg') })
        console.log(`  ${a.key}: ${v.name} — ${hz ? `${hz} Hz` : 'výška nezměřena'}`)
      }
      if (!list.length) throw new UserError('Žádný z nalezených hlasů se nepodařilo použít. Hlasy z knihovny ElevenLabs potřebují placený tarif (Starter nebo vyšší).')
      list.sort((x, y) => y.hz - x.hz)   // od nejvyššího
      must(await sb.from('mkt_assets').update({ updated_at: new Date().toISOString(), ext: { ...a.ext, voice_options: { at: new Date().toISOString(), list } } }).eq('id', a.id), 'uložení hlasů na výběr')
      result[a.key] = `na výběr ${list.length} hlasů (${list[list.length - 1].hz}–${list[0].hz} Hz)`
      continue
    }
    if (job.payload?.sample) {
      if (!a.voice_id) throw new UserError(`Postava ${a.name} zatím nemá hlas.`)
      const prev = a.ext?.voice || {}, said = spokenText({ text: role.text }, studio)
      // Voice ID vložené ručně: jméno a ukázka předchozího hlasu k němu nepatří
      const old = [...(prev.tried || []), prev.library_id].includes(a.voice_id) ? prev : { ...(await voiceInfo(a.voice_id)), tried: prev.tried || [] }
      let id = a.voice_id, s
      try { s = await speak(said, id, studio) } catch (e) {
        // hlas vybraný z knihovny může jít použít až po přidání do účtu
        id = old.owner ? await addToAccount({ public_owner_id: old.owner, voice_id: old.library_id || a.voice_id }, a.name) : null
        if (!id) throw e
        s = await speak(said, id, studio)
      }
      usd += s.usd
      const sample = await upload(`voices/${a.key}-${Date.now()}.mp3`, await shiftPitch(s.audio, pitchOf(a)), 'audio/mpeg')
      must(await sb.from('mkt_assets').update({ voice_id: id, updated_at: new Date().toISOString(),
        ext: { ...a.ext, voice: { name: old.name || a.voice_id, accent: old.accent || '', ...old, sample, tried: [...new Set([...(old.tried || []), a.voice_id, id])] } } }).eq('id', a.id), 'uložení ukázky')
      result[a.key] = `nová ukázka, výška hlasu ${pitchOf(a)}`
      continue
    }
    const tried = [...new Set([...(a.ext?.voice?.tried || []), a.ext?.voice?.library_id, a.voice_id].filter(Boolean))]
    const list = (await candidates(role, tried)).slice(0, 4)
    if (!list.length) throw new UserError(`V knihovně ElevenLabs už není další vhodný hlas pro postavu ${a.name}.`)
    const said = spokenText({ text: role.text }, studio)
    const tested = []
    let best = null, last = ''
    for (const v of list) {
      let id = v.voice_id, s = null
      try { s = await speak(said, id, studio) } catch (e) {
        last = e.message
        id = await addToAccount(v, a.name)      // některé hlasy fungují až po přidání do účtu
        if (id) { try { s = await speak(said, id, studio) } catch (e2) { last = e2.message } }
      }
      tested.push(v.voice_id)
      if (!s) continue
      usd += s.usd
      const heard = await understood(s.audio, said)
      console.log(`  ${a.key}: ${v.name} (${v.accent || v.language}) — ${heard ? `srozumitelnost ${Math.round(heard.score * 100)} %, jazyk ${heard.lang}` : 'srozumitelnost neověřena'}`)
      const c = { v, id, audio: s.audio, score: heard ? heard.score : 0.5, clear: heard ? heard.score >= 0.72 : true }
      if (!best || c.score > best.score) best = c
      if (c.clear) { best = c; break }
    }
    if (!best) throw new UserError(`Žádný z hlasů se nepodařilo použít: ${last}. Hlasy z knihovny ElevenLabs potřebují placený tarif (Starter nebo vyšší).`)
    const { v } = best
    const voice_id = best.id === v.voice_id ? (await addToAccount(v, a.name)) || v.voice_id : best.id
    const sample = await upload(`voices/${a.key}-${Date.now()}.mp3`, await shiftPitch(best.audio, pitchOf(a)), 'audio/mpeg')   // ukázka zní jako ve videu
    must(await sb.from('mkt_assets').update({ voice_id, updated_at: new Date().toISOString(),
      ext: { ...a.ext, voice: { name: v.name, accent: v.accent || v.language || '', sample, library_id: v.voice_id, tried: [...new Set([...tried, ...tested, voice_id])] } } }).eq('id', a.id), 'uložení hlasu')
    if (a.key === 'baba') {
      const fresh = (await loadSettings()).settings.studio
      if (!fresh.default_voice_id || fresh.default_voice_id === a.voice_id) await saveSetting('studio', { ...fresh, default_voice_id: voice_id })
    }
    result[a.key] = `${v.name} (${v.accent || v.language})`
    console.log(`  → ${a.name}: ${result[a.key]}`)
  }
  return { result, cost_czk: Math.round(usd * (Number(studio.usd_czk) || 23) * 100) / 100 }
}
