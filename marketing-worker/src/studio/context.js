// Co dostane scenárista (Claude): stálá část = pravidla výroby + předlohy seriálu + obsazení (jde do
// mezipaměti, proto musí být při každém volání bajt po bajtu stejná); proměnná část = co se už stalo.
import { sb, must } from '../db.js'

export async function loadContext(seriesId) {
  const series = must(await sb.from('mkt_series').select('*').eq('id', seriesId).single(), 'seriál')
  const docs = must(await sb.from('mkt_docs').select('kind, slug, title, body, sort').eq('series_id', seriesId)
    .eq('active', true).order('sort').order('slug'), 'předlohy')
  const assets = must(await sb.from('mkt_assets').select('*').eq('series_id', seriesId).eq('active', true)
    .order('sort').order('key'), 'obsazení')
  const canon = must(await sb.from('mkt_canon').select('kind, body').eq('series_id', seriesId).eq('active', true)
    .order('created_at').limit(200), 'kánon')
  const episodes = must(await sb.from('mkt_episodes').select('number, title, logline, status, script')
    .eq('series_id', seriesId).not('number', 'is', null).neq('status', 'rejected').order('number'), 'díly')
  return { series, docs, assets, canon, episodes }
}

export function buildSystem(ctx, studio) {
  const min = Number(studio.min_seconds) || 30, max = Math.min(Number(studio.max_seconds) || 60, 90)
  const cast = ctx.assets.map((a) => `- ${a.key} (${kindCs(a.kind)}) — ${a.name}${a.notes ? `: ${a.notes}` : ''}`).join('\n')
  const docs = ctx.docs.map((d) => `<predloha nazev="${d.title}">\n${d.body.trim()}\n</predloha>`).join('\n\n')
  return `Jsi hlavní scenárista animovaného seriálu „${ctx.series.name}“ — krátkých svislých videí (9:16) pro Instagram, Facebook a YouTube. Píšeš česky. Níže jsou závazné předlohy: kdo jsou postavy, jak mluví, v jakém světě žijí a kam děj směřuje. Drž se jich; pravidelný divák pozná každou nesrovnalost v povaze postav, v jejich řeči i v tom, co se už stalo.

Jak díl vzniká — a co z toho plyne pro scénář:
Scénář se dělí na záběry. Každý záběr zvlášť vyrobí video nástroj z referenčních obrázků postav a z anglického zadání. Hlas namluví syntéza řeči česky přesně podle textu repliky. Titulky se vypálí do obrazu.
- Celý díl trvá ${min}–${max} sekund, jeden záběr 3–10 sekund.
- V jednom záběru mluví nejvýš jedna postava a řekne jednu krátkou repliku. Když mají mluvit dvě, jsou to dva záběry. Záběr beze slov je v pořádku (speaker i line prázdné).
- Vtip má fungovat i bez zvuku — většina lidí se dívá s titulky.
- V záběru jsou nejvýš tři postavy z obsazení a moped; davové scény a jemná práce rukou se nástroji nedaří.
- „prompt“ piš anglicky: co je vidět, kdo co dělá, jak se hýbe kamera, jaká je nálada. Postavy a rekvizity označuj klíčem se zavináčem (například @baba, @moped) — jen klíči z obsazení níže. Vzhled postav nepopisuj (je v referenčních obrázcích) a nechtěj v obraze žádný text.
- „characters“ jsou klíče všeho z obsazení, co je v záběru vidět (postavy i rekvizity). „location_key“ je klíč místa z obsazení, nebo prázdný řetězec.
- „speaker“ je klíč postavy, která mluví; „vypravec“ znamená hlas mimo obraz.
- „action“ a „camera“ piš česky pro majitele, který scénář schvaluje.

Humor se řídí předlohami. Jediná pevná hranice: žádný rasismus — vtip nikdy nestojí na původu, barvě pleti ani víře postav. Baba je hrdina, kterému divák fandí.
Hraje se s vážnou tváří: vtip vychází z absurdní situace, postavy ji berou jako běžný problém a nikdo v seriálu se nesměje, neusmívá se pointě ani nemrká na diváka. Směje se jen divák. V „prompt“ proto nikdy nechtěj smích ani úsměv a u pointy napiš vážný výraz (deadpan, straight face).

Obsazení (klíč — co to je):
${cast}

Výtvarný styl (jen pro představu; do zadání záběrů ho nepiš, doplní se sám):
${ctx.series.style_prompt}

${docs}`
}

const kindCs = (k) => ({ character: 'postava', prop: 'rekvizita', location: 'místo', style: 'ukázka stylu' }[k] || k)

/** Proměnná část: co už víme a co se stalo. */
export function buildHistory(ctx) {
  const done = ctx.episodes.filter((e) => ['approved', 'scheduled', 'published'].includes(e.status))
  const facts = [
    ...ctx.canon.map((c) => `- ${c.body}`),
    ...done.flatMap((e) => (e.script?.canon || []).map((c) => `- (díl ${e.number}) ${c.body}`)),
  ]
  const list = ctx.episodes.filter((e) => e.title).map((e) => `- ${e.number}. ${e.title} — ${e.logline || ''}${done.includes(e) ? '' : ' (rozpracovaný)'}`)
  return `Co se už v seriálu stalo a platí dál:\n${facts.length ? facts.join('\n') : '- zatím nic, seriál začíná'}\n\nDosavadní díly:\n${list.length ? list.join('\n') : '- žádné'}`
}

export function brandRule(episode) {
  return episode.brand_allowed
    ? 'Značka MotoGo24 se v tomto dílu smí objevit, ale jen přirozeně a nejvýš jednou — díl není reklama.'
    : 'V tomto dílu se značka MotoGo24 ani půjčovna motorek nesmí objevit ani zaznít (první díly jsou bez značky).'
}

const str = { type: 'string' }
export const SCRIPT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'logline', 'shots', 'captions', 'canon'],
  properties: {
    title: str, logline: str,
    shots: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['location_key', 'characters', 'action', 'camera', 'speaker', 'line', 'prompt', 'duration_s'],
      properties: { location_key: str, characters: { type: 'array', items: str }, action: str, camera: str,
        speaker: str, line: str, prompt: str, duration_s: { type: 'integer' } },
    } },
    captions: { type: 'object', additionalProperties: false,
      required: ['instagram', 'facebook', 'youtube_title', 'youtube_description'],
      properties: { instagram: str, facebook: str, youtube_title: str, youtube_description: str } },
    canon: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'body'],
      properties: { kind: { type: 'string', enum: ['fact', 'event', 'gag', 'rule'] }, body: str } } },
  },
}
export const CHECK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['ok', 'summary', 'issues'],
  properties: { ok: { type: 'boolean' }, summary: str,
    issues: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['severity', 'shot', 'problem', 'fix'],
      properties: { severity: { type: 'string', enum: ['block', 'warn'] }, shot: { type: 'integer' }, problem: str, fix: str } } } },
}
export const IDEAS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['ideas'],
  properties: { ideas: { type: 'array', items: { type: 'object', additionalProperties: false,
    required: ['title', 'logline', 'seed'], properties: { title: str, logline: str, seed: str } } } },
}
