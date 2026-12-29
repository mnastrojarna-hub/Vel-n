# Rozpory — pokračování: běžný provoz (rezervace, motorky, zákazníci, sklad) (2026-12-29)

Navazuje na `ROZPORY.md` (stejné značky: **✔** = zkontrolováno podruhé v kódu, **?** = podezření;
závažnost **A** rozhodnutí / peníze, **B** mate, **C** kosmetika; cesty pod `velin/src/`, `P/` = `pages/`,
`C/` = `components/`).

## 7. Rezervace

| # | Záv. | Co | Kde |
|---|---|---|---|
| R1 | A ✔ | **Štítek stavu × filtr × Dashboard.** Štítek se dopočítává z dat: zaplacená rezervace, kterou nikdo nepřevzal a termín už skončil, má štítek „Dokončeno“. Filtr ale hledá podle stavu v databázi — najde ji filtr „Nadcházející“, filtr „Dokončeno“ ne. Dashboard „Akt. / Čekající“ ji počítá také | `C/ui/StatusBadge.jsx:23–46` × `P/Bookings.jsx:173–179` × `P/Dashboard.jsx:109–110` |
| R2 | B ✔ | **OPRAVENO** — **Stejný stav, pět různých textů**: „Čeká na platbu“ × „Čekající“; „Dokončeno“ × „Dokončená“ × „Dokončena“; „Zrušeno“ × „Zrušená“; na Dashboardu jiná barva a chybí „Dokončeno SOS“ | `StatusBadge.jsx:10–16`, `P/booking/bookingConstants.js:45–48`, `P/dashboard/DashboardWidgets.jsx:8–15`, `P/Bookings.jsx:303` |
| R3 | A | **Platba**: seznam štítek odvozuje (zaplaceno + zrušeno = „Čeká na vrácení“), filtr platby hledá syrový stav → filtr „Zaplaceno“ vrátí i řádky se štítkem „Čeká na vrácení“. Kalendář flotily bere „zaplaceno“ jinak než seznam. „Zaplaceno“ je definováno na 7 místech třemi způsoby | `bookingConstants.js:209–231`, `P/Bookings.jsx:181`, `C/fleet/BookingsCalendar.jsx:104–106`, `lib/revenueUtils.js`, `P/Finance.jsx:109` |
| R4 | A ✔ | **Částka**: seznam ukazuje součet dokladů o platbě (a jen když žádný není, cenu rezervace); detail, karta zákazníka, Dashboard a kalendáře ukazují cenu rezervace. Liší se u poukazu, částečné platby a doplatku. Řazení a filtr „Částka“ přitom jedou podle ceny rezervace, ne podle zobrazeného čísla | `P/booking/BookingsTable.jsx:74` × `P/booking/DetailTabSections.jsx:382`, `P/CustomerSubTabs.jsx:42`, `P/Bookings.jsx:185–186` |
| R5 | B | Filtry „nadcházející“, zákazník, model, země a délka se použijí až po rozdělení na stránky → stránka má méně řádků a počet nahoře nesedí | `P/Bookings.jsx:199–211` |
| R6 | B | **OPRAVENO** — **Stav SOS**: panel SOS „Nový / Potvrzeno“ × detail rezervace „Nahlášeno / Přijato“ | `P/SOSConstants.jsx:51–55` × `DetailTabSections.jsx:16` |

## 8. Motorky

| # | Záv. | Co | Kde |
|---|---|---|---|
| F1 | A ✔ | **OPRAVENO** — **Stav motorky**: Flotila, Servis, Pojistky „Aktivní / V servisu / Dočasně vyřazena / Trvale vyřazena“ × Pobočky → Motorky „Dostupná / Pronajatá / V servisu / Nedostupná / Vyřazena“. Stav „pronajatá“ v databázi není — právě půjčená motorka svítí na pobočce jako „Dostupná“ | `P/BranchDetailModal.jsx:126–132` × 8 kopií druhé mapy |
| F2 | A ✔ | **Kalendář všech rezervací** načítá jen motorky ve stavu „aktivní“ → motorka v servisu z něj zmizí i se svými rezervacemi; kalendář v detailu motorky je ukáže. V zimě (22 z 27 motorek ve stavu servis) je společný kalendář skoro prázdný | `P/booking/GlobalCalendar.jsx:85` |
| F3 | A ✔ | **„Využití flotily“**: Dashboard = počet všech aktivních a budoucích rezervací (i za měsíc) / počet aktivních motorek, strop 100 %; Flotila „Nejvíce vytížené“ = počet budoucích rezervací, jen v rámci jedné stránky; Analýza má dalších pět vzorců (`ROZPORY.md` P2) | `P/Dashboard.jsx:115–116`, `P/Fleet.jsx:111–128, 203` |
| F4 | B | **OPRAVENO** — **Nájezd**: Flotila číslo bez jednotky, Pobočky vždy „km“ (i u motorky vedené v motohodinách), detail motorky správně km / motohodiny | `P/Fleet.jsx:381`, `P/BranchDetailModal.jsx:437`, `P/FleetDetail.jsx:248` |
| F5 | B | „Obsazené dnes / v období“ ve Flotile se filtrují až po rozdělení na stránky; jednou s testovacími rezervacemi, jednou bez | `P/Fleet.jsx` |

## 9. Zákazníci

| # | Záv. | Co | Kde |
|---|---|---|---|
| K1 | A | **Doklady „v pořádku“ — 4 definice**: seznamy (vyplněná čísla + fotky) × profil („Ověřen“ podle čtečky dokladů) × aktivace rezervace (skupina ŘP + ověření) × brána kódů. Zákazník může mít v profilu „Ověřen“, v seznamu červený štítek a při aktivaci varování | `C/DocsStatusPills.jsx`, `P/CustomerProfileTab.jsx:185–186`, `P/BookingDetail.jsx:205–208`, `lib/docVerification.js` |
| K2 | B ✔ | **Počet rezervací a průměrná částka** v seznamu = všechny rezervace včetně zrušených, nezaplacených a testovacích (a jen pro prvních 50 zákazníků stránky); „Skóre“ v detailu = jen dokončené | `P/Customers.jsx:111–128` × `P/customer/CustomerScoreWidget.jsx:62–66` |
| K3 | C ✔ | **OPRAVENO** — Seznam počítá „incidenty“ podle stavu rezervace, který neexistuje → vždy 0 | `P/Customers.jsx:128` |

## 10. Sklad, odznaky a záhlaví

| # | Záv. | Co | Kde |
|---|---|---|---|
| O1 | B ✔ | **OPRAVENO** — **„Pod minimem“**: Dashboard počítá i položky s minimem 0 a stavem 0; zvonek a stránka Sklad jen položky s nastaveným minimem → Dashboard hlásí víc. Dashboard vede na jinou adresu než zvonek | `P/Dashboard.jsx:112` × `C/Topbar.jsx:86`, `P/Inventory.jsx:63` |
| O2 | B | **Odznak výbavy** počítá jen otevřené chybějící kusy; stránka se otevře jinde, seznam „Chybí kus“ ukazuje čtyři stavy a při otevření se přepočítá → číslo se po kliknutí může změnit | `C/Sidebar.jsx:86`, `P/Logistika.jsx:274` |
| O3 | B | **Odznak Financí** (banka, krypto) vede na „Přehled“, ne na záložku, které se týká; odznak Zpráv vede na SMS → Log, nepřečtené jsou v Chatu | `C/Sidebar.jsx`, `P/Finance.jsx`, `P/Messages.jsx` |
| O4 | B | **OPRAVENO** — **STK**: zvonek a Dashboard počítají všechny motorky (i vyřazené a dětské), záložka STK dětské vynechává | `C/Topbar.jsx:80`, `P/Dashboard.jsx:118`, `P/government/StkTab.jsx:21–24` |
| O5 | C | **OPRAVENO** — **Nadpis v horní liště** má vlastní seznam názvů: u Předplatného a u všech detailů stojí „Velín“ | `C/Topbar.jsx:9–34` |
| O6 | A | **OPRAVENO** — **Výdaje**: Dashboard = vše, co není tržba; Finance = jen záznamy typu výdaj. Příjmový záznam bez slova „pronájem / rezervace“ se na Dashboardu počítá jako výdaj → zisk na Dashboardu vychází nižší | `P/Dashboard.jsx:136` × `P/Finance.jsx:162`, `lib/revenueUtils.js:10–18` |
| O7 | A ? | Dashboard a Finance čtou posledních 1 000 dokladů; součty záloh ve Financích čtou nejvýš 1 000 řádků bez řazení → až bude dokladů víc, starší měsíce v grafech tiše klesnou a součty začnou skákat | `P/Dashboard.jsx:79`, `P/Finance.jsx:107, 171` |

## 11. Stránky, které při pouhém otevření samy mění data ✔

**Stav 2026-12-29:** první polovina opravena, zbytek čeká na SQL — `OPRAVENO_2.md` §5.

Tohle není rozpor dvou čísel, ale důvod, proč se čísla mění „sama“ — a hlavní důvod, proč běžící Velín
neprocházím bez pojistky, která zápisy zastaví.

| # | Co se stane | Kde |
|---|---|---|
| A1 | **Otevření Rezervací** spustí v prohlížeči čtyři „opravy“: (1) rušení nezaplacených — dnes už jen když server nehlásí jednotnou lhůtu; (2) přepnutí zaplacené rezervace na „aktivní“ s časem převzetí = teď — na obou dnešních typech poboček se přeskočí, zbývá pro motorku bez pobočky; zákazníkovi bez dokladů přitom zapíše upozornění a volá funkci `send-notification`, která v repu není; (3) rezervaci „čeká na platbu + zaplaceno“ přepne na aktivní / rezervovanou; (4) **vystaví konečné faktury** ke skončeným zaplaceným rezervacím, které ji nemají | `P/Bookings.jsx:111–116`, `P/booking/bookingsAutoFix.js` |
| A2 | **Otevření Flotily** přepočítá stavy motorek podle servisu a vrátí do provozu motorky po datu „nedostupná do“ — ale jen ty na zobrazené stránce. Počet aktivních motorek na Dashboardu se tak může změnit jen tím, že někdo otevřel Flotilu | `P/Fleet.jsx:166, 188–199` |
| A3 | **Otevření „Chybí kus“** přepočítá chybějící výbavu | `P/Logistika.jsx:274` |

Důsledek: výsledek závisí na tom, kdo a kdy má Velín otevřený. Cíl: tyto zásahy dělá jen server (plánovaná
úloha), obrazovka jen čte. Před přesunem ověřit u každého, že serverová obdoba existuje a dělá totéž.
