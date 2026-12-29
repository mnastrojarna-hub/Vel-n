# Velín jako celek — menu, duplicity, věci, které nefungují, vzhled (2026-12-29)

Rozsah: `velin/src` (714 souborů, 114 tis. řádků), 23 položek menu. Průzkum v kódu (graf importů, hledání,
čtení hlavních stránek); hlavní tvrzení zkontrolována podruhé. Běžící Velín otevřený nebyl (chybí přístup).
Cesty pod `velin/src/`. Rozpory mezi obrazovkami jsou v `ROZPORY.md` a `ROZPORY_2.md`.

## 1. Menu dnes

Plochý seznam 23 položek bez skupin (`lib/velinSections.js`). Počty záložek: Analýza 16, Finance 12 + 6
vnořených, AI Ředitel 10, Marketing 8, Logistika 7, Servis 6, Dokumenty 6, Předplatné 6, Státní správa 6,
Zaměstnanci 6; Dashboard má asi 20 bloků pod sebou. Záložku v adrese drží jen 8 stránek z 20 — jinde ji
obnovení stránky ztratí. Pět stránek má pod horní lištou ještě druhý nadpis, ostatní ne.

## 2. Totéž na více místech

| Co | Kde všude |
|---|---|
| Sklad (tatáž obrazovka) | Finance → Sklad · Logistika → Sklad · skrytá adresa `/sklady` |
| Dodavatelé (jedna tabulka, dvě různé obrazovky) | Finance → Účetnictví → Dodavatelé · E-shop → Dodavatelé |
| Nákupní objednávky | Logistika → Objednávky · E-shop → Nákupy (jednou „Přijato“, jednou „Prijato“) |
| Faktury | Finance → Faktury · Dokumenty → Faktury |
| Návštěvnost z AI (stejný zdroj dat) | Texty webu → AI návštěvnost · Analýza → AI traffic |
| Šablony (dva oddělené systémy) | Dokumenty → E-mailové šablony · Zprávy → Šablony |
| Přístupové kódy | čtyři místa v Pobočkách (`ROZBOR_POBOCKY.md`) |
| Zdroje rezervací a návštěvnost | Analýza × Marketing → Měření (`ROZBOR_ANALYZA.md`) |

Zavádějící názvy: „Texty webu“ se otevře na „SEO Health“ a schovává „Feature flags“ = hlavní vypínače
předplatného, plateb, krypta a vzhledu appky. „E-shop“ obsahuje nákupy od dodavatelů. „Logistika zboží“ je
hlavně výbava. „Státní správa“ obsahuje pojistky motorek; STK je v Servisu.

## 3. Co se tváří, že funguje

| Co | Stav |
|---|---|
| Dashboard — pět tlačítek exportu (PDF, XLSX, CSV, XML, JSON) | nedělala nic — **odstraněno 2026-12-29** |
| Státní správa → Datová schránka → odeslání | volá funkci s diakritikou v názvu, na serveru se jmenuje jinak → nemůže projít; číslo schránky čte z jiného místa než server |
| Zákazníci → hromadný e-mail | volá funkci `send-bulk-email`, která neexistuje |
| Zvonek AI | nic do něj nezapisovalo — **odstraněn 2026-12-29** |
| AI Ředitel (10 záložek) | **Skutečné**: SOS Agent, Web Agent, Správce zpráv (nastavení živých agentů), Briefing / Priority / Zdraví agentů (zavolají AI na serveru). **Jen v prohlížeči**: Nastavení (ale řídí, které nástroje smí Copilot v tomto prohlížeči — totéž jde nastavit i v AI Copilotu), Nálezy agentů, Autonomie, Učení (pravidla a plány nikdo neprovádí). Proto NEschováno celé — `OTAZKY.md` 13 |
| Analýza → „Naplánovat“ přesun | zapíše se jen do prohlížeče |
| Servis → „Pravidelný servis“ | nic neplánuje (`ROZBOR_SERVIS.md` §4) |
| Státní správa → Přiznání k DPH | firma je neplátce; výkazy čtou tabulky napojení na účetní program, které zřejmě nikdy neběželo (**?**) |
| **Role účtů** (Operátor / Manažer / Prohlížeč) | nic neomezují. Co kdo vidí, řídí jen zaškrtnuté sekce menu. V databázi smí každý aktivní účet Velínu zapisovat stejně jako majitel (167 pravidel přístupu se ptá jen „je to účet Velínu?“, 6 „je to majitel?“). „Prohlížeč“ tedy **není** jen pro čtení |
| Žluté bloky „DIAGNOSTIKA“ | 35 bloků v 36 souborech. Přepínač v databázi naostro neexistuje — bloky vidí jen prohlížeč, kde se kdysi otevřela adresa s `?debug=1` (uložilo se napořád, vypnout nešlo). **Od 2026-12-29 jde vypnout** (LOG → „Žluté bloky“). Nový zaměstnanec je neuvidí |

## 4. Mrtvý kód — SMAZÁNO 2026-12-29 (ověřeno grafem importů a hledáním v celém repu; cca 3 600 řádků)

`pages/Accounting.jsx`, `Placeholder.jsx`, `FinanceOverviewTab.jsx`, `FinanceOverview.jsx` (importovaný,
nikde nevykreslený), `PromoCodesHelpers.jsx`, `accounting/EmployeesTab.jsx`,
`accounting/ReceivedInvoicesHelpers.jsx`, `booking/BookingPriceSection.jsx`, `documents/TemplatesTab.jsx`,
`documents/UploadedTab.jsx`, `messages/ManualSendBulkSection.jsx`, `service/ServiceMotoActions.jsx`,
`sos/SOSDetailHelpers.jsx`, `components/ai/AiTestViews.jsx`, `components/ai/FloatingAiPanel.jsx`,
`hooks/useAiContext.js`, `lib/aiMonitoring.js`, `lib/aiVelinAuditor.js`, `lib/financialEvents.js`,
`lib/seoChecker.js`.
Ponecháno k rozhodnutí: `accounting/TaxTab.jsx` („Daňové podklady“) — existuje, ale z menu se na něj
nejde dostat (`OTAZKY.md` 13).
Živé, nemazat: `Statistics.jsx`, `AICopilotMobile.jsx`.

## 5. Vzhled — proč působí každá sekce jinak

Společné stavební kameny existují a používají se (`Button` 223 souborů, `Modal` 120, `Card` 106, `Table` 74).
Vedle nich ale:

| Věc | Stav |
|---|---|
| Záložky | žádná společná součástka; zkopírováno asi v 60 souborech ve dvou vzhledech |
| Částka, datum | asi 60 vlastních funkcí ve 20 variantách + 400 zápisů přímo v textu („0 Kč“ × „—“, haléře ano / ne) |
| Potvrzení a hlášky | asi 200 systémových oken prohlížeče proti společnému oknu (to se na iPhonu po „Zpět“ chová spolehlivě, systémové ne) |
| Načítání, prázdný stav, chyba | 163 vlastních koleček; chyba 154× jako syrový text ze serveru |
| Štítky stavů | desítky vlastních definic (→ rozpory R2, F1) |
| Barvy a styly | 13 tis. barev natvrdo, 8 tis. stylů přímo v prvcích, 840 vlastních tlačítek |

Nejdál od vzoru (Rezervace): Logistika (1 027 řádků, 22 systémových oken), SOS (40 systémových oken, 42
vlastních tlačítek), E-mailové šablony, Samoobsluha (828 řádků; Pobočky 57 vlastních tlačítek, 5 vlastních
oken), Analýza (27 vlastních tabulek), AI.

Mobilní verze obrazovek (39 souborů): žádná nemá vlastní dotazy do databáze — jen jiný vzhled nad stejnými
daty. Riziko rozporu z nich neplyne.

## 6. Slovník

Pro totéž se střídá: výbava / příslušenství / oblečení / zboží · kóje / box · poukaz / voucher · promo kód /
slevový kód · u motorky „Aktivní“ × „Dostupná“. Anglicky v obrazovkách: Status, Info, Log, SEO Health,
Feature flags, Web funnel, AI traffic, Briefing.

## 7. Cílové menu (návrh — skupiny místo plochého seznamu)

- **Denní provoz**: Přehled dne · Rezervace · Zákazníci · Zprávy · SOS · Flotila · Servis · Pobočky ·
  Sklad a výbava (dnes Logistika + Sklad + Půjčení oblečení) · Trasy
- **Obchod**: Slevy a poukazy · E-shop (objednávky a produkty) · Předplatné · Marketing
- **Peníze a doklady**: Finance · Dokumenty a šablony · Úřady a pojištění · Analýza
- **Nastavení (majitel)**: Web a přepínače · AI · Zaměstnanci · Uživatelé Velína

Sloučit: sklad, dodavatele a nákupní objednávky na jedno místo; faktury jen ve Financích; návštěvnost z AI
jen jednou; šablony pod jednu položku; „Feature flags“ → „Přepínače funkcí“ v Nastavení.

## 8. Pořadí sjednocování vzhledu (od nejbezpečnějšího)

1. Smazat mrtvý kód. 2. Opravit nefunkční prvky. 3. Jedno místo pro štítky stavů a pro „zaplaceno“.
4. Jedno místo pro počítadla (menu, zvonek, Dashboard). 5. Jedna funkce pro částku, datum, km.
6. Systémová okna → společné okno. 7. Společné záložky (se záložkou v adrese), kolečko, prázdný stav, chyba.
8. Teprve potom velké obrazovky (Pobočky, Marketing, Logistika, SOS) a přeskupení menu.
