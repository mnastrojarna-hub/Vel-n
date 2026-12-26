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

Místo servisního účtu jde Google Ads připojit trojicí `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_REFRESH_TOKEN` (přihlášení Google účtem, OAuth) — cesta pro účty, kde zásady organizace nedovolí vytvořit klíč servisního účtu nebo přidat jeho e-mail do Google Ads. Postup: v Google Cloud (stejný projekt se schváleným Google Ads API) vytvořit „OAuth client ID“ typu **Web application**, do „Authorized redirect URIs“ dát adresu, kterou ukáže Velín (`<adresa Velínu>/marketing`), a aplikaci na „OAuth consent screen“ zveřejnit („Publish app“ — v režimu Testing přihlášení po 7 dnech vyprší; typ Internal zveřejňovat netřeba). Pak Velín → Marketing → Nastavení → „Google Ads — přihlášení Google účtem“ (`MktGoogleAdsLogin.jsx`, jen superadmin): Client ID → přihlášení u Googlu účtem s přístupem do Google Ads → Client secret → Velín vydá tři hodnoty ke zkopírování do GitHub Secrets. Výměna probíhá jen v prohlížeči (Google ji z prohlížeče dovoluje), Velín ani server nic neukládají.

### B) Supabase → Edge Functions → Secrets
| Secret | K čemu | Kde ho vzít |
|---|---|---|
| `MKT_GITHUB_TOKEN` | tlačítka ve Velínu spustí práci hned; bez něj se čeká na plán GitHubu (2× za hodinu, ale se zpožděním i hodin; ručně jde spustit v Actions → „Marketing — pracovník“ → Run workflow) | GitHub → Settings → Developer settings → Fine-grained tokens: jen repozitář Vel-n, oprávnění **Actions: Read and write** |
| `MKT_META_TOKEN` | Instagram + Facebook | Meta Business Suite → Uživatelé systému → token s oprávněními `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`; uživateli přiřadit stránku i Instagram |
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
