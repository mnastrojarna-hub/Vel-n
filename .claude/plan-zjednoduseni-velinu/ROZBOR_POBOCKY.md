# Pobočky a samoobslužná pobočka — rozbor (2026-12-29)

Zadání majitele: nastavování a ovládání samoobslužné pobočky je nepřehledné; sjednotit podle Rezervací.

Zdroj: `velin/src/pages/Branch*.jsx`, `FleetUpdates*.jsx`, obsluha příkazů jednotky
`raspberry/motogo-box/motogo_box/commands.py`. Značky: **✔** = zkontrolováno podruhé, bez značky = nalezeno
průzkumem v kódu, **?** = podezření. Zkratka `P/` = `velin/src/pages/`.

## 1. Jak je to dnes poskládané

```
Pobočky (seznam)
├─ dlaždice, hledání, filtr, „+ Nová pobočka“
├─ sbalená karta „Aktualizace řídicích jednotek (všechny pobočky)“
└─ okno „Pobočka: X“ (šířka 720 px), 6 záložek
   ├─ Info · Motorky & Koje · Příslušenství · Přístupové kódy · Zavírací období
   └─ Samoobsluha
      ├─ vždy: karta jednotky (Vše vypnout, Obrazovka, Restart služby), dlaždice zón, diagnostika,
      │        hudba, kód brány, kamery, napájení
      └─ jen s přepínačem „Servisní režim“: synchronizace, aktualizace, Reboot RPi, terminál,
               Hlášení a chyby, Log otevření, Zařízení, Dveře, Hardware (asi 36 polí), Servisní hesla
```

Zanoření: stránka → okno → záložka → sbalená sekce → blok → rozbalovací editor, a nad tím ještě další okna
(příslušenství) a celoobrazovkové zrcadlení.

## 2. Hlavní vady

1. **Tři světy na jedné obrazovce** ✔ — denní provoz obsluhy, jednorázové zprovoznění technikem a
   diagnostika. Odděluje je jen přepínač „Servisní režim“, který je uložený v prohlížeči
   (`P/BranchSelfService.jsx:45`), ne oprávnění. V provozní části je vidět Restart služby, Kompletní
   diagnostika, surové řádky vstupů („vstup wav617a DI1 = 1“), zátěž procesoru, síla signálu.
   Denní věci jsou naopak schované v servisu: **Log otevření** a **Hlášení a chyby**.
2. **Nebezpečné akce nejsou odlišené ani jednotně potvrzované.** Bez potvrzení: „Deaktivovat“ kód,
   „Nouzově generovat“, „Otočit polaritu“ (zapíše HW mapu), „Zrušit blokaci zadávání“, deaktivace pobočky,
   „Ovládat“ obrazovku kiosku. „Otevřít“ dveře je neutrální barvou, zastavení hudby červené.
3. **Po příkazu jednotce není vidět výsledek.** Velín příkaz vloží a 60 s ukazuje „Odesláno“; odpověď
   jednotky (provedeno / nejde / běží aktualizace) nikde nečte.
4. **Kódy, které pobočku otevírají, jsou na čtyřech místech**: kódy rezervací (záložka Přístupové kódy),
   kód brány (Samoobsluha), servisní hesla (Samoobsluha → servis, čitelně), krátkodobé kódy (jen
   v detailu rezervace).
5. **Detail pobočky je úzké okno** s asi 12 bloky pod sebou; Rezervace mají stránku s adresou.
   Dashboard na záložku odkazuje číslem (`tab=4`) — každé přeuspořádání odkaz rozbije.
6. **Technický slovník v UI**: Modbus, Waveshare, relé, DI, Unit ID, ALSA, „HW mapa“, „polarita“,
   „debounce“; názvy z databáze (`branch_doors.hw`, `kiosk_commands`, `inventory.stock`, „DB trigger“).
   Zóna / kóje / box / dveře / garáž se střídají; „koje“ bez čárky.
7. **Vlastní sada prvků** místo sdílených (`P/BranchRpiUi.jsx`, `P/BranchHelpers.jsx`): tlačítka, štítky
   8–10 px, tři různé tabulky, chyby jednou `alert()`, jednou pruhem, jiná barva aktivního filtru.
8. **Tři způsoby ukládání vedle sebe**: opuštěním pole, tlačítkem u bloku, jedním „Uložit“ pro 36 polí.
   Texty o propsání do jednotky se liší: „do 60 s“, „do 30 s“, „při dalším syncu“.
9. **Věci na špatném místě**: Samoobsluha se nabízí i obslužné pobočce; globální číselník typů a cen
   výbavy je v detailu jedné pobočky; karta aktualizací všech jednotek leží uprostřed seznamu poboček.
10. **Zdvojený kód**: práh „online“ 70 s na pěti místech, dvě stejné mapy režimů, dvě skládání názvu
    dveří, dva ErrorBoundary.

## 3. Rozpory

Jsou v `ROZPORY.md` (restart jednotky, kdy vzniká kód, otevřeno × uzavírka, stav jednotky, počet aktivních
kódů, stav motorky, poplach dveří, počet zón).

## 4. Cílový stav

Jen přeskupení — žádná funkce nemizí, pojistky jednotky se nemění.

Detail pobočky jako stránka `/pobocky/:id` se třemi částmi:

**A. Provoz** (denně, obsluha) — výchozí
- stav jednou větou: otevřeno / uzavírka do kdy, jednotka připojená, poplachy
- zóny: stav + Otevřít / Světlo / Hudba („Otevřít“ odlišené a potvrzované)
- všechny kódy na jednom místě: rezervace, brána, krátkodobé, přehled platných servisních hesel
- log otevření a poslední hlášení
- motorky a kóje, výbava na pobočce
- nouzové „Vše vypnout“, obrazovka kiosku jen ke sledování

**B. Nastavení pobočky** (občas, vedoucí)
- údaje, zavírací období, hudba, kód brány, kamery, počty výbavy

**C. Technik a diagnostika** (zprovoznění, servis) — jen u samoobslužné pobočky
- zařízení a párování, dveře a HW mapa, časování ve sbalených skupinách, audio, venek, servisní hesla
- kompletní diagnostika, restart, aktualizace, terminál, ovládání obrazovky, polarita kontaktu
- sem (nebo do vlastní položky „Jednotky“) i karta aktualizací všech jednotek

**Průřezově**
- sdílené prvky (tlačítko, okno, potvrzení, štítek, tabulka, karta)
- jeden zdroj pro „připojeno“, název dveří a stav motorky
- jeden způsob ukládání se stavem „uloženo → jednotka převzala“
- po příkazu ukázat výsledek z jednotky
- technické pojmy česky, původní název v závorce jen v části C; jedno slovo „kóje“
