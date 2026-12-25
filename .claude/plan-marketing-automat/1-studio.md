# 1 — Studio: kreslený seriál a sociální sítě

## Postava a děj

Postava je **Baba Babu** — bible od majitele: `marketing-worker/seed/docs/BIBLE-1-postava.md`, `marketing-worker/seed/docs/BIBLE-2-projev.md`.
Dějová linka, obsazení a náměty dílů: `marketing-worker/seed/docs/DEJ-1-svet.md`, `marketing-worker/seed/docs/DEJ-2-rady.md`.

Vždy motorkářské téma. Baba je hrdina, který jede Evropě pomoci; vtip míří na evropské
zvyky a motorkářskou marnivost. Otevřená rozhodnutí (kreslený × realistický obraz,
mantinely humoru, jména) jsou na konci `marketing-worker/seed/docs/DEJ-1-svet.md`.

## Co drží sérii pohromadě

| Podklad | Obsah | Kdo ho mění |
|---|---|---|
| **Bible** | povahy, způsob mluvy, co postava nikdy neudělá, vizuální styl, zakázaná témata | jen majitel |
| **Kánon** | co se už stalo, kde na cestě je, běžící vtipy, vztahy | zapisuje se po každém zveřejněném díle |
| **Oblouk řady** | fáze: představení → zápletka → vrtá mu to hlavou → cesta → Evropa → usadí se | schvaluje majitel |
| **Karty postav a míst** | referenční obrázky ze všech stran, výrazy, stálá prostředí | vzniknou jednou, pak se jen přikládají |

Každý nový díl prochází kontrolou návaznosti proti kánonu a bibli (samostatný krok,
jiný model než autor).

## Formát dílu

Svisle 9:16, 30–60 s, 4–8 záběrů po 5–8 s: úvodní gag → stupňování → pointa →
krátká značka MotoGo24 (prvních zhruba 10 dílů bez ní — `marketing-worker/seed/docs/DEJ-1-svet.md`). Krátké záběry jsou levnější a snáz udrží stejný vzhled postavy.
Jeden zdrojový soubor pro Reels, Facebook i Shorts; popisek a štítky pro každou síť zvlášť.

## Výrobní linka

| Krok | Co vznikne | Čím |
|---|---|---|
| 1. Náměty | 5–10 námětů s ohledem na kánon, sezónu a to, co zabralo | Claude |
| 2. Scénář | záběry, repliky, zvuky, popisek | Claude |
| 3. Kontrola | návaznost, tón, mantinely humoru | Claude (jiný běh) |
| **Brána 1** | majitel schválí scénář — levné, před drahým videem | Velín |
| 4. Klíčové snímky | jeden obrázek na záběr s přiloženou kartou postavy | obrazový model |
| 5. Pohyb | z každého snímku krátký záběr | video model |
| 6. Hlas | repliky česky, stálý hlas pro každou postavu + časové značky | ElevenLabs |
| 7. Střih | záběry + hlas + hudba + vypálené titulky | GPT-6.3 Astra, když je střih potřeba; prosté složení ffmpeg |
| 8. Automatická kontrola | vzhled postavy proti kartě, délka, hlasitost, čitelnost titulků | Claude (obraz) + pravidla |
| **Brána 2** | majitel schválí hotové video | Velín |
| 9. Zveřejnění | v nastavený čas na všechny sítě | edge funkce |
| 10. Čísla | zhlédnutí, dokoukanost, sdílení, komentáře | denní stahování |

### Jak udržet stejnou postavu

- Plochý 2D styl s výraznou linkou a omezenou paletou — drží vzhled mnohem lépe než
  realistický obraz.
- Postup „nejdřív snímek, potom pohyb“: vzhled se hlídá na levném obrázku, video model
  už jen rozhýbe schválený snímek.
- Ke každému snímku se přikládají stejné referenční obrázky postavy a místa.
- Vadný záběr se generuje znovu sám, ne celý díl.

### Nástroje (stav 2026-12-23)

- **Video: Kling AI** (má oficiální API), záloha Google Flow. Referenční obrázky
  v ChatGPT. Podrobnosti a zkouška: `4-predlohy.md`.
- **Zvuk: ElevenLabs** — český hlas a časové značky pro titulky v jedné odpovědi.
  Přízvuk je potřeba vyzkoušet předem (`marketing-worker/seed/docs/BIBLE-2-projev.md`).
- Role (scenárista, výtvarník scén, kontroloři) a dlouhodobé předlohy: `4-predlohy.md`.

## Velín → Marketing → Studio

Stavy dílu: `námět → scénář → scénář schválen → výroba → ke schválení →
(vrácen s komentářem) → schválen → naplánován → zveřejněn / chyba`.

Tlačítka u dílu:
- **Schválit** a **Naplánovat** (datum a čas, které sítě).
- **Předělat s komentářem** — text nebo diktování (rozpoznání řeči v prohlížeči).
  Komentář jde k celému dílu, nebo k jednomu záběru či replice; automat předělá jen
  dotčenou část (replika → jen hlas a střih; záběr → jen ten záběr).
- **Zahodit**, **Upravit popisek**, přehrání po záběrech, historie verzí a komentářů.

Kalendář: přehled naplánovaných příspěvků všech sítí; pravidelný rytmus (např. 2 díly
týdně) s automatickým doplňováním fronty.

Odemykání samostatnosti: nejdřív obě brány ručně → po několika dílech bez výhrad jen
brána 2 → později vzorková kontrola. Komentáře majitele se ukládají jako trvalá pravidla
(„tohle už nikdy“), aby se stejná chyba neopakovala.

## Zveřejnění přes API (ověřit v rešerši, bod 2)

- **Instagram Reels:** Graph API — založit kontejner s veřejnou adresou videa, počkat
  na zpracování, zveřejnit. Plánování řeší náš pg_cron.
- **Facebook:** video / Reels na stránku tokenem stránky.
- **YouTube Shorts:** nahrání přes Data API, plánování polem `publishAt`. Projekt bez
  auditu má nahraná videa uzamčená jako soukromá → o audit požádat hned.
- Soubory videí: veřejný bucket ve Storage (Instagram si video stahuje sám).
- Označení obsahu vytvořeného umělou inteligencí: zapínat tam, kde to síť nabízí,
  a ověřit povinnosti (pravidla sítí, evropský akt o umělé inteligenci).
- Tokeny mají platnost — hlídat a upozornit obsluhu předem (jako u Fio banky).

## Správa sítí (druhá půlka „správce“)

- Schránka komentářů a zpráv ve Velínu s navrženou odpovědí (vzor: stávající
  `ai-customer-messages-suggest`); odesílá člověk, později samostatně u jednoduchých.
- Skrývání spamu, upozornění na dotaz k rezervaci nebo na stížnost.
- Ostatní obsah ze stejného kalendáře: novinky ve flotile, trasy z aplikace, tip na
  víkend podle počasí, volné termíny (napojení na obsazenost).

## Zpětná vazba do tvorby

Čísla dílů (dokoukanost, sdílení, noví sledující, návštěvy webu z odkazu, použité
slevové kódy) se vrací scenáristovi jako „co zabralo“. Vazba na rezervace viz
`3-mereni.md` — kód ve videu, odkaz v profilu, otázka po zaplacení.

## Tabulky (návrh)

`mkt_series`, `mkt_canon`, `mkt_assets` (karty postav a míst), `mkt_episodes`,
`mkt_episode_shots`, `mkt_episode_reviews` (komentáře a verze), `mkt_jobs` (fronta
pracovníka), `mkt_posts` (co, kam, kdy, stav), `mkt_post_metrics`, `mkt_inbox`.

## Náklady a rizika

- Rozhoduje video: řádově stovky až nízké tisíce Kč za díl podle služby a počtu
  opakování (ceníky ověřit). Hlas a Claude jsou zlomek. Proto brána 1 před videem
  a strop na počet opakování záběru.
- Závislost na jedné službě: záběry a karty postav držet u sebe, linku stavět tak,
  aby šel video model vyměnit.
- Změna pravidel sítí nebo vypršení tokenu → hlídač a upozornění, nikdy tiché selhání.
- Autorská práva k hudbě: jen hudba s licencí pro komerční užití.
