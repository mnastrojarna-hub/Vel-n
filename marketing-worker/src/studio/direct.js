// Výtvarná příprava dílu (jednou na scénář): rozdělí záběry podle míst, popíše prázdná místa a ke každému
// záběru napíše klíčové snímky — začátek, případně prostředek, konec — a pohyb mezi nimi. Zadání píše
// jednoznačně (kdo kde je, čeho se dotýká, proč je co ve vzduchu) a hlídá návaznost záběrů.
import { askJson } from '../claude.js'
import { model } from './imageCheck.js'

const str = { type: 'string' }

const DIRECT_SYSTEM = `Jsi výtvarník animovaného seriálu. Ze scénáře připravuješ zadání obrázků pro generátor obrázků. Generátor je doslovný a nedomýšlí si: co není napsané jednoznačně, nakreslí špatně. Ke každému obrázku dostane vzory postav (@klíč) a obrázek prázdného místa.

1) Místa („places“): rozděl záběry podle toho, kde se skutečně odehrávají. Stejné místo = stejné okolí v dohledu; když se děj přesune jinam (z římsy na louku), je to jiné místo, i když má ve scénáři stejný klíč. Každý záběr patří právě do jednoho místa. „id“ jsou malá písmena bez diakritiky a pomlčky. „description“ anglicky, 3–5 vět: prázdné místo bez lidí, zvířat a vozidel — terén, stavby, rostliny, hory, počasí, denní doba a odkud svítí slunce. Rostliny a stavby musí odpovídat kraji, kde se seriál odehrává (vysoké hory severního Pákistánu: topoly, meruňky, suchá tráva, kamení — žádné akácie ani palmy; v Evropě podle země). Popis musí stačit pro všechny záběry toho místa.

2) Záběry („shots“): každý záběr se natočí jako plynulý pohyb mezi dvěma až třemi nehybnými obrázky — klíčovými snímky: začátek, případně prostředek, konec. Video nástroj se jich drží doslova: co není vidět jako rozdíl mezi snímky, to se v záběru nestane, a nic jiného se dít nemá. Proto má každý záběr jen jeden jednoduchý děj, který se za jeho délku („seconds“) stihne.

„image_prompt“ = ZAČÁTEK, anglicky: stav těsně PŘED dějem záběru (má-li někdo v záběru dosednout, na začátku ještě stojí; má-li kolo dopadnout, na začátku je ještě ve vzduchu). Piš v tomto pořadí a krátkými větami:
- velikost záběru, výška a směr kamery;
- kdo a co je v obraze, s přesným počtem, a kde: vlevo / vpravo / v popředí / v pozadí, kterým směrem se dívá a kam míří vozidlo;
- čeho se kdo dotýká a co ho nese: kdo na čem sedí (a jak: obkročmo / bokem), kdo stojí na zemi, co drží v které ruce, které kolo je na zemi a které ve vzduchu;
- příčinu všeho neobvyklého, aby obraz dával fyzikální smysl („the front wheel is in the air because the heavy passenger sits on the rear rack behind the rear axle“);
- výrazy tváří;
- místo jednou větou (podrobnosti dodá obrázek místa) a světlo.
Nejvýš 130 slov.

„end_prompt“ = KONEC, anglicky, nejvýš 70 slov: poslední okamžik záběru popsaný jako ROZDÍL proti začátku — co se pohnulo kam, kdo teď kde sedí nebo stojí, co je na zemi a co ve vzduchu, kam se kdo dívá. Obrázek vznikne úpravou začátku, takže kamera, místo, světlo, postavy a oblečení zůstávají; když se kamera v záběru pohne (nájezd, odjezd), napiš i nový výřez. Konec musí být stav, do kterého se ze začátku dá za délku záběru plynule dojít, a musí se od začátku viditelně lišit.

„mid_prompt“ = PROSTŘEDEK, stejně psaný rozdíl proti začátku: jen když má děj záběru dvě zřetelné fáze (nejdřív dosedne, teprve potom se zvedne předek). Jinak prázdný řetězec.

„motion“ = anglické zadání pohybu pro video, nejvýš 70 slov: co se plynule stane mezi začátkem a koncem (přes prostředek), jak rychle a co dělá kamera (nejčastěji „static camera“). Když v záběru zazní replika, napiš, kdo mluví. Nepopisuj nic, co není na klíčových snímcích.

Návaznost: díl se dívá jako jeden celek. Směr jízdy na obrazovce drž v celém dílu stejný (vozidlo míří pořád doprava, nebo pořád doleva), pokud scénář výslovně nechce opak. Začátek záběru navazuje na konec předchozího: kdo kde seděl, které kolo bylo ve vzduchu, co kdo držel — to platí dál, dokud to děj nezmění. Sousední záběry na stejném místě ber z jiné velikosti záběru, ale ze stejné strany. Výrazy na všech snímcích: vážné a klidné.

U záběru s „keep_start“: true první obrázek už existuje — „image_prompt“ vrať beze změny a konec, prostředek i pohyb navrhni k němu.

Kola: když vozidlo v daném okamžiku jede, napiš to do zadání snímku výslovně i s tím, že se mu točí kola („the moped is moving, both wheels are spinning, the spokes are blurred by rotation“); když stojí, napiš, že stojí („the moped stands still“). V „motion“ u každé jízdy uveď, že se obě kola po celou dobu otáčejí.

Pravidla: absurdní situace je záměr seriálu, ale musí být nakreslená fyzikálně věrohodně — nic nelevituje, nic ničím neprorůstá, vozidlo je celé a jede tam, kde je cesta (nikdy ne do prázdna, pokud to scénář nechce). Postavy a rekvizity označuj @klíčem a používej jen ty, které záběr má. Nepiš nic o stylu kresby ani o textu v obraze. Generátor kreslí postavy se vzory vždy poměrně velké: nezadávej velký celek s drobnými postavami (postavy menší než čtvrtina výšky obrazu) — výšku, hloubku a rozlehlost ukaž úhlem kamery a okolím, ne zmenšením postav. Nevymýšlej děj navíc a neměň, co se ve scénáři děje.`

const DIRECT_SCHEMA = { type: 'object', additionalProperties: false, required: ['places', 'shots'], properties: {
  places: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'description', 'shots'], properties: { id: str, description: str, shots: { type: 'array', items: { type: 'integer' } } } } },
  shots: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['idx', 'image_prompt', 'end_prompt', 'mid_prompt', 'motion'], properties: { idx: { type: 'integer' }, image_prompt: str, end_prompt: str, mid_prompt: str, motion: str } } },
} }

/** Místa dílu a klíčové snímky záběrů. keep = čísla záběrů, jejichž první obrázek zůstává. Vrací { places, prompts: Map(idx → { image_prompt, end, mid, motion }), usd }. */
export async function direct({ studio, ep, shots, assets, keep = new Set() }) {
  const used = new Set(shots.flatMap((s) => [...(s.characters || []), s.location_key]).filter(Boolean))   // jen to, co v dílu hraje
  const r = await askJson({
    model: model(studio), effort: 'high', maxTokens: 20000, system: DIRECT_SYSTEM, schema: DIRECT_SCHEMA,
    user: `Díl: ${ep.title || ''} — ${ep.logline || ''}\n\nPostavy, rekvizity a místa (klíč: popis):\n${Object.values(assets).filter((a) => a.prompt?.trim() && used.has(a.key)).map((a) => `${a.key} (${a.kind}): ${a.prompt.trim()}`).join('\n')}\n\nZáběry:\n${JSON.stringify(shots.map((s) => ({ idx: s.idx, seconds: Number(s.duration_s) || 5, location_key: s.location_key, characters: s.characters, action: s.action, camera: s.camera, line: s.dialogue?.[0]?.text || '', speaker: s.dialogue?.[0]?.speaker || '', image_prompt: s.image_prompt || '', video_prompt: s.prompt, ...(keep.has(s.idx) ? { keep_start: true } : {}) })))}`,
  })
  const all = new Set(shots.map((s) => s.idx)), taken = new Set()
  const places = (r.data.places || []).map((p, i) => ({
    id: String(p.id || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `misto-${i + 1}`,
    description: String(p.description || '').trim(),
    shots: (p.shots || []).filter((x) => all.has(x) && !taken.has(x) && taken.add(x)),
  })).filter((p) => p.description && p.shots.length)
  const t = (v) => String(v || '').trim()
  return { places, usd: r.usd, prompts: new Map((r.data.shots || []).filter((x) => all.has(x.idx) && t(x.image_prompt)).map((x) => [x.idx, { image_prompt: t(x.image_prompt), end: t(x.end_prompt), mid: t(x.mid_prompt), motion: t(x.motion) }])) }
}
