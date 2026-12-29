# Co je už opravené (2026-12-29) a jak je to ověřené

Zadání majitele z průběhu práce: „Jednoznačné chyby a zbytečné duplicity oprav rovnou, sporné budeme
konzultovat“ a „zkoumej hluboce — spousta věcí je vypnutá nebo funguje jen ve zvláštních případech, ať nic
nesmažeš“. Opravy jsou jen v kódu Velínu (`velin/src`), bez zásahu do databáze a serverových funkcí.
Commity ve větvi `claude/clever-ride-9g4wsp`.

## 1. Opravené chyby

| Co bylo špatně | Kde se to projevovalo | Jak je to teď |
|---|---|---|
| **SOS: tlačítka „Motorka na cestě“ a „Doručeno“ u náhradní motorky nedělala nic** — funkce spadla na prvním řádku (chyběl odkaz na seznam textů) | SOS → detail → náhradní motorka | funguje: změní stav, pošle zákazníkovi zprávu, zapíše do průběhu. **Doporučení: při příští SOS s náhradní motorkou zkontrolovat, že vše proběhlo** — ta cesta dlouho neběžela |
| **Datum o den dřív** — začátek / konec měsíce se bral ve světovém čase, ne v našem | Finance → Přehled (graf měl **výdaje vždy 0**; měsíční náklady braly i poslední den předchozího měsíce), Dashboard (měsíční čísla), Statistiky (měsíce posunuté, poslední den vypadl), kalendář motorky a nová rezervace z kalendáře (nenačetly rezervace z posledního dne měsíce), Logistika → Dostupnost (sloupce dnů o den dřív), hromadný posun termínů přes změnu času, „dnes“ po půlnoci (Směny, Aktivní v servisu, Zavírací období) | jedna společná funkce `lib/localDate.js` |
| **Zvonek ukazoval jiná čísla než menu a Dashboard** | nepřečtené zprávy (počítal i vlastní odeslané — ty „přečíst“ ve Velínu ani nejdou), SOS (bez řešených), STK (i motorky bez STK) | stejná pravidla jako menu, Dashboard a příslušná stránka |
| **Dashboard „pod minimem“** počítal i položky bez nastaveného minima | Dashboard | jen položky s minimem, jako zvonek a Sklad; odkaz vede na stejné místo |
| **Příjem počítaný jako výdaj** — příjmový účetní záznam bez slova „pronájem / rezervace“ | Dashboard (zisk vycházel nižší), Statistiky | výdaj = jen záznam typu výdaj, stejně jako Finance → Přehled |
| **Stejný stav, různá slova** | rezervace: „Čekající“ × „Čeká na platbu“, „Dokončena“ × „Dokončeno“; motorka v Pobočkách „Dostupná / Pronajatá“ (stav pronajatá neexistuje) × Flotila „Aktivní“; SOS „Nahlášeno / Přijato“ × „Nový / Potvrzeno“ | všude slova ze seznamu rezervací, Flotily a panelu SOS (jedno místo: `components/ui/StatusBadge.jsx`) |
| **Nájezd bez jednotky / s chybnou jednotkou** u motorek vedených v motohodinách | Flotila, Pobočky | „87 MH“ |
| **Nadpis „Velín“** u Předplatného a u všech detailů | horní lišta | název sekce z menu |
| Chybějící diakritika | „Prijato“, „Cas / Smer / Trvani“ | opraveno |

## 2. Odstraněné zbytečnosti

- **20 souborů, na které nevede žádná cesta z aplikace** (asi 3 600 řádků) + nepoužité importy. Seznam:
  `ROZBOR_CELEK.md` §4 (kromě `TaxTab.jsx` — ten zůstal, viz `OTAZKY.md`).
- **Dashboard: pět tlačítek „EXPORT“**, která nedělala nic.
- **Analýza → Zákazníci**: blok „Mobilní aplikace“, který se půl roku nezobrazil (volal funkci odstraněnou
  z databáze 2026-06-24; stejná čísla ukazuje záložka Aplikace), a dotaz na doklady, jehož výsledek se nepoužil.
- Čtyři stejné kopie funkce pro místní datum v Rezervacích → jedna společná.

## 3. Jak je to ověřené

1. **Sestavení** Velínu po každé dávce (na kopii mimo repo) — prošlo.
2. **Strojová kontrola celého kódu** na odkazy na neexistující názvy, před změnami a po nich: po změnách
   žádný nový; jediný starý nález byla právě chyba v SOS (opravena).
3. **Mrtvé soubory dvojí kontrolou**: graf importů od vstupu aplikace (přísná verze — počítá i nepoužité
   importy) + hledání názvu v celém repu. Prověřeno i: jediný vstup aplikace, žádné načítání podle proměnné,
   kdo zvenku sahá do `velin/src` (zkoušky serverových funkcí a jeden skript — soubory, kterých se změny
   netýkají).
4. **Křížová kontrola „co Velín volá × co na serveru existuje“** proti snímku živého stavu z 2026-12-29:
   všechny volané databázové funkce existují; chybí jedna tabulka a tři serverové funkce (`ROZPORY.md` D5).
   Zjištění navíc: 8 serverových funkcí existuje jen naostro a v repu nejsou (D4) — proto jsem nesahal na
   nic jen proto, že „to v repu není“.
5. **Zkouška v prohlížeči naslepo**: Velín ze sestavení s úplně podvrženou databází (k živému systému neodešel
   jediný požadavek). 11 obrazovek naběhlo bez chyby a opravy se chovaly podle očekávání (náklady včetně
   posledního dne měsíce a bez příjmu, „87 MH“, „Aktivní / V servisu“ v Pobočkách, „Dokončeno SOS“, „Čeká na
   platbu“, nadpisy). Zkouška zároveň potvrdila, že pouhé otevření stránek zapisuje (`ROZPORY_2.md` §11).
6. Vlastní kontrola projektu `npm run check:sub-errors` — prošla.

**Co ověřené není:** opravy jsem neviděl v běžícím Velínu na skutečných datech (nemám přístup). Po sloučení
do `main` doporučuji projít: Finance → Přehled (graf výdajů), Dashboard (zisk, „pod minimem“), zvonek, Pobočky
→ Motorky, Logistika → Dostupnost.

## 4. Co jsem záměrně NEopravil (není jednoznačné → `OTAZKY.md`)

- Státní správa → Datová schránka: překlep v názvu funkce. Oprava by poprvé v životě zapnula **skutečné
  odesílání do datové schránky** — to bez pokynu nezapínám.
- Zákazníci → hromadný e-mail (funkce neexistuje), zvonek AI (trvale prázdný), „Daňové podklady“ (nejde se
  na ně dostat) — rozhodnutí: dodělat, nebo odstranit.
- Stránky, které při otevření samy zapisují (Rezervace, Flotila, Chybí kus) — přesun na server.
- Kalendář všech rezervací bez motorek v servisu; štítek „Otevřená“ u pobočky v zavíracím období; štítek
  „Dokončeno“ u nepřevzaté rezervace; částka v seznamu × v detailu — viz otázky.
- Vše, co potřebuje změnu databáze (servis jen podle km, oprávnění, tržby z jednoho zdroje).

## 5. Schováno po rozhodnutí majitele (2026-12-29) — a co hlubší kontrola nedovolila

Majitel vybral ke schování: Zaměstnanci, Státní správa, AI Ředitel a zvonek AI, žluté bloky. Před zásahem
jsem prověřil, co na každé části visí. Výsledek:

| Část | Co jsem našel | Co je provedeno |
|---|---|---|
| **Zaměstnanci** | seznam zaměstnanců čte Servis (výběr technika a jeho hodinová sazba) | pryč z menu; stránka i data zůstávají, adresa `/zamestnanci` funguje; vrácení = jedno slovo v `lib/velinSections.js` |
| **Státní správa** | záložka „IČO / DIČ“ je **jediné místo, kde se upravují firemní údaje** (provozovatel a účet pro doklady, web, e-maily); upozornění banky posílá obsluhu na „Velín → Státní správa → Firemní údaje“ | položka v menu zůstala a otevře rovnou **Firemní údaje**; ostatních pět záložek ukáže odkaz pod stránkou („Zobrazit i nepoužívané záložky“) — nic nezmizelo |
| **AI Ředitel** | obsahuje nastavení tří živých agentů (SOS, web, zprávy) a tři funkční tlačítka | **neschováno** — `OTAZKY.md` 13a |
| **Zvonek AI** | nic do něj nikdy nezapisovalo | odstraněn (zůstal jeden zvonek) |
| **Žluté bloky** | přepínač v databázi naostro neexistuje; bloky zapíná adresa s `?debug=1`, uloží se v prohlížeči napořád a **vypnout nešlo** | vypínač: vpravo dole „LOG“ → „Žluté bloky: vypnout“ (nebo adresa s `?debug=0`). Nový zaměstnanec je neuvidí vůbec |

„Pojistky“ jsem k Flotile nepřesouval: záložka jen vypisuje cenu pojištění, kterou ve Velínu nejde zadat
(`OTAZKY.md` 13d).

Ověření: sestavení, strojová kontrola (0 nálezů), zkouška v prohlížeči naslepo — menu, `/zamestnanci` přes
adresu, Státní správa (Firemní údaje → zobrazit vše → záložky → skrýt), žluté bloky (zapnout, vypnout
tlačítkem, vydrží po načtení, `?debug=0`), AI Ředitel beze změny, účet s přístupem jen do skryté sekce
(skončí v ní, ne na „bez přístupu“). 0 chyb.
