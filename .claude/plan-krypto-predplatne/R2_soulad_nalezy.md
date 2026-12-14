# R2 — Nálezy kontroly souladu klientů se serverem (předplatné + krypto), 2026-12-14

Zkontrolováno 61 volání, 12 skutečných nesouladů. WEB = `motogo-web-php`, APP = `Motogo-app-main/motogo-app-flutter/lib`
(platí pro OBA stromy), VEL = `velin/src/pages`, FN = `supabase/functions`, SQLD = `sql-navrhy`. Vypínače prošly.
Každý nález musí skončit: opraveno (+ ověření), nebo zdůvodněno, proč neplatí.

1. **Vratka předplatného placeného kryptem nemá cestu k adrese zákazníka** a každý klient říká něco jiného.
   `subscription_withdraw` (SQLD/p10c:105) a `_sub_late_refund` (p10a:65) jen vloží `subscription_refunds` s metodou
   crypto; `crypto_refund_id` (p01:157) se nikdy nezapíše. Web slibuje odkaz e-mailem (WEB/lang/subscription/cs/
   ui-flows.php:84), appka posílá na neexistující formulář na webu (APP/features/subscription/
   subscription_manage_actions.dart:157), Velín odkazuje na prázdné Finance → Krypto → Vratky (VEL/subscriptions/
   SubRefunds.jsx:28, SubRowActions.jsx:49). **Server (edge):** v `subscription-cron` při odstoupení / vratce s metodou
   crypto zavolat existující `openCryptoRefund` nad objednávkou a zapsat `crypto_refund_id`; e-mail s odkazem
   `/vratka-krypto?t=`. **Klienti:** sjednotit text na „odkaz pro zadání adresy přijde e-mailem“.
2. **Kartový předplatitel se zesplatněným zbytkem (defaulted) nezaplatí kartou.** Cron zruší Stripe předplatné a
   doklady (FN/subscription-cron/pay-events.ts:74–76, FN/_shared/subscription/stripe.ts:88–96) a založí objednávku;
   web (subscription-manage-actions.js:114) i appka (subscription_manage_screen.dart:67–68) pak žádají `pay` kartou →
   `nothing_to_pay`. **Server:** `pay` bez otevřeného dokladu = kartová platba objednávky (Stripe Checkout objednávky);
   **klienti:** platit zesplatnění přes cestu objednávky pro všechny metody.
3. **Web: vyšší tarif „kartou“ u nekaretního předplatitele selže** (`invalid_input`): subscription-manage-actions.js:131
   → pay.ts:28–29 → order.ts:11 přijímá jen bank|crypto. **Server:** objednávka předplatného jde zaplatit i kartou
   (P13 B5 doplnit o `pay_method:'card'` u nekaretního předplatného = karetní checkout objednávky); **web:** jednotná
   cesta.
4. **Web: chyby platby dnů navíc jako obecná hláška.** `process-payment` vrací kód `change_not_applicable` a důvod v
   `reason`; WEB/js/subscription-edit-term.js:133 čte jen code/error. Oprava: `j.reason || j.code`. Bez textu jsou i
   `amount_mismatch`, `stale_booking`, `auth_required`, `below_minimum`.
5. **Kartová platba objednávky předplatného z webu skončí na stránce e-shopu a pošle proformu e-shopu.**
   FN/process-payment/payment-flows.ts:646–649 natvrdo `/potvrzeni`, `/kosik`, :671 `shop_proforma`. **Server:** u
   objednávky s `subscription_id` respektovat návratovou adresu stejného původu a proformu e-shopu neposílat.
6. **Appka: výměna motorky s doplatkem u výpůjčky z předplatného nejde zaplatit.** Záložka výměny je u každé
   zaplacené rezervace (APP/features/reservations/reservation_edit_screen.dart:1482–1483), payment_screen.dart:401–404
   posílá `change:{_swap}` → `sub_use_subscription_change`. **Appka (oba stromy):** u předplatného posílat
   `_sub_swap:{m,d,t}`.
7. **Appka nevysvětlí odmítnutí koupě**: `dob_required`, `underage`, `already_subscribed`, `sold_out`, `blocked`,
   `plan_unavailable`, `monthly_card_only`, `consents_required` → „nedostupné“ (subscription_refusal.dart:149–151);
   zákazník bez data narození v appce nekoupí a neví proč. Přidat kódy + zadání data narození jako web. Další
   neošetřené kódy appky: `invalid_input`, `already_started`, `not_upgrade`, `withdrawal_expired`,
   `bank_account_required`, `use_card`, `no_debt`, `nothing_to_pay`, `no_card_subscription`,
   `stripe_subscription_missing`, `no_stripe_customer`, `stripe_customer_failed`, `unauthenticated`,
   `subscription_unavailable`, `swap_date_out_of_range`, `invalid_new_moto`, `moto_not_found`, `not_applicable`, krypto
   kódy. Web bez textu: `unauthenticated`, `invalid_input`, `consents_required`, `unknown_action`,
   `subscription_unavailable`, `internal_error`, `stripe_customer_failed`, `no_card_subscription`,
   `stripe_subscription_missing`, `no_stripe_customer`, `not_applicable`, `active_pickup_time_locked`.
8. **Krypto nesoulady.** (a) WEB/js/crypto-refund.js:15, :17 porovnává `target` s `'order'`, server vrací
   `'shop_order'` → špatný popisek na `/vratka-krypto`. (b) Appka ruší krypto požadavek přes RPC
   (crypto_api.dart:140) — u objednávky / předplatného dostane `forbidden` (MIG 20261214b1:201), tiše; kartová cesta
   appky požadavek na serveru neruší (`cancelPendingCryptoOrder` jen web, payment-flows.ts:544) → dvojí platba.
   **Appka:** rušit přes edge `crypto-payment {action:'cancel'}`; **server:** rušit i v kartové cestě appky.
9. **Web: „zrušit zdarma“ u kolizní výpůjčky nepozná chybu** — `cancel_booking_tracked` vrací `{error}` bez `success`;
   WEB/js/subscription-manage.js:104 testuje jen `success === false`.
10. **`apply_subscription_to_booking` odmítá `payment_in_progress`, dokud visí převod / krypto požadavek** (i dny) —
    text slibuje 10 minut. **Server (SQL):** při použití předplatného čekající požadavek zrušit (pozor na R1 nález 1 —
    peníze, které přesto dorazí, vrátit).
11. **Přepínač pro iPhone se u krypto cest `process-payment` nepoužije**: appka posílá `source`, crypto-change.ts:37–39
    čte `crypto_source`. **Server:** přijmout i `source` ∈ app | app_ios.
12. Drobnosti: (a) web — tlačítko koupě zůstane po chybě převodu / krypta zamčené (subscription-buy.js:95); (b) klíče
    souhlasů se liší (appka `recurring`, web `monthly_card`, `vop`) → sjednotit na `contract`, `terms`, `early_start`,
    `monthly_card`; (c) appka — smazání účtu s běžícím předplatným ukáže „zkus znovu“ (profile_screen.dart:527–530
    nezná `active_subscription`); (d) appka ukazuje „Zaplatit další rok“, i když server odmítne
    (subscription_manage_screen.dart:76 ignoruje `renewal.will_renew`); (e) web u dnů navíc neposílá `locale`.
13. Velín — ověřit: SubCreateModal dovolí založit kartové předplatné bez Stripe předplatného (pozdější akce karty
    selžou `no_card_subscription`); smazání povinného pole tarifu → syrová chyba DB (p12a:118); změna výpůjčky, která
    nakonec vyžaduje platbu, vrátí úspěch bez uložení a Velín ji bere jako uloženou.
