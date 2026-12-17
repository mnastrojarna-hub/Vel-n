# Stav fáze 2 (server + Velín + AI agenti) — přerušeno 2026-12-17

**Hotové a bezpečně nasaditelné (commit `e5ae7663`, bez SQL `20261219*` = dnešní chování):**
- `_shared/pay-hold.ts` — lhůta a matice druhů z RPC `get_payment_capabilities` (chybí → 240 / 60 / 10080 min, appka bez převodu).
- `qr-payment/*` — převod pro rezervaci z appky (`source`, jen vlastník, přepínač), lhůta z RPC, odpověď `qr`, `recipient`, `message`, `hold_minutes`, `server_time`; texty e-mailů mají `{hold}`.
- `process-payment/index.ts`, `bank-shop.ts`, `bank-change.ts` — převod z appky u e-shopu / poukazu, doplatku a „přidat kus“; lhůta ze serveru.
- `_shared/bank-request.ts`, `bank-request-texts.ts` — matice QR, věta o lhůtě podle skutečné lhůty.
- `send-booking-email`, `send-invoice-email`, `send-cancellation-email` — `hold_span` místo „4 hodiny“, odkaz do appky u ručního odeslání.
- Testy: `_tests/pay_hold_test.ts` (4), `_tests/pay_unify_qr_flow_test.ts` (5, s `storno-flow-map.json`); celá sada 430 / 0 PŘED přidáním těchto dvou souborů; `deno check` beze změny počtu chyb (process-payment 90 → 90, ostatní 0).

**Rozdělané — jen návrhy SQL v `sql-navrhy/` (nic z toho není v `supabase/migrations/`), PO ÚPRAVĚ NEZKOUŠENO:**
- `20261219e` — zadaná lhůta se nově respektuje, `NULL` = lhůta ze serveru (dřív „nastavení vždy vyhrává“; rozbilo by 15denní výzvu k obnovení předplatného v `subscription-cron/ctx.ts`).
- `20261219f` — `get_subscription_offer` jako celé znění místo úpravy na místě.
- `20261219g` + nový `20261219i` — `create_shop_order` jako celé znění (tělo = živý snapshot 17. 12. + 3 úpravy).
- Skončil jsem před zápisem `20261219h` (krypto): `_crypto_setting` má pro `quote_minutes_*` vracet jednotnou lhůtu, `create_crypto_payment_request` (celé znění) nemá u rezervace z appky s `pay_hold_until` použít strop 30 min.

**Zbývá:**
1. SQL: dopsat `h`; automatické zrušení nezaplacené objednávky e-shopu s vrácením skladu (za nastavením, výchozí vypnuto); proměnná lhůty v šablonách `email_templates`; v `zkouska_20261219.sql` opravit `T3 pozadavek-180` (posílat `NULL`, ne 10080); vše dvakrát na čisté kopii + zkouška; `ZKOUSKA.md`.
2. Edge: `subscription-checkout/order.ts` předat `source`; `fio-sync/confirm-change.ts` text „60 minut“; krypto `crypto-payment/hold.ts` + `_shared/crypto/request.ts` (`cryptoSettings`); firemní údaje → `generate-invoice`; kódy a poukazy podle `g`; text tlačítka v mailu „nedokončená“ z appky.
3. Velín: `bookingsAutoFix.js` `autoCancelStale` (+ `Bookings.jsx:112`), Finance → Banka (lhůta), popisy přepínačů, lhůty natvrdo; `npm run build`. Nezačato.
4. AI agenti: `payment-facts.ts`, `live-tools-exec.ts`, `live-tools-booking.ts`, `ai-public-agent/index.ts`, `topic-subscription-company.ts`, `topic-emails.ts`. Nezačato.
5. `ZMENY_KONTRAKTU.md` — NEEXISTUJE. Zapsat: (a) změna `e` výše; (b) `qr-payment` odmítá appku `bank_not_available` (400) / `owner_only` (403), `process-payment` `bank_not_allowed`; (c) odpověď navíc `currency`, `status`, `hold_days` = 0 pod 1 den; (d) `deadline_text` s přesným koncem; (e) krypto s jednotnou lhůtou zkrátí e-shop z 24 h na 3 h — potvrdit u majitele.
6. Neověřeno (jen čtením): šablona `booking_abandoned` v živé DB, zda pokladna e-shopu strhává `shop_orders.total`, krypto u „přidat kus“ na webu, kódy u jednorázových úhrad předplatného, zda živý cron `auto-cancel-pending-bookings` existuje.

**Pozor:**
- Živý snapshot ze 17. 12. ráno NEOBSAHUJE předplatné ani krypto (`get_subscription_offer`, `create_crypto_payment_request`) — celá znění v `f` a `h` vycházejí z migrací větve, ne z živé DB.
- Lokální šablona DB `sjp_base` (port 54329, socket `/tmp`) zůstala; po dokončení smazat. Znovu: `AGENT_T_TEMPLATE_DB=sjp_base bash supabase/functions/_agent-tests/backend/build-db.sh`.
- Edge vždy posílá ČÍSELNOU lhůtu (starší SQL by `NULL` změnilo na 60 min). `run-request.json` neměnit.
- Soubor `20261219i` řadí za `g`; `g2` by se řadilo PŘED `g_` (bajtové pořadí).
