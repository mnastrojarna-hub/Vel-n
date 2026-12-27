// Společné pro obrázky a video: zápis záběru, strop rozpočtu, úprava zadání podle komentářů majitele.
import { sb, must, pragueDay } from '../db.js'
import { UserError } from '../env.js'
import { askJson } from '../claude.js'

export const updShot = async (id, patch) => must(await sb.from('mkt_episode_shots').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id), 'zápis záběru')
export const money = (n) => Math.round(Number(n || 0) * 100) / 100
export const addCost = (ep, cost) => sb.from('mkt_episodes').update({ cost_czk: money(Number(ep.cost_czk || 0) + cost), updated_at: new Date().toISOString() }).eq('id', ep.id)

/** Co už tento měsíc stálo + odhad této práce; nad strop se nic nespustí. */
export async function checkBudget(studio, estimateCzk) {
  const month = `${pragueDay().slice(0, 7)}-01T00:00:00+01:00`
  const spent = must(await sb.from('mkt_jobs').select('cost_czk').gte('created_at', month), 'útrata').reduce((a, j) => a + Number(j.cost_czk || 0), 0)
  const budget = Number(studio.monthly_budget_czk) || 0
  if (budget > 0 && spent + estimateCzk > budget) {
    throw new UserError(`Měsíční rozpočet výroby je vyčerpaný: utraceno ${Math.round(spent)} Kč, tato výroba by stála asi ${Math.round(estimateCzk)} Kč, strop je ${budget} Kč (Marketing → Nastavení).`)
  }
}

/**
 * Vrácené záběry: Claude upraví zadání podle komentáře. Vrací cenu v USD; záběry upraví na místě i v databázi.
 * frames = upravit i klíčové snímky (prostředek, konec) a zjistit, jestli první obrázek může zůstat (s.keep_start).
 */
export async function rewriteShots(studio, shots, comments, { frames = false } = {}) {
  if (!shots.length) return 0
  const str = { type: 'string' }
  const r = await askJson({
    model: studio.model_writer, effort: 'medium', maxTokens: 16000,
    system: `Upravuješ zadání záběrů animovaného seriálu podle komentáře majitele. Záběr se točí jako plynulý pohyb mezi nehybnými obrázky: „image_prompt“ je anglický popis prvního okamžiku záběru, tedy stavu těsně před jeho dějem (kdo kde je, postoj, velikost záběru, místo, světlo); „end_prompt“ popisuje anglicky poslední okamžik a „mid_prompt“ případný prostřední, oba jako rozdíl proti prvnímu obrázku (prázdné = takový obrázek záběr nemá); „prompt“ je anglické zadání pohybu mezi nimi pro video. Postavy a rekvizity se označují @klíč. „line“ je česká replika do titulku (prázdná = beze slov), „say“ tatáž replika přepsaná foneticky česky pro hlasovou syntézu. Změň jen to, co komentář žádá, ale drž všechna pole ve shodě. V obraze nechtěj žádný text. „image_edit“: když jde přání splnit úpravou současného prvního obrázku (změna detailu, pózy, předmětu, výrazu — kompozice, kamera a místo zůstávají), napiš anglicky krátký pokyn, co přesně se má na obrázku změnit a že všechno ostatní zůstává; když přání chce jiný záběr, kompozici nebo místo, nebo se prvního obrázku netýká, nech prázdné. „keep_start“: true jen tehdy, když se přání prvního obrázku vůbec netýká (jde jen o prostředek, konec nebo pohyb) a první obrázek má zůstat, jak je.`,
    user: `Záběry k úpravě (u každého je komentář majitele v „comment“):\n${JSON.stringify(shots.map((s) => ({ idx: s.idx, comment: comments(s), image_prompt: s.image_prompt || '', mid_prompt: s.meta?.frames?.mid?.prompt || '', end_prompt: s.meta?.frames?.end?.prompt || '', prompt: s.meta?.motion || s.prompt, line: s.dialogue?.[0]?.text || '', say: s.dialogue?.[0]?.say || '', action: s.action })))}`,
    schema: { type: 'object', additionalProperties: false, required: ['shots'], properties: { shots: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['idx', 'image_prompt', 'image_edit', 'mid_prompt', 'end_prompt', 'keep_start', 'prompt', 'line', 'say'],
      properties: { idx: { type: 'integer' }, image_prompt: str, image_edit: str, mid_prompt: str, end_prompt: str, keep_start: { type: 'boolean' }, prompt: str, line: str, say: str } } } } },
  })
  for (const x of r.data.shots || []) {
    const s = shots.find((q) => q.idx === x.idx)
    if (!s) continue
    const patch = {}
    // pohyb pro video: u záběrů s klíčovými snímky je v meta.motion, jinak v prompt
    if (s.meta?.motion) { s.meta = { ...s.meta, motion: x.prompt || s.meta.motion }; patch.meta = s.meta } else { s.prompt = x.prompt || s.prompt; patch.prompt = s.prompt }
    s.image_edit = String(x.image_edit || '').trim()   // jen pro tento běh: obrázek se upraví místo nového kreslení
    s.dialogue = x.line?.trim() ? [{ speaker: s.dialogue?.[0]?.speaker || 'vypravec', text: x.line.trim(), say: x.say?.trim() || '' }] : []
    patch.dialogue = s.dialogue
    if (s.image_prompt !== undefined) { s.image_prompt = x.image_prompt || s.image_prompt; patch.image_prompt = s.image_prompt }
    if (frames && s.meta?.frames) {
      // další okamžiky se kreslí znovu podle upraveného popisu; první obrázek jen když se ho přání týká
      const mid = String(x.mid_prompt || '').trim(), end = String(x.end_prompt || '').trim() || s.meta.frames.end?.prompt || ''
      s.meta = { ...s.meta, frames: { ...(mid ? { mid: { prompt: mid } } : {}), ...(end ? { end: { prompt: end } } : {}) } }
      s.keep_start = x.keep_start === true && !s.image_edit
      patch.meta = s.meta
    }
    await updShot(s.id, patch)
  }
  return r.usd
}

/**
 * Hosté dílu (script.guests) jako dočasné předlohy: podoba z popisu scenáristy, obrázek = karta hosta
 * z výtvarné přípravy (script.art.guests). Stálá předloha se stejným klíčem má přednost.
 */
export function withGuests(assets, script, studio = {}) {
  const sheets = script?.art?.guests || {}
  for (const g of script?.guests || []) {
    if (!g?.key || assets[g.key]) continue
    assets[g.key] = { key: g.key, kind: g.kind === 'prop' ? 'prop' : 'character', name: g.name || g.key, prompt: g.look || '', notes: '', guest: true, ext: {},
      images: sheets[g.key] ? [{ path: sheets[g.key], primary: true }] : [], voice_id: g.kind === 'prop' ? '' : studio.default_voice_id || '' }
  }
  return assets
}
