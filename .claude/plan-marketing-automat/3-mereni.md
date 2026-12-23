# 3 — Měření: co opravdu vydělává

## Problém

- Google a Sklik vidí jen návštěvníky, kteří potvrdili cookies. Ostatní rezervace
  vypadají jako „přímá návštěva“.
- Velín vidí všechny rezervace a tržby, ale neví, odkud zákazník přišel.
- Sezóna a počasí mění poptávku několikanásobně. Stejná kampaň má v dubnu 10 rezervací
  a v červenci 40, aniž by byla lepší.
- Objemy jsou malé, takže náhoda hraje velkou roli.

Řešení má čtyři vrstvy. Každá další je méně přesná, ale pokrývá víc.

## Vrstva 1 — přímé přiřazení (kde zdroj známe)

| Opatření | Co dá | Poznámka |
|---|---|---|
| **Zdroj u rezervace** — při vstupu na web uložit na serveru první zdroj (UTM, referrer, vstupní stránka, identifikátor prokliku) a zapsat ho k rezervaci | zdroj u každé rezervace z webu | web už má `visitor_log` bez cookies; chybí vazba na rezervaci |
| **Zpětné nahrání konverzí** do Google Ads a Skliku s hodnotou; storno jako oprava | nabízení Googlu se učí na tržbách | jen u návštěvníků se souhlasem |
| **Rozšířené konverze** (otisk e-mailu) | víc spárovaných konverzí | jen se souhlasem |
| **Otázka „Kde jste se o nás dozvěděli?“** — jedno klepnutí, nepovinná, **jen po první rezervaci zákazníka, který u nás dosud žádnou neměl** (registrace bez rezervace nevadí); zobrazí se jednou | zachytí i neměřené a sociální sítě | schváleno majitelem 2026-12-23; o zobrazení rozhoduje server; nejdřív web, appka až s výslovnou výjimkou z pravidla „jen vzhled“ |
| **Kód a odkaz pro sítě** — odkaz v profilu s UTM, slevový kód zmíněný ve videu | přímá vazba video → rezervace | slevové kódy už existují |

Rozhodnutí majitele 2026-12-23: zdroj návštěvy měřit interně i bez souhlasu
s cookies. Provedení, které se dá obhájit:

- jen na serveru — do zařízení návštěvníka se kvůli tomu nic neukládá;
- jen hrubý zdroj (UTM, doména odkazu, vstupní stránka), zapsaný k rezervaci;
- jedna věta v zásadách ochrany údajů, že vyhodnocujeme, odkud rezervace přicházejí;
- **data neopouštějí náš systém.** Do Googlu, Skliku a Mety se posílají jen konverze
  návštěvníků se souhlasem. To vyžadují i podmínky Googlu a jejich porušení ohrožuje
  reklamní účet — tahle hranice bude natvrdo v kódu.

## Vrstva 2 — očekávaná poptávka (srovnání dubna s červencem)

Denní model: kolik rezervací (a jaké tržby) by přišlo **bez ohledu na reklamu**.

Vstupy:
- sezónní křivka (den v roce) a den v týdnu, svátky, prázdniny, dlouhé víkendy
- meziroční trend (růst firmy, nová pobočka)
- **předpověď počasí v den, kdy se rezervuje**, pro hlavní spádové oblasti
  (lidé rezervují, když předpověď vypadá dobře) + skutečné počasí
- ceny, akce, Slevomat
- volná kapacita (viz pasti)

Výstup: očekávaný počet a pásmo nejistoty na každý den. Hlavní ukazatel je
**skutečnost ÷ očekávání**. Hodnota 1,3 v dubnu a 1,0 v červenci říká, že dubnová
kampaň byla lepší, i když měla méně rezervací.

Data: historie rezervací z Velína (zjistit, kolik sezón je k dispozici — čím víc, tím
užší pásmo); počasí z veřejné služby s historií i předpovědí (kandidát Open-Meteo,
ověřit podmínky pro komerční užití). Model počítá pracovník v Pythonu jednou denně;
začít jednoduše (sezónní index × den v týdnu × vliv počasí), složitější až když
jednoduchý nestačí.

## Vrstva 3 — pokusy (jediná cesta k přírůstku)

Souvislost není příčina. Co reklama opravdu přidala, ukáže jen pokus:

- **Podle krajů:** kampaň běží jen v části krajů, zbytek je kontrola; rezervace se dělí
  podle bydliště zákazníka nebo místa přistavení.
- **Střídání v čase:** týden zapnuto, týden vypnuto, několik kol. Hodí se na kampaň
  na vlastní název a na jednotlivé menší kampaně.
- **Rozpočtové pulzy:** krátké zvýšení a sledování odezvy proti očekávání.

Pravidla: jeden pokus na kampaň najednou, délka a ukazatel určené předem, během pokusu
se do kampaně nesahá. Pokusy navrhuje správce, schvaluje majitel.

## Vrstva 4 — model mixu kanálů (později)

Týdenní model: rezervace vysvětlené útratou po kanálech (se zpožděním a dozníváním),
zveřejněnými videi a očekávanou poptávkou. Smysl má až po sezóně, ve které se útrata
záměrně měnila (pokusy z vrstvy 3 mu dodají data). Do té doby jen orientačně.

## Malá čísla — jak se s nimi vyrovnat

1. **Dřívější signály s větším objemem:** návštěvy, spočítaná cena (událost `calc` se už
   sbírá), zahájená rezervace, výběr termínu. Kampaň, která nepřivede ani kalkulace,
   nepřivede ani rezervace — a to je vidět dřív.
2. **Sdružování:** hodnotit témata a skupiny kampaní, ne jednotlivá slova.
3. **Odhad s nejistotou:** u každého čísla pásmo; správce vidí „přínos 0,8–2,1“, ne „1,4“.
4. **Rozhodování podle jistoty:** velký krok jen při silném signálu, jinak malé kroky
   nebo pokus. Lepší neudělat nic než přeřídit podle náhody.
5. **Dlouhá okna** a učení z minulých sezón.

## Pasti, které systém musí znát

- **Kapacita:** když je vyprodáno, reklama nemá co prodat a výsledek vypadá špatně.
  Sledovat „ztracenou poptávku“ — hledání termínu, na který nebylo nic volného.
- **Zpoždění:** rezervuje se dny až týdny předem. Reklamu hodnotit podle dne vytvoření
  rezervace, tržbu podle dne jízdy.
- **Vracející se zákazníci:** nepřičítat reklamě; hlavní cíl je nový zákazník.
- **Jiné kanály:** Slevomat, poukazy, předplatné, výbava — počítat zvlášť.
- **Storna a změny rezervací:** počítat čistou tržbu po stornech.
- **Jednorázové vlivy:** video, které se rozšířilo, zmínka v médiích, změna cen nebo
  webu, výpadek. Vést kalendář událostí, aby je model nepřipsal kampani.
- **Dvojí započtení:** rezervace patří jednomu zdroji; pořadí důvěry: kód ve videu /
  přímý proklik → odpověď zákazníka → odhad z modelu.

## Hlavní ukazatele

1. **Přírůstková marže na 1 Kč reklamy** — s pásmem nejistoty. Nahrazuje „ROAS podle
   Googlu“.
2. **Náklad na rezervaci nového zákazníka.**
3. **Skutečnost ÷ očekávání** po dnech a týdnech.
4. **Vytížení volné kapacity** v příštích 14 a 30 dnech.

K marži je potřeba jednoduchý odhad proměnných nákladů na výpůjčku — doplní majitel.

## Velín → Marketing → Měření

- Graf: skutečné rezervace proti očekávání s pásmem; značky kampaní, videí a událostí.
- Tabulka zdrojů: přímo přiřazeno / odpověď zákazníka / odhad / neznámé.
- Přehled pokusů a jejich výsledků.
- Kalendář událostí (ručně i automaticky).

## Tabulky (návrh)

`mkt_booking_source` (zdroj rezervace a jak byl zjištěn), `mkt_daily_facts` (denní
čísla: návštěvy, kalkulace, rezervace, tržby, útrata po kanálech), `mkt_weather_daily`
(předpověď i skutečnost), `mkt_baseline` (očekávání a pásmo), `mkt_capacity_daily`
(volná kapacita a ztracená poptávka), `mkt_experiments`, `mkt_events`.

Zdroj rezervace zapisuje výhradně server (stejný princip jako sloupce předplatného).
