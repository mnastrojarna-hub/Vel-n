# Marketing — pracovník a přístupy

Sekce Velínu **Marketing**: videa seriálu Baba Babu (scénář → schválení → obrázky scén → schválení → video → schválení → zveřejnění),
příspěvky na Instagram / Facebook / YouTube, správce kampaní (Google Ads, Sklik) a denní měření.

| Část | Kde | Co dělá |
|---|---|---|
| Obrazovky | `velin/src/pages/Marketing.jsx`, `pages/marketing/` | schvalování, plánování, nastavení |
| Databáze | `supabase/migrations/20261226a–m_mkt_*` | tabulky `mkt_*`, RPC, plánovač `mkt-tick` (každých 5 min) |
| Edge funkce | `supabase/functions/mkt-admin`, `mkt-publish` | stav přístupů, probuzení pracovníka, zveřejňování, statistiky |
| Pracovník | tato složka + `.github/workflows/marketing-worker.yml` | Claude, Kling, ElevenLabs, ffmpeg, Google Ads, Sklik, počasí |

Vše je po nasazení **vypnuté** (hlavní vypínač `mkt_settings.master`, sítě, kampaně, zápis do reklam).
Úlohy jdou přes frontu `mkt_jobs`; pracovník bere vždy jednu. Placené kroky se po výpadku neplatí znovu
(rozpracované záběry mají `task_id`), zápisy do reklam se samy neopakují.

## Přístupy (zadává VÝHRADNĚ majitel, nikdy do repa, chatu ani do Velínu)

### A) GitHub → repozitář → Settings → Secrets and variables → Actions
| Secret | K čemu | Kde ho vzít |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` | databáze, Claude | už v repu jsou |
| `KLING_API_KEY` | obrázky scén a video | https://kling.ai/dev/api-key (rozhraní API má vlastní kredit, nestačí předplatné aplikace; **obrázky a video mají každé svůj balíček** — Image Generation a Video Generation) |
| `OPENAI_API_KEY` (nepovinné) | kreslíř obrázků scén (GPT Image) — bez klíče kreslí Kling | https://platform.openai.com/api-keys (klíč projektu; účet potřebuje kredit v Billing a pro obrázkové modely ověřenou organizaci: Settings → Organization → General → Verify). Kreslí model `gpt-image-2.6-sunburst`, který ke kreslení používá i GPT-6.3 Astra (jiný model: `studio.openai_image_model`). |
| `GEMINI_API_KEY` (nepovinné) | druhý výrobce videa — Google Gemini Omni Flash | https://aistudio.google.com/api-keys → „Create API key“ (klíč začíná `AIza`). Video není ve volné úrovni: u projektu klíče musí být zapnuté placení („Upgrade to Paid“ / Billing na téže stránce). Cena 12/2026: 0,104 USD za vteřinu v 1080p, 0,07 USD v 720p |
| `ELEVENLABS_API_KEY` | hlas | https://elevenlabs.io/app/developers/api-keys (práva Text to Speech a Voices čtení + zápis, ideálně i Speech to Text; bez práva Voices se vybírá jen z krátkého seznamu `PICKED` ve `voice.js`; platnost Never; hlasy z knihovny chtějí placený tarif) |
| `GOOGLE_ADS_SA_JSON` | Google Ads | Google Cloud → projekt se zapnutým Google Ads API a schválenou úrovní **Explorer** (stránka Google Ads API Overview; developer token Google 9. 9. 2026 zrušil) → servisní účet → klíč JSON (vložit celý obsah); e-mail účtu přidat v Google Ads → Správce → Přístup a zabezpečení |
| `SKLIK_API_KEY` | Sklik | Sklik → Nastavení → Správa klíčů API Fénix (práva čtení i zápis) |

Místo servisního účtu jde Google Ads připojit trojicí `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_REFRESH_TOKEN` (přihlášení Google účtem, OAuth) — cesta pro účty, kde zásady organizace nedovolí vytvořit klíč servisního účtu nebo přidat jeho e-mail do Google Ads. Postup: v Google Cloud (stejný projekt se schváleným Google Ads API) vytvořit „OAuth client ID“ typu **Web application**, do „Authorized redirect URIs“ dát adresu, kterou ukáže Velín (`<adresa Velínu>/marketing`), a aplikaci na „OAuth consent screen“ zveřejnit („Publish app“ — v režimu Testing přihlášení po 7 dnech vyprší; typ Internal zveřejňovat netřeba). Pak Velín → Marketing → Nastavení → „Google Ads — přihlášení Google účtem“ (`MktGoogleAdsLogin.jsx`, jen superadmin): Client ID → přihlášení u Googlu účtem s přístupem do Google Ads → Client secret → Velín vydá tři hodnoty ke zkopírování do GitHub Secrets. Výměna probíhá jen v prohlížeči (Google ji z prohlížeče dovoluje), Velín ani server nic neukládají. Jsou-li uložené obě cesty, zkouší se nejdřív servisní účet; když k účtu Google Ads přístup nemá (žádný viditelný účet / HTTP 403), pracovník pro zbytek běhu přepne na přihlášení Google účtem.

**Záloha celé historie Google Ads** (`src/ads/archive.js`, `archiveReports.js` + `archiveReportsMore.js` — Performance Max do hloubky: hledané výrazy všech kampaní, výkon každého nadpisu / obrázku, weby s bannery, konverze den po dni, cíle konverzí, co si Google smí zavádět sám; `archiveFiles.js`; jen čte): úloha `ads_sync` s `payload.archive = true` — Velín → Marketing → Kampaně → „Zálohovat celou historii“, nebo ručně `redo` = `ads:archive` (`ads` = jen zkouška přístupu běžným stažením stavu). Stáhne dnešní stav účtu (kampaně i odstraněné, rozpočty, sestavy, inzeráty s texty, klíčová slova a cílení, podklady, konverzní akce, publika, změny za 30 dní) a čísla v čase za všechny roky s provozem (účet a kampaně den po dni; zařízení, sítě, konverze, sestavy, klíčová slova, hledané výrazy a inzeráty po měsících; hodiny, místa, věk, pohlaví, vstupní stránky, umístění a publika po rocích) — seznam přehledů je v `archiveReports.js`. Pole, které Google nezná nebo v dané kombinaci nedovolí, se vynechá a přehled se stáhne bez něj; nedostupný přehled se jen zapíše. Výsledek: soubory `.zip` (tabulky CSV pro Excel, úplná data JSON a obrázky z reklam po balících do ~38 MB) v NEVEŘEJNÉM úložišti `marketing-private` (pracovník ho založí sám; kdyby bylo veřejné, nic neuloží), odkazy ke stažení platné rok a souhrn (roky, kampaně) ve výsledku úlohy — vidí je jen správce ve Velínu. Do protokolu běhu (repozitář je veřejný) jdou jen počty řádků. Není-li ve Velínu číslo účtu a přihlášení vidí právě jeden účet, číslo se doplní samo; nevidí-li žádný, uloží se do `mkt_settings.google_ads_status` e-mail servisního účtu a Velín ho nabídne ke zkopírování (přidává se v Google Ads → Správce → Přístup a zabezpečení). Google přes rozhraní nevydává historii výše rozpočtů ani změny starší 30 dní.

**Záloha podkladů z Facebooku a Instagramu** (`src/ads/metaMedia.js`, `metaAsk.js`, `metaStats.js`; jen čte): úloha `ads_sync` s `payload.meta_media = true` — Velín → Marketing → Kampaně → „Stáhnout bannery a příspěvky z Facebooku“, nebo ručně `redo` = `fb`. Token Meta zná jen server: edge `mkt-admin`, akce `meta_media` (`media.ts`, `mediaStats.ts`, `mediaLib.ts`; jen pro server) vrací po stránkách řádky a adresy obrázků — příspěvky stránky s ohlasem (`published_posts`), příspěvky Instagramu s ohlasem (`media`, `insights`), obrázky a texty reklam (`adimages`, `adcreatives`) a přehled všech reklamních účtů přiřazených tokenu: kampaně, sestavy, reklamy a výkon za celou dobu, kterou Facebook drží (nejvýš 37 měsíců) — po měsících, po reklamách, po krajích, podle věku a pohlaví a podle umístění. Co Facebook v plné podobě nevydá (dosah za dlouhé období, smazané reklamy), čte se v užší podobě a balík to má v poznámce. Pracovník obrázky stáhne a s tabulkami uloží tři balíky do neveřejného úložiště `marketing-private` (`facebook/…`): „Příspěvky“ (`prispevky.csv`), „Instagram“ (`instagram.csv`) a „Reklamy“ (`reklamy_obrazky.csv`, `reklamy_texty.csv`, `ucty.csv`, `kampane.csv`, `sestavy.csv`, `reklamy.csv`, `vykon_mesice.csv`, `vykon_reklamy.csv`, `vykon_kraje.csv`, `vykon_vek_pohlavi.csv`, `vykon_umisteni.csv`); odkazy ukáže Velín. Do protokolu běhu jdou jen počty.

Podklad k rozboru reklamy „rezervace a odkud přišly“ (Velín → Marketing → Měření → „Připravit podklad“, ručně `redo` = `rez`): pracovník projde rezervace od začátku roku, ke každé webové zpětně dohledá návštěvu, která ji přivedla (záznam návštěv bez cookies), a uloží tabulky do neveřejného úložiště. Jen čte; v tabulkách není číslo rezervace ani údaj o zákazníkovi, do protokolu jdou jen počty.

### B) Supabase → Edge Functions → Secrets
| Secret | K čemu | Kde ho vzít |
|---|---|---|
| `MKT_GITHUB_TOKEN` | tlačítka ve Velínu spustí práci hned; bez něj se čeká na plán GitHubu (2× za hodinu, ale se zpožděním i hodin; ručně jde spustit v Actions → „Marketing — pracovník“ → Run workflow) | GitHub → Settings → Developer settings → Fine-grained tokens: jen repozitář Vel-n, oprávnění **Actions: Read and write** |
| `MKT_META_TOKEN` | Instagram + Facebook: zveřejňování, statistiky a záloha podkladů (příspěvky, bannery reklam) | Meta Business Suite → Uživatelé systému → token bez vypršení s oprávněními `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`, `pages_manage_posts`, `ads_read`, `business_management`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`; uživateli přiřadit stránku, Instagram a reklamní účet (stačí zobrazení výkonu). Token je JEN tady — pracovník ho nezná |
| `MKT_YT_CLIENT_ID`, `MKT_YT_CLIENT_SECRET`, `MKT_YT_REFRESH_TOKEN` | YouTube | Google Cloud → YouTube Data API v3 → OAuth klient; přihlášení s rozsahy `youtube.upload` a `youtube.readonly`; obrazovka souhlasu musí být „In production“, jinak token po 7 dnech vyprší |

### C) Velín → Marketing (nejsou tajné)
Sítě: ID Instagram účtu a ID Facebook stránky **MotoGo24** (vše vychází na profilech MotoGo24; u YouTube rozhoduje kanál, pod kterým se vytvoří token). Nastavení: číslo účtu Google Ads, výchozí hlas (Voice ID).
Předlohy: hlas jednotlivých postav.

## První spuštění
1. Zadat přístupy → Velín → Marketing → Nastavení → „Obnovit stav“ (po prvním běhu pracovníka); Sítě → „Vyzkoušet spojení“.
2. Zapnout hlavní vypínač → Předlohy → „Načíst výchozí předlohy“ (bible, děj, obrázky postav).
3. Hlas Baby a manželky najde úloha `voice` sama (Předlohy → ukázka, „Najít jiný hlas“); běží i při vypnutém hlavním vypínači.
4. Videa → délka → „Napsat scénář“ → schválit → zkontrolovat obrázky (vrátit jde každý zvlášť) → schválit → zkontrolovat video → naplánovat.
5. Kampaně nechat ve stínovém režimu (jen návrhy), dokud návrhy nedávají smysl; teprve pak povolit zápis.

## Zakládání kampaní Google Ads

Nová vyhledávací kampaň vzniká z návrhu (`mkt_ad_builds.spec`): Velín → Marketing → Kampaně → „Nové kampaně“ →
„Nahrát návrh ze souboru“ (soubor `{ "campaigns": [ … ] }` — názvy, slova ani částky kampaní do repa NEPATŘÍ).
Po schválení majitelem ji pracovník založí **vždy pozastavenou** (`src/ads/build.js`, úloha `ads_apply`
s `payload.build_id`); spuštění je další krok majitele („Spustit kampaň“ = běžný návrh `enable_campaign`,
který před zápisem projde stropy v `guard.js`). Zakládat jde jen se zapnutým zápisem (Nastavení → režim „po schválení“).

Pojistky návrhu (`src/ads/buildSpec.js`, testy `test/adsBuild.test.js`) — návrh, který je poruší, se nezaloží:
jen vyhledávací kampaň; cíl jen úvodní stránka motogo24.cz; oblast jen v Česku (sousední země se vždy vyloučí,
čísla oblastí se ověřují u Googlu); jen lidé, kteří v oblasti opravdu jsou; denní rozpočet do denního stropu;
strop ceny za klik; žádná vlastní značka, dětské motorky ani skútry ve slovech a textech (doplňkový sortiment
se neinzeruje — majitel 2026-12-27); vylučující slovo nesmí zastavit vlastní klíčové slovo; délky nadpisů a popisků;
**povinné obrázky, logo a název firmy** (`images`, `logo`, `business_name` — žádná reklama na Googlu bez obrázku). Celá kampaň se zapisuje jedním nedělitelným
požadavkem (Google ho přijme celý, nebo vůbec), takže nevznikne napůl. Důvody neúspěchu jsou jen ve Velínu,
do protokolu běhu jde obecná věta.

**Obrázky k vyhledávacím reklamám** (`src/ads/buildMedia.js`): soubor s návrhem nese obrázky stejně jako u Facebooku
(`{ "campaigns": [ … ], "images": { "klíč": "<base64>" } }`), Velín je uloží do úložiště `marketing` (složka `ads/`)
a do návrhu zapíše adresy. Google bere u vyhledávání jen fotky BEZ textu a loga: čtverec (nejméně 300×300, povinný)
a šířku 1,91:1 (nejméně 600×314); logo je čtverec nejméně 128×128. Velikost obrázku u reklamy určuje Google sám
(jeden čtverec, na mobilu i tři čtverce vedle sebe, na počítači až jeden na šířku a tři čtverce) — proto tři čtverce
a jeden na šířku na sestavu. **Fotka podle toho, co člověk hledá (majitel 2026-12-28):** obrázky se dávají k sestavám
slov (`groups[].images` → `AD_IMAGE` u sestavy; chopper k chopperům, naked k naked, cestovní s kufry k dalekým cestám,
k obecnému hledání cestovní enduro) — pak nesmí být zároveň u kampaně a musí je mít každá sestava; Google bere nejvýš
20 obrázků na kampaň včetně obrázků sestav. Starší tvar (`images` u kampaně, stejné pro všechna slova) funguje dál.
Logo a název firmy se připojují ke kampani (`BUSINESS_LOGO`, `BUSINESS_NAME`); když je Google u účtu odmítne (vyžadují
ověření inzerenta), kampaň vznikne s obrázky bez nich a důvod je ve Velínu (`result.brand_refused`). Před spuštěním
vyhledávací kampaně se u Googlu ověří, že obrázek má každá zapnutá sestava (`google.imageCover`, `apply.js`) — jinak
zůstane pozastavená. Jestli Google obrázek u konkrétního hledání ukáže, rozhoduje on (účet musí mít mimo jiné nedávnou
útratu ve vyhledávání).

Tvar jedné kampaně: `name`, `type: "search"`, `daily_budget_czk`, `cpc_cap_czk`, `final_url`,
`geo: { include: [čísla oblastí], exclude: […], radius: [{ lat, lng, km }] }`, `negatives: [{ text, match }]`,
`callouts: […]`, `groups: [{ name, keywords: [{ text, match }], ads: [{ headlines, descriptions, path1, path2 }], images: [klíče obrázků] }]`,
(nebo `images: [klíče obrázků]` u kampaně), `logo`, `business_name`, volitelně `area` a `note` (jen popis pro Velín). Zkouška nanečisto na obecném vzorku: workflow `redo` = `build`
(vypíše i čísla krajů).

### Performance Max a bannery (od 2026-12-28, bez SQL)

Stejná cesta jako u vyhledávání (návrh ze souboru → schválení → pracovník založí POZASTAVENOU → spuštění je další krok
majitele), typ určuje `spec.type`: `search` (výchozí), `pmax`, `display`. Společná pravidla všech typů jsou
v `src/ads/buildCommon.js`, jednotný postup v `build.js`, co který typ potřebuje v `buildKinds.js`.

**Performance Max** (`src/ads/pmaxSpec.js`, testy `test/adsPmax.test.js`) — „nenecháme Google nic náhodě“:
- podklady jen naše: sady podkladů `asset_groups[]` s nadpisy (3–15, do 30 znaků), dlouhými nadpisy (1–5, do 90),
  popisky (2–5, do 90, aspoň jeden do 60), obrázky na šířku 1,91:1, čtverci a na výšku 4:5, volitelně videi z YouTube
  a tématy hledání (`search_themes`, nejvýš 25); logo, název firmy a barvy značky jdou ke kampani („pokyny pro značku“),
- vypnuté je všechno, co Google umí přidat sám a co rozhraní vypnout dovolí (`AUTOMATION`: vlastní texty, rozšíření
  cílové adresy, úpravy a výřezy obrázků, obrázky a videa stažená z webu, verze obrázků); **video sestavené Googlem
  z našich obrázků vypnout nejde** — zabrání mu jen vlastní video (YouTube, aspoň 10 s) v `videos`,
- kampaň se učí JEN ze zaplacených rezervací: vlastní cíl „MotoGo24 – jen zaplacená rezervace“ nad měřenou akcí
  „MotoGo24 – zaplacená rezervace (server)“ (co chybí, založí se ve stejném požadavku); proto ji `apply.js` nespustí,
  dokud není zapnuté Měření → „Zaplacené rezervace do Google Ads“,
- oblast výchozí celé Česko (Praha smí zůstat), sousední země a velká vzdálená města se vylučují vždy (výjimka jen
  `geo.keep`), vylučující slova na úrovni kampaně, vlastní značka seznamem účtu (`brandList.js`).
Tvar: `type: "pmax"`, `name`, `daily_budget_czk`, `final_url`, `geo`, `negatives`, `logo`, `business_name`,
`brand_colors: { main, accent }`, `asset_groups: [{ name, path1, path2, headlines, long_headlines, descriptions,
landscape, square, portrait, videos, search_themes }]`.

**Bannery** (`src/ads/displaySpec.js`, testy `test/adsDisplay.test.js`) — kampaň v obsahové síti s NAHRANÝMI bannery
(Google je ukáže přesně tak, jak jsou; nic neskládá): každý banner musí mít přesně jeden z rozměrů `BANNER_SIZES`
a nejvýš 150 kB; ruční cena za klik se stropem (`cpc_cap_czk`), omezení počtu zobrazení na člověka za den
(`frequency_per_day`, výchozí 5); **žádné mobilní aplikace** a vypnuté „optimalizované cílení“; bannery se ukazují
JEN vybraným lidem (`groups[].audience`: `visitors: true` = okruhy návštěvníků webu s aspoň 100 lidmi,
`search_terms` = lidé, kteří na Googlu hledali daná slova — vlastní okruh se založí sám; sestava bez okruhu se
nezaloží); odkaz každého banneru nese jeho název (`utm_content`) → Velín → Měření → „Který banner přivedl rezervace“.
Tvar: `type: "display"`, `name`, `daily_budget_czk`, `cpc_cap_czk`, `frequency_per_day`, `final_url`, `geo`,
`groups: [{ name, audience: { visitors, search_terms }, banners: [{ name, image }] }]`.

Podklady (obrázky, texty) a okruhy lidí se u obou typů založí PŘED kampaní (`googleExtras.js`) — v účtu po nich
zůstane jen knihovna podkladů, kampaň sama vzniká jedním nedělitelným požadavkem.

**Denní limit Googlu:** účet má úroveň přístupu Explorer = 2 880 operací přes rozhraní za den (počítá se každý
řádek zápisu i zkouška nanečisto; obnovuje se o půlnoci tichomořského času, asi v 9:00 našeho). Vyhledávací kampaň
z plánu stojí kolem 520 operací, Performance Max kolem 650, bannery kolem 230. Proto se před ostrým zápisem nedělá
zkouška nanečisto, zkouška `redo` = `build` (asi 280 operací) se nepouští v den zakládání a při vyčerpaném limitu

**Kontrola po založení** (`src/ads/buildsCheck.js`, workflow `redo` = `stav`, jen čte, asi 20 dotazů): zeptá se Googlu, jestli kampaně vedené ve Velínu jako založené existují a jsou pozastavené, a spočítá jejich obsah (sestavy, reklamy, slova, vylučující slova, sestavy bez obrázku, sady podkladů). Do protokolu jen počty.
dostane majitel ve Velínu větu „Google pro dnešek další zápisy nepřijímá…“ — v účtu se nic nezměnilo, stačí „Zkusit
znovu“ druhý den. Vyšší limit (Basic, 15 000 operací) se žádá v Google Ads → Nástroje → Centrum API.

## Facebook a Instagram ve správci kampaní (od 2026-12-28, SQL `20270101a`)

Přepínač Velín → Nastavení → Správce kampaní → „Facebook a Instagram — zapojit do správce kampaní“
(`mkt_settings.ads.meta_ads.enabled`, výchozí vypnuto) zařadí kampaně na Facebooku do stejného pravidelného
vyhodnocení jako Google Ads (úloha `ads_run`, stejné dny a hodiny): kde útrata přináší zaplacené rezervace
(vlastní měření `own_28d`), navrhne se přidat, kde ne, ubrat. Vlastní měsíční strop Facebooku
(`ads.meta_ads.monthly_cap_czk`; 150 000 Kč je cíl pro sedm poboček, pro dvě pobočky 43 000 Kč — nová pobočka =
nová kampaň s okruhem 80 km a strop + asi 21 500 Kč) hlídá `guard.js` NAVÍC k celkovým stropům; vylučující
slova Facebook nemá a kampaň bez rozpočtu na úrovni kampaně automat nespouští. Pravidelné vyhodnocení (Google Ads
i Facebook) začíná až od data `ads.run_from` (Velín → Nastavení → Správce kampaní, výchozí 2027-03-20); ruční
„Vyhodnotit teď“ běží kdykoli. **Postupný náběh rozpočtu** (`ads.ramp`, `src/ads/ramp.js`, `rampRun.js`): kampaň založená
z Velínu (Google i Facebook) vznikne s dnešním procentem plánovaného denního rozpočtu (výchozí kalendář: do 26. 3. 2027
10 %, od 27. 3. 20 %, od 1. 4. 50 %, od 1. 5. 100 %) a denní úloha `measure` jí rozpočet zvedá běžným návrhem změny —
jen při povoleném zápisu, vždy přes pojistky (krok nejvýš `max_change_pct`, stropy útraty). Dokud neplatí 100 %,
pojistka nepustí rozpočet nad plán × dnešní procento; snížení od správce kampaní zůstává zachované. Zápis jde přes edge
`mkt-admin` (akce `meta_ads`, soubor `ads.ts`) — token Meta zná jen server a ostrý zápis server pustí jen se
zapnutým zápisem, režimem jiným než „shadow“ a zapnutým Facebookem. Klient pracovníka: `src/ads/metaAds.js`.

**Nová kampaň na Facebooku** vzniká stejně jako u Google Ads z návrhu ve Velínu („Nové kampaně“), jen soubor
nese i obrázky: `{ "campaigns": [ … ], "images": { "klíč": "<obrázek v base64>" } }`. Velín obrázky uloží do
úložiště `marketing` (`ads/<otisk obsahu>.jpg`) a do návrhu zapíše adresu. Tvar kampaně: `platform: "meta_ads"`,
`name`, `daily_budget_czk`, `goal` (`purchase` = zaplacená rezervace, výchozí / `link_clicks`), `final_url`
(jen úvodní stránka), volitelně `account` (`act_…`, když má token víc účtů v korunách), `area`, `note`,
`adsets: [{ name, geo: { lat, lng, km ≤ 80 }, age: [od, do], gender: men | women | all,
audiences: { include: [čísla okruhů lidí], exclude: […] } }]`, `ads: [{ name (malá písmena, číslice,
pomlčky — podle něj se měří banner), text, headline, description, cta, image_feed, image_story }]`. Tlačítko reklamy
je vždy „Rezervovat“ (`cta` = `BOOK_TRAVEL`, výchozí; jiné než `BOOK_TRAVEL` / `BOOK_NOW` pojistka odmítne).
Pracovník (`src/ads/metaBuild.js`, pojistky `metaBuildSpec.js`, testy `test/metaBuild.test.js`) založí kampaň
**vždy pozastavenou** s denním rozpočtem na úrovni kampaně; v každé sestavě (jeden okruh — víc okruhů v jedné
Facebook odmítá) jsou všechny reklamy. Vždy: jen Česko (sousední země vyloučené), věk a pohlaví napevno
(`advantage_audience = 0`), výpis + příběhy + krátká videa s vlastním obrázkem pro výpis a pro příběhy,
odkaz `utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.name}}`. Když krok
po založení kampaně selže, rozdělaná kampaň se smaže (vše, nebo nic). Zkouška nanečisto: workflow `redo` =
`fb:build` (přístup, měřicí kód, stránka, Instagram, ověření kampaně — nic nezakládá, do protokolu jen ano / ne).

**Měření po bannerech:** web ukládá k návštěvě i `utm_content` (název reklamy), `mkt_attach_visit` ho zapíše
k rezervaci a pracovník stahuje útratu i po reklamách (`mkt_ad_snapshots` úroveň `ad`, edge pohled `ad_day`).
Velín → Měření → „Který banner přivedl rezervace“ (RPC `mkt_sources_ads`).

## Odkud přišly rezervace (bez cookies)

Web k rezervaci zapíše návštěvu téhož dne, která ji přivedla (`motogo-web-php/visitor_traffic.php` →
RPC `mkt_attach_visit` → `mkt_booking_sources`): označení kampaně z adresy odkazu (`utm_*`, u Google Ads
číslo kampaně) nebo odkud člověk přišel. Nic se neukládá do zařízení a Googlu se z toho nic neposílá —
je to jen přehled ve Velínu → Marketing → Měření („Odkud přišly rezervace“, RPC `mkt_sources_summary`).
Klik z dřívějšího dne se nepřiřadí (otisk návštěvníka se mění každý den).

## Obrázky, hlas a výslovnost
- `images.js`: ke každému záběru **klíčové snímky** — začátek (`image_path`), konec a u děje ve dvou fázích i prostředek (`meta.frames.mid|end = {prompt, path, check}`). Konec a prostředek vznikají úpravou začátku (`buildFramePrompt`, stejná kamera, místo i postavy) a procházejí stejnou kontrolou (`checkFrame`). Prostředí drží obrázek prázdného místa (`@scene`, bez postav) — hotový záběr se jako vzor jinému záběru nedává, generátor z něj kopíruje postoje i kompozici.
- `direct.js`: výtvarná příprava dílu — místa, jednoznačné zadání začátku, rozdíl konce / prostředku proti začátku, zadání pohybu (`meta.motion`) a návaznost záběrů (stejný směr jízdy, začátek navazuje na konec předchozího, vážné tváře).
- Video (`produce.js`, `kling.js`): Kling v režimu „image to video“ s klíčovými snímky (`first_frame` / `middle_frame` / `last_frame`) — drží se jich; starší režim „omni“ (`studio.video_mode = "omni"`) bere obrázek jen jako předlohu a obraz si přeskládá (díl 1: tři ze šesti záběrů začaly jinak). U hotového klipu se měří shoda prvního a posledního snímku se schválenými obrázky (`clipCheck.js`, `meta.clip_check`); nezačíná-li klip schváleným obrázkem, točí se jednou znovu.
- Druhý výrobce videa (`googleVideo.js`): Google Gemini Omni Flash (`gemini-omni-1.2-flash`, Gemini API — rozhraní Interactions; Veo v Gemini API Google 22. 10. 2026 vypnul). Zapíná se ve Velínu → Marketing → Nastavení → „Video vyrábí“ (`studio.video_provider = "google"`, výchozí Kling), nebo jen pro jeden díl příkazem `redo` = `video:1:google` (zapíše `mkt_episodes.script.video_provider` — díl se ho drží i při „Zkusit znovu“ a při přetáčení záběrů; zpět `video:1:kling`). Záběr = jedno volání: první přiložený obrázek je první snímek, druhý poslední (role se říkají slovy a pořadím; prostředek tento model nebere), 9:16, délka celé vteřiny 3–15, se dvěma snímky nejvýš 10. Kontrola shody klipu se schválenými obrázky platí stejně; když klip nezačne schváleným obrázkem, druhý pokus vynutí režim `image_to_video`. Video se doručuje jako soubor (`delivery: "uri"`), při odmítnutí vložené v odpovědi. Úlohy Googlu žijí jen v paměti běhu — po přerušení se záběr zadá znovu. Synchronizace rtů s Googlem neběží. Cena se počítá z délky (`studio.google_usd_per_s`, jinak ceník podle rozlišení). Model má vlastní pravidla obsahu a v EU nepřijímá obrázky s dětmi — odmítnutý záběr se ohlásí u záběru. Napsáno podle dokumentace (aistudio.google.com/docs/omni); se skutečným klíčem zatím nevyzkoušeno.
- Zvuk: zvuk z Klingu se použije jen v záběrech beze slov (`studio.clip_audio_volume`); pod řečí ne — Kling si k pohybu rtů vymýšlí vlastní, většinou anglickou řeč (`studio.clip_audio_dialogue = "keep"` vrátí staré chování).
- Formát seriálu (majitel 2026-12-26): skeče — Baba, moped a nejvýš jeden host, rodina v seriálu není (`seed/docs/DEJ-1-svet.md`). Host dílu = jednorázová postava nebo věc bez stálé předlohy: scenárista ji popíše ve `script.guests` (nejvýš dvě položky, typicky host a jeho stroj), při kreslení dostane vlastní kartu (`script.art.guests`, kontrola `checkGuest`) a ta se přikládá ke všem záběrům jako vzor — proto vypadá v celém dílu stejně. Host mluví jen s vyplněným „Výchozím hlasem“ (Studio). Postavy vyřazené z obsazení (`mkt_assets.active = false`) scenárista nedostane, rozepsaný díl s nimi ale dál počítá.
- Změna koncepce předloh: `redo` = `seed:update` přepíše texty ve Velínu těmi z repozitáře (dosavadní znění uloží do úložiště `backup/docs/`) a vyřadí postavy ze seznamu `RETIRED` v `src/seed.js`. Běžné „Načíst výchozí předlohy“ nic nepřepisuje.
- Kola: zadání videa i výtvarná příprava výslovně žádají, aby se jedoucímu vozidlu točila kola (u jedoucího vozidla jsou na snímku dráty rozmazané otáčením — kontrola to nebere jako vadu).
- Výběr hlasu z knihovny (hlavní cesta): Předlohy → postava → „Vybrat hlas z knihovny“ → jazyk (čeština, slovenština, angličtina, urdština, hindština) → muž / žena → seznam hlasů od nejpoužívanějšího, každý s hotovou ukázkou ElevenLabs. „Načíst hlasy z ElevenLabs“ zadá úlohu `voice` s `catalog: true` (`studio/voiceCatalog.js`): nic nenamlouvá a nic nestojí, pro každý jazyk uloží `voices/katalog-<jazyk>.json` v úložišti `marketing` (čeština až 300 hlasů na pohlaví, ostatní jazyky 100). „Použít“ nastaví hlas postavy (výška 0) a zadá ukázku s větou postavy (`sample: true`); hlas, který jde použít až po přidání do účtu, si ukázka do účtu přidá sama. Klíč ElevenLabs k tomu potřebuje oprávnění „Voices“ (čtení) — nastavuje se na elevenlabs.io/app/developers/api-keys; bez něj úloha skončí srozumitelnou chybou přímo ve výběru. Ručně: `redo` = `voices`. Bez tohoto oprávnění jde hlas vybrat přímo na webu ElevenLabs (elevenlabs.io/app/voice-library — hledání a filtry jazyk / pohlaví; hlas uložit tlačítkem „+“ do My Voices, tam ⋯ → „Copy voice ID“) a Voice ID vložit ve Velínu: Předlohy → postava → „Upravit“ → pole „Hlas“ → „Uložit“; uložení nového Voice ID samo zadá ukázku s větou postavy (totéž bez Velínu: `redo` = `voice:baba=<Voice ID>`) a u ručně vloženého hlasu se nepřebírá jméno ani ukázka hlasu předchozího.
- Výběr hlasu poslechem („konkurz“): Předlohy → postava → „Nabídnout vysoké hlasy na výběr“ (úloha `voice` s `audition: true`) najde v knihovně ElevenLabs několik vysokých komických hlasů bez ohledu na přízvuk, ke každému uloží ukázku a změřenou výšku v Hz (`mkt_assets.ext.voice_options`) — majitel si přehraje a zvolí „Použít“. Klíč ElevenLabs k tomu potřebuje oprávnění „Voices“ (čtení); bez něj jde Voice ID z elevenlabs.io vložit ručně do pole „Hlas“.
- Výška hlasu postavy: `mkt_assets.ext.voice_pitch` v půltónech (Předlohy → Výška hlasu; výchozí 0 — jen doladění, větší posun zní uměle), posun beze změny tempa (`pitch.js`, ffmpeg rubberband); po změně se hlas namluví znovu při další výrobě videa a ukázka hned (úloha `voice` s `sample: true`).
- `imageCheck.js`: nezávislá kontrola každého obrázku proti scénáři — nesedí → opravené zadání → znovu, nejvýš `studio.image_max_attempts` (výchozí 4); projde až obrázek se známkou aspoň `studio.image_min_score` (výchozí 8 z 10); majitel vidí u obrázku výsledek kontroly.
- Oprava obrázku, který neprošel: když kontrola řekne, že stačí změnit detail, další pokus **upraví nejlepší dosavadní obrázek** (`@prev`, `buildEditPrompt`), jinak se kreslí znovu podle opraveného zadání. Výsledek kontroly si u nevyhovujícího obrázku pamatuje návod na další kolo (`next`, `edit`, `next_prompt`), takže vrácený obrázek naváže tam, kde minulé kolo skončilo; přání majitele se podle povahy také provede úpravou současného obrázku.
- `openaiImage.js`: kreslíř obrázků (OpenAI GPT Image) — kreslí všechno, když je uložen `OPENAI_API_KEY`; jinak kreslí Kling. `studio.image_kling_attempts` (výchozí 0) = kolik prvních pokusů má zkusit Kling, `studio.image_second_engine = "off"` = jen Kling, `studio.openai_parallel` (výchozí 3) = kolik obrázků naráz. Odmítne-li OpenAI klíč nebo účet, běh dokreslí Kling.
- Ladění: Actions → Run workflow → `report` = číslo dílu vypíše scénář, zadání a cesty k obrázkům do protokolu běhu; `redo` = `1` (obrázky dílu 1, které neprošly kontrolou), `1:3,5` (vybrané) nebo `1:all` (celý díl znovu včetně výtvarné přípravy) je vrátí ke kreslení (bez seznamu se opravují i prostředky a konce, které neprošly; začátek, který prošel, zůstává); `video:1` vyrobí celé video dílu 1 znovu ze schválených obrázků (nová verze, dosavadní klipy zůstávají v úložišti; jen po chybě výroby nebo ve schvalování videa), `video:1:google` / `video:1:kling` totéž zvoleným výrobcem; `voice:baba` zařadí konkurz hlasů — jde to ve schvalování obrázků i videa, nic neschvaluje.
- Replika má dvě podoby: `text` do titulku a `say` pro hlas, psané česky tak, jak se to vysloví. Slovník `studio.say_dict` (Nastavení → Výslovnost, „slovo = výslovnost“) se použije vždy navrch.
- Délku dílu a zápis pro hlas hlídá kód (`hardIssues` v `context.js`), ne jen kontrola modelem.

## Vývoj
`npm ci && npm test` (sestřih se zkouší jen s nainstalovaným ffmpeg). Bez databáze nebo při vypnutém vypínači
`npm start` hned skončí. Napojení na cizí služby je psané podle dokumentace (12/2026); verze API: Graph v27.0,
Google Ads v26, Sklik Fénix v1, Kling 4.0.

**Trvalá pravidla majitele pro správce kampaní** jsou v `seed/ads/pravidla.md` (jedno pravidlo = řádek s odrážkou). Úloha `seed` (`redo` = `seed`, nebo Velín → Předlohy → „Načíst výchozí předlohy“) přidá do `mkt_ad_rules` ta, která tam chybí (`src/ads/rulesSeed.js`); existující nemění, vypnutá nezapíná. Pravidla dostává správce kampaní při každém vyhodnocení (`owner_rules`). Změněné pravidlo = nový řádek + dole „- NAHRAZENO: <staré znění>“ (seed staré znění ve Velínu vypne).

**Vyhodnocení kampaní dvakrát týdně** (úloha `ads_run`, dny a hodina `mkt_settings.ads.run_days` / `run_hour`, výchozí pondělí a čtvrtek; budí ji `mkt_tick`): stáhne stav, spočítá fakta (`src/ads/run.js`, `runFacts.js`) a nechá Claude napsat zprávu s doporučeními a návrhy (`runPrompt.js`). Vedle čísel reklamního systému dostává, jak kampaň čerpá denní rozpočet (`budget_use` — i podíl zobrazení ztracený kvůli rozpočtu) a kolik zaplacených rezervací z ní skutečně přišlo podle vlastního systému (`own_28d`, z `mkt_booking_sources`). Dokud žádná kampaň neběží a nic neutrácí, plánovaný běh skončí bez volání Claude. Každý návrh projde pojistkami (`guard.js`); co se provede bez schválení, určuje majitel ve Velínu (režim „Drobnosti sám“ + „Sám smí“: jen vylučující slova, nebo i rozpočty — `ads.auto_tier` 1 / 2). Spuštění a pozastavení kampaně čeká vždy na schválení.

**Vlastní značka vyloučená v celém účtu** (`src/ads/brandList.js`): tvary značky (`BRAND_WORDS`) patří do seznamu vylučujících slov na úrovni účtu — platí pro vyhledávání ve všech kampaních včetně Performance Max. Pracovník seznam před každým spuštěním kampaně (a po jejím založení) zkontroluje a chybějící tvary doplní; nic nemaže, zapisuje jen se zapnutým zápisem. Zkouška nanečisto je součástí `redo` = `build` (do protokolu jen počty). Vyhodnocení dostává i útratu podle dne v týdnu (`by_weekday`), aby poznalo klíčové dny; hodinu běhu jde nastavit pro každý den zvlášť (`ads.run_hours`, např. čtvrtek večer).

**Velká vzdálená města** (`src/ads/farCities.js`, majitel 2026-12-27): seznam měst mimo kraje s pobočkami. Každá zakládaná vyhledávací kampaň je vyloučí jako místo (`buildSpec.js`, stejně jako zahraničí; kampaň, která na město výslovně cílí, ho nevyloučí) a tvary jejich názvů jsou v témže seznamu vylučujících slov celého účtu jako vlastní značka — platí tedy i pro Performance Max. Zkouška `redo` = `build` ověří u Googlu i tato místa (do protokolu jen počty). Nová pobočka poblíž = město ze seznamu vyjmout; slovo ze seznamu v účtu se samo nemaže.

**Zaplacené rezervace do Google Ads** (`src/ads/conversions.js`, součást denní úlohy `measure`): web si se souhlasem s marketingovými cookies zapamatuje klik na reklamu (`motogo-web-php/js/mkt-click.js`, cookie `mg_adclick`) a připojí ho k rezervaci (RPC `mkt_attach_click` → `mkt_ad_clicks`); po zaplacení — i převodem — pošle pracovník Googlu klik, částku, čas a číslo rezervace přes Data Manager API (starší nahrávání přes Google Ads API Google novým napojením od 6/2026 nepovoluje). Žádné jméno, e-mail ani telefon. Výchozí stav vypnuto: zapíná majitel ve Velínu → Marketing → Měření (`mkt_settings.ads.conversions.enabled`); první běh založí v Google Ads vedlejší akci „MotoGo24 – zaplacená rezervace (server)“. Potřebuje servisní účet (`GOOGLE_ADS_SA_JSON`) a zapnuté „Data Manager API“ v jeho projektu Google Cloud. Zkouška nanečisto: `redo` = `conv` (nic nezakládá ani neposílá; do protokolu jen výsledek bez čísel).
