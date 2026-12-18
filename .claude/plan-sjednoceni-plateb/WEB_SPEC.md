# Sjednocení plateb — ZADÁNÍ PRO WEB (`motogo-web-php/`)

Platí `KONTRAKT.md` + `KONTRAKT_2.md`. Web musí běžet na PHP 7.4 i 8.4 — před předáním
`php motogo-web-php/scripts/php74_scan.php motogo-web-php` (`hits: 0`). Majiteli pak `.zip` se soubory ve
správných cestách + seznam souborů ke smazání.

## 1. Lhůty ze serveru (žádné „4 hodiny / 7 dnů / 60 minut“ v textech)

- Všechny texty lhůty skládat z `expires_at` / `hold_minutes`, které vrací `qr-payment` a `process-payment`
  (`deadline_text` server posílá hotový v jazyce objednávky). Obecná věta před volbou platby („na zaplacení
  převodem máte …“) bere `get_payment_capabilities('web').hold`.
- Klíče k přepsání v `lang/cs.php` (+ 7 dalších jazyků): `rez.pay.qrNote`, `rez.qrpay.sub`, `rez.qrpay.deadline`,
  `rez.steps.qrValid`, `confirm.qrdocs.payInfo`, `bankqr.qrNoteGear`, `bankqr.qrNoteVoucher`,
  `bankqr.qrNoteOrder`, `bankqr.qrNoteEdit` — číslo nahradit zástupným `{deadline}` / `{hours}`.
- Po změně českých textů přegenerovat `php motogo-web-php/scripts/build_pages_cs.php`; majitel pak ve Velínu
  spustí „Přeložit vše“ s přepsáním existujících překladů (překlad v DB přebíjí soubor).
- Web musí snést starý server: chybí-li `hold_minutes` / RPC, použije dnešní text.

## 2. Stránka `/app/*` a propojení s appkou

- Nová stránka pro cesty `/app` a `/app/…` (dnes 404): „Rezervaci dokončíte v aplikaci MotoGo24“ — postup
  (Rezervace → Dokončit platbu), tlačítka do Google Play a App Storu (`APP_STORE_LIVE_URL` z `config.php`),
  kontakt. Bez přihlášení, bez údajů o rezervaci (parametr `pay` se nevypisuje). `noindex`.
- `/.well-known/apple-app-site-association` (bez přípony, `Content-Type: application/json`, bez přesměrování):
  `applinks` pro `YP7TF3APAV.com.motogo24.rental`, cesty `/app/*`. Vystavit na `motogo24.cz` i `www.motogo24.cz`
  (appka má oprávnění `applinks:motogo24.cz`). Stávající `assetlinks.json` beze změny.
- Odkaz z e-mailu míří na `https://motogo24.cz/app/reservations?pay=<id>` — ověřit, že doména bez `www`
  nepřesměrovává dřív, než systém telefonu odkaz zachytí (přesměrování App Link / Universal Link ruší).

## 3. E-shop (`pages/checkout.php`, `js/checkout.js`) — jen se zapnutým `checkout_parity_web`

Zjistit z `get_payment_capabilities('web')`: `codes.shop`, `company_invoice.shop`. Vypnuto → dnešní pokladna.

- **Pole „Slevový kód nebo dárkový poukaz“** (víc kódů, stejná komponenta jako u výbavy / poukazu):
  náhled `quote_shop_discount(p_base, p_codes)` (`p_base` = zboží + doprava); po `create_web_shop_order` zavolat
  `set_shop_order_codes(p_order_id, p_codes)` a teprve s vrácenou částkou platit (karta / převod / krypto).
  `auto_confirmed: true` → rovnou potvrzení objednávky bez platby. Chyby ukazovat z `message`.
  Ověřit, že platba strhává `shop_orders.total` (ne částku spočítanou v prohlížeči).
- **Firemní údaje** (název, IČO, DIČ — stejná pole jako `pages/poukazy-objednat.php:47–49`):
  `set_shop_order_company(p_order_id, …)` hned po založení objednávky.

## 4. Předplatné (`pages/predplatne-koupit.php`, `pages/moje-predplatne.php`)

- Volba „Fakturovat na firmu“ (název, IČO, DIČ, adresa), když `get_subscription_offer('web').company_invoice`
  je `true`: načíst `get_my_billing_company()`, před platbou `set_my_billing_company(…)`; vypnutí volby =
  `p_clear: true`. Věta: „Smlouva o předplatném zůstává na vaše jméno, firma bude jen na dokladech.“
- Převod u roční úhrady a jednorázových úhrad: beze změny, jen text lhůty ze serveru.

## 5. Ostatní

- Rezervace motorky, výbava, poukaz, doplatek úpravy, „přidat kus“: způsoby platby beze změny; jen texty lhůt (§1).
- „Zrušit platbu převodem“ u objednávky e-shopu / poukazu / předplatného pro přihlášeného zákazníka — server to
  nově dovolí (`cancel_bank_payment_request`); nepřihlášený zákazník jako dnes.
- Obrázek QR z cizí služby (`qr_url`) lze nahradit lokálním vykreslením matice `qr` (web už matici kreslí u
  krypta) — doporučeno, není podmínkou.

## 6. Hotovo, když

Nikde na webu není lhůta napsaná číslem; `/app/reservations?pay=…` vrací stránku (ne 404) a na telefonu s appkou
ji otevře appka; s vypnutým `checkout_parity_web` se pokladna e-shopu ani předplatné neliší od dneška.
