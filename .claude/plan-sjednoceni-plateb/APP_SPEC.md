# Sjednocení plateb — ZADÁNÍ PRO APPKU (oba stromy, oba vzhledy)

Platí `KONTRAKT.md` + `KONTRAKT_2.md`. Všechno níže je **výslovná výjimka z pravidla „v2 = jen upgrade vzhledu“**
(rozhodnutí majitele 2026-12-17: „v aplikaci musí jít všechno úplně stejně jako na webu“) — zapsat do
`DESIGN_V22.md` jako sekci další verze.

## 0. Pravidla

1. Každá změna v OBOU stromech ve stejném commitu; `diff -rq lib/` smí ukázat jen záměrné rozdíly z `CLAUDE.md`.
2. **Žádná nová závislost.** QR = `features/payment/crypto/crypto_qr.dart` (`CryptoQr(matrix: …)`), kopírování do
   schránky `Clipboard`, sdílení údajů stávajícími prostředky. iOS drží starší balíčky — jen API, které už strom
   používá.
3. **Nic se neukáže, dokud to server neohlásí.** Zdroj: RPC `get_payment_capabilities(p_source)` (`app` na
   Androidu, `app_ios` na iOS — stejné rozlišení jako u krypta). Chybí RPC / chyba / `false` → appka vypadá a
   chová se přesně jako dnes (30 min, žádný převod, dnešní pole pro kódy). Výsledek držet v provideru vedle
   krypto nabídky, obnovit při otevření platby.
4. Platební údaje, částky, VS a lhůty jen ze serveru. V kódu žádný účet, IBAN ani počet hodin.
5. Vzor pro vše: stávající krypto (`payment_screen_crypto.dart`, `features/payment/crypto/**`, v2 obal
   `features/payment/v2/**`). Převod je druhá nekartová volba se stejným životním cyklem.

## 1. Okno na zaplacení rezervace (místo 30 min natvrdo)

- Po vložení rezervace (`payment_screen.dart` `_insertBooking`) a po obnovení zrušené rezervace zavolat
  `booking_pay_window(p_booking_id, p_source)`. Odpočet a všechna rozhodnutí „vypršelo“ řídit vráceným
  `expires_at` proti `server_time`. RPC chybí → dnešní výpočet (`core/booking_rules.dart`).
- Místa, kde je 30 min dnes: `payment_screen.dart` (~ř. 186–195 `_deadline`), `core/pending_booking_fab_provider.dart`
  (odpočet panelu), `features/reservations/reservation_models.dart` (~ř. 440: po 30 min „zrušená“),
  `payment_screen_problems.dart:431` (`_onTimeout`).
- **Appka už rezervaci po doběhnutí odpočtu sama neruší**, pokud server vrátil `claimed: true` — zeptá se serveru
  (`booking_pay_window` bez `p_source`) a zobrazí jeho stav (zaplaceno / zrušeno / ještě čeká). Bez vyžádaného
  okna dnešní chování.
- Panel „Dokončit platbu“ (`core/shell_fabs.dart`) ukazuje zbývající čas z `expires_at`; „Zrušit“ beze změny —
  zákazník, který rezervaci zruší sám, nedostane e-mail „nedokončená rezervace“.
- Text „do 30 minut“ (`translations_ext_43_payments_*`, klíč `pdCancelledBody`) → s časem ze serveru.

## 2. QR / převod — kde přibude řádek „Zaplatit převodem (QR)“

Řádek se ukáže, jen když `bank_transfer.<druh>` je `true`. Umístění vždy vedle řádku „Zaplatit kryptoměnou“.

| Obrazovka | Druh | Volání |
|---|---|---|
| Platba rezervace motorky (`payment_screen.dart`, ř. 1621 / 1706) | `booking` | edge `qr-payment` `{booking_id, source}` |
| Platba výpůjčky výbavy | `gear` | totéž |
| Doplatek úpravy, výměna, „přidat kus“ | `change`, `gear_add` | edge `process-payment` `{type:'extension', pay_method:'bank', source, booking_id, change}` |
| Pokladna e-shopu, koupě poukazu (`shop_checkout_screen.dart`) | `shop`, `voucher` | `create_shop_order` → `process-payment` `{type:'shop', pay_method:'bank', source, order_id}` |
| Koupě ročního předplatného (`subscription_checkout_screen.dart`) | `subscription_annual` | `subscription-checkout` s `pay_method:'bank'` |
| Úhrady předplatného (`sub_pay.dart`, `sub_pay_methods.dart:244`) | `subscription_payment` | `subscription-checkout` s `pay_method:'bank'` — nahrazuje dnešní odkaz „převod jen na webu“ |

Nenabízet: měsíční předplatné, přistavení / dny navíc z předplatného, SOS, sdružený nákup doplňků k rezervaci
(stejné výjimky jako `_cryptoAllowed`).

**Obrazovka „Platba převodem“** (jedna společná, v2 i starý vzhled; vzor obrazovky krypto platby):
- QR z `qr` (matice), pod ním řádky s kopírováním: číslo účtu, IBAN, variabilní symbol, částka, zpráva, příjemce;
- odpočet do `expires_at`; věta „Rezervaci / objednávku potvrdíme automaticky po připsání platby. Údaje jsme
  poslali i e-mailem.“; upozornění, že převod z jiné banky bez okamžité platby může trvat do dalšího pracovního dne;
- tlačítka: „Zaplatit jinak“ (návrat na volbu způsobu), u požadavků „Zrušit platbu převodem“
  (`qr-payment {action:'request_cancel'}`), u rezervace odkaz na zrušení rezervace;
- stav: dotaz každých 10 s a při návratu do appky (KONTRAKT §4); `paid` → stejné dokončení jako po kartě
  (vzor `_onCryptoPaid`); `expired` / zrušeno serverem → „Lhůta vypršela“ + „Vystavit nové platební údaje“
  (požadavky) nebo nová rezervace.
- Po zavření obrazovky: rezervace → panel „Dokončit platbu“ otevře znovu tuto obrazovku (pozná podle
  `pay_channel == 'qr'`; opakované volání `qr-payment` vrátí tytéž údaje bez dalšího e-mailu); objednávka /
  předplatné → stejné místo, kde dnes pokračuje krypto.
- Přehled rezervací: čekající rezervace s `pay_channel='qr'` se neukazuje jako zrušená, dokud ji server nezruší
  (dnes výjimka jen `isCryptoPending`).

## 3. Kódy a poukazy

- Výbava: posílat `p_codes` (pole) místo `p_voucher_code` do `quote_gear_booking` i `create_web_gear_booking`
  (`features/gear/gear_order_api.dart:39`, `gear_order_controller.dart:475`); pole přijme slevový kód i poukaz,
  když `codes.gear.promo` je `true` (jinak dnešní chování).
- E-shop: pole přijímá i dárkový poukaz, když `codes.shop.voucher` je `true` — poukaz se neověřuje přes
  `validate_promo_code` v appce předem; rozhoduje odpověď `create_shop_order` (částky brát ze serveru,
  `pricing_version: 2`). Hláška `shopCodeNotForVoucher` jen když `codes.voucher_order.promo` je `false`.
- Koupě poukazu: pole pro slevový kód, když `codes.voucher_order.promo` je `true`.
- Všude ukazovat `message` ze serveru; pojmenování pole „Slevový kód nebo dárkový poukaz“.
- Předplatné: beze změny (`APP_SPEC_KODY_A_ZRUSENI.md`).

## 4. Firemní údaje

Ukázat volbu „Fakturovat na firmu“ (název, IČO, DIČ, adresa — stejná pole jako dnešní objednávka výbavy,
`widgets/gear_order_contact.dart:87`), když `company_invoice.<druh>` je `true`:
- rezervace motorky (kontaktní krok rezervace), pokladna e-shopu a koupě poukazu, koupě předplatného a úhrady
  v „Moje předplatné“;
- načíst `get_my_billing_company()`, před platbou uložit `set_my_billing_company(…)`; vypnutí volby při uložených
  údajích → `p_clear: true` po potvrzení („Další doklady budou znovu na vaše jméno“);
- u předplatného věta: „Smlouva o předplatném zůstává na vaše jméno, firma bude jen na dokladech.“
- Výbava: beze změny.

## 5. Odkaz z e-mailu

Trasa `/reservations` přijme parametr `pay=<id>`: je-li rezervace čekající a nezaplacená, otevřít její platbu
(stejně jako panel `openPendingPayment`); jinak jen Rezervace. Android App Link `/app/…` už funguje
(`core/router.dart:244`); na iOS nic neměnit v oprávněních (`applinks:motogo24.cz` už je), zbytek zařídí web.

## 6. Texty a testy

- Nové klíče do nového souboru `translations_ext_5X_v2_*` + registrace (oba stromy); 8 jazyků.
- Testy (jen Android strom `test/`): provider schopností (vypnuto = dnešní chování), odpočet z `expires_at`,
  rozhodování „vypršelo“ bez vlastního rušení, mapování stavů požadavku, pole kódů podle schopností.
- iOS ověřit na dočasné kopii mimo repo (`CLAUDE.md` bod 6); v iOS stromu nikdy `flutter pub get`.

## 7. Hotovo, když

Se zapnutými přepínači jde v appce převodem zaplatit vše, co na webu; odpočet všude ukazuje čas ze serveru;
s vypnutými přepínači je appka k nerozeznání od dnešní.
