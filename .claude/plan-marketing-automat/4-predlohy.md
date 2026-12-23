# 4 — Dlouhodobé předlohy a role: kdo co navrhuje a z čeho vychází

## Rozhodl majitel (2026-12-23)

- Obraz **kreslený, „realisticky kreslený“** (ne panákovitá karikatura).
- Zvuk **ElevenLabs**. Obraz: původně Midjourney, majitel zvažuje **GPT-6.3 Astra** —
  rozhodne zkouška (poslední oddíl).
- Díly i scény navrhuje **Claude přes API** — a musí mít pevnou dlouhodobou předlohu.
- Majitel dodá výchozí obrázek jako referenci vzhledu.

## Role

| Role | Co dělá | Z čeho vychází | Co odevzdá |
|---|---|---|---|
| **Scenárista** (Claude) | náměty a scénář dílu | bible postavy, dějová linka, kánon, jazykový klíč, mantinely, pravidla z připomínek, čísla minulých dílů | scénář: repliky a záběry popsané slovy |
| **Výtvarník scén** (Claude) | jak má každý záběr vypadat | vizuální bible, karty postav, katalog míst a rekvizit, šablony zadání | výrobní list: ke každému záběru zadání obrázku, zadání pohybu a reference |
| **Kontrolor návaznosti** (Claude) | hlídá děj a povahu | bible, kánon | schválení nebo výhrady |
| **Kontrolor obrazu** (Claude, vidí obrázky) | hlídá vzhled | karty postav, vizuální bible | shoda ano/ne, vadné záběry k opakování |
| **Zvukař** (program + ElevenLabs) | hlas, hudba, zvuky | zvuková bible | zvuková stopa a časové značky |
| **Střihač** (program) | složí díl | šablona střihu a titulků | hotové video |
| **Majitel** | schvaluje, vrací s komentářem | — | jeho připomínky se ukládají jako trvalá pravidla |

Scenárista vzhled nepopisuje. Vzhled skládá výtvarník z pevných bloků, aby byl v každém
díle stejný — to je hlavní pojistka konzistence.

## Předlohy

| # | Předloha | Obsah | Stav |
|---|---|---|---|
| 1 | Bible postavy | kdo je Baba, jak mluví, pravidla humoru | hotovo (`BIBLE-*`) |
| 2 | Dějová linka | řady, obsazení, náměty | návrh (`DEJ-*`) |
| 3 | Kánon | co se stalo, kde rodina je, počet ovcí, žáci, použité hlášky | roste po každém díle |
| 4 | **Vizuální bible** | styl kresby jedním pevným odstavcem, paleta (konkrétní barvy), linka a stínování, světlo, pravidla kamery, pozadí, co v obraze nesmí být (text, loga), vzhled titulků, úvodní a závěrečná značka, poměr stran | vznikne z výchozího obrázku |
| 5 | **Karty postav** | u každé postavy sada obrázků + pevný popis (stejná slova v každém zadání) | vzniknou z výchozího obrázku |
| 6 | Katalog míst | vesnice, cesta, benzinka, pobočka v Mezné, krabice ve Velkých Němčicích… obrázek + popis | postupně |
| 7 | Katalog rekvizit | moped prázdný i naložený, poukaz, drát, přilba pro kozu | postupně |
| 8 | Šablony zadání | pevná stavba zadání obrázku a pohybu | po prvních pokusech |
| 9 | Zvuková bible | hlasy postav, slovník výslovnosti, znělka, zvuky, hlasitost | po zkoušce hlasu |
| 10 | Pravidla z připomínek | „tohle už nikdy“, „takhle ano“ | roste |

Předlohy mění jen majitel; automat je čte. Každá má číslo verze a každý díl si pamatuje,
se kterými verzemi vznikl — po změně stylu tak jde poznat, které díly jsou „staré“.

## Výchozí obrázky — nestačí jeden, je potřeba sada

Pořadí je důležité: nejdřív A a B, a teprve když sedí, z nich odvozovat zbytek.

- **A. Stylový snímek:** jedna hotová scéna (Baba u naloženého mopedu ve vesnici).
  Říká „takhle seriál vypadá“.
- **B. Karta Baby:** celá postava zepředu, tříčtvrtečně, z profilu a zezadu na prázdném
  pozadí při stejném světle; šest výrazů (úsměv s jedním zubem, vážný odborník, soucit,
  údiv, hrdost, klidné „druhý varianta“); ruce; Baba sedící na mopedu.
- **C. Moped:** prázdný z boku a tříčtvrtečně; naložený z boku a zepředu (silueta je
  znak seriálu).
- **D. Rodina:** každý zvlášť a jeden společný snímek kvůli poměru velikostí.
- **E. Koza.**
- **F. První místa:** vesnice, pouštní cesta, benzinka, pobočka MotoGo24 (kreslená
  podle skutečných fotek).

Rada k „realisticky kreslenému“ stylu: čím víc drobných detailů ve tváři (vrásky,
vousy), tím hůř se drží mezi záběry a při pohybu. Realistické proporce a materiály
ano, ale poznatelnost postavit na několika silných znacích — nos, knír, jeden zub,
brýle na čele, šátek, vesta.

### Zadání pro výchozí obrázky (návrh, anglicky — Midjourney tak funguje nejlépe)

Stylový snímek:

```
Semi-realistic hand-drawn animation still, graphic-novel look with clean confident ink
outlines and painterly shading, warm dusty palette. A very thin, wiry Pakistani man in
his early fifties stands proudly beside a tiny battered 50cc moped overloaded with an
absurd tower of luggage, pots, blankets, jerrycans, ropes and a wooden door. Prominent
hooked nose, deep smile wrinkles, lively dark eyes, sparse greying beard, bushy untidy
moustache, a huge sincere grin showing a single front tooth. Faded beige shalwar kameez,
old olive vest with many pockets, worn leather sandals, colourful scarf, old motorcycle
goggles pushed up on his forehead, cheap digital watch, a screwdriver in his vest pocket.
Dusty rural village road, mud-brick houses, late afternoon sun. Full body, eye-level
camera, vertical composition, no text, no logos. --ar 9:16
```

Karta postavy (s vybraným stylovým snímkem jako referencí postavy i stylu):

```
Character turnaround sheet of the same man: front view, three-quarter view, side profile
and back view, full body, neutral standing pose, plain light grey background, even soft
lighting, consistent proportions, same outfit, semi-realistic hand-drawn animation style
with clean ink outlines and painterly shading, no text. --ar 16:9
```

## Jak výtvarník skládá zadání jednoho záběru

`[pevný odstavec stylu] + [místo z katalogu] + [pevné popisy postav v záběru] +
[co se děje — jediná proměnná část] + [kamera podle pravidel]` + reference stylu
a postavy. Pohyb se zadává zvlášť, krátce (kdo se hýbe a jak, kamera stojí nebo jede).

Pravidla, která šetří opakování:
- jeden záběr = jedna jednoduchá akce, nejvýš dvě postavy v popředí;
- **mluvící ústa zblízka co nejméně** — video z obrázku neumí hýbat rty podle české
  repliky. Repliky pouštět přes širší záběr, jízdu, záběr zezadu nebo reakci kozy;
  dodatečné sladění rtů ověřit v rešerši;
- žádný text v obraze — nápisy a titulky přidává střih.

## Midjourney — stav ověření k 2026-12-23

- Hledání nenašlo oficiální API od Midjourney. Video dělá z jednoho obrázku krátký
  klip (zhruba 5 s, jde prodloužit) — to sedí na postup „snímek → pohyb“.
- Midjourney video přes vlastní API nabízejí prostředníci (WaveSpeed, Atlas Cloud);
  jestli jsou oprávnění partneři, se nepodařilo ověřit. Další služby rozhraní obcházejí
  přes účet uživatele.
- Podmínky Midjourney se načíst nepodařilo (web odmítá automatické čtení). Ověřit ručně:
  co říkají o automatizaci, o komerčním užití a o tarifu.

Proto dvě cesty, linka je stavěná pro obě:

1. **Poloautomat (jistý, jde hned).** Automat připraví výrobní list. Člověk zadání
   spustí v Midjourney a výsledky přetáhne do Velína. Kontrola, hlas, střih, titulky
   a zveřejnění běží samy. Odhad 10–20 minut ruční práce na díl.
2. **Plný automat.** Až se potvrdí oficiální API nebo oprávněný prostředník, krok
   „obraz“ se jen přepne z člověka na program.

Neoficiální obchvat přes vlastní účet nedoporučuji: hrozí zablokování účtu a s ním
ztráta všech referencí.

Zdroje hledání: docs.midjourney.com/docs/video, docs.midjourney.com/docs/terms-of-service,
atlascloud.ai/models/midjourney/v8.1/image-to-video, wavespeed.ai/models/midjourney/image-to-video.

## Kandidát místo Midjourney: GPT-6.3 Astra (OpenAI) — stav 2026-12-23

Z jednoho rychlého hledání (ověřit v dokumentaci OpenAI):

- skutečný model OpenAI s oficiálním API;
- rozumí zvuku a videu; podle OpenAI lépe vytváří a upravuje videa a animace, přesněji
  drží storyboard a umí cílené úpravy scén;
- nenašlo se nic o držení stejné postavy mezi záběry a díly ani spolehlivá cena;
- českou řeč umět nemusí — repliky vzniknou jako text a nadabuje je ElevenLabs
  (potvrdil majitel).

Proč by to mohlo být snazší: oficiální API znamená celou linku bez ruční práce;
úprava scény místo nového generování zlevní „předělat s komentářem“.
Co není jisté: jestli trefí „realisticky kreslený“ vzhled, jestli udrží Babu, cena.

**Zkouška, která rozhodne** — stejné zadání v obou nástrojích: stylový snímek, karta
Baby a tři záběry z dílu „Motorka za milion“. Hodnotit: drží Baba vzhled, líbí se
styl, pohyb, cena za záběr, kolik je ruční práce.

Třetí varianta zkoušky — **Astra „na jeden zátah“:** dát jí bibli, kartu Baby a hotový
scénář prvního dílu a nechat vyrobit celý díl najednou. Kdyby držela postavu a uměla
opravit jeden záběr bez předělání zbytku, linka se zkrátí na: scénář (Claude) → celé
video (Astra) → hlas (ElevenLabs) → střih. Schvalování scénáře, kánon a předlohy
zůstávají v každém případě.

Možný výsledek je kombinace: vzhled a karty postav jednou ručně v Midjourney, sériová
výroba dílů přes API s těmi kartami jako referencí. Linka je na kroku „obraz“
nezávislá na nástroji, takže rozhodnutí nic neblokuje.

Zdroje: provideocoalition.com/gpt-6-3-astra-audio-video-understanding,
openai.com/index/invideo-builds-with-gpt-6-astra.
