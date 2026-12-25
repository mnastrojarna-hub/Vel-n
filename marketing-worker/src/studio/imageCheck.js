// Výtvarná příprava a nezávislá kontrola obrázků (Claude vidí obrázek i vzory postav).
// - direct(): jednou na scénář — rozdělí záběry podle míst, popíše prázdná místa a přepíše zadání obrázků
//   tak, aby bylo jednoznačné (kdo kde je, čeho se dotýká, proč je co ve vzduchu).
// - checkShot() / checkPlate(): porovná hotový obrázek se scénářem. Když nesedí, vrátí výhrady a opravené
//   zadání pro další pokus. Kontrolor nezná úvahy toho, kdo zadání psal — dostane jen scénář a obrázek.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { publicUrl } from '../db.js'
import { askJson } from '../claude.js'
import { shotAssets } from './shotPrompt.js'

const run = promisify(execFile)
const str = { type: 'string' }
const model = (studio) => studio.image_checker_model || studio.model_checker
/** Nejnižší známka kontroly, se kterou jde obrázek majiteli bez výhrad. */
export const minScore = (studio) => Math.max(0, Math.min(10, Number(studio.image_min_score ?? 8)))

/** Zmenšený JPEG pro kontrolu (méně tokenů); bez ffmpeg zůstane původní soubor. */
export async function shrink(body, edge) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mkt-chk-'))
  try {
    await fs.writeFile(path.join(dir, 'a'), body)
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(dir, 'a'), '-vf', `scale=${edge}:${edge}:force_original_aspect_ratio=decrease`, '-q:v', '4', path.join(dir, 'b.jpg')])
    return { body: await fs.readFile(path.join(dir, 'b.jpg')), type: 'image/jpeg' }
  } catch { return { body, type: body.subarray(1, 4).toString() === 'PNG' ? 'image/png' : 'image/jpeg' } } finally { await fs.rm(dir, { recursive: true, force: true }) }
}
const block = (label, pic) => [{ type: 'text', text: label }, { type: 'image', source: { type: 'base64', media_type: pic.type, data: pic.body.toString('base64') } }]
const cache = new Map()
/** Obrázek z úložiště zmenšený pro kontrolu (vzory postav se v jednom běhu stahují jen jednou). */
export async function stored(p, edge = 1024) {
  if (!cache.has(p)) cache.set(p, (async () => { const r = await fetch(publicUrl(p)); if (!r.ok) throw new Error(`vzor ${p} nejde stáhnout`); return shrink(Buffer.from(await r.arrayBuffer()), edge) })())
  return cache.get(p)
}

const DIRECT_SYSTEM = `Jsi výtvarník animovaného seriálu. Ze scénáře připravuješ zadání obrázků pro generátor obrázků. Generátor je doslovný a nedomýšlí si: co není napsané jednoznačně, nakreslí špatně. Ke každému obrázku dostane vzory postav (@klíč) a obrázek prázdného místa.

1) Místa („places“): rozděl záběry podle toho, kde se skutečně odehrávají. Stejné místo = stejné okolí v dohledu; když se děj přesune jinam (z římsy na louku), je to jiné místo, i když má ve scénáři stejný klíč. Každý záběr patří právě do jednoho místa. „id“ jsou malá písmena bez diakritiky a pomlčky. „description“ anglicky, 3–5 vět: prázdné místo bez lidí, zvířat a vozidel — terén, stavby, rostliny, hory, počasí, denní doba a odkud svítí slunce. Rostliny a stavby musí odpovídat kraji, kde se seriál odehrává (vysoké hory severního Pákistánu: topoly, meruňky, suchá tráva, kamení — žádné akácie ani palmy; v Evropě podle země). Popis musí stačit pro všechny záběry toho místa.

2) Zadání obrázků („shots“): pro každý záběr anglický „image_prompt“ — jeden nehybný obrázek, první okamžik záběru, ze kterého pak vyjde pohyb popsaný ve scénáři. Piš v tomto pořadí a krátkými větami:
- velikost záběru, výška a směr kamery;
- kdo a co je v obraze, s přesným počtem, a kde: vlevo / vpravo / v popředí / v pozadí, kterým směrem se dívá a kam míří vozidlo;
- čeho se kdo dotýká a co ho nese: kdo na čem sedí (a jak: obkročmo / bokem), kdo stojí na zemi, co drží v které ruce, které kolo je na zemi a které ve vzduchu;
- příčinu všeho neobvyklého, aby obraz dával fyzikální smysl („the front wheel is in the air because the heavy passenger sits on the rear rack behind the rear axle“);
- výrazy tváří;
- místo jednou větou (podrobnosti dodá obrázek místa) a světlo.
Pravidla: absurdní situace je záměr seriálu, ale musí být nakreslená fyzikálně věrohodně — nic nelevituje, nic ničím neprorůstá, vozidlo je celé a jede tam, kde je cesta (nikdy ne do prázdna, pokud to scénář nechce). Co je v jednom záběru, drž stejné i v dalších (posed, rekvizity, směr jízdy na obrazovce, stav věcí). Postavy a rekvizity označuj @klíčem a používej jen ty, které záběr má. Nepiš nic o stylu kresby ani o textu v obraze. Generátor kreslí postavy se vzory vždy poměrně velké: nezadávej velký celek s drobnými postavami (postavy menší než čtvrtina výšky obrazu) — výšku, hloubku a rozlehlost ukaž úhlem kamery a okolím, ne zmenšením postav. Nejvýš 130 slov na obrázek. Nevymýšlej děj navíc a neměň, co se ve scénáři děje.`

const DIRECT_SCHEMA = { type: 'object', additionalProperties: false, required: ['places', 'shots'], properties: {
  places: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'description', 'shots'], properties: { id: str, description: str, shots: { type: 'array', items: { type: 'integer' } } } } },
  shots: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['idx', 'image_prompt'], properties: { idx: { type: 'integer' }, image_prompt: str } } },
} }

/** Místa dílu a jednoznačná zadání obrázků. Vrací { places, prompts: Map(idx → zadání), usd }. */
export async function direct({ studio, ep, shots, assets }) {
  const r = await askJson({
    model: model(studio), effort: 'high', maxTokens: 20000, system: DIRECT_SYSTEM, schema: DIRECT_SCHEMA,
    user: `Díl: ${ep.title || ''} — ${ep.logline || ''}\n\nPostavy, rekvizity a místa (klíč: popis):\n${Object.values(assets).filter((a) => a.prompt?.trim()).map((a) => `${a.key} (${a.kind}): ${a.prompt.trim()}`).join('\n')}\n\nZáběry:\n${JSON.stringify(shots.map((s) => ({ idx: s.idx, location_key: s.location_key, characters: s.characters, action: s.action, camera: s.camera, line: s.dialogue?.[0]?.text || '', image_prompt: s.image_prompt || '', video_prompt: s.prompt })))}`,
  })
  const all = new Set(shots.map((s) => s.idx)), taken = new Set()
  const places = (r.data.places || []).map((p, i) => ({
    id: String(p.id || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `misto-${i + 1}`,
    description: String(p.description || '').trim(),
    shots: (p.shots || []).filter((x) => all.has(x) && !taken.has(x) && taken.add(x)),
  })).filter((p) => p.description && p.shots.length)
  return { places, prompts: new Map((r.data.shots || []).filter((x) => all.has(x.idx) && x.image_prompt?.trim()).map((x) => [x.idx, x.image_prompt.trim()])), usd: r.usd }
}

const CHECK_SYSTEM = `Jsi nezávislý kontrolor obrázků animovaného seriálu. Dostaneš scénář jednoho záběru, zadání obrázku, vzory postav a hotový obrázek. Obrázek má být první okamžik záběru. Posuzuješ jen to, co na obrázku opravdu vidíš — nic si nedomýšlej ve prospěch obrázku. Majitel uvidí jen obrázky, které projdou, takže buď přísný v podstatném a shovívavý v drobnostech.

Projdi postupně:
1. Obsah: je v obraze každý, kdo tam má být, právě jednou? Dělá to, co má — sedí / stojí / drží, co je napsáno? Sedí počty a rekvizity? Není tam nikdo a nic podstatného navíc?
2. Fyzika a logika: nese každého a každou věc to, na čem je? Nic nelevituje a ničím neprorůstá? Má všechno neobvyklé viditelnou příčinu (kolo ve vzduchu jen tehdy, když vzadu opravdu sedí váha)? Je vozidlo celé — dvě kola za sebou, přední kolo ve vidlici, natočení kola odpovídá řídítkům? Jede tam, kde je cesta, a ne do prázdna? Ruce, prsty a nohy v pořádku?
3. Postavy: odpovídají vzorům a popisu podoby (tvář, pokrývka hlavy, oblečení, co nikdy nemají)?
4. Kamera: sedí velikost záběru a směr pohledu zhruba se zadáním? (Jiný úhel je vada jen tehdy, když kvůli němu není vidět to podstatné, nebo když je obrázek skoro stejný jako jiný záběr. Velký celek s drobnými postavami generátor neumí: jsou-li postavy větší, ale okolí — propast, výška, krajina — je vidět, není to vada.)
5. Místo: odpovídá popisu místa a kraji (rostliny, stavby, krajina), světlo a denní doba?
6. Forma: jediný obrázek na výšku, žádná koláž, karta postavy, text, písmena ani vodoznak; podstatné není v dolní čtvrtině.
7. Tón: postavy se tváří vážně, nikdo se nesměje ani nemrká do kamery.
U prázdného místa (bez postav) posuzuj jen body 5 a 6 a to, že v obraze nejsou lidé, zvířata ani vozidla.

„major“ = divák nebo majitel by to poznal jako chybu, nebo by z obrázku nešel rozhýbat děj záběru. „minor“ = drobnost, kvůli které se nevyplatí kreslit znovu. „verdict“ je „pass“ jen bez jediné výhrady „major“. „score“ 0–10: 9–10 = přesně podle scénáře; 8 = hotovo pro majitele, zbývají jen kosmetické drobnosti, kterých si divák nevšimne; 7 = děj sedí, ale je tam viditelná drobná vada, která stojí za opravu (díl vozidla jinak než na vzoru nebo nesmyslně, chybějící či přebývající předmět postavy, noha nebo ruka jinde, než má být, špatný výraz); 5–6 = jedna podstatná věc špatně; pod 5 = několik podstatných věcí špatně. Majiteli se bez výhrad předá jen obrázek se známkou 8 a víc. Výhrady piš česky, krátce a konkrétně (co je vidět × co mělo být).

„image_prompt“: při „fail“ napiš anglicky nové úplné zadání obrázku pro další pokus. Zachovej děj a postavy podle scénáře, ale napiš jednoznačněji přesně to, co se nepovedlo (počty, kdo kde sedí a čeho se dotýká, kde je země, kam míří vozidlo, příčinu toho, co je ve vzduchu). Když dostaneš výhrady z předchozích pokusů a stejná vada se vrací, generátor ji podle dosavadního zadání nezvládne — neopakuj totéž důrazněji, ale změň přístup: zvol jednodušší kompozici nebo snazší úhel a velikost záběru, které ději pořád vyhovují (místo velkého celku s drobnými postavami třeba celek), a to, co je pro děj nezbytné (kdo kde sedí, které kolo je na zemi a které ve vzduchu), napiš hned v první větě. Velikost záběru, kterou generátor ani po změně nezvládl, už dál nevyžaduj a neuváděj ji jako „major“, pokud je děj záběru vidět. Nejvýš 130 slov, postavy označuj @klíčem, nic o stylu kresby. Při „pass“ vrať zadání beze změny.
„next“ a „edit“ vyplň vždy, když je známka pod 8 (i při „pass“). „next“: jak má vzniknout další pokus. „edit“ = další pokus UPRAVÍ tento obrázek — zvol, když kompozice, kamera, místo a postavy sedí a vadí jen místní věci (póza, poloha nohou nebo rukou, které kolo je na zemi, předmět navíc nebo chybějící, výraz, směr pohledu). „redraw“ = nakreslí se úplně znovu podle „image_prompt“ — zvol, když je špatně kompozice, kamera nebo místo, když chybí postava, nebo když úprava v předchozím pokusu vadu neodstranila. Při známce 8 a víc vrať „redraw“.
„edit“: jen při „next“ = „edit“, jinak prázdné. Anglicky, krátce a přesně, co se má na TOMTO obrázku změnit (všechny vytčené vady najednou, nejdůležitější první), a že všechno ostatní zůstává (nejvýš 90 slov), např. „Lower both of Rany's legs so that both sandals rest flat on the grass. The front wheel stays in the air. Keep everything else unchanged.“
„use_scene“: false jen tehdy, když obrázek zjevně okopíroval pohled z obrázku místa a kvůli tomu nesedí kamera nebo rozmístění; jinak true.`

const CHECK_SCHEMA = { type: 'object', additionalProperties: false, required: ['problems', 'verdict', 'score', 'image_prompt', 'next', 'edit', 'use_scene'], properties: {
  problems: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['severity', 'text'], properties: { severity: { type: 'string', enum: ['major', 'minor'] }, text: str } } },
  verdict: { type: 'string', enum: ['pass', 'fail'] }, score: { type: 'integer' }, image_prompt: str, next: { type: 'string', enum: ['edit', 'redraw'] }, edit: str, use_scene: { type: 'boolean' },
} }

async function judge(studio, content, min) {
  const r = await askJson({ model: model(studio), effort: 'medium', maxTokens: 12000, system: CHECK_SYSTEM, schema: CHECK_SCHEMA, user: content })
  const d = r.data, major = (d.problems || []).filter((p) => p.severity === 'major')
  const score = Math.max(0, Math.min(10, Number(d.score) || 0))
  return { ok: d.verdict === 'pass' && !major.length && score >= min, score, usd: r.usd, use_scene: d.use_scene !== false,
    problems: (major.length ? major : d.problems || []).map((p) => p.text).slice(0, 5), image_prompt: String(d.image_prompt || '').trim(),
    next: d.next === 'edit' && String(d.edit || '').trim() ? 'edit' : 'redraw', edit: String(d.edit || '').trim() }
}

/** Kontrola obrázku záběru. body = hotový obrázek; place / plate = popis a obrázek prázdného místa; note = přání majitele. */
export async function checkShot({ studio, shot, brief, place, plate, assets, note, body, history = [], max = 0 }) {
  const used = shotAssets(shot, assets)
  const content = [{ type: 'text', text: [
    `ZÁBĚR ${shot.idx}`, `Děj podle scénáře: ${shot.action}`, `Kamera: ${shot.camera}`, shot.dialogue?.[0]?.text ? `Replika: ${shot.dialogue[0].text}` : '',
    `Pohyb, který má z obrázku vyjít: ${shot.prompt}`, `Zadání obrázku: ${brief}`, place ? `Místo: ${place.description}` : '', note ? `Přání majitele k obrázku: ${note}` : '',
    history.length ? `Toto je pokus ${history.length + 1}${max ? ` z ${max}` : ''}. Co nesedělo na předchozích pokusech (obrázky už nevidíš):\n${history.map((h, i) => `${i + 1}. (${h.engine === 'openai' ? 'GPT' : 'Kling'}, ${h.mode === 'edit' ? 'úprava předchozího obrázku' : 'nový obrázek'}${h.score >= 0 ? `, ${h.score}/10` : ''}) ${h.problems.join(' | ')}`).join('\n')}` : '',
    `Podoba (klíč: popis):\n${used.filter((a) => a.prompt?.trim()).map((a) => `@${a.key}: ${a.prompt.trim()}`).join('\n')}`,
  ].filter(Boolean).join('\n') }, ...block('OBRÁZEK KE KONTROLE:', await shrink(body, 1568))]
  for (const a of used.filter((x) => x.images?.length).slice(0, 5)) {
    content.push(...block(`VZOR @${a.key} (karta — může ukazovat víc pohledů na tutéž postavu nebo věc):`, await stored((a.images.find((i) => i.primary) || a.images[0]).path)))
  }
  if (plate) content.push(...block('OBRÁZEK MÍSTA (prázdné místo, jen pro srovnání prostředí):', await stored(plate)))
  return judge(studio, content, minScore(studio))
}

/** Kontrola obrázku prázdného místa (stačí bez podstatné vady — slouží jen jako vzor prostředí). */
export async function checkPlate({ studio, description, body }) {
  return judge(studio, [{ type: 'text', text: `PRÁZDNÉ MÍSTO (bez postav) — vzor prostředí pro záběry.\nPopis místa a zároveň zadání obrázku: ${description}` }, ...block('OBRÁZEK KE KONTROLE:', await shrink(body, 1280))], 0)
}
