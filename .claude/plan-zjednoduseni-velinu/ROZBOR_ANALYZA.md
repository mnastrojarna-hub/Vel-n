# Analýza — rozbor (2026-12-29)

Zadání majitele: Analýza počítá z nepřesných, odhadovaných a nerelevantních dat; zpřesnit.

Zdroj: přečteno všech 27 souborů `velin/src/pages/analyza/`, `Statistics.jsx`, Dashboard, Finance → Přehled
a knihovny `lib/`. Značky: **✔** = zkontrolováno podruhé v kódu / ve snímku živé databáze, bez značky =
nalezeno průzkumem v kódu, **?** = podezření. Cesty jsou pod `velin/src/`.

## 1. Co v Analýze je (16 záložek)

Výkon poboček · Výkon motorek · Nájezd km · Kalkulace cen · Poptávka kategorií · Optimální flotila ·
Doporučení přesunů · Doporučení lokací · Zákazníci · Web funnel · App funnel · Návštěvnost · Aplikace ·
AI traffic · AI konverzace · Statistiky.

## 2. Hlavní vady

### Odhady vydávané za čísla
1. **Náklady a „zisk“ jsou všude konstanty.** Servis z tabulky kategorií (`lib/fleetCalc.js:2–36`), 2 Kč/km
   (`lib/priceCalc.js:25–39`) nebo 20 % pořizovací ceny (`pages/analyza/DoporuceniPresunu.jsx:118`);
   marketing = pevných 15 % tržeb. Skutečná data přitom existují: náklady servisu v servisní knize
   (`maintenance_log.cost / invoiced_amount`) a útrata reklamy (`mkt_ad_snapshots`).
2. **Kalkulace cen zahazuje skutečná data.** Půjčené dny mimo 40–80 nahradí číslem 60, km/den mimo
   100–400 číslem 250 (`lib/priceCalc.js:148–151, 171–174`). Upravené parametry se neukládají.
3. **Optimální flotila, Doporučení lokací (kalkulátor nové pobočky), sezónní přesuny** stojí jen na
   tabulkách konstant (vytížení 0,20–0,82 podle typu lokality, natvrdo 8 „slotů“).
4. **Doporučení přesunů → „Naplánovat“ nic neplánuje** ✔ — zapíše jen do paměti prohlížeče
   (`DoporuceniPresunu.jsx:49–67`); na jiném počítači není vidět.

### Špatné výpočty
5. **Vytížení má špatný jmenovatel** ✔ — natvrdo 365 dní i pro „Celkem“ (`VykonMotorek.jsx:92–94, 119`),
   kategorie dělí dnešním počtem motorek včetně vyřazených (`PoptavkaKategorii.jsx:61, 68`). Nikde se
   neodečítá zimní uzavírka ani dny v servisu. Čitatel = dny rezervací **vytvořených** v období.
6. **Tři definice tržeb v jedné sekci** ✔ — pobočky = zaplacené reserved / active / completed
   (`VykonPobocek.jsx:94`), motorky = jen completed (`VykonMotorek.jsx:79`), Statistiky „Top 5“ = vše
   zaplacené za celou dobu. Součet motorek nedá obrat poboček.
7. **Výkon poboček míchá období**: obrat podle data vytvoření rezervace, obsazenost podle dnů pronájmu;
   „odhad zisku“ bere jinou tržbu než sloupec Obrat (`VykonPobocek.jsx:108, 122`).
8. **Výpůjčky jen výbavy** nezná žádný soubor Analýzy (`booking_kind`). Do obratu vstupují, do moto-dnů ne;
   ve dnech týdne jsou „Bez kategorie“.
9. **„Najeto za půjčení“** = rozdíl dvou po sobě jdoucích předávacích čtení téže motorky → zákazníkovi se
   přičtou i km mezi výpůjčkami (přesun, servis); poslední výpůjčka km nemá. Číslo je měřené, ale
   přisouzené jinému. Správně: km při vrácení − km při převzetí téže rezervace.
10. **Hranice měsíců posunuté o den** ✔ — **OPRAVENO 2026-12-29** (`OPRAVENO.md`) (prohlížeč v pražském čase): Statistiky „Tržby vs. náklady“
    berou prosinec jako 30. 11.–30. 12. (`statistics/RevenueChart.jsx:21–22`); ve Financích → Přehled má
    graf **výdaje vždy 0**, protože okno měsíce vyjde prázdné (`pages/Finance.jsx:219, 238–240`).
11. **Statistiky „Tržby vs. náklady“** čtou účetní záznamy, o kterých Dashboard i Finance samy píší, že
    příjmy neplní spolehlivě; vratky se přičítají kladně (`RevenueChart.jsx:38–39`).
12. **Finance → Přehled**: dotaz na doklady bez stránkování (`Finance.jsx:107`) — nad 1 000 dokladů vrátí
    jen část; přepínač období na čísla nemá vliv (`FinancePrehledTab.jsx:29`).

### Mrtvé nebo prázdné
13. **Zákazníci → karta „Mobilní aplikace“** ✔ volala funkci `get_app_installation_stats`, která je z
    databáze odstraněná od 2026-06-24 (nahradila ji `get_app_install_stats` v záložce Aplikace) → karta se
    půl roku neukázala. **Odstraněno 2026-12-29.**
14. **Zákazníci**: načítaly se doklady typu „issued“ (starý typ), ale výsledek se nikde nepoužil ✔ —
    zbytečný dotaz, **odstraněno 2026-12-29**. „Zákazníků celkem“ počítá i testovací profily; „noví / vracející se“
    počítá rezervace, ne lidi; rezervace bez zdroje = „app“.
15. **Návštěvnost**: co není web, je „app“; konverze dělí rezervace všech domén návštěvníky jedné domény.
16. **AI konverzace**: čísla nahoře z nejvýš 500 načtených řádků.
17. Stejné vzorce jsou podruhé v edge funkci AI Copilota (`supabase/functions/ai-copilot/tools-analytics.ts`)
    → asistent může odpovídat jinak než obrazovka.

## 3. Rozpory s ostatními částmi Velínu

Jsou v `ROZPORY.md` (tržby — 6 definic, vytížení — 6 vzorců, zisk — 4, zdroj rezervace — 3, návštěvy
webu — 2, dny pronájmu — 2, instalace appky — 2).

## 4. Natvrdo zadaná čísla (výběr)

- `lib/fleetCalc.js`: přirážka 1,20; marketing 15 %; fixní 3 000 Kč/motorku; pro 11 kategorií denní sazba
  800–2 100 Kč, servis 8 000–25 000 Kč × 2–3 ročně, pojištění + mytí 5 000–13 000 Kč, pořizovací cena
  30 000–220 000 Kč; vzorová flotila 8 motorek.
- `lib/priceCalc.js`: 2 Kč/km, pojištění 13 000, návratnost 2 roky, marže 25 %, sezóna 4–10, 60 půjčených
  dní, 250 km/den; koeficienty dnů Po 1 / Út, St 0,8 / Čt 0,9 / Pá 1 / So 1,2 / Ne 1,1.
- Prahy doporučení: 0,60 / 0,75 / 0,50 / 0,80; vyřazení pod 0,40; VIP od 20 000 Kč nebo 5 rezervací;
  „účetní rok“ duben–březen (`TimePeriodSelector.jsx:5–8`).

## 5. Cílový stav

**Zásada:** v Analýze je jen to, co se dá spočítat ze skutečných záznamů. Co je odhad, je buď pryč, nebo
je jako odhad viditelně označené a oddělené.

1. **Jedna definice tržby, vytížení a dnů pronájmu pro celý Velín** — jedna knihovna / jedna funkce
   v databázi, kterou čtou Analýza, Dashboard, Finance, Marketing → Měření, report i AI Copilot.
   (Přesné znění definic = otázky A1–A3 v `OTAZKY.md`.)
2. **Vytížení** = půjčené dny / dny, kdy motorka mohla jezdit (bez zimní uzavírky, bez dnů v servisu,
   od data pořízení do vyřazení).
3. **Zisk** jen ze skutečných čísel: tržby − servis ze servisní knihy − útrata reklamy z Marketingu.
   Kde čísla nejsou, zisk se neukáže (žádné dopočítávání).
4. **Km** jen ze stavů tachometru téže rezervace; km mimo výpůjčky zvlášť („přesuny a servis“).
5. **Zdroje rezervací a návštěvnost** přebírá Marketing → Měření (přesnější data). V Analýze zůstane odkaz.
6. **Záložky 16 → 6–7**: Pobočky · Motorky · Nájezd km · Zákazníci · Ceník · (Aplikace a AI — technický
   přehled, spíš pod Nastavení). Zrušit: Statistiky (duplicita nad nespolehlivým zdrojem), Web funnel,
   App funnel a Návštěvnost (→ Marketing). Plánovací záložky (Optimální flotila, Doporučení lokací,
   Doporučení přesunů) podle rozhodnutí majitele (A5).
7. **Opravy bez rozhodování** (jdou hned): hranice měsíců, stránkování dokladů, graf výdajů ve Financích,
   mrtvý dotaz na faktury, karta appky, testovací profily v počtech, výbava v Analýze zvlášť.
