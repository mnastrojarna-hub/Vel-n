// Nezávislá kontrola obrázků (Claude vidí obrázek i vzory postav); výtvarná příprava je v direct.js.
// - checkShot() / checkFrame() / checkPlate(): porovná hotový obrázek se scénářem. Když nesedí, vrátí výhrady a opravené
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
export const model = (studio) => studio.image_checker_model || studio.model_checker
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

const CHECK_SYSTEM = `Jsi nezávislý kontrolor obrázků animovaného seriálu. Dostaneš scénář jednoho záběru, zadání obrázku, vzory postav a hotový obrázek. Obrázek má být první okamžik záběru (stav těsně před jeho dějem), pokud zadání neříká, že jde o prostřední nebo poslední okamžik. Posuzuješ jen to, co na obrázku opravdu vidíš — nic si nedomýšlej ve prospěch obrázku. Majitel uvidí jen obrázky, které projdou, takže buď přísný v podstatném a shovívavý v drobnostech.

Projdi postupně:
1. Obsah: je v obraze každý, kdo tam má být, právě jednou? Dělá to, co má — sedí / stojí / drží, co je napsáno? Sedí počty a rekvizity? Není tam nikdo a nic podstatného navíc?
2. Fyzika a logika: nese každého a každou věc to, na čem je? Nic nelevituje a ničím neprorůstá? Má všechno neobvyklé viditelnou příčinu (kolo ve vzduchu jen tehdy, když vzadu opravdu sedí váha)? Je vozidlo celé — dvě kola za sebou, přední kolo ve vidlici, natočení kola odpovídá řídítkům? Jede tam, kde je cesta, a ne do prázdna? Ruce, prsty a nohy v pořádku?
3. Postavy: odpovídají vzorům a popisu podoby (tvář, pokrývka hlavy, oblečení, co nikdy nemají)?
4. Kamera: sedí velikost záběru a směr pohledu zhruba se zadáním? (Jiný úhel je vada jen tehdy, když kvůli němu není vidět to podstatné, nebo když je obrázek skoro stejný jako jiný záběr. Velký celek s drobnými postavami generátor neumí: jsou-li postavy větší, ale okolí — propast, výška, krajina — je vidět, není to vada.)
5. Místo: odpovídá popisu místa a kraji (rostliny, stavby, krajina), světlo a denní doba?
6. Forma: jediný obrázek na výšku, žádná koláž, karta postavy, text, písmena ani vodoznak; podstatné není v dolní čtvrtině.
7. Tón: postavy se tváří vážně, nikdo se nesměje ani nemrká do kamery.
U prázdného místa (bez postav) posuzuj jen body 5 a 6 a to, že v obraze nejsou lidé, zvířata ani vozidla.
U KARTY HOSTA (vzor podoby jedné postavy nebo věci pro celý díl) posuzuj jen: odpovídá popisu podoby do podrobností (oblečení, barvy, výrazné znaky); je to jediná postava nebo věc, celá, ukázaná v jednom nebo dvou pohledech na prázdném pozadí (dva pohledy na tutéž postavu tady NEJSOU vada) a oba pohledy ukazují totéž; anatomie nebo konstrukce je správná; v obraze není nikdo a nic dalšího ani text.
U vozidla, které podle zadání právě jede, jsou dráty kol rozmazané otáčením — to je správně a není to odchylka od vzoru.
Když kontroluješ PROSTŘEDNÍ nebo POSLEDNÍ okamžik záběru, dostaneš i PRVNÍ OBRÁZEK záběru (už schválený) a zadání je popis ROZDÍLU proti němu. Navíc ověř: a) rozdíl popsaný v zadání je na obrázku opravdu vidět — obrázek není skoro stejný jako první; b) kamera, místo, světlo, postavy, oblečení, rekvizity a vozidlo jsou jinak stejné jako na prvním obrázku — nic nezmizelo, nepřibylo a nezměnilo podobu bez příčiny; c) z prvního obrázku se do tohoto dá za pár vteřin dojít plynulým pohybem. Jiný výřez je vada jen tehdy, když ho zadání nechtělo a je výrazný. „image_prompt“ je v tom případě opravený popis rozdílu proti prvnímu obrázku (nejvýš 70 slov), „redraw“ znamená novou úpravu PRVNÍHO obrázku podle něj a „edit“ úpravu tohoto pokusu.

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
const attempts = (history, max) => (history.length ? `Toto je pokus ${history.length + 1}${max ? ` z ${max}` : ''}. Co nesedělo na předchozích pokusech (obrázky už nevidíš):\n${history.map((h, i) => `${i + 1}. (${h.engine === 'openai' ? 'GPT' : 'Kling'}, ${h.mode === 'edit' ? 'úprava předchozího obrázku' : 'nový obrázek'}${h.score >= 0 ? `, ${h.score}/10` : ''}) ${h.problems.join(' | ')}`).join('\n')}` : '')
const looksOf = (used) => `Podoba (klíč: popis):\n${used.filter((a) => a.prompt?.trim()).map((a) => `@${a.key}: ${a.prompt.trim()}`).join('\n')}`
const sheets = async (used, n) => (await Promise.all(used.filter((x) => x.images?.length).slice(0, n).map(async (a) => block(`VZOR @${a.key} (karta — může ukazovat víc pohledů na tutéž postavu nebo věc):`, await stored((a.images.find((i) => i.primary) || a.images[0]).path))))).flat()

/** before = jak končí předchozí záběr (návaznost stavu věcí). */
export async function checkShot({ studio, shot, brief, place, plate, assets, note, body, history = [], max = 0, before = '' }) {
  const used = shotAssets(shot, assets)
  const content = [{ type: 'text', text: [
    `ZÁBĚR ${shot.idx}`, `Děj podle scénáře: ${shot.action}`, `Kamera: ${shot.camera}`, shot.dialogue?.[0]?.text ? `Replika: ${shot.dialogue[0].text}` : '',
    `Pohyb, který má z obrázku vyjít: ${shot.meta?.motion || shot.prompt}`, `Zadání obrázku: ${brief}`, place ? `Místo: ${place.description}` : '', note ? `Přání majitele k obrázku: ${note}` : '',
    before ? `Předchozí záběr končí takto (stav věcí a směr jízdy platí dál, pokud je děj nezměnil): ${before}` : '',
    attempts(history, max), looksOf(used),
  ].filter(Boolean).join('\n') }, ...block('OBRÁZEK KE KONTROLE:', await shrink(body, 1568)), ...(await sheets(used, 5))]
  if (plate) content.push(...block('OBRÁZEK MÍSTA (prázdné místo, jen pro srovnání prostředí):', await stored(plate)))
  return judge(studio, content, minScore(studio))
}

/** Kontrola prostředního / posledního okamžiku záběru. start = cesta k prvnímu obrázku záběru, brief = rozdíl proti němu. */
export async function checkFrame({ studio, shot, at, brief, start, assets, body, history = [], max = 0 }) {
  const used = shotAssets(shot, assets)
  const content = [{ type: 'text', text: [
    `ZÁBĚR ${shot.idx} — ${at === 'mid' ? 'PROSTŘEDNÍ' : 'POSLEDNÍ'} OKAMŽIK záběru (ne první)`, `Děj podle scénáře: ${shot.action}`, `Pohyb záběru: ${shot.meta?.motion || shot.prompt}`,
    `První okamžik podle zadání (schválený obrázek je přiložen): ${shot.image_prompt || ''}`, `Zadání tohoto obrázku — rozdíl proti prvnímu: ${brief}`,
    attempts(history, max), looksOf(used),
  ].filter(Boolean).join('\n') }, ...block('OBRÁZEK KE KONTROLE:', await shrink(body, 1568)), ...block('PRVNÍ OBRÁZEK ZÁBĚRU (schválený začátek, jen pro srovnání):', await stored(start, 1280)), ...(await sheets(used, 4))]
  return judge(studio, content, minScore(studio))
}

/** Kontrola karty hosta dílu (stačí bez podstatné vady — slouží jako vzor podoby). */
export async function checkGuest({ studio, look, kind, body }) {
  return judge(studio, [{ type: 'text', text: `KARTA HOSTA dílu (${kind === 'prop' ? 'věc nebo vozidlo' : 'postava'}) — vzor podoby pro všechny záběry dílu.\nPopis podoby a zároveň zadání obrázku: ${look}` }, ...block('OBRÁZEK KE KONTROLE:', await shrink(body, 1280))], 0)
}

/** Kontrola obrázku prázdného místa (stačí bez podstatné vady — slouží jen jako vzor prostředí). */
export async function checkPlate({ studio, description, body }) {
  return judge(studio, [{ type: 'text', text: `PRÁZDNÉ MÍSTO (bez postav) — vzor prostředí pro záběry.\nPopis místa a zároveň zadání obrázku: ${description}` }, ...block('OBRÁZEK KE KONTROLE:', await shrink(body, 1280))], 0)
}
