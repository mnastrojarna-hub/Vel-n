# Texty do SUPABASE_BACKEND_STATE_*.md při commitu SQL 20261130a1–e

## STATE_1 (tabulky)
- **`fio_sync_state`** (2026-11-30) — jednořádkový stav synchronizace Fio účtu (`id = 1`): poslední běh / úspěch / chyba, počet chyb v řadě, zámek běhu (`lease_until`), IBAN účtu tokenu, dohledání období (`reconcile_*`), platnost tokenů (`token_valid_until`, `pay_token_valid_until`, `token_auto_prolong`) a odeslané prahy upozornění. RLS: admin SELECT; zápis jen RPC.
- **`bank_payment_requests`** (2026-11-30) — požadavky na platbu převodem / QR mimo řádek rezervace: `kind` `shop_order` (dárkový poukaz / objednávka, lhůta 7 dní) | `booking_change` (doplatek úpravy rezervace z webu, lhůta 60 min; `chg`/`srv` = payload změny jako u karty), `vs` (unikátní, sekvence `booking_vs_seq`), `amount`, `status` `pending|paid|failed|expired|cancelled`, `expires_at`, `fio_id`, `result`. Nejvýš jeden čekající na rezervaci / objednávku. RLS: admin SELECT; zápis jen server.

## STATE_2 (sloupce)
- `fio_transactions` + `order_id`, `request_id`, `target_type`, `reason_code`, `expected_amount`, `raw`, `manual_target_type`, `manual_target_id`, `manual_accept_amount`, `followup`, `followup_done_at`, `resolved_by`, `resolved_at`, `resolution_note`, `attempts`, `first_error_at`, `claimed_until`; stavy navíc `confirmed_order`, `confirmed_change`, `ignored`.
- `bookings.qr_requested_at` — první volba QR na webu; od ní běží 4h lhůta.

## STATE_3 (RPC)
- Server (jen service_role): `fio_sync_begin`, `fio_sync_end`, `fio_claim_transactions`, `_fio_ops_mail`, `fio_health_alerts`, `_next_bank_vs`, `create_bank_payment_request`, `expire_bank_payment_requests`.
- Velín (admin, audit v `admin_audit_log`): `admin_fio_pair_transaction`, `admin_fio_ignore_transaction`, `admin_fio_reopen_transaction`, `admin_fio_ack_followup`, `admin_fio_set_token_expiry`, `admin_fio_overview`.
- Web: `get_bank_payment_request` (anon/authenticated; podle rezervace jen vlastník), `cancel_bank_payment_request` (vlastník / admin / server).
- Změněné: `set_booking_qr_payment` (+ `qr_requested_at`, vrací `expires_at`), `auto_cancel_expired_pending` (QR: 4 h od volby QR + storno mail), `fio_sync_tick` (vypršení požadavků, hlídání, timeout 55 s).

## STATE_5 (RLS, realtime, edge, cron)
- RLS: `fio_transactions`, `fio_payment_orders` z `FOR ALL is_admin()` na admin **SELECT only** (+ REVOKE zápisů authenticated, vše anon); `fio_sync_state`, `bank_payment_requests` admin SELECT.
- Realtime: `fio_transactions`, `bank_payment_requests`.
- Cron `fio-bank-sync`: `* * * * *` (dřív `*/5`); návrat viz hlavička `20261130d`.
- Edge `fio-sync`: moduly `handler/run/dispatch/confirm-*/partials/suggest/fio-api/ops-mail`; akce `sync|process|pair|suggest|waiting|set_marker`; nové chování se zapíná existencí RPC `fio_sync_begin`. `qr-payment`: akce `request|request_cancel`, znění pro výbavu, `expires_at`. `process-payment`: `pay_method:'bank'` (doplatek úpravy z webu, dárkový poukaz). `_shared/bank-request.ts`.
- E-mailové šablony: `shop_qr_payment`, `booking_change_qr_payment`, `booking_qr_payment_gear`.

## STATE_6 (changelog)
- 2026-11-30 — **Platby QR / převodem všude + dokončení Fio** (zadání majitele 2026-11-27): SQL `20261130a1–e`; minutová synchronizace se zámkem a pojistkou proti ztraceným pohybům; rozcestník podle VS (rezervace, doplatek z Velínu, ZF, objednávka / poukaz, doplatek úpravy z webu) se stejnými potvrzovacími rutinami jako karta; platba bez / se špatným VS se nepotvrzuje — Velín navrhuje cíl; nedoplatky se sčítají, duplicity a pozdní platby jdou obsluze, pozdní platba volného termínu rezervaci obnoví; lhůta QR 4 h od volby + storno mail; upozornění na výpadek a platnost tokenu. Ověřeno: místní PG16 s kopií živého schématu (2× aplikováno, 66 kontrol), deno testy `_tests/fio_*`, `bank_*`, `qr_bank_*`, `pp_bank_*`.
