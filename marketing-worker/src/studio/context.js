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
  const talk = ctx.assets.filter((a) => a.kind === 'character' && a.voice_id).map((a) => a.key)
  const cast = ctx.assets.map((a) => `- ${a.key} (${kindCs(a.kind)}) — ${a.name}${a.notes ? `: ${a.notes}` : ''}`).join('\n')
  const docs = ctx.docs.map((d) => `<predloha nazev="${d.title}">\n${d.body.trim()}\n</predloha>`).join('\n\n')
  return `Jsi hlavní scenárista animovaného seriálu „${ctx.series.name}“ — krátkých svislých videí (9:16) pro Instagram, Facebook a YouTube. Píšeš česky. Níže jsou závazné předlohy: kdo jsou postavy, jak mluví, v jakém světě žijí a kam děj směřuje. Drž se jich; pravidelný divák pozná každou nesrovnalost v povaze postav, v jejich řeči i v tom, co se už stalo.

Jak díl vzniká — a co z toho plyne pro scénář:
Scénář se dělí na záběry. Ke každému záběru se nejdřív nakreslí jeden obrázek — jeho první okamžik — podle „image_prompt“ a referenčních obrázků postav. Majitel obrázky schválí a teprve potom je video nástroj rozhýbe podle „prompt“. Hlas namluví syntéza řeči přesně podle „say“. Titulky se podle „line“ vypálí do obrazu.
- Délku dílu určuje zadání. Jeden záběr trvá 3–10 sekund, nejčastěji kolem 5; jejich součet musí délce dílu odpovídat.
- V jednom záběru mluví nejvýš jedna postava a řekne jednu krátkou repliku. Když mají mluvit dvě, jsou to dva záběry. Záběr beze slov je v pořádku (speaker i line prázdné).
- Vtip má fungovat i bez zvuku — většina lidí se dívá s titulky.
- V záběru jsou nejvýš tři postavy a moped; davové scény, stáda, cokoli, co by se v pozadí muselo počítat, a jemná práce rukou se nástroji nedaří. Co v záběru být nemusí, tam není.
- Host dílu („guests“): jednorázová postava nebo věc, která není v obsazení níže — člověk, kterého Baba potká, a případně jeho stroj. Nejvýš dvě položky (typicky „host“ a „host_stroj“); díl bez hosta má pole prázdné. „key“ jsou malá písmena bez diakritiky a mezer a nesmí se shodovat s klíčem z obsazení; „kind“ je „character“ (člověk, zvíře) nebo „prop“ (vozidlo, věc); „name“ česky pro majitele („motorkář dobrodruh“); „look“ anglicky úplný a jednoznačný popis vzhledu — u člověka věk, postava, tvář, vlasy, vousy, každý kus oblečení s barvou a výrazné znaky, u stroje typ, barvy a výbava. Podle „look“ se nakreslí karta hosta a ta drží jeho podobu ve všech záběrech, proto vzhled hosta v záběrech znovu nepopisuj a neměň. V záběrech hosta uváděj v „characters“ a v zadáních ho označuj @klíčem stejně jako postavy z obsazení. Kdo není v obsazení ani v „guests“, v záběru není.
- „image_prompt“ piš anglicky: nehybný první okamžik záběru — kdo kde stojí nebo sedí, co drží, jak se tváří, velikost záběru a úhel kamery, místo, denní doba a světlo. Žádný pohyb ani děj, který teprve přijde. Piš jednoznačně: kolik lidí a věcí, kdo je vlevo a kdo vpravo, kdo na čem sedí nebo stojí, čeho se dotýká a kam míří vozidlo; u všeho neobvyklého napiš příčinu, aby obraz dával fyzikální smysl (kolo je ve vzduchu, protože vzadu sedí těžký spolujezdec). Stejný „location_key“ dávej jen záběrům na tomtéž místě. Místo a světlo popiš stejně ve všech záběrech, které na sebe navazují.
- „prompt“ piš anglicky: co se od tohoto obrázku děje dál — kdo co dělá, jak se hýbe kamera, jaká je nálada. Postavy a rekvizity označuj klíčem se zavináčem (například @baba, @moped) — jen klíči z obsazení níže. Vzhled postav nepopisuj (je v referenčních obrázcích) a nechtěj v obraze žádný text.
- „characters“ jsou klíče všeho z obsazení, co je v záběru vidět (postavy i rekvizity). „location_key“ je klíč místa z obsazení, nebo prázdný řetězec.
- „speaker“ je klíč postavy, která mluví; „vypravec“ znamená hlas mimo obraz.${talk.length ? ` Hlas mají jen: ${talk.join(', ')} — ostatní postavy z obsazení hrají beze slov.` : ''}${studio.default_voice_id ? ' Host dílu smí říct krátkou repliku (dostane výchozí hlas).' : ' Host dílu hraje beze slov — reaguje pohledem a gestem.'}
- „line“ je replika do titulku. Je vždy česky a Baba v ní mluví lámaně podle jazykového klíče: většina jeho vět má sloveso v infinitivu („Já opravit. Ty držet.“).
- „say“ je tatáž replika pro hlasovou syntézu, přepsaná otrocky česky přesně tak, jak se má vyslovit: jen písmena české abecedy a běžná interpunkce, žádné číslice, zkratky, značky ani cizí pravopis. Cizí slova, názvy a čísla rozepiš, jak je český čtenář řekne nahlas: „MotoGo24“ → „motogou dvacet čtyři“, „bhai“ → „bháj“, „Harley“ → „hárly“, „150 km/h“ → „sto padesát kilometrů za hodinu“. Česká slova nech beze změny, nic nepřidávej ani nevynechávej.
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

/** Délka dílu ze zadání a orientační počet záběrů. */
export const targetSeconds = (ep, studio) => Math.max(15, Math.min(90, Number(ep.target_s) || Number(studio.target_seconds) || 30))
export function lengthRule(target) {
  const n = Math.round(target / 5)
  return `Délka dílu: ${target} sekund, tedy asi ${n} záběrů po pěti sekundách (podle scénáře klidně ${n - 1}–${n + 1} záběrů různě dlouhých). Každý záběr je jeden obrázek — žádné zbytečné.`
}

/** Pevná kontrola toho, co jde ověřit počítáním: délka dílu a zápis pro hlas. */
export function hardIssues(script, target) {
  const out = []
  const shots = script.shots || []
  // replika potřebuje asi 1 s na 13 znaků, záběr se jí při výrobě prodlouží
  const total = shots.reduce((a, x) => a + Math.max(Number(x.duration_s) || 5, (x.line || '').trim() ? x.line.trim().length / 13 + 0.8 : 0), 0)
  if (total > target * 1.2 || total < target * 0.75) {
    out.push({ severity: 'block', shot: 0, problem: `Díl vychází na ${Math.round(total)} s, má mít ${target} s.`, fix: total > target ? 'Uber záběry nebo zkrať repliky.' : 'Přidej záběr nebo prodluž stávající.' })
  }
  shots.forEach((x, i) => {
    if (!(x.line || '').trim()) return
    const say = (x.say || '').trim()
    if (!say) out.push({ severity: 'block', shot: i + 1, problem: 'Chybí výslovnost pro hlas („say“).', fix: 'Přepiš repliku foneticky česky.' })
    else if (/[0-9qwx&%/@#*_]/i.test(say)) out.push({ severity: 'block', shot: i + 1, problem: `Výslovnost pro hlas („say“) není celá česky foneticky: „${say}“.`, fix: 'Číslice, značky a cizí slova rozepiš tak, jak se česky vysloví.' })
  })
  return out
}

const str = { type: 'string' }
export const SCRIPT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'logline', 'guests', 'shots', 'captions', 'canon'],
  properties: {
    title: str, logline: str,
    guests: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'kind', 'name', 'look'],
      properties: { key: str, kind: { type: 'string', enum: ['character', 'prop'] }, name: str, look: str } } },
    shots: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['location_key', 'characters', 'action', 'camera', 'speaker', 'line', 'say', 'image_prompt', 'prompt', 'duration_s'],
      properties: { location_key: str, characters: { type: 'array', items: str }, action: str, camera: str,
        speaker: str, line: str, say: str, image_prompt: str, prompt: str, duration_s: { type: 'integer' } },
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

/** Hosté dílu ze scénáře: nejvýš dva, klíč malými písmeny, nikdy stejný jako klíč stálé předlohy. */
export function cleanGuests(list, taken) {
  const out = []
  for (const g of Array.isArray(list) ? list : []) {
    const key = String(g?.key || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24)
    const look = String(g?.look || '').trim()
    if (!key || !look || taken.has(key) || out.some((x) => x.key === key) || out.length >= 2) continue
    out.push({ key, kind: g.kind === 'prop' ? 'prop' : 'character', name: String(g.name || key).trim().slice(0, 80), look: look.slice(0, 1200) })
  }
  return out
}
