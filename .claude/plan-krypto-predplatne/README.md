# Plán: platby kryptoměnou + předplatné (zadání majitele 2026-12-13)

Tento adresář je **prováděcí plán pro jiný model** (majitel ho spustí později). Autor plánu kód NEMĚNIL — jen prozkoumal stav repa (commit `f6e972a`, main po PR #2245) a sepsal postup. Čísla řádků v plánu jsou orientační k tomuto commitu; **každé místo si před úpravou najdi `grep`em a přečti**.

## Pořadí čtení
1. `README.md` (tento soubor) — pravidla, fáze, rozhodnutí, stav.
2. Krypto (připraveno k provedení): `K1_krypto_navrh.md` → `K2_krypto_sql.md` → `K3_krypto_edge.md` → `K4_krypto_velin_vratky.md` → `K5_krypto_web.md` → `K6_krypto_appka.md` → `K7_krypto_testy_spusteni.md`.
3. Předplatné (připraveno k provedení po rozhodnutích majitele 2026-12-13; zbylé otázky s výchozími volbami v `P4` §2): `P1_predplatne_navrh.md` (pravidla a rozhodnutí) → `P2_predplatne_backend.md` (databáze, pojistky) → `P2b_predplatne_edge_stripe.md` (edge, Stripe, výpočty) → `P3_predplatne_ui.md` (web, appka, Velín) → `P4_predplatne_otazky_rizika.md` → `P5a_smlouva_cast1.md` + `P5b_smlouva_cast2.md` (smlouva pro advokáta) → `P6_emaily.md` → `P7_letak_texty.md` (stránka, srovnání, leták) → `P8_predplatne_postup_testy.md` (postup, zkoušky, spuštění) → `P9_doprava_predplatitele.md` (sleva na dopravu, jen ČR) → `P9b_doprava_samoobsluha.md` (doprava ze samoobslužných poboček — postup předání přes kiosk a Velín) → `P10_vse_samoobsluzne.md` (vše samoobslužně: úprava přistavení, výměna motorky, další období; má přednost před staršími formulacemi). → **`P11a_kontrola_kombinaci.md` + `P11b_kontrola_kombinaci.md` (kontrola kombinací proti kódu 2026-12-13 — ZÁVAZNÉ opravy, mají přednost před VŠEMI soubory P1–P10; čti je před každou fází P a u každé fáze je zapracuj)**.

## Závazná pravidla (výtah z `/CLAUDE.md` + doplnění pro tento úkol)
- Na začátku KAŽDÉ session: přečti `/CLAUDE.md`, příslušné části `SUPABASE_BACKEND_STATE_1–6.md` (grepem — jsou obrovské) a zkontroluj otevřená issues `sql-deploy-failed` / `backup-failed` (`gh api`, REST).
- **SQL nikdy rovnou do `supabase/migrations/`.** Nejdřív celé znění majiteli do chatu (plus návrh v `.claude/plan-krypto-predplatne/sql-navrhy/`), po jeho „ano“ přesun do `supabase/migrations/` a aktualizace STATE souborů. Migrace musí být finální, idempotentní, bez `BEGIN/COMMIT`, každá nová funkce `REVOKE ALL … FROM PUBLIC, anon` (vzor `20261011d_revoke_anon_execute.sql`) a pak cílené `GRANT`.
- **Majitel merguje větev do `main` kdykoli** → edge funkce, SQL a Velín musí být v KAŽDÉM commitu bezpečně nasaditelné. Nové chování je **nečinné, dokud neexistuje jeho SQL** — vzor detekce: `isMissing()` v `supabase/functions/fio-sync/util.ts`, `bankSqlMissing` v `_shared/bank-request.ts`, `safe()/isMissing` ve `velin/src/pages/accounting/bank/bankApi.js`. A dokud není zapnutý přepínač (feature flag), zákazník nic nového nevidí.
- **Appka = dva stromy** (`motogo-app-flutter` Android master, `motogo-app-flutter-ios`): každá změna sdíleného kódu v obou ve stejném commitu, `diff -rq` obou `lib/` smí ukázat jen 20 záměrných rozdílů (seznam v `/CLAUDE.md`). V repo iOS stromu NIKDY `flutter pub get/analyze/test/build` (jen na kopii mimo repo). Testy jen v Android stromu. **Žádné nové závislosti** (iOS pinuje starší balíčky, `.dart_tool` je verzovaný). Nový vzhled v2 i starý vzhled musí oba fungovat (kill-switch).
- **Web**: PHP 7.4 i 8.4 (`php motogo-web-php/scripts/php74_scan.php motogo-web-php` → `hits: 0`), JS v repu je psaný hustě/minifikovaně bez build kroku → novou logiku dávej do NOVÝCH souborů, do starých jen malé háčky. Web nahrává majitel ručně → na konci mu dát `.zip` + seznam souborů. Texty v 8 jazycích (cs, en, de, es, fr, nl, pl, uk).
- Soubor max ~5000 tokenů. Žádná změna UX/flow nad rámec tohoto plánu („Pozor ať neomezíš nikde funkčnost“).
- Živá databáze: jen čtení (REST GET / read-only RPC s veřejným klíčem z `motogo-web-php/config.php`), nikdy zápis, klíč nevypisovat.
- **Tajné a citlivé údaje:** veřejné klíče peněženek (xpub) ani adresy NIKDY do repa, chatu, logů ani `app_settings` (ta je veřejně čitelná). Zadává je majitel sám ve Velínu. Žádné soukromé klíče systém nikdy nevidí.
- PR vytvářet jen na výslovný pokyn majitele; nikdy nemergovat. Majiteli psát česky, krátce, bez žargonu.
- Po každém dokončeném kroku odškrtni stav dole (aby další session věděla, kde pokračovat).

## Fáze (doporučeně 1 fáze = 1 session)
| # | Fáze | Výstup | Závisí na |
|---|---|---|---|
| K-1 | SQL návrh krypta | text SQL majiteli + soubory v `sql-navrhy/` | — |
| K-2 | Edge jádro (nečinné) + testy | `crypto-payment`, `crypto-sync`, `_shared/crypto/*`, větev v `process-payment`, doklady, e-maily | souhlas K-1 (kód ale smí být na větvi dřív — je nečinný) |
| K-3 | Velín: přepínače, peněženky, Finance → Krypto | nové soubory ve `velin/src/pages/accounting/crypto/` | K-1 |
| K-4 | Vratky: krypto ručně + odznak „vratka“ pro VŠECHNY platby | Velín + `process-refund` + stránka pro adresu | K-1 |
| K-5 | Web | `crypto-pay.php`, `js/crypto-pay.js`, háčky v 5 tocích | K-2 |
| K-6 | Appka 5.0.5+123 | oba stromy, oba vzhledy | K-2 |
| K-7 | Ověření + ostrý test malou částkou + zapnutí | protokol testu | vše |
| P-0…P-7 | Předplatné | postup, „hotovo když“ a protokol zkoušek v `P8` | doporučeně po části K (jde i samostatně) |

## Rozhodnutí majitele (2026-12-13) — závazná
1. Vlastní peněženky, žádná třetí strana, vše jen on-chain (žádný Lightning).
2. Mince: BTC, LTC, DGB; stablecoiny USDT a USDC na Tronu a Ethereu. (Pozn. autora: USDC na Tronu vydavatel Circle v roce 2024 ukončil → nabízet jen USDT‑Tron, USDT‑Ethereum, USDC‑Ethereum. DOGE zatím ne; návrh je stavěný tak, aby šla mince přidat jen konfigurací.)
3. Kurz platí od kliknutí standardně 3 hodiny (možná až 24 h); kurzovou ztrátu majitel neřeší, kryptoměny drží.
4. Kryptoměnou jde platit VŠE: nové rezervace, výpůjčka výbavy, doplatky úprav, „přidat kus“, e‑shop, poukazy, později roční předplatné.
5. Zapínání ve Velínu (CMS → Feature flags), zvlášť web a aplikace; výchozí stav vypnuto; spustí se až po nahrání webu a vydání appky.
6. Vratky VŽDY v kryptoměně a VŽDY ručně: systém spočítá částku, zákazník dostane informaci, Velín ukáže „vrátit X na adresu Y“, obsluha pošle a u rezervace potvrdí. Lhůta v textech „do 30 dnů“.
7. Každá rezervace s neprovedenou vratkou (karta, účet i krypto) má v přehledu rezervací výrazný odznak.
8. Firma není plátce DPH → žádné DPH v cenách ani textech předplatného.
9. Předplatné: 3 tarify dle zadání V1.2 (v `P1`), zapínání přes Feature flags, prodej přes e‑shop (web i appka), stránka u poukazů („Poukazy a předplatné“), animované tlačítko na Domů v appce; kryptoměnou jen roční platba.

## Potvrzeno majitelem 2026-12-13 (druhé kolo) — krypto
- Vratka ve STEJNÉ minci, jakou zákazník platil; množství = poměrná část přijatých mincí (kurz původní platby); síťový poplatek platí MotoGo.
- Rezervace drží termín při krypto platbě 3 hodiny — **i v appce** (dnes appka drží 30 min; u krypta se lhůta i odpočet na obrazovce řídí platností krypto požadavku — K1 §5, K6 „Zákazník odejde před zaplacením“). 24 h jen e‑shop, poukaz, předplatné.
- Tři přepínače: web, Android, iPhone zvlášť.
- Adresu pro vratku zadává zákazník sám přes odkaz z e‑mailu.
- Nedoplatek: majitel se ptal, co to znamená (vysvětleno v závěrečné zprávě). Dokud neřekne jinak, platí výchozí 1 % (`underpay_tolerance_pct`, nastavitelné ve Velínu): pošle‑li zákazník nejvýš o 1 % méně (peněženka si strhla poplatek, zaokrouhlení), platba se uzná celá; větší rozdíl jde obsluze k rozhodnutí.

## Rozhodnutí majitele 2026-12-13 (druhé kolo) — předplatné
Úplný seznam R1–R19 je v `P1` §2 (obnovení po roce, časová osa neplacení, vše u výpůjčky zdarma včetně výbavy pro dva, úpravy rezervací neobejitelně, samoobslužná správa, odstoupení do 14 dnů, vyšší tarif kdykoli, smlouva a e‑maily, leták místo kalkulačky). Otevřené body s výchozí volbou: `P4` §2 (hlavně přistavení na adresu).

## Rozhodnutí majitele 2026-12-13 (třetí kolo) — předplatné
- Přistavení na adresu se slevou podle tarifu: START 30, STANDARD 20, PREMIUM 10 Kč za km (běžně 40 Kč); základní poplatek zůstává běžný (předpoklad, `P4` §2).
- Roční platba kartou se po roce obnovuje AUTOMATICKÝM stržením („jako každé jiné předplatné“) → platba kartou je vždy Stripe Subscription (interval měsíc / rok); převod a krypto se obnovují zaplacením výzvy.
- „Chci čerpat hned“ je nepovinné: bez něj první jízda nejdříve 15. den od zaplacení; při odstoupení se pak vrací vše.
- Řídit smí jen předplatitel. Obnovení vždy o dalších 12 měsíců.

## Rozhodnutí majitele 2026-12-13 (čtvrté kolo) — předplatné
- Sleva na dopravu platí pro VŠECHNY výpůjčky předplatitele (i běžně placené), jen po České republice; předplatitel si smí objednat dopravu i ze samoobslužných poboček → `P9` (část B má vlastní vypínač a zkoušku na pobočce).
- Neprojde‑li po roce stržení platby za další období, smlouva po 3 dnech končí bez dluhu („platba je předem“). Upomínky 30 + 30 dnů a vymáhání celého roku platí pro měsíční splátky uvnitř období.
- Bez „chci čerpat hned“ se prvních 14 dnů nejezdí, ale rezervace na 15. den a později (až 3) lze vytvářet hned.

## Rozhodnutí majitele 2026-12-13 (páté kolo) — přistavení ze samoobslužné pobočky
- Obsluha přijede na kiosek, zadá kódy rezervace (má je), vezme výbavu a motorku a protokol na kiosku vykliká. Rezervace se aktivuje AŽ když zákazník podepíše předávací protokol ve Velínu — stejně jako na pobočce s obsluhou (nadiktuje kód, podepíše se); protokol je už předvyplněný z kiosku → `P9b`. Kiosk se nemění.

## Rozhodnutí majitele 2026-12-13 (šesté kolo) — vše samoobslužně
- „Chci, aby všechno šlo v samoobsluze, jak na webu, tak v aplikaci.“ Žádná cesta zákazníka nesmí končit výzvou volat / psát → `P10` (úprava místa a přistavení, výměna motorky i na část výpůjčky, rezervace do dalšího období, tlačítko dalšího kroku u každého zamítnutí). Postup předání u přistavení ze samoobslužné pobočky (P9b) majitel potvrdil: protokol se podepisuje JEN ve Velínu při předání (ne v appce, ne na webu).

## Rozhodnutí majitele 2026-12-13 (sedmé kolo)
- Den navíc nad limit tarifu si zákazník normálně doplatí v úpravě rezervace (web i appka), je‑li motorka volná — primární cesta; druhá možnost je vyšší tarif (P10 §4, fáze P‑E povinná).
- Změna místa samoobslužně i u zlevněné dopravy, pro přistavení i odvoz; sleva platí i na dopravu přidanou později.
- Výměna motorky za 0 Kč, dokud součet dnů nepřekročí limit tarifu.
- Rezervace do dalšího roku: ano.
- Každá hláška: proč to nejde, jak postupovat, tlačítko na další krok a „Zpět“.

## Kontrola kombinací 2026-12-13
- Pět nezávislých kontrol proti kódu (vytvoření, úpravy, peníze a zprávy, samoobsluha s dopravou, život předplatného) → `P11a`/`P11b`. Rozhodnutí majitele 2026-12-14 (P11b §8): vozík u předplatného zdarma; kód VRACENI 200 Kč jen za první 3 jízdy každého zákazníka, předplatné nikdy (fáze P‑V, platí pro všechny); vypnutí prodeje = žádná nová koupě ani prodloužení, stávající doběhnou nebo zruší.

## Stav (odškrtávej)
- [x] K-1 SQL návrh odeslán majiteli · [x] schválen (2026-12-14) · [x] v `supabase/migrations/` (`20261214a–c`, 6 souborů) + STATE
- [x] K-2 edge jádro · [x] testy Deno zelené (275/0)
- [x] K-3 Velín přepínače + peněženky + Finance → Krypto
- [x] K-4 vratky krypto + odznak vratek pro všechny platby
- [x] K-5 web (php74_scan 0; zip na konci)
- [x] K-6 appka 5.0.5+123 (oba stromy, diff 20, testy)
- [ ] K-7 ostrý test, zapnutí
- [x] P-0 příprava a ověření · [x] P-1 SQL návrh majiteli (`sql-navrhy/p01–p16`, lokální testy) · [ ] schválen · [ ] v `supabase/migrations/` + STATE
- [x] P-2 edge + Stripe (Deno 299/0; [ ] majitel nastavil Stripe) · [x] P-3 Velín · [x] P-4 web (zip majiteli) · [x] P-5 appka 5.0.5
- [ ] P-D doprava část A · [ ] část B (návrh majiteli, zkouška na pobočce, vypínač)
- [ ] P-S vše samoobslužně (P10) · [ ] P-E dny navíc za běžnou cenu (povinné)
- [x] P-V kód VRACENI jen za první 3 jízdy (P11b §8.2)
- [ ] P-K opravy z P11a/P11b zapracované (každá se zkouškou z P11b §9)
- [ ] P-6 protokol zkoušek (15 bodů) · [ ] advokát schválil smlouvu · [ ] P-7 zapnutí
