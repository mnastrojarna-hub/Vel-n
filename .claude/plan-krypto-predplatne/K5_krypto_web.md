# K5 — Krypto platby na webu (`motogo-web-php/`)

Zásady: PHP 7.4 i 8.4; texty v 8 jazycích (`lang/cs.php` … `uk.php`); platební údaje VŽDY ze serveru; nová logika v nových souborech; QR kreslit lokálně (inline SVG z matice ze serveru), **ne** přes `api.qrserver.com`. Vzor celé věci = sdílený panel převodu: `bank-qr.php` (46 ř.: `bankQrTexts()`, `bankQrAssets()`, `bankQrChooserHtml($name,$noteKey,$gate)`) + `js/bank-qr.js` (`window.MGBankQR`: `edge`, `rpc`, `picked`, `pickCard`, `mount`, `watch`, `ask`, `confirmOrder`, `gate`) + `css/bank-qr.css`.

## 1. Nové soubory
- `crypto-pay.php`: `cryptoPayTexts()` (klíče `cryptopay.*` přes `t()`), `cryptoPayAssets()` (vloží `css/crypto-pay.css`, `window.MG_CRYPTOPAY = {url, key, lang, on, T}` a `js/crypto-pay.js`), `cryptoPayOn()` = `fetchFeatureFlag('crypto_payments_web')` (funkce v `supabase.php:345`; chybějící řádek = vypnuto; mezipaměť 30 min — Velín ji při přepnutí čistí).
- `js/crypto-pay.js` → `window.MGCryptoPay`:
  - `options()` — edge `crypto-payment {action:'options', source:'web'}` (jednou, do paměti); prázdný seznam = možnost se nezobrazí.
  - `pickAsset(root)` — výběr mince (dlaždice: logo, název, síť; u tokenů výrazně „síť TRON (TRC‑20)“ / „síť Ethereum (ERC‑20)“).
  - `mount(el, x, opts)` — panel: částka v minci (velká, tlačítko Kopírovat), přepočet „= 4 490 Kč, kurz 1 BTC = …“, adresa (Kopírovat), QR, tlačítko „Otevřít v peněžence“ (`x.pay_uri`, jen BTC/LTC/DGB), odpočet platnosti kurzu, upozornění (pošli přesně tuto částku / jen v uvedené síti / z burzy počítej s poplatkem burzy), stavový řádek, „Zaplatit jinak“ (zruší požadavek, vrátí výběr), věta „Údaje jsme ti poslali e‑mailem — stránku můžeš zavřít“.
  - `watch(probe, onState)` — jako `MGBankQR.watch` (interval 15 s, pauza při skryté záložce); stavy: `pending` „Čekáme na platbu“ → `detected` „Platba zachycena, čeká na potvrzení sítí (2/3)“ → `paid` → úspěch; `expired`, `review`, `failed` s vlastní hláškou a kontaktem.
  - `confirmOrder(el, orderId)` — obdoba `MGBankQR.confirmOrder` pro e‑shop / poukaz (RPC `get_crypto_payment_request {p_order_id}`).
- `css/crypto-pay.css` — vzhled sjednoť s `bank-qr.css`.
- Loga mincí: jednoduchá vlastní SVG do `gfx/` (bez cizích zdrojů).

## 2. Volba způsobu platby
Sdílený výběr (`bankQrChooserHtml`, hodnoty `card` / `bank`) používají výpůjčka výbavy, poukaz, e‑shop. Přidej třetí volbu `crypto` jako samostatný blok `data-cp-gate hidden` (odkryje ho `MGCryptoPay` po úspěšném `options()` — stejný princip jako `data-bq-gate`), aby se při vypnutém přepínači HTML ani chování neměnilo. `MGBankQR.picked()` dnes vrací `'bank'|'card'` → přidej `MGCryptoPay.picked(name, root)`, který se ptá první; bankovní kód neupravuj víc, než je nutné.

## 3. Pět toků (místa podle průzkumu; JS je hustý/minifikovaný — hledej názvy funkcí)
**A. Rezervace motorky** (`pages/rezervace.php`; vlastní starší QR, bez `bank-qr`)
- Výběr: `MG._rezPayMethodHtml` v `js/pages-rezervace-scan.js` (radio `rez-pay-method`: `online` / `qr`) → přidej `crypto` (skryté, dokud `options()` nevrátí mince). Klíče textů se předávají v `pages/rezervace.php` (~ř. 129–139) → doplň `cryptopay.*` a načti `cryptoPayAssets()`.
- Odeslání: `MG._rezSubmitPayment` → pro `crypto`: RPC `set_web_booking_chosen_method {p_method:'crypto'}` → edge `crypto-payment {action:'create', booking_id, asset, locale, source:'web'}` → panel (`MGCryptoPay.mount`) → dál STEJNĚ jako QR: fáze dokladů (kód větví podle `_payChannel==='qr'` → rozšiř na `'crypto'`), pak `/potvrzeni?booking_id=…&flow=cryptodocs`.
- `js/pages-potvrzeni.js`: `flow=qrdocs` dnes zkusí 6× po 5 s → pro `cryptodocs` použij `MGCryptoPay.watch` (potvrzení trvá déle) a po `paid` zobraz běžné potvrzení.
- `js/card-rounding.js` (~ř. 133, 243): minimum a zaokrouhlení jen pro `online` → `crypto` se musí chovat jako `qr`.
**B. Výpůjčka jen výbavy** (`pages/pujceni-obleceni.php:119` výběr; `js/gear-rental-qr.js`, `gear-rental-submit.js:34–60`, `gear-rental-done.js:99`)
- Po `create_web_gear_booking`: `crypto` → přesměrování `?resume=<id>&flow=crypto` → nový `js/gear-rental-crypto.js` (obdoba `gear-rental-qr.js`): `crypto-payment create` → panel → sledování přes `get_web_gear_booking` (zaplaceno = stejné stavy jako v `gear-rental-qr.js:8`).
**C. Doplatek úpravy rezervace** (`pages/upravit-rezervaci.php`; `js/pages-upravit-rezervaci-bank.js` obaluje `window.fetch` a pro `process-payment` s `type:'extension'` otevře dialog `B.ask` karta / převod)
- Nový `js/pages-upravit-rezervaci-crypto.js` načtený hned za bankovním: rozšiř dialog o třetí volbu (uprav `B.ask`, aby přijal seznam voleb, nebo vlastní dialog se stejným vzhledem); `crypto` → tentýž požadavek + `pay_method:'crypto', asset, locale` → odpověď `{success, pay_method:'crypto', request_id, …}` → `?crypto_pay=<booking_id>` + `localStorage['mg_crypto_pay']` → panel nahoře (`#bq-top`), sledování `get_crypto_payment_request {p_booking_id}` s tokenem přihlášeného; `paid` → hláška „úprava zapsána“ (`result.state`), `failed` → „úpravu nešlo provést, platbu vrátíme“.
- Přidání kusu u výpůjčky výbavy: `js/pages-upravit-rezervaci-gearbk-addpay.js:109–140` (`requestQr`) → vedle toho `requestCrypto` (`crypto-payment create` s `mode:'surcharge'`).
**D. Dárkový poukaz** (`pages/poukazy-objednat.php`: výběr ~ř. 93, odeslání ~230–275)
- `pay_method: 'crypto'` + `asset` do těla `process-payment` → při `data.pay_method==='crypto'` ulož `sessionStorage mg_cp_order_<id>` a jdi na `data.confirm_url` / `/potvrzeni?order_id=…&flow=crypto` → `MGCryptoPay.confirmOrder`. Chyba `crypto_unavailable` → přepni na kartu + hláška (jako `bank_unavailable`).
**E. E‑shop** (`pages/checkout.php:79` výběr; `js/checkout.js` minifikovaný: `BK = MGBankQR.picked("co-pay")==="bank"`)
- Stejně jako D (`pay_method:'crypto'`, `asset`); v `checkout.js` jen malý háček (další větev vedle `BK`). `pages/potvrzeni.php` (~ř. 2, 268) načti i `cryptoPayAssets()`; `pages-potvrzeni.js`: `flow=crypto` + `order_id` → `MGCryptoPay.confirmOrder`.

## 4. Texty
- `lang/<8 jazyků>.php`: nová skupina `cryptopay.*` (~45 klíčů: názvy mincí a sítí, popisky panelu, stavy, chyby, upozornění, dialog volby). Vzor rozsahu `bankqr.*` (`lang/cs.php` ~ř. 1931–1971).
- Místa, kde text dnes mluví jen o kartě / QR — doplň bez změny smyslu: `rez.pay.*`, `rez.qrpay.*` (`lang/cs.php` ~677–691), `confirm.qrdocs.*`, `confirm.failed.nextStep3` (~1822–1863), `checkout.intro` (~268), kroky na `pages/poukazy.php` („Zaplatíš online“).
- Velín → CMS → Texty webu: `velin/src/pages/cms/webTextsCheckout.js` (klíče `web.layout.*`) — doplň nové klíče, aby je šlo upravovat a překládat (postup v K4 / průzkum §7).
- FAQ / stránka „Jak půjčit – cena“: jedna věta „platit lze i kryptoměnou“ až po zapnutí — přes Velín, ne natvrdo.

## 5. Stránka pro adresu vratky `/vratka-krypto`
Nová `pages/vratka-krypto.php` + trasa v `index.php` (switch; vedle `/potvrzeni` ~ř. 699), lokalizované adresy v `i18n_slugs.php`, vynechat z mapy stránek a z mezipaměti stránek (`page_cache.php:50` seznam výjimek), `noindex`. Obsah: `crypto-payment {action:'refund_get', token}` → „Vracíme ti 0,00123 BTC za rezervaci …“ → pole adresa + adresa znovu + zaškrtnutí „adresa je moje a je v síti Bitcoin“ → `refund_set` → potvrzení „Odešleme do 30 dnů, pošleme e‑mail“. Už zadanou adresu jde do odeslání změnit.

## 6. Ověření fáze
- `php -l` a `php7.4 -l` všech změněných PHP; `php motogo-web-php/scripts/php74_scan.php motogo-web-php` → `hits: 0`.
- Místní běh (`php -S`) s přepínačem VYPNUTÝM: HTML pěti toků beze změny proti dnešku (porovnej výstup před/po) a žádná chyba v konzoli.
- Se zapnutým přepínačem proti zkušebnímu prostředí: každý z toků A–E až po zobrazení panelu; sledování stavu se zfalšovanou odpovědí RPC (`pending → detected → paid`, `expired`, `failed`).
- Všech 8 jazyků má všechny nové klíče (skript na porovnání klíčů).
- Majiteli: `.zip` se soubory ve správných cestách + seznam změněných / nových souborů + „nic ke smazání“.
