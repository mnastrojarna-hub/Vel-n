# 1 — Studio: kreslený seriál a sociální sítě

## Postava a mantinely humoru (rozhodnout jako první)

Nápad stojí na kontrastu: on uveze na padesátce všechno, Češi řeší jeden kufr.
Aby to fungovalo a značce neublížilo:

- **Baba je hrdina a nejschopnější člověk v záběru.** Vtip míří na české zvyky, na
  úřady, na přehnanou opatrnost — ne na jeho původ, přízvuk, víru nebo chudobu.
  Publikum se má smát s ním, ne jemu.
- **Jméno:** „Baloch“ je skutečný národ (Balúčové, jihozápad Pákistánu, politicky
  citlivá oblast, s indickou hranicí nesousedí). Doporučuji jméno, které není názvem
  etnika. Návrhy doladit společně.
- Proč na tom záleží i prakticky: obsah postavený na etnickém stereotypu bývá na sítích
  omezován v dosahu, hlášen a nejde propagovat placenou reklamou. Série má běžet roky
  a jednou se bude sponzorovat.
- Stálé obsazení (návrh k diskusi): Baba; moped s vlastní „povahou“; koza jako němý
  parťák; rodina na telefonu; později lidé z MotoGo24 a čeští motorkáři.

## Co drží sérii pohromadě

| Podklad | Obsah | Kdo ho mění |
|---|---|---|
| **Bible** | povahy, způsob mluvy, co postava nikdy neudělá, vizuální styl, zakázaná témata | jen majitel |
| **Kánon** | co se už stalo, kde na cestě je, běžící vtipy, vztahy | zapisuje se po každém zveřejněném díle |
| **Oblouk řady** | 10–12 dílů: cesta → hranice → první setkání s Českem → MotoGo24 | schvaluje majitel |
| **Karty postav a míst** | referenční obrázky ze všech stran, výrazy, stálá prostředí | vzniknou jednou, pak se jen přikládají |

Každý nový díl prochází kontrolou návaznosti proti kánonu a bibli (samostatný krok,
jiný model než autor).

## Formát dílu

Svisle 9:16, 30–45 s, 4–6 záběrů po 5–8 s: úvodní gag → stupňování → pointa →
krátká značka MotoGo24. Krátké záběry jsou levnější a snáz udrží stejný vzhled postavy.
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
| 7. Střih | záběry + hlas + hudba + vypálené titulky | ffmpeg v pracovníkovi |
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

### Nástroje — otevřené, rozhodne rešerše

- **Midjourney:** pokud vím, oficiální veřejné API nemělo; neoficiální obchvaty porušují
  podmínky a hrozí zablokováním účtu. Hodí se na ruční návrh postavy, ne do automatu.
  Stav ověřit.
- Do automatu jen služba s oficiálním API, referenčními obrázky postavy a rozhýbáním
  snímku. Kandidáty a ceny dodá rešerše (`RESEARCH.md`, bod 1).
- **ElevenLabs:** český hlas a časové značky znaků pro titulky v jedné odpovědi; titulky
  se tedy nemusí přepisovat zpětně z nahrávky. Ověřit kvalitu češtiny u vybraných hlasů.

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
