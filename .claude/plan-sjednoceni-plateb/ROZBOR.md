# Sjednocení plateb web × appka — ROZBOR (stav k 2026-12-17)

Fáze 1: jen rozbor, kontrakt a návrhy SQL. Nic z toho není nasazené. Mechanika QR, e-mailu „nedokončená
rezervace“ a důsledky 3h lhůty jsou v `ROZBOR_MECHANIKA.md`.

Zkratky cest: web = `motogo-web-php/`, appka = `Motogo-app-main/motogo-app-flutter/lib/` (iOS strom je v těchto
souborech shodný), edge = `supabase/functions/`. Appka = oba vzhledy (starý i v2) — platební logika je společná,
liší se jen obal (`features/payment/v2/**`).

## 1. Matice „co × kde“

Legenda: ANO = funguje dnes · NE = nejde · — = netýká se · (srv) = server by to už uměl, chybí jen klient.

### 1.1 Web

| Druh platby | Karta | QR / převod | Krypto | Slevový kód | Dárkový poukaz | Firemní údaje | Mail „nedokončená“ | Lhůta převodu |
|---|---|---|---|---|---|---|---|---|
| Rezervace motorky | ANO | ANO | ANO | ANO (+ Slevomat) | ANO | ANO | ANO (15 min) | 4 h |
| Výpůjčka výbavy | ANO | ANO | ANO | ANO | ANO | ANO | ANO | 4 h |
| Doplatek úpravy | ANO | ANO | ANO | NE (pole není) | NE | — (profil) | — | 60 min |
| „Přidat kus“ | ANO | ANO | neověřeno | NE | NE | — | — | 60 min |
| E-shop (zboží) | ANO | ANO | ANO | **NE** | **NE** | **NE** | NE | 7 dní |
| Koupě poukazu | ANO | ANO | ANO | ANO | NE | ANO | NE | 7 dní |
| Předplatné měsíční | ANO | — (jen karta) | — | ANO | ANO (bez Slevomatu) | **NE** | — | — |
| Předplatné roční | ANO | ANO | ANO | ANO | ANO (bez Slevomatu) | **NE** | — | 7 dní |
| Obnovení / dluh / vyšší tarif | ANO | ANO | ANO | dle `20261218c` | dle `20261218c` | **NE** | — | 7 dní |
| Přistavení / dny navíc z předplatného, SOS | ANO | NE | NE | — | — | — | — | — |

### 1.2 Appka (Android i iOS, oba vzhledy)

| Druh platby | Karta | QR / převod | Krypto | Slevový kód | Dárkový poukaz | Firemní údaje | Mail „nedokončená“ | Lhůta |
|---|---|---|---|---|---|---|---|---|
| Rezervace motorky | ANO | **NE** | ANO (drží 30 min) | ANO | ANO | **NE** | **NE** | 30 min |
| Výpůjčka výbavy | ANO | **NE** (srv) | ANO | **NE** (srv) | ANO | ANO | ANO (odkaz na web) | 4 h |
| Doplatek úpravy | ANO | **NE** | ANO | NE | NE | — | — | — |
| „Přidat kus“ | ANO | **NE** | ANO | NE | NE | — | — | — |
| E-shop (zboží) | ANO | **NE** | ANO | ANO | **NE** | **NE** | NE | — |
| Koupě poukazu | ANO | **NE** | ANO | **NE** | NE | **NE** | NE | — |
| Předplatné měsíční | ANO | — | — | dle `APP_SPEC_KODY_A_ZRUSENI` | dtto | **NE** | — | — |
| Předplatné roční | ANO | **NE** (srv; odkaz na web) | ANO | dtto | dtto | **NE** | — | — |
| Obnovení / dluh / vyšší tarif | ANO | **NE** (srv; odkaz na web) | ANO | dtto | dtto | **NE** | — | — |
| Přistavení z předplatného, SOS | ANO | NE | NE | — | — | — | — | — |

## 2. Důkazy k matici

**Rezervace motorky**
- Web: karta `process-payment` (source `web`); QR `js/pages-rezervace-scan.js` → edge `qr-payment` → RPC
  `set_booking_qr_payment`; krypto `js/crypto-pay-rez.js`; kódy `js/pages-rezervace-pricing.js`
  (`validate_promo_code`, `validate_voucher_code`); firma `pages/rezervace.php:56` + `js/pages-rezervace-steps.js`
  → `set_web_booking_company` (píše do **profilu**).
- Appka: `features/payment/payment_screen.dart` — řádek `booking_source: 'app'` vkládá appka sama (ř. 768);
  jediná nekartová volba je `CryptoMethodRow` (ř. 1621, 1706). Kódy `features/booking/booking_provider.dart:90,120`.
  Firemní údaje v appce nejsou nikde kromě objednávky výbavy.
- Server odmítá QR pro appku na dvou místech: `qr-payment/handler.ts` (`bk.booking_source !== 'web'` →
  `not_web_booking`) a `set_booking_qr_payment` (totéž).

**Výpůjčka výbavy**
- Web `pages/pujceni-obleceni.php:108–120` (firma, `bankQrChooserHtml('gr-pay')`, krypto), `js/gear-rental-qr.js`.
- Appka zakládá výbavu přes `create_web_gear_booking`, která VŽDY zapisuje `booking_source='web'` → server ji vede
  jako webovou: lhůta 4 h (`core/booking_rules.dart` `gearWebPaymentWindow`), mail „nedokončená“ chodí už dnes
  (odkaz míří na web `/pujceni-obleceni?resume=`), a QR by `qr-payment` přijal. Appka posílá jen
  `p_voucher_code` (`features/gear/gear_order_api.dart:39`, `gear_order_controller.dart:475`), server přitom umí
  `p_codes` (kódy i poukazy) → chybí jen klient. Firma: `gear_order_controller.dart:463`.

**Doplatek úpravy a „Přidat kus“**
- Web: `js/pages-upravit-rezervaci-bank.js`, `-crypto.js`, `-gearbk-addpay.js` → `process-payment` (`extension`,
  režim `checkout`) → `process-payment/bank-change.ts` (`BANK_CHANGE_HOLD_MIN = 60`), řádek v
  `bank_payment_requests` (`kind='booking_change'`).
- Appka: `process-payment/index.ts` (~ř. 310) pustí `pay_method:'bank'` jen pro `paymentMode==='checkout'` (web);
  appka platí v režimu intent → `bank_not_allowed`. Krypto pro appku existuje (`crypto-change.ts`,
  `priceAppChange`) = vzor pro převod.

**E-shop a koupě poukazu**
- Web e-shop `pages/checkout.php:80` (karta, převod, krypto); `js/checkout.js` posílá `promo_code:null` a
  `create_web_shop_order` slevu vůbec nepočítá → žádné kódy ani poukazy; firemní pole nejsou, i když sloupce
  `shop_orders.customer_company/_ico/_dic` existují.
- Web poukaz `pages/poukazy-objednat.php` (firma ř. 47–49, převod + krypto ř. 94), kódy `js/voucher-codes.js` →
  `quote_web_voucher_order` (`_web_discount_lines(…, false)` → poukaz poukazem zaplatit nejde).
- Appka: RPC `create_shop_order` — jen slevové kódy; poukaz → `voucher_not_allowed`; kód u košíku s poukazem →
  `code_not_allowed_for_voucher` (`features/shop/shop_checkout_screen.dart:153–184`). Převod: `type:'shop'` z appky
  nemá bankovní větev (krypto ano — `crypto-shop.ts` `cryptoAppShop`).

**Předplatné**
- Web `pages/predplatne-koupit.php:30`, `pages/moje-predplatne.php:28`, `js/subscription-buy.js`,
  `subscription-pay.js`; firemní pole nejsou.
- Appka `features/subscription/subscription_checkout_screen.dart:128,139` (roční: karta, krypto),
  `sub_pay_methods.dart:244` („převod jen na webu“ → otevře web). Server (`subscription-checkout`,
  `subscription_create_pending`) převod pro zdroj `app` přijímá už dnes — chybí jen obrazovka.

## 3. Co appce chybí (shrnutí)

1. **QR / převod úplně všude** — rezervace motorky a doplatky odmítá server, e-shop a poukaz nemají bankovní větev,
   u výbavy a předplatného chybí jen klient.
2. **Okno na zaplacení 30 min** (rezervace motorky) místo jednotné lhůty; appka si navíc rezervaci po odpočtu ruší
   sama (`payment_screen_problems.dart:431`) a po 30 min ji zobrazuje jako zrušenou
   (`features/reservations/reservation_models.dart` ~ř. 440).
3. **E-mail „nedokončená rezervace“** pro rezervaci motorky.
4. **Slevový kód u výbavy a u koupě poukazu; dárkový poukaz v e-shopu.**
5. **Firemní údaje** u rezervace motorky, e-shopu, koupě poukazu a předplatného.
6. Krypto v appce drží rezervaci jen 30 min od první žádosti (pravidlo H5 v `create_crypto_payment_request`),
   web 180 min — po sjednocení okna to přestane dávat smysl (viz KONTRAKT §9).

## 4. Co chybí webu

1. E-shop: kódy, poukazy, firemní údaje.
2. Předplatné: firemní údaje (koupě i „Moje předplatné“).
3. Stránka `/app/*` (cíl odkazu z e-mailu u rezervace z appky) a soubor `apple-app-site-association` — web dnes
   vrací 404 (ověřeno veřejným GET 17. 12.), takže na iPhonu odkaz appku neotevře.

## 5. Nález mimo zadání, který sjednocení rozbije, když se neopraví

**Velín ruší nezaplacené rezervace sám z prohlížeče** — `velin/src/pages/booking/bookingsAutoFix.js`
(`autoCancelStale`, volá `velin/src/pages/Bookings.jsx:112` při otevření Rezervací): rezervace z appky starší
**10 minut** a webové starší 4 h **od založení** zruší přímým zápisem, bez ohledu na `qr_requested_at`, čekající
krypto platbu i obnovení. Už dnes je to v rozporu s cronem (appka 30 min; QR 4 h od volby QR; krypto drží do
`hold_until`). Po sjednocení by otevřený Velín rušil rezervace z appky po 10 minutách místo 3 hodin.
→ Ve fázi 2 funkci z Velínu odstranit (rušení dělá cron `auto-cancel-pending-bookings` každé 2 min); bez toho
přepínač `bank_payments_app` nezapínat.
