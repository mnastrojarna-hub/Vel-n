# Zjednodušení Velínu — CO JE HOTOVÉ, 3. část (etapy 3–9, 2026-12-29)

Zadání majitele: „Pust se do všeho, všechno udělej.“ Navazuje na `OPRAVENO.md` a `OPRAVENO_2.md`.
Rozhodnutí použitá podle `OTAZKY.md` (majitel: „ve podstatě se vším souhlasím“).

## 1. Kde co je teď (dřív → teď)

| Dřív | Teď |
|---|---|
| Menu: 23 položek pod sebou | 4 skupiny: Denní provoz · Obchod · Peníze a doklady · Nastavení; odznak vede rovnou na to, co hlásí |
| Dashboard | Přehled dne |
| Logistika zboží; Finance → Sklad; Finance / E-shop → Dodavatelé a Nákupy | **Sklad a výbava** (`/logistika?tab=…`), vše jednou |
| Dokumenty → Faktury + Finance → Faktury | jen **Finance → Faktury** |
| Státní správa | **Firemní údaje** |
| Texty webu (CMS) | **Web a přepínače** (Texty webu · Kontrola webu · Přepínače funkcí) |
| Analýza: 16 záložek | 6: Přehled · Pobočky · Motorky · Zákazníci · Appka a AI · Plánování (odhad) |
| Analýza → Návštěvnost, Web / App funnel, AI traffic; CMS → AI návštěvnost | **Marketing → Výsledky** (jedno období pro vše) |
| Marketing: 8 záložek | 5: Přehled · Videa · Kampaně · Výsledky · Nastavení |
| Pobočky: okno se záložkami | stránka `/pobocky/:id`: Provoz · Nastavení · Technik |
| Slevové kódy | Slevy a poukazy |

Staré adresy přesměrují. Záložky jsou v adrese — jde na ně poslat odkaz a tlačítko Zpět funguje.

## 2. Jedno číslo = jeden zdroj

- **Tržba** = doklady (přijaté platby − dobropisy), `velin/src/lib/metrics.js`; Přehled dne = Finance = Analýza
  = AI Copilot (`ai-copilot/tools-revenue.ts`).
- **Výdaje** = účetní záznamy typu výdaj **bez dobropisů** (`revenueUtils.expenseEntries`) — vrácené platby se
  dřív od zisku odečetly dvakrát (jednou v tržbě, podruhé ve výdajích).
- **Vytížení** = půjčené dny / dny, kdy motorka šla půjčit.
- **Nájezd za půjčení** = vrácení − převzetí téže rezervace, přesuny zvlášť (`analyza/najezdCalc.js`).
- **Co čeká** (menu, zvonek, přehled sekce) = jeden výpočet: `lib/navCounters.js`, `marketing/mktTodo.js`.
- Odhady (ceny, optimální flotila, přesuny, lokality) jsou jen v Plánování a jsou tak nadepsané.

## 3. Společné stavební kameny

`components/ui/Tabs.jsx` (záložky v adrese), `States.jsx` (načítání / prázdno / chyba), `lib/ask.jsx` (dotazy
v okně stránky místo okna prohlížeče), `lib/format.js` (částky, data, km), `lib/staffError.js` (chyba větou,
ne číslem). Chyba načtení se nikde nesmí tvářit jako „nic tu není“ nebo „0 Kč“.

## 4. Jednoznačné chyby opravené přitom

- Závazek z přijatého dokladu: výdaj se zapsal při schválení dokladu a znovu při „Uhradit“.
- E-shop „Doručeno“ odečetlo zásoby podruhé (databáze je odečte už při vzniku objednávky).
- Hromadné „Označit přijaté“ u objednávek dodavatelům nic nepřičetlo na sklad; teď „Přijmout na sklad“, jen jednou.
- Historie pohybů skladu se nezapisovala (neexistující sloupce; zbytek opravuje SQL).
- Nová rezervace založená ve Velínu bez „Bez platby“ vždy skončila chybou.
- Hromadná rozesílka „VIP zákazníci“ nenašla nikoho (jiný název pole).
- Export faktur a účetních záznamů do XLSX nešel.
- Kód platný do dneška se ukazoval jako prošlý; součty kódů a poukazů počítaly nejvýš 1 000 řádků.
- Štítek pobočky „Otevřená“ i v zavíracím období; kiosk „vydá od 12:00“ chybělo.
- Marketing: strop 0 = „bez stropu“; díl, kterému selhaly všechny sítě, se tvářil jako zveřejněný.

## 5. Kdo co smí

- Díly, změny kampaní a nové kampaně schvaluje **jen majitel** (tlačítka ostatním zešednou s vysvětlením).
- Technik (zapojení, diagnostika, restart hned) vidí majitel nebo zapnutý Servisní režim.
- Zaměstnanec s právem jen „E-shop“ potřebuje i „Sklad a výbava“ (objednávky dodavatelům a dodavatelé jsou tam).
