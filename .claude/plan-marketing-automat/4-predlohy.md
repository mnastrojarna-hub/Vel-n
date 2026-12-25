# 4 — Dlouhodobé předlohy a role: kdo co navrhuje a z čeho vychází

## Rozhodl majitel (2026-12-23)

- Obraz **kreslený, „realisticky kreslený“** (ne panákovitá karikatura).
- **Video Kling AI**, záloha Google Flow. Zvuk **ElevenLabs**. Referenční obrázky
  v ChatGPT (Claude obrázky negeneruje). Midjourney a Astra vyřazeny.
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
| **Střihač** (GPT-6.3 Astra, když je střih potřeba; prosté složení program) | sestříhá a složí díl | šablona střihu a titulků | hotové video |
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
| 7 | Katalog rekvizit | moped prázdný i naložený, šroubovák, drát, liána, přilba pro kozu | postupně |
| 8 | Šablony zadání | pevná stavba zadání obrázku a pohybu | po prvních pokusech |
| 9 | Zvuková bible | hlasy postav, slovník výslovnosti, znělka, zvuky, hlasitost | po zkoušce hlasu |
| 10 | Pravidla z připomínek | „tohle už nikdy“, „takhle ano“ | roste |

Předlohy mění jen majitel; automat je čte. Každá má číslo verze a každý díl si pamatuje,
se kterými verzemi vznikl — po změně stylu tak jde poznat, které díly jsou „staré“.

## Dodané referenční obrázky (2026-12-23)

Majitel dodal pět obrázků — uložené v `marketing-worker/seed/reference/`, popis, závazné znaky Baby, pevný
odstavec stylu a seznam rozporů (hlavně pětkrát jiný moped) v `marketing-worker/seed/reference/README.md`.
Styl je stylizovaná 3D animace jako z celovečerního animovaného filmu; zadání níže
psaná pro „kreslený“ styl se tím nahrazují odstavcem stylu z `marketing-worker/seed/reference/README.md`.

## Výchozí obrázky — nestačí jeden, je potřeba sada

Pořadí je důležité: nejdřív A a B, a teprve když sedí, z nich odvozovat zbytek.

- **A. Stylový snímek:** jedna hotová scéna (Baba u naloženého mopedu ve vesnici).
  Říká „takhle seriál vypadá“.
- **B. Karta Baby:** celá postava zepředu, tříčtvrtečně, z profilu a zezadu na prázdném
  pozadí při stejném světle; šest výrazů (nechápavý, vážný odborník, soucit,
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
šátek na hlavě, vesta, šroubovák.

### Zadání pro výchozí obrázky (návrh, anglicky)

Stylový snímek:

```
Semi-realistic hand-drawn animation still, graphic-novel look with clean confident ink
outlines and painterly shading, warm dusty palette. A very thin, wiry Pakistani man in
his early fifties stands proudly beside a tiny battered 50cc moped overloaded with an
absurd tower of luggage, pots, blankets, jerrycans, ropes and a wooden door. Prominent
hooked nose, deep wrinkles around the eyes, lively dark eyes, sparse greying beard, bushy untidy
moustache, a sincerely puzzled, dead-serious look, one missing front tooth. Faded beige shalwar kameez,
old brown vest with many pockets, worn leather sandals, red patterned headwrap tied at the
back and a matching neck scarf, no goggles, no helmet, cheap digital watch, one red-handled
screwdriver in his vest pocket.
Dusty rural village road, mud-brick houses, late afternoon sun. Full body, eye-level
camera, vertical composition, no text, no logos. Aspect ratio 9:16.
```

Karta postavy (s vybraným stylovým snímkem jako referencí postavy i stylu):

```
Character turnaround sheet of the same man: front view, three-quarter view, side profile
and back view, full body, neutral standing pose, plain light grey background, even soft
lighting, consistent proportions, same outfit, semi-realistic hand-drawn animation style
with clean ink outlines and painterly shading, no text. Aspect ratio 16:9.
```

## Jak výtvarník skládá zadání jednoho záběru

`[pevný odstavec stylu] + [místo z katalogu] + [pevné popisy postav v záběru] +
[co se děje — jediná proměnná část] + [kamera podle pravidel]` + reference stylu
a postavy. Pohyb se zadává zvlášť, krátce (kdo se hýbe a jak, kamera stojí nebo jede).

Pravidla, která šetří opakování:
- jeden záběr = jedna jednoduchá akce, nejvýš dvě postavy v popředí;
- **mluvící ústa zblízka opatrně** — Kling má funkci sladění rtů se zvukem, ale je
  potřeba vyzkoušet, jestli funguje na kreslené tváři a s českým dabingem. Dokud to
  není ověřené, repliky pouštět přes širší záběr, jízdu nebo reakci kozy;
- žádný text v obraze — nápisy a titulky přidává střih.

## Nástroje — rozhodnuto 2026-12-23

| Krok | Nástroj | Poznámka |
|---|---|---|
| Scénář, režie záběrů, kontroly | Claude přes API | klíč v projektu už je; ChatGPT je možná náhrada |
| Referenční obrázky (styl, karty postav) | ChatGPT | jednorázově, ručně; Claude obrázky negeneruje |
| Video | **Kling AI** | záloha Google Flow |
| Hlas | ElevenLabs | stálý hlas Baby, repliky z textu scénáře |
| Střih | **GPT-6.3 Astra**, pokud je střih nutný (rozhodl majitel) | prosté spojení záběrů, hlasu a titulků zvládne program (ffmpeg) — levně a pokaždé stejně; ověřit, že Astra umí střih přes API odevzdat jako hotový soubor |
| Kontrola hotového videa | možná také Astra | rozumí videu i zvuku, Claude vidí jen jednotlivé snímky |

Délka dílu: **30 s až 1 minuta**.

Co ukázalo rychlé hledání o Klingu (ceny neověřené, zkontrolovat na webu Klingu):

- **Má oficiální API pro vývojáře** → výroba může běžet bez ruční práce. To byl hlavní
  důvod proti Midjourney.
- **API se platí zvlášť**, předplacenými balíčky; předplatné aplikace k API přístup
  nedává. Na první ruční zkoušky stačí aplikace, pro automat je potřeba balíček API.
- Video z obrázku umí držet identitu podle referenčních obrázků („elements“; u jedné
  verze až 7 referencí včetně výchozího snímku) — přesně pro karty postav.
- Má sladění rtů se zvukem; pracuje s rozpoznanou tváří, takže u kreslené postavy
  je potřeba vyzkoušet.

Doporučení z ChatGPT, podle kterého majitel rozhodl, samo uvádí, že nevychází
z vlastní zkoušky. Proto před větším nákupem malá zkouška:

1. V ChatGPT stylový snímek a kartu Baby (zadání výše).
2. V Klingu tři záběry z dílu „Motorka za milion“ s kartou jako referencí.
3. Hodnotit: drží Baba vzhled, pohyb, cena za záběr, jde sladit rty s dabingem.

Když Kling neobstojí, stejná zkouška v Google Flow. Linka je na nástroji nezávislá.

Zdroje: kling.ai/document-api, fal.ai (stránky modelů Kling), wavespeed.ai/blog
(ceník API Kling).
