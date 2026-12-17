# Sjednocení plateb — SOUPIS DOPADU (kde všude se změna projeví)

Zjištěno 2026-12-17 čtením repa a živé databáze (jen čtení veřejným klíčem). Stav: ✅ hotovo ve větvi,
🟡 rozpracováno, ⬜ nezačato. Dnešní lhůty: rezervace z webu 4 h, z appky 30 min (Velín ruší po 10 min bez
platby), doplatek úpravy 60 min, e-shop a poukaz 7 dní, krypto u rezervace nejvýš 30 min, v e-shopu 24 h.
Cíl: všude 180 min z jednoho nastavení (`app_settings.payment_hold`), nikde číslo natvrdo.

## 1. E-maily

| E-mail | Kde | Co se mění | Stav |
|---|---|---|---|
| Pokyny k platbě QR / převodem (rezervace, výbava) | `qr-payment/*`, `gear-texts.ts`, `fallback-html.ts` | „do 4 hodin“ → skutečná lhůta `{hold}` | ✅ |
| Pokyny k platbě (e-shop, poukaz, doplatek) | `_shared/bank-request.ts`, `bank-request-texts.ts`, `process-payment/bank-shop.ts`, `bank-change.ts` | 7 dní / 60 min → skutečná lhůta | ✅ |
| Nedokončená rezervace (`booking_abandoned`) | `send-booking-email/*` + SQL `20261219d` | nově i pro appku; tlačítko vede do appky (`www.motogo24.cz/app/reservations?pay=`) | 🟡 text tlačítka pro appku ⬜ |
| Zálohová faktura — text splatnosti | `send-invoice-email/i18n.ts`, `generate-invoice/index.ts:223` (`due_note`) | „Splatnost do 4 hodin“ → skutečná lhůta | ✅ mail, ⬜ ověřit doklad |
| Zrušení pro nezaplacení | `send-cancellation-email/*` | důvod „nezaplaceno do 4 hodin“ → skutečná lhůta | ✅ |
| Upozornění obsluze „doplatek po lhůtě 60 minut“ | `fio-sync/confirm-change.ts:50` | skutečná lhůta | ⬜ |
| Krypto — pokyny a vypršení | `crypto-payment/hold.ts`, `_shared/crypto/request.ts` | jednotná lhůta (návrh `20261219h`) | ⬜ |
| Předplatné — výzva k úhradě / obnovení | `subscription-cron/ctx.ts` | **zůstává 15 dní** u obnovení; jen ověřit, že ji jednotná lhůta nezkrátí | ⬜ ověřit |
| Šablony v databázi `email_templates` | živá DB (veřejným klíčem nečitelné) | najít šablony s číslem lhůty; zavést proměnnou lhůty | ⬜ — zjistit ze snímku `supabase-live-snapshot` nebo požádat majitele o export |
| Objednávka e-shopu potvrzená slevou (0 Kč) | `process-payment` | e-mail a doklad musí odeslat server (web jen přesměruje) | ⬜ |

`message_templates` (184 řádků): žádný text s lhůtou ani QR — beze změny.

## 2. FAQ v živé databázi (`faq_items`, 112 řádků) — návrh SQL `20261219l`

| Otázka | Dnes | Nově |
|---|---|---|
| „Jak zaplatím?“ | QR / SEPA jen na webu, appka jen kartou | kartou, QR / převodem i kryptem na webu i v appce; lhůta bez čísla nebo „3 hodiny“ |
| „Mám slevový kód. Můžu ho uplatnit na nákup poukazu?“ | jen v appce | podle odpovědi na otázku 5 (výchozí: slevový kód ano, poukaz na poukaz ne) |
| Slevomat (zmiňuje appku) | — | doplnit: u předplatného, výbavy a e-shopu neplatí (otázka 4) |
| Půjčení jen výbavy | zmiňuje způsob platby | sjednotit s „Jak zaplatím?“ |
| Předplatné (16 otázek v appce + web) | — | doplnit: roční i QR / kryptem, firemní údaje na dokladech, kód i poukaz |

Postup: projít všech 112 řádků (ne jen tyto), hledat „kart“, „QR“, „převod“, „aplikac“, „kód“, „poukaz“,
„hodin“, „dní“. Změnu hlídat otiskem starého textu. Překlady FAQ jsou ve sloupci překladů — po změně češtiny
přeložit znovu. **Text měnit až ve chvíli spuštění** (krok 3 / 6 v `PLAN.md`), jinak by FAQ slibovalo něco, co
ještě nejde — proto SQL napsat tak, aby šlo nasadit po částech (web / appka) nebo text formulovat neutrálně.

## 3. Texty webu

**Soubory (8 jazyků):** `lang/<jazyk>.php` — `rez.pay.qrNote`, `rez.qrpay.sub`, `rez.qrpay.deadline`,
`rez.steps.qrValid`, `confirm.qrdocs.payInfo`, `bankqr.qrNoteGear`, `bankqr.qrNoteVoucher`, `bankqr.qrNoteOrder`,
`bankqr.qrNoteEdit` → ✅ značka `{deadline}`, číslo ze serveru.
`data/dokumenty-content-1.php:59` a `lang/pages_cs.php:145` („Platba musí dorazit do 4 hodin…“) → ⬜ bez čísla,
pak `php scripts/build_pages_cs.php`; stejná věta v `lang/pages_<jazyk>.php` (7×) a v
`supabase/functions/translate-pages-master/master_cs.ts:796`.

**Databáze (`cms_variables`, přebíjí soubory):** `web.jak_pujcit_dokumenty.payments.lead` (7 překladů) a
`web.layout.confirm.qrdocs.payInfo` (7 překladů; mění význam z „ověříme do 4 hodin“ na lhůtu k zaplacení) →
⬜ SQL `20261219l` + majitel „Přeložit vše“ s přepsáním.

**Velín — výchozí texty registru:** `velin/src/pages/cms/webTextsCheckout.js:210`, nové klíče pokladny
(`checkout.codes.*`, `checkout.company.*`), předplatné `company.php` do `gen-web-texts-sub.mjs` → ⬜.

**Zkontrolovat ručně (kandidáti):** `data/landing-trust.php`, `pages/katalog-calc.php`, stránky „Jak půjčit“,
obchodní podmínky a „Dokumenty“ — věty typu „v appce jen kartou“, „QR jen na webu“.

## 4. Smluvní dokumenty

Aktivní `document_templates`: žádná zmínka o 4 h ani QR → beze změny. Obchodní podmínky e-shopu ověřit na
splatnost objednávky (7 dní) — pokud tam je, změnu textu musí schválit majitel (právní text).

## 5. Appka

✅ obrazovka platby převodem (QR, kopírování údajů, odpočet podle času serveru), řádek „QR / převod“ v platbě,
firma, kódy u výbavy, poukaz v e-shopu, předplatné roční převodem, texty 8 jazyků (`translations_ext_79_bank_*`).
⬜ `core/booking_rules.dart` (30 min, 4 h) — ověřit, že se čísla berou ze serveru, když je k dispozici;
`translations_ext_43_payments_*` (zbytek textů s „30 minut“); `shop_checkout_crypto.dart` (24 h);
komentáře s „30 minut“ v `payment_screen.dart`, `pending_booking_fab_provider.dart` (jen komentáře — opravit);
16 otázek FAQ předplatného v appce (`sub_info_text.dart`) — doplnit převod, krypto, firmu.

## 6. Ukázky pro majitele (před / po)

Web: krok platby rezervace s QR, stránka potvrzení, pokladna e-shopu (kód + firma), koupě poukazu, předplatné
(firma), doplatek úpravy, stránka `/app`. Appka (oba vzhledy tam, kde se liší): výběr způsobu platby, obrazovka
QR, panel nedokončené rezervace, pokladna e-shopu, koupě předplatného, Moje předplatné s firmou. E-maily
(náhled HTML → obrázek): pokyny k platbě rezervace / výbavy / e-shopu / poukazu / doplatku, nedokončená
rezervace z webu a z appky, zrušení pro nezaplacení, zálohová faktura. Vše do
`scratchpad/…/sjednoceni/{pred,po}/` a poslat majiteli jako porovnání.

## 7. Kontrolní seznam před předáním majiteli

- [ ] `grep` na „4 hodin“, „60 minut“, „7 dní“ u plateb, „30 minut“ u rezervace: žádný zásah mimo záměrné
      (storno 7 dní, kurzy krypta 30 min, fronta Fio 30 min — ty zůstávají).
- [ ] Deno testy celé sady, `npm run build` Velínu, `check:sub-errors`, `php74_scan` `hits: 0`.
- [ ] `diff -rq` obou `lib/` = 20 řádků; Android testy (jen 7 známých pádů); iOS analyze na kopii 0 chyb.
- [ ] SQL řada 2× na čisté kopii + `zkouska_20261219.sql` bez pádu; `test_run.sh` předplatného beze změny.
- [ ] S vypnutými přepínači a bez nastavení lhůty: chování web / appka / e-maily bajtově jako dnes.
- [ ] Se zapnutým vším na místní DB: rezervace z appky převodem → e-mail nedokončená → zaplacení → potvrzení;
      vypršení → zrušení; platba po lhůtě → k obsluze.
- [ ] Balíček webu `.zip` + seznam souborů; STATE_1–6, `CLAUDE.md`, `DESIGN_V22.md`, `POVINNE_AKTUALIZACE.md`.
- [ ] Smazat místní šablonu DB `sjp_base`.
