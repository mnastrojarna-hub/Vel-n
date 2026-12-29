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

## 6. Opravy při spojování

- SOS → ruční potvrzení platby: když server platbu nepotvrdí, Velín to řekne (dřív incident označil jako zaplacený).
- Hromadné zprávy: země a jazyk platí i při odeslání (dřív zprávu dostali všichni ze skupiny); víc než 1 000 příjemců.
- Detail motorky: nájezd na půjčený den stejným výpočtem jako Analýza (dřív se počítaly i přesuny).
- Zákazník bez historie už není „F · Rizikový“.
- „Vše v pořádku k dnešku“ v Servisu vypadalo jako stav → „Převzít stav z papíru“.
- Technické tlačítko LOG vidí jen majitel (ostatní s adresou `?debug=1`).
- Mzdy (Zaměstnanci → Mzdy): uložení výpočtu i seznam fungují — dřív se ptaly na sloupce, které databáze nemá.
- AI Copilot: přehled zpráv, mzdy, DPH, odeslané e-maily, doplňky rezervace a založení servisní objednávky
  se ptají na skutečné sloupce (dřív vracely prázdno).

## 7. Ověření (podvržený backend, ne živá databáze)

- 57 obrazovek na počítači i telefonu: bez pádu, bez přetečení, při otevření se nic nemění (výjimky: vystavení
  chybějící smlouvy a VOP u rezervace a uložení skóre, dokud ho nepočítá server — obojí jako dřív).
- Zaměstnanec s omezenými právy: 33 průchodů, vidí jen povolené sekce.
- Zápisy proti původnímu Velínu: SOS 49, Trasy 17, Servis 14, Předplatné 11, Zaměstnanci a AI 17, sklad a slevy asi
  30 úkonů na spojené verzi (další, vč. Rezervací, Marketingu, Financí a Poboček, na jednotlivých částech) — liší se
  jen tam, kde se opravovala chyba.
- **Nezkoušeno:** živá databáze, čtení dokladu z fotky, „Objednat vše automaticky“, ruční objednávka e-shopu,
  vrácení krypto platby, nahrání skutečných souborů, dokončení odbavení odjezdu, výměna motorky, skutečná jednotka
  na pobočce, skutečné odeslání hromadné zprávy.

## 8. Co zůstává otevřené

1. E-shop: ruční „Zrušit“ nevrací kusy na sklad (automatické zrušení ano); u dřív doručených objednávek může být
   ve skladu méně kusů než ve skutečnosti → jednou přepočítat.
2. Výdaje obsahují nákup majetku i jeho odpisy → rozhodnout s účetní, co se má počítat.
3. Daňové přiznání ve Financích počítá daň fyzické osoby, firma je s. r. o. → jen upozornění.
4. Hodnocení zákazníka: kdo má jednu bezproblémovou půjčku, vychází kolem 16 bodů = „F Rizikový“ (vzorec).
5. Hromadné zprávy: naplánované kampaně a automatická pravidla server nespouští; ruční hromadné odeslání nehlídá
   souhlas s marketingem (jen upozorní).
6. Rezervace založená ve Velínu bez platby: appka ji po 30 minutách ukáže jako zrušenou (počítá si to sama) —
   oprava patří do appky.
7. Chybí nákupní km u KTM 1290 Super Adventure, CF MOTO 800 MT a KTM SX 50.
8. Nastavení agentů AI Copilota a nouzové zastavení platí jen v prohlížeči toho, kdo je změnil.
9. „Deaktivovat pobočku“ neskryje její motorky na webu.
10. Prodloužení běžícího servisu neupozorní na blížící se rezervace.
11. Dotazy porovnané se skutečnými sloupci databáze ukázaly, co na serveru nefunguje (neopravováno — peníze, e-maily
    a účetnictví až po rozhodnutí majitele):
    - `process-refund` (objednávka e-shopu placená kartou): čte `shop_orders.total_amount`, sloupec je `total` →
      vratka vždy skončí „Order not found“. Velín ji pro kartu nikde nenabízí, vrací se ručně ve Stripe.
    - `auto-check-service-parts`: čte `purchase_orders.order_number` → objednávky dílů se dodavatelům e-mailem
      neposílají (oprava by je začala posílat sama).
    - `receive-invoice` (doklad z mobilu): doklad se zapíše do účetních událostí, ale ne mezi přijaté faktury.
    - `generate-tax`: daňové podklady nikdy nešly vytvořit (sloupce neexistují) → otázka 13c: zrušit bez náhrady.
    - `send-cancellation-email`: záložní pojistka proti druhému e-mailu o stornu neplatí (hlavní ano).
