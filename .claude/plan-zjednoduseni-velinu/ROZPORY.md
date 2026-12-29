# Rozpory — kde dvě místa Velínu říkají o téže věci něco jiného (2026-12-29)

Zadání majitele: najít místa, kde jedna obrazovka ukazuje jednu informaci a druhá protichůdnou.

Značky: **✔** = zkontrolováno podruhé v kódu / ve snímku živé databáze, bez značky = nalezeno průzkumem
v kódu, **?** = podezření (ověřit v běžícím Velínu). Závažnost: **A** = vede k chybnému rozhodnutí nebo
penězům, **B** = mate, **C** = kosmetika. Cesty pod `velin/src/`, `P/` = `pages/`, `C/` = `components/`.

Příčina je skoro vždy stejná: **stejné číslo si každá obrazovka počítá sama** (v prohlížeči, vlastním
dotazem, s vlastním filtrem). Oprava je proto vždy stejného druhu: jedno místo výpočtu, ostatní z něj čtou.

## 1. Servis

| # | Záv. | Co | Kde |
|---|---|---|---|
| S1 | A ✔ | „Kdy je další servis“ — 5 výpočtů: Servis (databáze), Flotila → detail → Info (vlastní odhad v prohlížeči), Flotila → seznam „Další servis“ (sloupec, který nikdo neplní — u všech 27 motorek prázdný), AI Copilot (50 km/den), automatické objednávky dílů (odhad z roku výroby) | `ROZBOR_SERVIS.md` §3 |
| S2 | A ✔ | Flotila → Info: plán bez km vyjde vždy „PO TERMÍNU“, v Servisu může být v pořádku | `P/FleetDetailServiceCard.jsx:120–134` |
| S3 | A ✔ | „Vše v pořádku k dnešku“: potvrzovací okno slibuje, že plány blížící se podle skutečného záznamu a budoucí ruční termíny zůstanou — živá databáze je přepíše také (běží starší verze funkce) | `C/fleet/ServicePlanCard.jsx`, `P/service/ServiceSchedule.jsx:67` × živá `service_plan_accept_state` |
| S4 | A ✔ | Totéž tlačítko: obrazovka ho ukáže jen majiteli, ale živá databáze akci dovolí každému účtu Velínu (repo a dokumentace říkají „jen majitel“) | tamtéž |
| S5 | B ✔ | „Pravidelný servis“: „systém automaticky naplánuje servisy“ — nic se neplánuje; volby „po X rezervacích“ a „dny v týdnu“ nikdo nečte | `P/service/ScheduleServiceForms.jsx:39–57` |
| S6 | B | Dashboard „motorek v servisu“ = stav motorky; Servis „otevřených záznamů“ = záznamy — v zimě (22 motorek ve stavu servis) se čísla rozcházejí | `P/Dashboard.jsx:166`, `P/Service.jsx:33–34` |

## 2. Peníze, vytížení, zákazníci (Analýza × Dashboard × Finance × Marketing)

| # | Záv. | Co | Kde |
|---|---|---|---|
| P1 | A ✔ | **Tržby — 6 definic.** Dashboard a Finance: doklady podle data vystavení. Statistiky: účetní záznamy. Výkon poboček: cena rezervací podle data vytvoření. Výkon motorek: jen dokončené. Návštěvnost: bez předplatného. Marketing → Měření: podle stavu platby, **včetně zrušených**, bez vrácených | `P/Dashboard.jsx:133`, `P/Finance.jsx:177`, `P/statistics/RevenueChart.jsx:38`, `P/analyza/VykonPobocek.jsx:94`, `VykonMotorek.jsx:79`, `Navstevnost.jsx:105–121`, SQL `20261228b:61–85` |
| P2 | A ✔ | **Vytížení — 6 vzorců**: moto-dny v okně · dny / 365 · dnešní počet × 365 · posledních 365 dní · okamžitý poměr na Dashboardu · dny na aktuální pobočce | `VykonPobocek.jsx:118`, `VykonMotorek.jsx:119`, `PoptavkaKategorii.jsx:68`, `statistics/FleetCharts.jsx:81`, `Dashboard.jsx:115`, `DoporuceniPresunu.jsx:116` |
| P3 | A | **Zisk — 4 výpočty**: tabulka konstant · 20 % pořizovací ceny · doklady − výdaje · report se skutečným servisem | `lib/branchFleet.js:185`, `DoporuceniPresunu.jsx:118`, `Dashboard.jsx:183`, edge `generate-report` |
| P4 | A ✔ | **OPRAVENO** — **Finance → Přehled**: dlaždice měsíčních nákladů má hodnotu, graf pod ní výdaje vždy 0 | `P/Finance.jsx:164` × `:238–240` |
| P5 | A | **„Zaplacené rezervace“ v Marketingu**: dlaždice = vše kromě nezaplacených (i vrácené a zrušené); sloupec o blok níž = jen zaplaceno a částečně vráceno; Analýza = nezrušené včetně vrácených | SQL `20261226i:19`, `20261228b:77`, `lib/revenueUtils.js:41–48` |
| P6 | B ✔ | **Období v Marketingu**: nahoře 30 dní / 3 měsíce / rok, bloky pod tím 30 / 30 / 90, Kampaně pevně 28 dní, Přehled kalendářní měsíc — součty nejdou porovnat | `P/marketing/MktMeasure.jsx:17`, `MktSources.jsx:19`, `MktSourcesAds.jsx:13`, `MktHeardFrom.jsx:17`, `MktAds.jsx:56` |
| P7 | B | **Útrata za reklamu — 3 výpočty** (dlaždice z denních čísel × živě po stránkách × jeden dotaz s omezením řádků) | `marketing-worker/src/measure.js:38`, `P/marketing/mktApi.js:142–156` |
| P8 | B | **Zdroj rezervace**: Analýza jen web / app (bez zdroje = „app“) × Marketing: Google, Seznam, Facebook, přímo… × „Odkud o nás víte“ | `AnalyzaZakazniku.jsx:138`, `MktSources.jsx`, `MktHeardFrom.jsx` |
| P9 | B | **Náklady na marketing**: Analýza pevných 15 % tržeb × Měření skutečná útrata | `lib/fleetCalc.js:4, 50` × `MktMeasure.jsx:88` |
| P10 | B | **Dny pronájmu**: včetně obou dnů × bez přičtení dne (třídenní výpůjčka = 3, nebo 2) | `lib/rentalDays.js` × `lib/fleetCalc.js:42` |
| P11 | B | **Návštěvy webu** dvěma funkcemi; **instalace appky** dvěma zdroji; **počet zákazníků** s testovacími × bez | `Navstevnost.jsx`, Web funnel, `AnalyzaZakazniku.jsx:52, 83` |
| P12 | B | **Rozpočet výroby videí**: pruh v Přehledu nepočítá úlohy kampaní, pojistka je sčítá → výroba se zastaví, i když pruh ukazuje rezervu. Cena vyhodnocení jednou v Kč, jednou v $ | `mktApi.js:71`, `marketing-worker/src/studio/common.js:13`, `MktAds.jsx:116` |

## 3. Marketing — kampaně

| # | Záv. | Co | Kde |
|---|---|---|---|
| M1 | A ✔ | **Strop 0 Kč**: obrazovka píše „stropy 0 Kč denně / 0 Kč měsíčně“, pojistka bere 0 jako „bez stropu“ | `P/marketing/MktAds.jsx:85, 92` × `marketing-worker/src/ads/guard.js:48–55` |
| M2 | A | **Spuštěná kampaň** se v „Nových kampaních“ dál ukazuje „je pozastavená“ + „Spustit kampaň“; tabulka 28 dní ji ukáže jako běžící | `MktBuilds.jsx:132, 139` × `MktAds.jsx:133` |
| M3 | B | **Hlášky „zařazeno“, které neplatí**: druhá úloha stejného druhu se nezařadí, obrazovka přesto napíše „zařazena“; při vypnutém Marketingu jdou stisknout tlačítka, jejichž úloha nepoběží („Právě se stahuje…“ bez konce) | `MktAdsArchive.jsx:42–50`, `MktMetaMedia.jsx:21–41`, `MktSourcesExport.jsx:37` |
| M4 | B | **„Čeká na vás“**: Přehled počítá i schválené díly a chyby, Videa je v „Ke schválení“ nemají; návrhy nových kampaní Přehled nezná („Nic nečeká.“ vedle odznaku „návrhy čekají“) | `MktOverview.jsx:22–26`, `MktVideos.jsx:11–14`, `MktBuilds.jsx:116` |
| M5 | B | **Díl × příspěvky**: selžou-li všechny sítě, díl zůstane „Naplánováno“ s datem v minulosti, Příspěvky ukazují „Chyba“ | edge `mkt-publish/run.ts:79–86`, `MktVideos.jsx:82` |
| M6 | C | Stav a druh kampaně: vše, co neběží, je „pozastavená“ (i odstraněné); Performance Max se ukáže syrovým textem | `MktAds.jsx:20, 134` |

## 4. Pobočky a samoobsluha

| # | Záv. | Co | Kde |
|---|---|---|---|
| B1 | A ✔ | **Restart jednotky — dvě tlačítka, dvě chování**: „Reboot RPi“ restartuje hned; „Restart OS“ čeká, až v boxu nikdo není. „Restart služby“ (viditelný vždy) ukončí program okamžitě | `P/BranchRpiZones.jsx:276–285`, `P/FleetUpdatesParts.jsx:84`, `raspberry/motogo-box/motogo_box/commands.py:361–378` |
| B2 | A ✔ | **Otevřeno × uzavírka**: seznam a detail svítí „Otevřená — Nonstop“ jen podle přepínače; záložka Zavírací období současně hlásí „Zavřeno teď“. „Dnes“ se tam bere podle UTC | `P/Branches.jsx:339–350` × `P/BranchClosures.jsx:24, 200` |
| B3 | A | **Výdej až od 12:00**: detail rezervace ukáže, že kiosk kód přijme až od 12:00; záložka pobočky tentýž kód vede jako aktivní a odeslaný | `P/booking/DetailTabSections.jsx:222, 252` × `P/BranchDoorCodes.jsx` |
| B4 | B | **Kdy vzniká kód**: text „při změně rezervace na aktivní“ × logika téhož souboru „od potvrzení“ | `P/BranchDoorCodes.jsx:196, 260` × `:75–78` |
| B5 | B | **„Aktivní kódy (N)“** nezahrnují krátkodobé kódy ani servisní hesla → „Žádné aktivní kódy“, a platný kód přesto otevře | `P/BranchDoorCodes.jsx` × `P/booking/TempCodesList.jsx` |
| B6 | B | **Stav jednotky**: „Nespárováno“ × „Offline“ na téže záložce; karta aktualizací počítá připojení jen při načtení, Samoobsluha po 15 s | `P/BranchRpiZones.jsx:169`, `P/BranchSelfService.jsx:483`, `P/FleetUpdates.jsx:48` |
| B7 | B | **OPRAVENO** — **Stav motorky**: v detailu pobočky Dostupná / Pronajatá / Nedostupná / Vyřazena; ve Flotile a rezervaci Aktivní / Dočasně vyřazena / Trvale vyřazena | `P/BranchDetailModal.jsx:126–132` × `C/ui/StatusBadge.jsx:5–8` |
| B8 | B | **Počet rezervací pobočky**: seznam počítá active + reserved + pending podle pobočky rezervace; „bez kódů“ jen active + reserved podle pobočky motorky | `P/Branches.jsx:126–131` × `P/BranchDetailModal.jsx:97–124` |
| B9 | C | Počet zón v textech: „7 kójí + šatna“ × „8 zón + venek“ × „kóje 1–7 + šatna“ | `P/BranchModal.jsx:60`, `P/BranchRpiHardware.jsx:102`, `P/BranchSelfService.jsx:533` |

## 5. Zvonek × menu

| # | Záv. | Co | Kde |
|---|---|---|---|
| Z1 | B ✔ | **OPRAVENO** — **SOS**: zvonek počítá nahlášené + převzaté, menu navíc i řešené | `C/Topbar.jsx:78` × `C/Sidebar.jsx:85` |
| Z2 | B ✔ | **OPRAVENO** — **Zprávy**: zvonek všechny nepřečtené, menu jen od zákazníků | `C/Topbar.jsx:77` × `C/Sidebar.jsx:84` |
| Z3 | B | **Poplach dveří**: zvonek vede na Dashboard, odznak je u Poboček; seznam poboček čte nejvýš 100 poplachů | `C/Topbar.jsx:99`, `hooks/useKioskAlerts.js:17` |

## 6. Repo a dokumentace × živá databáze

| # | Záv. | Co |
|---|---|---|
| D1 | A ✔ | Migrace upravené **po** nasazení se už nikdy neprovedou (nasazení eviduje jen název souboru). Potvrzeno u servisu: `20261008c` (sloupec `auto_inactive` naostro není, funkce `service_plan_apply_presets` a `update_moto_after_service` jsou starší) a `20261009` (`service_plan_accept_state` — viz S3, S4). STATE_3 popisuje stav z repa, ne živý |
| D2 | B | Dalších 6 funkcí (místa a trasy: `rate_poi`, `submit_poi_review`, `poi_rating_summary`, `admin_poi_duplicate_groups`, dvě funkce doplňování překladů) se liší a pozdější migrace to nevysvětluje — prověřit ručně |
| D3 | C | 113 funkcí existuje jen v živé databázi (vznikly mimo migrace) — z repa samotného databázi postavit nejde; drží je snímek `supabase-live-snapshot` |
| D4 | B ✔ | **8 serverových funkcí existuje jen naostro, v repu nejsou**: `bright-endpoint`, `cms-sync`, `cron-daily`, `cron-monthly`, `export-data`, `inventory-check`, `prediction-engine`, `upload-handler`. „Není v repu“ tedy neznamená „neexistuje“ — před mazáním čehokoli vždy porovnat se snímkem živého stavu |
| D5 | B ✔ | Velín volá tři funkce, které neexistují ani naostro: `send-notification` (upozornění na chybějící doklady při otevření Rezervací), `send-bulk-email` (hromadný e-mail zákazníkům), `datová-schránka` (správně `datova-schranka`); a tabulku `invoice_items`, která neexistuje (mazání dokladu ji tiše přeskočí) |

Strojové porovnání: z 700 funkcí definovaných v migracích je 671 naostro shodných; 15 dalších rozdílů
vysvětlují pozdější úpravy (neprověřeno po řádcích).
