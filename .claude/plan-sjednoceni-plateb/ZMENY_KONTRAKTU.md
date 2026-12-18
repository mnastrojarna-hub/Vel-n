# Sjednocení plateb — odchylky od KONTRAKT.md / KONTRAKT_2.md (stav 2026-12-18)

Platí pro server (SQL návrhy, edge). Odchylky webu a appky: `ZMENY_KONTRAKTU_WEB.md`, `ZMENY_KONTRAKTU_APP.md`.

1. **`create_bank_payment_request` (návrh `e`)**: zadaná lhůta `p_hold_minutes` se respektuje; `NULL` = lhůta druhu
   ze serveru (`_pay_hold_minutes`). Dřív „s nastavením vždy jednotná lhůta“ — to by zkrátilo 15denní výzvu
   k úhradě předplatného (`subscription-cron`). Edge posílá vždy číslo ze `get_payment_capabilities`.
2. **Odmítnutí**: `qr-payment` u appky `bank_not_available` (400) / `owner_only` (403); `process-payment` a
   `subscription-checkout` (objednávka předplatného převodem z appky) `bank_not_allowed` (409). Kód je v registru
   `_shared/reasons/codes-e.ts`.
3. **Odpověď `qr-payment`** má navíc `currency`, `status`; `hold_days` = 0 pod 1 den; `deadline_text` s přesným
   koncem lhůty.
4. **Krypto (návrh `h`)**: se zapnutou jednotnou lhůtou platí pro krypto stejná lhůta (rezervace i e-shop /
   poukaz / doplatek; e-shop tím 24 h → 3 h). Rezervace z appky s vyžádaným oknem (`pay_hold_until`) drží termín
   do konce okna, bez okna 30 min jako dosud. Edge: `_shared/crypto/request.ts` (`cryptoSettings`),
   `crypto-payment/hold.ts`.
5. **E-shop (návrh `k`, nový)**: `auto_cancel_unpaid_shop_orders()` (pg_cron `shop-auto-cancel`, 15 min) a
   `admin_set_shop_auto_cancel(p_enabled, p_grace_hours 24–168)`; nastavení `app_settings.shop_auto_cancel`
   (chybí = vypnuto). Ruší jen `new` + `pending` bez předplatného a bez rozběhnuté platby, vrací zboží na sklad,
   ruší čekající požadavky na převod. Zákazníkovi mail nechodí.
6. **Odkaz do appky** z e-mailu „nedokončená rezervace“ = `https://www.motogo24.cz/app/reservations?pay=<id>`
   (s `www` — hosting přesměruje adresu bez `www` a appka by se neotevřela). iOS `applinks:www.motogo24.cz`.
7. **Texty v DB** nejsou migrace „hned“: `sql-navrhy/texty_A_web.sql` (FAQ, texty webu, e-mailové šablony
   s `{{hold}}` / `{{hold_span}}`) a `texty_B_app.sql` se do migrací přesouvají až v okamžiku spuštění
   (viz `PLAN.md` §3).
8. **Firemní údaje na dokladech**: `generate-invoice` je už bere z profilu (`profiles.company_name / ico / dic /
   company_address` přes `loadCustomerCompany` + `select *`) i z objednávky (`shop_orders.customer_*`) — změna
   edge nebyla potřeba.
9. **Objednávka zaplacená slevou celá (`auto_confirmed`)**: e-mail a doklad posílá trigger
   `trg_shop_order_confirmed_email` (změna `payment_status` na `paid`) a poukazy `trg_auto_process_voucher_order`
   — web ani appka nic nevolají.
