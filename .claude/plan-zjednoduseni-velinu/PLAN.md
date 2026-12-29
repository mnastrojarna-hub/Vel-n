# Zjednodušení Velínu — PLÁN (stav 2026-12-29)

Zadání majitele: zjednodušit, zpřehlednit a sjednotit Velín, aby se v něm vyznal zaměstnanec. Servis jen
podle skutečných km (žádné dny, žádné odhady, ukázat jen to, co je potřeba do 1 000 km). Analýza přesně.
Najít rozpory mezi obrazovkami, duplicity, zbytečnosti, nejednotný vzhled (vzor = Rezervace; nejvíc
zlepšit Marketing a nastavení samoobslužné pobočky). „Hlavně ať se nic neskurví.“

Soubory: `ROZBOR_SERVIS.md`, `ROZBOR_ANALYZA.md`, `ROZBOR_POBOCKY.md`, `ROZBOR_MARKETING.md`,
`ROZBOR_CELEK.md` (co je a co má být), `ROZPORY.md` + `ROZPORY_2.md` (kde si obrazovky odporují),
`OPRAVENO.md` (co je už hotové a jak ověřené), `OTAZKY.md` (co musí rozhodnout majitel).

## 0. Zásady — platí pro každou etapu

1. **Nic se nemaže z databáze.** Sloupce zůstávají, plány se vypínají se zálohou, mazání jen v kódu Velínu.
2. **Před smazáním čehokoli trojí kontrola**: graf importů od vstupu aplikace, hledání názvu v celém repu
   (i mimo Velín — zkoušky a skripty sahají do `velin/src`), porovnání se **snímkem živého stavu** (větev
   `supabase-live-snapshot`). „Není v repu“ neznamená „neexistuje“ — 8 serverových funkcí a 113
   databázových funkcí žije jen naostro. Věc schovaná za přepínačem nebo podmínkou není mrtvá.
3. **SQL nejdřív jako text majiteli, do `supabase/migrations/` až po „ano“.** Vždy NOVÝ soubor — úprava
   už nasazené migrace se nikdy neprovede (nasazení eviduje jen název; takhle vznikly rozdíly D1).
4. **Každý commit jde bezpečně nasadit** (majitel slučuje větev kdykoli). Nejdřív databáze, která starému
   Velínu nevadí, potom Velín; nebo Velín, který pozná, jestli databáze už umí nové.
5. **Postupy obsluhy se nemění**, jen co plán výslovně říká. Rezervace = vzor. Pojistky marketingu,
   schvalování majitelem a pravidla sítě samoobslužné pobočky zůstávají beze změny.
6. **Ověření každé dávky**: sestavení, strojová kontrola odkazů na neexistující názvy (před a po), zkouška
   v prohlížeči naslepo s podvrženou databází (nástroje popsané v `OPRAVENO.md` §3), snímky před / po.
7. **Běžící Velín jen s pojistkou, která zastaví zápisy** — otevření Rezervací a Flotily samo zapisuje.

## 1. Etapy (pořadí = doporučené; každá jde nasadit samostatně)

| # | Etapa | Co | Odhad práce |
|---|---|---|---|
| ✔ | Rozbor | hotovo — tato složka | — |
| ✔ | Jednoznačné chyby | hotovo — `OPRAVENO.md` | — |
| ✔ | **Servis jen podle km** — hotovo (SQL `20270104a–b`) | databáze + Velín + automatické objednávky dílů + AI nástroje (`ROZBOR_SERVIS.md` §6–7) | 9–11 h |
| ✔ | **Zápisy při otevření stránky → server** — hotovo (SQL `20270104c–e`) | serverová údržba každých 10 minut, obrazovky při otevření jen čtou (`OPRAVENO_2.md` §5) | — |
| ✔ | **Servis × výpůjčky** — hotovo (SQL `20270105a–b`) | plán servisu blokuje až po potvrzení termínu; dětské motorky po 100 Mh (`OPRAVENO_2.md` §7) | — |
| 3 | **Jedno číslo = jeden zdroj** | tržby, „zaplaceno“, vytížení, částka rezervace, doklady zákazníka, stav rezervace × filtr (`ROZPORY*.md`) | 8–10 h |
| 4 | **Analýza přesně** | pryč odhady a pevné konstanty, 16 záložek → 6–7, zdroje a návštěvnost do Marketingu (`ROZBOR_ANALYZA.md` §5) | 8–10 h |
| 5 | **Duplicity v menu** | sklad 3× → 1×, dodavatelé a nákupní objednávky 2× → 1×, faktury 2× → 1×, návštěvnost z AI 2× → 1× (`ROZBOR_CELEK.md` §2) | 4–5 h |
| 6 | **Společné stavební kameny** | záložky (se záložkou v adrese), částka / datum / km, potvrzovací okno místo systémového, načítání / prázdno / chyba | 8–10 h |
| 7 | **Pobočky** | detail jako stránka; tři oblasti Provoz / Nastavení / Technik; potvrzení u nebezpečných akcí; výsledek příkazu (`ROZBOR_POBOCKY.md`) | 10–12 h |
| 8 | **Marketing** | 8 záložek → 5; akce za peníze a zveřejnění odlišené; chyby vidět; formulář místo nahrání souboru (`ROZBOR_MARKETING.md`) | 10–12 h |
| 9 | **Menu a role pro zaměstnance** | skupiny místo 23 položek, slovník, co vidí zaměstnanec (stačí skrývání sekcí — majitel 2026-12-29; role v databázi se nemění) | 6–8 h |
| — | ~~Průchod běžícím Velínem~~ | majitel 2026-12-29: nebude; rozpory na skutečných datech ověří sám podle `KONTROLA_NAZIVO.md` | — |

Celkem asi **70–90 h práce modelu**, tedy 14–18 sezení. Odhad je hrubý — etapy 6–8 se dají dělit po
obrazovkách.

## 2. Etapa 1 — Servis jen podle km (první na řadě)

Cíl: další servis = km posledního servisu + interval v km (jinak od km při nákupu). Dva stavy: „Po termínu“
a „Do 1 000 km“. U motorek vedených v motohodinách práh 10 MH. Dny, data a odhady pryč.

1. **Návrh SQL majiteli** (text): nové `get_service_due` (stejné rozhraní, časové sloupce vrací prázdné —
   starý Velín se nerozbije), vypnutí plánů jen podle času a „po X rezervacích“ se zálohou, vynulování dnů
   u plánů km + dny, pojistka „interval v km je povinný“, úprava předvoleb a funkcí kolem
   (`service_plan_apply_presets`, `service_plan_accept_state` — zároveň opraví S3 a S4,
   `update_moto_after_service`, `maintenance_schedules_defaults`), objednávky dílů při ≤ 1 000 km
   skutečných, AI nástroj přes `get_service_due`.
2. Před návrhem: přečíst živé počty plánů (přes veřejný klíč nejdou — čte je majitel dotazem, který pošlu).
3. Po „ano“: migrace + STATE soubory; Velín: záložky 6 → 4 (K řešení · V servisu · Servisní knížka · STK),
   „Pravidelný servis“ zůstal, ale jen v km (plán pro více motorek najednou); pryč pole dnů, sloupce data a odhadu; karta Info ve Flotile a sloupec „Další
   servis“ čtou totéž co Servis; smazat mrtvou sezónní logiku.
4. Zkouška: tabulka „před × po“ pro všech 27 motorek (co se ukázalo dřív, co teď a proč).

Rozhodnuto (2026-12-29): úkony jen podle času = body kontroly při velkém servisu podle km. Zbývá `OTAZKY.md`
2–3 (obě mají bezpečné „bez odpovědi“), takže etapa může začít návrhem SQL.

## 2a. Rozhodnutí majitele 2026-12-29, která mění další etapy

- **Tržby = doklady** (faktury − dobropisy) v celém Velínu → etapy 3 a 4: Analýza a Statistiky přejdou z
  ceny rezervací a z účetních záznamů na doklady; rozpad na motorku a pobočku přes rezervaci dokladu.
- **Schováno**: Zaměstnanci z menu, Státní správa zúžená na Firemní údaje, zvonek AI pryč, žluté bloky
  jdou vypnout (`OPRAVENO.md` §5). AI Ředitel: nastavení agentů je v AI Copilotu, z menu pryč (`OPRAVENO_2.md` §3).

## 3. Co se nemění

Vzhled a postupy Rezervací; logika plateb; pojistky a schvalování v Marketingu; síť a ovládání samoobslužné
pobočky (jen přehlednost obrazovek); appka a web; sloupce v databázi; STK podle data (zákonný termín).
