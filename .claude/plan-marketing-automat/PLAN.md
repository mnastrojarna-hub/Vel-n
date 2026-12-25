# Marketingový automat — plán

> **Stav 2026-12-25:** postaveno a připraveno k nasazení (sekce Velínu „Marketing“, SQL `20261226a–g`, edge `mkt-admin` / `mkt-publish`, `marketing-worker/`). Přístupy a první spuštění: `marketing-worker/README.md`. Zbývá: zkoušky naživo po zadání tokenů, Meta Ads, odpovědi na komentáře, přiřazení reklamy k rezervaci, otázka „Kde jste se o nás dozvěděli?“.

Stav 2026-12-23: **jen návrh z brainstormingu, nic není postaveno ani schváleno.**
Další soubory: `1-studio.md` (seriál a sociální sítě), `2-spravce-kampani.md`,
`3-mereni.md` (jak poznat, co opravdu vydělává), `RESEARCH.md` (zadání pro rešerši),
`marketing-worker/seed/docs/BIBLE-1-postava.md` + `marketing-worker/seed/docs/BIBLE-2-projev.md` (postava Baba Babu od majitele),
`marketing-worker/seed/docs/DEJ-1-svet.md` + `marketing-worker/seed/docs/DEJ-2-rady.md` (dějová linka a náměty dílů),
`4-predlohy.md` (role a dlouhodobé předlohy, výchozí obrázky, nástroje),
`5-proveditelnost.md` (jde to postavit, rozhodující zkoušky, rizika),
`marketing-worker/seed/reference/` (referenční obrázky od majitele + `README.md` s popisem a rozpory).

## Zadání majitele (shrnutí)

- **A) Studio.** Sitcom se stálou postavou **Baba Babu** — hubený vysokohorský pastevec
  z Pákistánu, který na přeloženém mopedu 50 cm³ jede Evropě „pomoci“. Nemá cíl, cestou potkává různé lidi.
  Systém vymýšlí epizody, vyrábí videa (obraz, český hlas, titulky), majitel ve Velínu
  schvaluje / vrací s komentářem (psaným nebo diktovaným) / nastavuje datum. Publikace
  na Instagram, Facebook a YouTube bez ruční práce. První epizody se ladí ručně.
- **B) Správce kampaní.** Google Ads, případně Sklik, plus správa sociálních sítí.
  Dvakrát týdně automatický běh: přečte stav kampaní **a skutečné tržby z Velína**,
  vyhodnotí a upraví. Musí se vyrovnat s neměřenými konverzemi (cookies), se sezónností
  a s počasím. Cíl: výsledek v penězích, ne v proklicích.

## Zásady návrhu

1. **Model nepočítá, model rozhoduje.** Tržby, očekávanou poptávku a přírůstek počítá
   SQL / Python. Model dostane hotové tabulky a navrhuje kroky.
2. **Stupňovaná důvěra.** Vše začíná jako „navrhni a čekej na schválení“. Samostatnost
   se odemyká po druzích akcí, až když se návrhy osvědčí — u epizod i u kampaní.
3. **Mantinely jsou v kódu, ne v promptu.** Strop rozpočtu, největší změna na jeden běh
   a zakázané akce hlídá program; model je nemůže překročit, ani kdyby chtěl.
4. **Každá změna má záznam:** co, proč, co se čeká, kdy se vyhodnotí, jak ji vrátit.
5. **Vše nečinné, dokud se nezapne** (stejně jako předplatné a krypto). Merge větve
   do `main` nesmí nic spustit ani utratit.

## Stavba

| Část | Co dělá | Proč tam |
|---|---|---|
| Supabase tabulky `mkt_*` | stav epizod, fronty, deník změn, denní čísla | jedna pravda pro Velín i automat (předpona je volná) |
| pg_cron + tenké edge funkce | přesné časy: publikace, spuštění běhu, stahování statistik | cron v GitHub Actions se zpožďuje o hodiny |
| Pracovník v GitHub Actions (`marketing-worker/`) | dlouhé úlohy: výroba videa, střih (ffmpeg), statistika, běh agenta kampaní | edge funkce mají časový limit a neumí ffmpeg; repo už takhle provozuje zálohy a Slevomat |
| Velín → nová sekce **Marketing** | Studio, Kalendář, Sítě, Kampaně, Měření, Nastavení | schvalování a přehled na jednom místě |
| Claude API | scénáře, kontrola, úsudek nad kampaněmi | secret `ANTHROPIC_API_KEY` už existuje |

Smyčka nad Claude API bude vlastní (Messages API + nástroje), protože potřebuje
schvalování ve Velínu a vlastní deník. Hostovaná varianta od Anthropicu (Managed Agents
s plánovaným spouštěním) je možná náhrada pracovníka, zatím není potřeba.

### Modely pro provoz (ceny za milion tokenů, vstup / výstup, stav 12/2026)

| Úloha | Model | Proč |
|---|---|---|
| Hlavní scenárista, stratég kampaní | `claude-fable-5-2` (8 / 40 USD) | pár běhů týdně, kvalita rozhoduje; odhad jednotky USD za běh |
| Kontrola návaznosti děje, texty reklam, kontrola obrazu | `claude-opus-5-6` (4 / 20 USD) | běžná práce |
| Třídění hledaných výrazů a komentářů | `claude-haiku-5-5` (0,10 / 0,50 USD) | velký objem, jednoduchý úsudek |

Náklady na Claude budou proti útratě za reklamu a za generování videa zanedbatelné —
na modelu nemá smysl šetřit. Výstupy vždy jako strukturovaný JSON podle schématu;
stálé podklady (bible seriálu, pravidla účtu) přes prompt caching.

## Fáze

| # | Co | Výsledek |
|---|---|---|
| 0 | Účty, tokeny, rešerše, rozhodnutí majitele (níže) | dá se začít stavět |
| 1 | **Základ měření** (`3-mereni.md`, vrstvy 1 a 2) | u každé rezervace zdroj, denní čísla, očekávaná poptávka |
| 2 | Studio: bible, 3 pilotní epizody, schvalování, publikace | první zveřejněné díly |
| 3 | Správce kampaní **jen čte** (stínový režim) | zprávy a návrhy bez zásahu do účtu |
| 4 | Zápis se schvalováním → postupná samostatnost | automat řídí běžnou údržbu |
| 5 | Pokusy (geo, střídání), propojení obsah ↔ kampaně | víme, co přináší přírůstek |

Fáze 1 je před kampaněmi schválně: bez ní by správce řídil podle stejných čísel jako
dosavadní správci. Sezóna začíná zhruba v dubnu → fáze 0–1 v lednu, 2–3 v únoru,
4 v březnu. Část kroků fáze 0 má čekací lhůty v řádu dnů až týdnů, proto začít jimi.

## Co musí rozhodnout nebo zařídit majitel

Rozhodnutí (stav po odpovědích majitele 2026-12-23):
1. **Seriál — rozhodnuto:** kreslený, „realisticky kreslený“; postava Baba Babu;
   humor bez mantinelů, jen bez rasismu (`marketing-worker/seed/docs/BIBLE-2-projev.md`); manželka se jmenuje Rány.
   Zbývá: jméno mopedu a dětí.
2. **Nástroje — rozhodnuto:** video Kling AI (záloha Google Flow), hlas ElevenLabs,
   referenční obrázky ChatGPT, scénáře Claude přes API; díl 30 s až 1 minuta
   (`4-predlohy.md`, poslední oddíl).
3. **Rozpočet — rozhodnuto:** výroba videí 10 000 Kč měsíčně; reklama zhruba
   100 000 Kč měsíčně nebo víc. Prvních zhruba 10 dílů bez reklamy. Automat nikdy
   neutratí víc, než je právě nastaveno ve Velínu.
4. **Otázka „Kde jste se o nás dozvěděli?“ — ano,** jen po první rezervaci zákazníka,
   který u nás dosud žádnou rezervaci neměl (`3-mereni.md`).
5. **Měření zdroje bez souhlasu s cookies — ano, interně** (`3-mereni.md`, hranice:
   nic neopouští náš systém; do Googlu jen se souhlasem).
6. **Google Ads napřímo — rozhodnuto.** Windsor.ai vyřazen.
7. **Profily — rozhodnuto (2026-12-25):** vše vychází na profilech MotoGo24.
8. **Baba — rozhodnuto (2026-12-25):** na hlavě šátek, nikdy brýle ani jiné ochranné
   prostředky; jediné nářadí je šroubovák; kladný zmatený hrdina s nechápavým výrazem, jede naučit Evropany
   jezdit na motorce, sám bez autoškoly; je to obyčejný pastevec, autoškola
   může vzniknout až na konci (`BIBLE-1-postava.md`). Humor „jen bez rasismu“ potvrzen.
9. **Humor s vážnou tváří — rozhodnuto (2026-12-25):** nikdo v seriálu se vtipu nesměje,
   vtip vychází z absurdní situace (`BIBLE-2-projev.md`, „S vážnou tváří“).
10. **Cesta — rozhodnuto (2026-12-25):** Baba jede do Evropy bez cíle, nemíří do Mezné
    ani k MotoGo24; půjčovna nejvýš jako náhodné místo v Evropě (`DEJ-1-svet.md`).
11. **Oblouk seriálu — schválil majitel (2026-12-25):** představení → zápletka → vrtá mu to
    hlavou → cesta → Evropa (hlavní kulturní šok) → usadí se (`DEJ-2-rady.md`).

Účty a přístupy (zadává jen majitel, nikdy do chatu ani do repa):
- Meta: firemní stránka na Facebooku + profesionální účet na Instagramu propojené
  v Business Manageru, vlastní aplikace, token systémového uživatele.
- YouTube: kanál + projekt v Google Cloud; požádat o audit API, jinak videa nahraná
  přes API zůstanou soukromá (ověřit v rešerši).
- Google Ads: přístup k účtu s historií, projekt Google Cloud s úrovní Explorer (developer token už není).
- Sklik: API token. ElevenLabs: API klíč, vybrané hlasy. Služba na video: API klíč.
- GitHub secrets pro pracovníka, Supabase secrets pro edge funkce.

## Jak pokračovat (aby to šlo skoro napoprvé)

1. Spustit rešerši podle `RESEARCH.md` a výsledek vložit do další session.
2. V další session projít rozhodnutí 1–6 a teprve pak psát SQL (podle pravidel repa
   nejdřív jako text do chatu).
3. Stavět po fázích; každá fáze je samostatně nasaditelná a vypnutá přepínačem.

Před implementací přečíst celé `SUPABASE_BACKEND_STATE_1–6.md` — při tomto
brainstormingu se kvůli limitu jen cíleně prohledávaly.

Zjištěno v repu (rychlé hledání, před stavbou ověřit):
- `visitor_log` — návštěvnost webu bez cookies (cesta, referrer, UTM, denní otisk).
- Denní události `visit` / `calc` (web i appka) se stejným denním otiskem.
- Web načítá měřicí kódy Googlu a Skliku jen se souhlasem (`layout.php`).
- Sloupce se zdrojem návštěvy u rezervace se nenašly; `booking_source` říká jen
  web / appka / Velín.
- Souhlas s marketingem je v profilu (`marketing_consent`).
- Velín už má `Statistics`, `Analyza`, `AiOrchestrator`; edge `ai-copilot`, `seo-check`.
