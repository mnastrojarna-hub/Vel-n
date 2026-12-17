# Stav WEB části sjednocení plateb (přerušeno 2026-12-17, commit 5fbf4a49 ve worktree `worktree-agent-a64d725e1f9459cd4`)

## Hotové (vše nečinné bez SQL 20261219* a `checkout_parity_web`; web nahraný dřív se chová jako dnes)
- `pay-hold.php`, `js/pay-hold.js` → lhůta a schopnosti z `get_payment_capabilities('web')` (mezipaměť 2 min v `.cache`); bez RPC platí `PAY_HOLD_LEGACY` 240/60/10080 = dnešní lhůty.
- `lang/<8>.php` → 9 klíčů se značkou `{deadline}` (rez.pay.qrNote, rez.qrpay.sub/deadline, rez.steps.qrValid, confirm.qrdocs.payInfo, bankqr.qrNote*), jednotky `payhold.*`, nové `checkout.codes.*`, `checkout.company.*`, `applink.*`.
- `bank-qr.php`, `pages/rezervace.php`, `pages/potvrzeni.php`, `js/pages-rezervace-scan.js` → texty lhůt ze serveru (ověřeno vykreslením v 8 jazycích, s RPC i bez).
- `pages/app-link.php`, `index.php` (cesty `/app`, `/app/*`, AASA), `.well-known/apple-app-site-association`, `.htaccess` §5c (`ForceType application/json`). `assetlinks.json` beze změny (otisky už obsahuje).
- `page_cache.php` → `/objednavka` a `/koupit-darkovy-poukaz` mimo mezipaměť stránek.
- `lang/subscription/<8>/company.php` → texty `sub.ui.co_*` (zatím je nic nepoužívá).

## Napsané, ale NEOTESTOVANÉ (jen `php -l`, `node --check`, vykreslení PHP s RPC i bez)
- `pages/checkout.php` + `js/checkout-extras.js` + 3 háčky v `js/checkout.js` + `js/card-rounding.js` (`shopDue` odečte slevu): pole pro kód / poukaz a firemní údaje v pokladně e-shopu (`quote_shop_discount`, `set_shop_order_company`, `set_shop_order_codes`, `auto_confirmed` → `/potvrzeni?order_id=`). Bez ohlášení serverem se `checkout-extras.js` nenačte a háčky nic nedělají. Chybí zkouška v umělém DOM (Deno + linkedom, vzor `scratchpad/dom/smoke.ts`).

## Rozdělané — kde jsem skončil
- `js/subscription-company.js` NEEXISTUJE (zápis přerušen). Návrh: `S.co.html(offer[, manage])` jen při `offer.company_invoice === true`, `mount`, `read`, `save` (`get_my_billing_company` / `set_my_billing_company`, vypnutí = `p_clear`; server prázdnou hodnotou nepřepisuje → smazaný údaj = nejdřív `p_clear`). Háčky v `js/subscription-buy.js` (`render`: za identitu; `submit`: `read` + `save` zřetězit za `pre`), skript do `subAssets` v `pages/predplatne-koupit.php` PŘED `subscription-buy.js`; ve správě obalit `S.mgActionsHtml` / `S.mgBind` a načíst PO `subscription-manage-actions.js`.

## Zbývá
- „Zrušit platbu převodem“ pro přihlášeného zákazníka v `B.confirmOrder` (`js/bank-qr.js`; vzor `js/pages-upravit-rezervaci-bank.js`), jen když `payCaps() !== null`.
- Věta „do 4 hodin“ v `data/dokumenty-content-1.php:59` → bez čísla, pak `php scripts/build_pages_cs.php` a stejná věta v `lang/pages_<jazyk>.php`.
- Velín: výchozí text `web.layout.confirm.qrdocs.payInfo` v `velin/src/pages/cms/webTextsCheckout.js:210`, nové klíče do `PAGE_OBJEDNAVKA`; `company.php` (+ chybějící `discount.php`, `identity.php`) do `velin/scripts/gen-web-texts-sub.mjs` a `webTextsSubscription.js`.
- Kontroly: `php motogo-web-php/scripts/php74_scan.php motogo-web-php` (`hits: 0`) — po těchto změnách NEBĚŽEL; `php scripts/sub_codes_check.php`; kontrola, že každý nový klíč je ve všech 8 jazycích.
- Sepsat `ZMENY_KONTRAKTU_WEB.md` (body níže).

## Pozor
- `motogo24.cz` bez `www` dává 301 na `www` už na proxy hostingu (i pro `/.well-known/`) → odkaz z e-mailu musí být `https://www.motogo24.cz/app/reservations?pay=…` a iOS appka potřebuje `applinks:www.motogo24.cz` (Android manifest `www` už má).
- Objednávka potvrzená slevou (`auto_confirmed`): web jen přesměruje; e-mail a doklad musí spustit server (process-payment vrací 409).
- `confirm.qrdocs.payInfo` změnilo význam („ověříme do 4 hodin“ → lhůta na zaplacení). Po nahrání webu: Velín → „Přeložit vše“ s přepsáním.
- Minifikované JS upravovat jen přesnou náhradou řetězce; web musí běžet na PHP 7.4.
- 15 souborů webu z úkolu 1 (kódy u předplatného) majitel ještě nenahrál — patří do stejného balíčku.
