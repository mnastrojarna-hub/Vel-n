# Plán: platby kryptoměnou + předplatné (zadání majitele 2026-12-13)

Tento adresář je **prováděcí plán pro jiný model** (majitel ho spustí později). Autor plánu kód NEMĚNIL — jen prozkoumal stav repa (commit `f6e972a`, main po PR #2245) a sepsal postup. Čísla řádků v plánu jsou orientační k tomuto commitu; **každé místo si před úpravou najdi `grep`em a přečti**.

## Pořadí čtení
1. `README.md` (tento soubor) — pravidla, fáze, rozhodnutí, stav.
2. Krypto (připraveno k provedení): `K1_krypto_navrh.md` → `K2_krypto_sql.md` → `K3_krypto_edge.md` → `K4_krypto_velin_vratky.md` → `K5_krypto_web.md` → `K6_krypto_appka.md` → `K7_krypto_testy_spusteni.md`.
3. Předplatné (PRVNÍ NÁVRH — neprovádět, dokud majitel neodpoví na otázky v `P4`): `P1_predplatne_navrh.md` → `P2_predplatne_backend.md` → `P3_predplatne_ui.md` → `P4_predplatne_otazky_rizika.md`.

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
| P-1…P-5 | Předplatné | viz `P1`–`P4` | odpovědi majitele |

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

## Předpoklady autora (platí, dokud majitel neřekne jinak) — viz otázky v závěrečné zprávě
- A1: Vratka se posílá ve STEJNÉ minci, jakou zákazník platil; množství = poměrná část přijatých mincí (kurz původní platby), síťový poplatek platí MotoGo.
- A2: Rezervace motorky drží termín při krypto platbě nejvýš 3 h (delší lhůta by blokovala motorky); 24 h jen tam, kde se nic neblokuje (e‑shop, poukaz, předplatné).
- A3: Tři přepínače: web, aplikace Android, aplikace iPhone (kvůli schvalování Applu jde iPhone vypnout zvlášť).
- A4: Nedoplatek do 1 % se přijme sám; větší nedoplatek / pozdní platba k obsazenému termínu jde obsluze.
- A5: Adresu pro vratku zadává zákazník sám přes odkaz z e‑mailu (nikdy se nevrací „odkud to přišlo“ — z burzy by se peníze ztratily).

## Stav (odškrtávej)
- [ ] K-1 SQL návrh odeslán majiteli · [ ] schválen · [ ] v `supabase/migrations/` + STATE
- [ ] K-2 edge jádro · [ ] testy Deno zelené
- [ ] K-3 Velín přepínače + peněženky + Finance → Krypto
- [ ] K-4 vratky krypto + odznak vratek pro všechny platby
- [ ] K-5 web (php74_scan 0, zip majiteli)
- [ ] K-6 appka 5.0.5+123 (oba stromy, diff 20, testy)
- [ ] K-7 ostrý test, zapnutí
- [ ] P: odpovědi majitele → doplnit `P1`–`P4` → provést
