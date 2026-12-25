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

/** Vrácené záběry: Claude upraví zadání podle komentáře. Vrací cenu v USD; záběry upraví na místě i v databázi. */
export async function rewriteShots(studio, shots, comments) {
  if (!shots.length) return 0
  const r = await askJson({
    model: studio.model_writer, effort: 'medium', maxTokens: 16000,
    system: `Upravuješ zadání záběrů animovaného seriálu podle komentáře majitele. „image_prompt“ je anglický popis prvního okamžiku záběru (nehybný obrázek: kdo kde je, postoj, velikost záběru, místo, světlo), „prompt“ anglické zadání pohybu pro video (navazuje na ten obrázek). Postavy a rekvizity se označují @klíč. „line“ je česká replika do titulku (prázdná = beze slov), „say“ tatáž replika přepsaná foneticky česky pro hlasovou syntézu. Změň jen to, co komentář žádá, ale drž všechna pole ve shodě. V obraze nechtěj žádný text. „image_edit“: když jde přání splnit úpravou současného obrázku (změna detailu, pózy, předmětu, výrazu — kompozice, kamera a místo zůstávají), napiš anglicky krátký pokyn, co přesně se má na obrázku změnit a že všechno ostatní zůstává; když přání chce jiný záběr, kompozici nebo místo, nebo se obrázku netýká, nech prázdné.`,
    user: `Záběry k úpravě (u každého je komentář majitele v „comment“):\n${JSON.stringify(shots.map((s) => ({ idx: s.idx, comment: comments(s), image_prompt: s.image_prompt || '', prompt: s.prompt, line: s.dialogue?.[0]?.text || '', say: s.dialogue?.[0]?.say || '', action: s.action })))}`,
    schema: { type: 'object', additionalProperties: false, required: ['shots'], properties: { shots: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['idx', 'image_prompt', 'image_edit', 'prompt', 'line', 'say'],
      properties: { idx: { type: 'integer' }, image_prompt: { type: 'string' }, image_edit: { type: 'string' }, prompt: { type: 'string' }, line: { type: 'string' }, say: { type: 'string' } } } } } },
  })
  for (const x of r.data.shots || []) {
    const s = shots.find((q) => q.idx === x.idx)
    if (!s) continue
    s.prompt = x.prompt || s.prompt
    s.image_edit = String(x.image_edit || '').trim()   // jen pro tento běh: obrázek se upraví místo nového kreslení
    s.dialogue = x.line?.trim() ? [{ speaker: s.dialogue?.[0]?.speaker || 'vypravec', text: x.line.trim(), say: x.say?.trim() || '' }] : []
    const patch = { prompt: s.prompt, dialogue: s.dialogue }
    if (s.image_prompt !== undefined) { s.image_prompt = x.image_prompt || s.image_prompt; patch.image_prompt = s.image_prompt }
    await updShot(s.id, patch)
  }
  return r.usd
}
