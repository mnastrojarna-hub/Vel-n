# Předání práce — krypto + předplatné (stav 2026-12-17)

Pro další session / jiný model. Čti spolu s `README.md` (checklist), `P13_rozhodnuti_2026-12-14.md`
(rozhodnutí majitele), `P12*.md` (API), `VYSVETLENI_PREDPLATNE.md`, `PORADI_MIGRACI.md`, `test_vysledky.md`.

## Kde to žije
- Větev `claude/moto-go-mobile-conversion-gqg5qo`, PR #2246 (otevřený; merguje VÝHRADNĚ majitel).
- SQL v `supabase/migrations/`: krypto `20261214a–c`, `d1–d7`; předplatné `20261215a01–a39`;
  `b1` upozornění na propadlý odkaz krypto vratky; `b2` odvoz při výměně přechází na novou část;
  `b3` banka „Jiné platby“; `b4` SOS náhrada nese odvoz; `b6` e-mail po výměně (přesun ≠ vratka) + SOS doúčtování
  jen rozdílu; `b7a–b7d` vysvětlení (rozpad ceny, fakta v odmítnutích, texty faktur). Číslo `b5` není použité.
- STATE soubory 1–6 jsou doplněné ke všem výše.

## Pravidla, která nejdou z kódu vyčíst
- Majitel merguje kdykoli → každý commit musí být nasaditelný; nové chování nečinné bez svého SQL / přepínače.
- Soubor už ležící v `supabase/migrations/` se NIKDY neupravuje — jen nové soubory. `b6` a `b7b–d` předefinovávají
  celé funkce (`get_my_subscription`, `_sub_apply_to_booking`, `_subscription_change_core`, `subscription_swap_moto`,
  `generate_final_invoice_on_complete`, `trg_send_booking_modified_email`, `_subscription_check`,
  `subscription_check_booking`, `_booking_extras_delivery`, `sos_swap_bookings`) — další změna vychází z NICH.
- Veřejné klíče a adresy peněženek nikdy do repa, chatu, logů ani `app_settings`.
- Živý Supabase jen čtení veřejným klíčem. Nic nebylo zkoušeno proti živé DB, Stripe, blockchainu ani e-mailu.
- Majitel chce: srozumitelná hláška ve 100 % případů (zákazník i obsluha) + všude „zdarma v rámci vašeho předplatného“.

## Jak ověřovat
- Postgres 16 místně (po restartu kontejneru znovu spustit; datadir `/home/pg/mgdb/data`, port 54329, socket `/tmp`).
  Čistý základ = DB `mg_live_d` (živé schéma + krypto); vždy `CREATE DATABASE x TEMPLATE mg_live_d`, pak všechny
  `supabase/migrations/20261215*.sql` v `LC_ALL=C sort` pořadí DVAKRÁT (idempotence). Kontejner je dočasný — když
  DB chybí, obnov ji ze snapshotu větve `supabase-live-snapshot` + migrací `20261214*`.
- SQL testy: `sql-navrhy/test_run.sh` (naposledy 356 OK / 0 FAIL), krypto kontroly 22/22.
- Edge: `/opt/node22/bin/deno test -A --no-check supabase/functions/_tests/` (naposledy 353 / 0).
- Velín: `npm run build`, `npm run check:sub-errors` (141/141).
- Web: `php motogo-web-php/scripts/php74_scan.php motogo-web-php` (`hits: 0`), `php motogo-web-php/scripts/sub_codes_check.php`.
- Appka: Android strom `flutter analyze --no-pub`, `flutter test --no-pub test/subscription`; `diff -rq` obou `lib/` = 20 řádků;
  iOS jen na kopii mimo repo. Známých 7 pádů v `test/v2/ux/` je starších než tato práce.
- Zdroj pravdy pro odmítnutí: `odmitnuti_kody.json`, texty `predplatne_texty_kodu.json`.

## Stav po posledním kole (vše na větvi, nic nerozpracováno)
- Web, appka, Velín i edge používají klíče z `b7*` (rozpad ceny, závazné přistavení, fakta v hláškách, název tarifu),
  vždy s návratem k dřívějšímu chování, když je server nepošle.
- Pokrytí hlášek: Velín 141/141 (`npm run check:sub-errors`), web 140 kódů × 8 jazyků (`sub_codes_check.php`),
  appka 71 serverových kódů × 8 jazyků (`test/subscription/subscription_code_coverage_test.dart`),
  edge registr `_shared/reasons/` 251 kódů (`_tests/reasons_coverage_test.ts`).
- Edge: strop vratek po výměně (`process-refund/chain.ts`), průchozí test řetězu, opraveno 11 flow testů storna
  (8 skutečných chyb ve funkcích vratek / webhooku), doklad za doplatek při výměně jen se zaplacenou platbou
  (`generate-invoice/edit-swap.ts`), krypto `hold_until`, adresa obsluhy z údajů firmy.
- Poslední výsledky: Deno 374 / 0; flow sada 152 / 0 (hlásil agent); appka `test/subscription` 165, plná sada 7916 a 7 známých
  pádů; migrace `20261215*` (48 souborů) dvakrát čistě; `test_run.sh` 356 / 0 (hlásil agent).
- Balíček webu: 151 souborů proti `origin/main` (bez `scripts/sub_codes_check.php`), nic ke smazání.

## Vědomě neuděláno / otevřené
- `split_booking_moto_swap` (běžná výměna) nemá pro zákazníka platební hradlo: ostré volání s doplatkem > 0 projde bez platby
  (spoléhá na klienta); předplatitelská varianta `payment_ref` vyžaduje. Návrh: pro ne-admina vracet `payment_required`.
- U nezaplacené výměny e-mail dál ukáže částku doplatku (bez dokladu) — znění neověřeno.
- `staff_message` z edge se vrací i zákaznickým klientům (jen provozní rady, žádná tajemství); klienti nová pole
  `message` / `staff_message` zatím nezobrazují (mají vlastní texty).
- `delivery_refusal` přijde až s existující rezervací — formulář nové rezervace ho předem nezná.
- Web: `wrong_status` a `amount_too_low` mají obecnější větu. Appka: `storno_reason: no_refund` se nepoužívá.
- Pojistka `_cap_refund_to_paid` není řetězová (nešlo prokázat bezpečnost; strop hlídá edge `process-refund/chain.ts`).
- SOS náhrada: zrušení odvozu a opětovné přidání účtuje celý poplatek; zrušením propadá poplatek z původní rezervace;
  opakované SOS obsluhou vytvoří náhradu náhrady.
- Zaokrouhlení minimální platby při rozdělení nemá doklad.
- Krypto: LTC/DGB/USDT-TRC20 mají jediný zdroj dat.
- Texty CMS nejsou naseté v DB; šablona smlouvy po druzích úhrady není nasetá (použije se obecná).
- Velín: v modálu nové rezervace nejsou vstupy pro přistavení; kódy z RPC vypsané doslova mimo obrazovky předplatného.
- Screenshoty App Store: prázdný stavový řádek, cvičná data, jen česky.

## Co musí udělat majitel (po dokončení)
Merge PR · Stripe (webhook události `invoice.paid`, `invoice.payment_succeeded`, `invoice.payment_failed`,
`customer.subscription.updated`, `customer.subscription.deleted`, `charge.dispute.created`; portál jen změna karty;
neúspěšné platby nejdelší opakování a nechat „po splatnosti“; vypnout e-maily Stripe) · nahrát balíček webu na všechny
domény · build appky 5.0.5+123 (Android + iOS) · Apple: nové screenshoty · advokát schválí texty smluv (Velín → Dokumenty) ·
Velín → CMS → „Přeložit vše“ · zadat veřejné klíče peněženek · přepínače nejdřív pro testovací účty.
Hned po nasazení platí: kód VRACENI jen pro první 3 dokončené jízdy; ceny tarifů čitelné veřejně.
