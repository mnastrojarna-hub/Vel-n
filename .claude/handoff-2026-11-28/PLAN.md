# Plán pokračování — STAV 3. 12. 2026 odpoledne (tohle platí; starší text níže je historie)

**Hotovo a na větvi `claude/moto-go-mobile-conversion-gqg5qo` (od merge #2238 nic v main):**
- Web: ikony motorky/výbavy, vlastní výběr motorky v kalkulačce, opravy PHP 7.4 (+ `scripts/php74_scan.php`),
  **platba QR kódem / převodem** pro poukaz, výbavu a doplatek úpravy (`bank-qr.php`, `js/bank-qr.js`,
  `css/bank-qr.css`, `js/gear-rental-qr.js`, `js/pages-upravit-rezervaci-bank.js`, texty `bankqr.*` v 8 jazycích;
  zkouška v prohlížeči `fioqr/web_shots/web_qr_test.js`, 23/23). Balíček pro majitele:
  `scratchpad/web_upload5/web_motogo24_2026-12-03b.zip` (132 souborů od 9255ba70; smazat `data/oblasti.php`,
  `pages/oblasti.php`, `pages/oblasti-detail.php`, vyprázdnit `.cache/pages`). Seznam = `git diff --name-only 9255ba70 -- motogo-web-php`.
- Velín: záložka Finance → Banka (bez DB části jen klidné upozornění), popisek „doplatek (převod)“.
- Edge: `fio-sync`, `qr-payment`, `process-payment` (pay_method:'bank') — zapojené, bez SQL spí (parity testy).
- Appka: 5.0.3 (A–E), provozovatel, level-up, nové ikony motorky/výbavy (`mg_icon_paths.dart`, oba stromy).

**Čeká na majitele:**
1. „ano“ k SQL `fioqr/sql_final/20261130*.sql` (8 souborů, přehled `PREHLED_ZMEN.md`; 3. 12. znovu ověřeno:
   2× aplikace beze změny schématu, 66 kontrol). Po „ano“: zkopírovat do `supabase/migrations/`, STATE_1–6 podle
   `fioqr/sql_final/STATE_ZMENY.md`, CLAUDE.md odstavec, commit. Pořadí pro majitele: ano → merge → nahrát web.
2. Po nasazení: ve Velínu → Finance → Banka zadat platnost tokenu a zarážku na dnešek; ověřit, že `FIO_API_TOKEN`
   patří k účtu 2303580494/2010.
3. Nahrát web na všechny domény; Search Console; Ctrl+F5 Velín; secret `SLEVOMAT_STORAGE_STATE` chybí (workflow padá).

**Zbývá udělat (já):**
- Appka: převzít závěrečnou zprávu agenta kalkulačky s přistavením (celé sady Android + iOS kopie, analyze,
  `diff -rq` = 20, snímky `calc/shots/`) → commit → napsat majiteli „appka 5.0.3 k buildu“.
- Po SQL naostro: smazat `_tests/legacy/*` a parity testy; QR u košíku e-shopu (zboží) zatím není (`bank_not_allowed`).
- Dluhy: `datova-schranka` `btoa` na ne-Latin1 (oprava by začala opravdu odesílat přes API → jen se souhlasem
  majitele); Velín `webTexts*.js` výchozí kopie + přegenerovat `lang/pages_cs.php`; ověřit `.htaccess` na produkci;
  nakonec smazat tuhle složku.

---

# Plán pokračování (stav 2. 12. 2026 večer)

Větev `claude/moto-go-mobile-conversion-gqg5qo`. Složka `.claude/handoff-2026-11-28/` je dočasná předávka (podklady: `fioqr/`, `calc/`, `otazky/`, `poznamky_session.md`) — po dokončení všeho smazat.
Pravidla navíc viz CLAUDE.md: majitel merguje větev sám a kdykoli → edge/Velín kód musí být v každém commitu bezpečně nasaditelný; web se nahrává ručně a musí běžet na PHP 7.4 i 8.4 (`php motogo-web-php/scripts/php74_scan.php motogo-web-php` → `hits: 0`).

## Co je naostro / hotovo
- Naostro (merge 28. 11.): slevové kódy u výbavy a poukazů, přepínač e-shopu web/appka, SEO texty (web, blog, motorky, FAQ), úvodní stránka pro „půjčovna motorek“ + „motopůjčovna“, oprava skútrů na ŘP B, **nový provozovatel MotoGo24 s.r.o.** (doklady, e-maily, smlouvy, Velín; staré doklady drží původního vystavitele). 3 PDF e-shopu majitel nahrál.
- Web v repu hotový a zkontrolovaný (PHP 7.4 scan 0 nálezů): SEO, provozovatel, kalkulačka s přistavením, kalendáře, názvy doplňků přistavení. Majitel má balíček `web_motogo24_2026-12-02.zip` (2. 12.) — nahráno jen na .com (tam s ručně opraveným `config.php`, ten je teď shodný s repem); zbývá .cz, .de, .es, .fr, .nl, .pl. Stav 2. 12.: .fr/.nl/.pl úvod 500 (stačí nový `config.php`), .de 503, .cz/.es odsud neověřitelné.
- Obrázky blogu na úvodní stránce .com se načítají (ověřeno 2. 12., na fotce jen pomalé načtení).

## Pořadí práce

### 1. Web — vzhled (majitel 2. 12.; zadání „ať to vypadá pěkně, moderně, propracovaně“) — odhad 3–4 h
**1a. Ikony.** Dnes tenké čárové 24×24 (motorka = dva kroužky a čáry, helma = oblouk), definované pětkrát zvlášť: `landing.php:204 lpIcon()`, `landing-trust.php:13/29`, `landing-info-dom.php:27 lpiIcon()`, `pages/katalog-v2-ui.php:10 kfIcon()`, `pages/pobocky-v2-ui.php:9 pbIcon()` (+ dohledat JS kopie v `js/landing-*.js`, `js/gear-rental*.js`, `js/landing-calc*.js`). Nejhůř vypadá velká dlaždice „Půjčení výbavy“ na úvodní stránce (`landing-gear-promo.php`, helma zvětšená na ~100 px).
- Kroky: (1) inventura VŠECH ikon webu se snímkem (tabulka: kde, jak vypadá, nechat/překreslit); (2) jedna sdílená sada v jednom souboru — motorka, helma (integrálka s hledím), bunda, kalhoty, rukavice, boty, kukla, vozík + ostatní slabé; styl emblému/loga: plné tvary s detailem, čitelné ve 20 px i 100 px, pro velké dlaždice detailnější varianta; (3) všech pět funkcí bere ze sdílené sady; (4) snímky před/po (1280 a 360 px) majiteli KE SCHVÁLENÍ před předáním k nahrání.
- Beze změny rozložení, textů a chování. Totéž posoudit u ikon v appce (majitel mluvil jen o webu — zeptat se).
**1b. Výběr motorky v kalkulačce.** `pages/katalog-calc.php:196` = systémový `<select id="kc-moto">` (na Windows vypadá zastarale). Nahradit vlastním výběrem ve vzhledu webu jako v rezervačním formuláři (dohledat komponentu výběru motorky v `pages/rezervace.php` + `js/pages-rezervace*.js` a použít ji / její styl): fotka, název, kategorie, cena od, stav, klávesnice, na mobilu spodní list. Logika `js/landing-calc*.js` beze změny — původní `<select>` může zůstat skrytý jako nositel hodnoty. 8 jazyků, snímky.
- K ověření u majitele: v zimě mají všechny motorky v seznamu „v servisu / under maintenance“ (stav motorek z Velínu) — nechat, nebo psát „volná od 26. 3.“?

### 2. Appka 5.0.3 — dokončit a předat „k buildu“ — odhad 2–3 h
- Hotovo: rank pryč z Trasy → Moje, e-shop jako motorky, „Nová rezervace“, „Rezervovat“ na kartě motorky, level-up opravy, nový provozovatel (`lib/core/operator_info.dart`, faktury ze `issuer_snapshot`, karta SOS). Celá Android sada 28. 11. zelená (7589).
- Zbývá: **kalkulačka s přistavením** (Motorky → Spočítat cenu → krok ④) — rozpracováno: `lib/features/catalog/v2/calc/calc_step_handover_v2.dart`, `calc_state.dart`, `calc_receipt_v2.dart`, `calc_total_v2.dart`, `calc_sticky_v2.dart`, `core/booking_address_carry.dart`, `booking/booking_quote.dart`, `booking/booking_entry.dart`, `booking/v2/booking_carry_v2.dart`, `booking/v2/sections/handover_v2.dart`, `translations_ext_68_calc_delivery.dart`, test `test/v2/screens/calc_delivery_widget_test.dart`. Zadání `calc/design.md` (APP) + `calc/delivery_rules.md`. Rozhodnutí: pravidla 1:1 s rezervačním formulářem appky; jen v kalkulačce (ne na detailu); při <6 h jen upozornění; přenos do rezervace přes `startBookingFromSelection`; účtenka kalkulačky = cena v rezervaci (test).
- Pak: plná sada Android + iOS kopie mimo repo, analyze (Android 142/iOS 137 výchozí), `diff -rq` = 20, snímky, řádek v DESIGN_V22.md (5.0.3), majiteli „k buildu“. Po vydání v obou obchodech zvednout povinnou verzi (starší verze ukazují starého provozovatele na nových fakturách a v SOS).
- Otázky majiteli (výchozí = nechat): „Rezervovat“ i na Domů; „Nová rezervace“ místo CTA v prázdném stavu; fotky e-shopu celé vs ořez; starý vzhled kalendáře; úvodní animace jen při prvním spuštění (`mg_intro_shown` do keep-listu v `cache_cleanup_service.dart`).

### 3. QR platby + dokončení Fio — odhad 8–12 h (největší úkol)
Podklady: `fioqr/design.md`, `fioqr/current_state.md`, `fioqr/CONTRACT.md`, SQL návrhy `fioqr/sql_drafts/` (20261130a1…f).
Rozhodnutí majitele: synchronizace každou 1 min (zámek proti souběhu, tiché prázdné běhy); platby bez/se špatným VS = jen NÁVRH ve Velínu (stejná částka + podobnost jména) a potvrzení 1 klikem, žádná automatika; doplatek úpravy QR čeká 60 min; nový termín se neblokuje (při obsazení peníze vrací obsluha ručně); nezaplacený poukaz čeká 7 dní, pozdní platba se uzná; slevový kód jak naceněn, poukaz až po připsání peněz; QR u zboží e-shopu až později; pozdní QR rezervace se potvrdí, je-li motorka volná; 4h lhůta od zvolení QR + e-mail při vypršení; QR bez ohledu na čas převzetí.
Stav na větvi (vše NEZAPOJENÉ, nic to nevolá): `supabase/functions/fio-sync/{run,suggest,dispatch,confirm-booking,confirm-order,confirm-change,fio-api,ops-mail,partials,util}.ts`, `process-payment/{bank-change,bank-shop,voucher-order}.ts`, `qr-payment/{handler,request-actions,gear-texts}.ts`, testy `_tests/bank_*`, `fio_sync_flow_test.ts`, `qr_bank_flow_test.ts`, `pp_bank_modules_flow_test.ts`; Velín `velin/src/pages/accounting/bank/` (neregistrováno ve `Finance.jsx`).
Kroky:
1. **B1 backend sync** — dokončit moduly + testy; důkaz „nový kód + dnešní DB = dnešní chování“ (`bank_inert_*`); zapojit `fio-sync/index.ts` jedním krokem. SQL a1–a3, d.
2. **B2 platební požadavky** — `_shared/bank-request.ts`, `process-payment` s `pay_method:'bank'` (doplatek úpravy, poukaz/objednávka), `qr-payment` akce pro existující požadavek, oprava 4h lhůty + e-mail. SQL b1–b2, c, e.
3. **SQL** dotestovat na místní kopii DB (dvakrát, v pořadí nasazení) → majiteli ke schválení s přehledem → `supabase/migrations/` + STATE.
4. **V1 Velín „Banka“** — dokončit, ověřit sestavení, zaregistrovat ve Finance (stavový pruh, K vyřešení/Spárované/Ignorované/Odchozí, detail, návrhy + spárování 1 klikem, ignorovat/vrátit, čekající platby, vratky, datum platnosti klíče + upozornění 30/14/7/3/1/0 dní).
5. **Web** — W1 poukaz QR (`pages/poukazy-objednat.php`, `js/voucher-codes.js`), W2 výbava QR (`js/gear-rental*.js`), W3 doplatek úpravy QR (`js/pages-upravit-rezervaci*.js`): stejné QR okno a texty jako u rezervace motorky, 8 jazyků, PHP 7.4 scan, balíček k nahrání.
6. Po nasazení: majitel ověří Fio klíč (patří k účtu 2303580494, automatické prodlužování), zkušební platba QR.

### 4. Drobnosti a dluhy — odhad 2 h
- Majiteli k rozhodnutí: otázky k textům webu (`otazky/texty_webu.md`) a FAQ (`otazky/faq.md`); nesrovnalosti z auditu FAQ (AI asistent: faktura na firmu, zakázané země; velikosti výbavy ve formuláři vs sklad; kukla; mytí na samoobsluze vs VOP); stránka /pujcovna-motorek přesměrovaná na úvod (potvrdit).
- Velín: výchozí kopie textů `velin/src/pages/cms/webTexts*.js` zarovnat s novými výchozími texty webu; `motogo-web-php/scripts/build_pages_cs.php` + `build_master_json.php` přegenerovat.
- Text `rez.alert.minTimeDelivery` (končí „: + 6 hodin“) — opravit.
- Edge `datova-schranka`: `btoa` na ne-Latin1 XML (odeslání přes API vždy spadne na ruční nahrání).
- Deploy edge funkcí 28. 11. spadl na limitu GitHubu při stahování Supabase CLI (spuštěn znovu) — ověřit, že poslední běh je zelený; zvážit pevnou verzi CLI v `deploy-functions.yml`.
- Workflow Slevomat padá (26. a 27. 11.) — prověřit.
- `.htaccess` pravidlo pro starou adresu článku ověřit na ostrém serveru.
- SEO: úvodní stránku 8–12 týdnů neměnit; první měření nejdřív 4 týdny po nahrání webu na .cz; majitel: nezávislé české odkazy (seznam 20 míst dostal 27. 11.).

## Stav 2. 12. pozdě večer
- **1a ikony — první část HOTOVO:** nový sdílený soubor `motogo-web-php/icons-gear.php` (`mgGearIcons()`: moto, helmet, jacket, pants, gloves, boots, balaclava; obrys + poloprůhledná výplň) a zapojení do `lpIcon()` (landing.php), `lpIco2()` (landing-trust.php) a `pbIcon()` (pages/pobocky-v2-ui.php) přes `array_merge`. Ověřeno vykreslení (úvod, pobočky, katalog, výbava), PHP 7.4 scan 0. Majitel dostal balíček `web_ikony_2026-12-02.zip` (6 souborů vč. config.php a i18n.php) a snímky. Zbývá: reakce majitele na vzhled; inventura OSTATNÍCH ikon webu (lpiIcon, kfIcon, obrázkové ikony `gfx/ico-*.svg` na info stránkách, JS) a překreslení slabých.
- Poučení k odhadům: majitel 2. 12. oprávněně odmítl odhad „3–4 h“ na ikony — samotné ikony zabraly desítky minut. Odhady dávat střízlivě a u malých věcí rovnou dělat.

## Ikony — rozhodnutí majitele 2. 12. (dělat AŽ POZDĚJI, teď nic)
- Vylepšené ikony nasadit VŠUDE na webu až po analýze: inventura všech ikon webu (i `lpiIcon`, `kfIcon`, obrázkové `gfx/ico-*.svg`, ikony v JS) → překreslit slabé ve stejném stylu jako `icons-gear.php` → snímky před/po majiteli.
- Stejně prozkoumat APPKU: majitel si myslí, že staré slabé ikony (motorka, výbava) jsou i tam. Projít `lib/core/v2/icons/` (MgIcons) a starý vzhled, vypsat slabé, navrhnout náhrady; změna v OBOU stromech, patří do některé další verze (ne nutně 5.0.3 — zeptat se).
- Odhady: u malých věcí neodhadovat a nevysvětlovat, rovnou udělat a ukázat.
