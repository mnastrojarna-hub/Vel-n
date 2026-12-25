# Zadání pro rešerši (tlačítko Research v Claude)

Rešerše se hodí na věci, které se mění každý měsíc a z repa je nelze ověřit: nabídka
služeb, ceny, pravidla sítí. Výsledek vlož do další session k tomuto plánu.
Tři samostatné rešerše; první je nejdůležitější.

## 1 — Výroba videa

Rozhodnuto 2026-12-23: video Kling AI, záloha Google Flow. Rešerši zaměřit na ně:
oficiální ceník API Klingu, držení postavy podle referencí, sladění rtů u kreslené
tváře, podmínky komerčního užití; totéž pro Google Flow.

> Stavím automatickou linku na kreslený 2D seriál se stálou postavou (svislé video 9:16,
> díly 30–45 s složené ze záběrů po 5–8 s). Linka běží bez člověka přes API.
> Zjisti k dnešnímu dni:
> 1. Které služby pro generování videa a obrázků mají **oficiální veřejné API** a umí
>    držet stejnou postavu pomocí referenčních obrázků a rozhýbat hotový snímek
>    (image-to-video). U každé: cena za sekundu nebo za snímek, největší délka záběru,
>    podpora 9:16, podmínky komerčního užití, omezení obsahu.
> 2. Má Midjourney oficiální API pro obrázky a video? Pokud ne, co říkají jeho podmínky
>    o automatizaci. A co přesně umí GPT-6.3 Astra od OpenAI při tvorbě videa přes API
>    (držení postavy podle referenčních obrázků, česká řeč, cena, pravidla obsahu)?
> 3. Osvědčený postup pro konzistenci kreslené postavy napříč desítkami dílů.
> 4. ElevenLabs: kvalita češtiny, který model, časové značky pro titulky, cena za minutu,
>    komerční licence. Postava má mluvit česky s výrazným jihoasijským přízvukem — jak
>    toho spolehlivě dosáhnout (hlas z nahrávky herce, převod hlasu, popis hlasu)?
> Doporuč dvě nejlepší kombinace (obrázek + video) a odhadni cenu jednoho dílu včetně
> tří opakování každého záběru. U každého tvrzení uveď zdroj a datum.

## 2 — Zveřejňování přes API

> Chci z vlastního systému automaticky zveřejňovat krátká svislá videa na Instagram
> (Reels), stránku na Facebooku a YouTube (Shorts) pro jednu vlastní firmu.
> Zjisti k dnešnímu dni:
> 1. Instagram a Facebook: přesný postup přes Graph API, potřebná oprávnění, jestli pro
>    vlastní účty stačí přístup bez schvalování aplikace (App Review), typy tokenů a
>    jejich platnost (token systémového uživatele), denní limity, plánování na čas.
> 2. YouTube Data API: nahrání a plánování (`publishAt`), kvóty, omezení neověřených
>    projektů (videa uzamčená jako soukromá) a jak a jak dlouho probíhá audit.
> 3. Povinné označování obsahu vytvořeného umělou inteligencí u kresleného, zjevně
>    nerealistického obsahu: pravidla Mety a YouTube, evropský akt o umělé inteligenci
>    (článek 50) — co platí pro provozovatele v Česku.
> 4. Čtení statistik (zhlédnutí, dokoukanost) a komentářů přes API.
> U každého tvrzení uveď zdroj a datum.

## 3 — Reklamní systémy a měření

> Půjčovna motorek v Česku (malé objemy, 10–40 rezervací měsíčně, silná sezónnost) chce
> řídit Google Ads a Sklik automatem nad vlastními daty o tržbách.
> Zjisti k dnešnímu dni:
> 1. Google Ads API: úrovně přístupu developer tokenu, lhůty schválení, limity; co umí
>    oficiální Google Ads MCP server (čtení / zápis).
> 2. Sklik API: aktuální verze, co umí (kampaně, statistiky, hledané výrazy, zápis
>    změn, nahrání konverzí mimo web).
> 3. Nahrávání konverzí z vlastního systému do Google Ads (offline import, rozšířené
>    konverze, režim souhlasu v2): požadavky, co lze bez souhlasu a co ne.
> 4. Právní rámec v Česku pro měření zdroje návštěvy bez souhlasu s cookies:
>    serverové souhrnné měření bez ukládání do zařízení — stanoviska ÚOOÚ a praxe.
> 5. Osvědčené postupy měření přírůstku reklamy při malém objemu (pokusy podle regionů,
>    střídání v čase) — konkrétní návody, ne obecné rady.
> U každého tvrzení uveď zdroj a datum.
