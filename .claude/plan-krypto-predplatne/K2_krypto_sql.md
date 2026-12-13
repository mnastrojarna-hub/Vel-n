# K2 — Krypto platby: databáze (zadání pro SQL návrh)

**Postup:** napiš SQL do `.claude/plan-krypto-predplatne/sql-navrhy/` (3 soubory níže), otestuj na místním Postgresu 16 (dvakrát po sobě = idempotence; schéma si vytáhni ze `supabase/migrations` nebo z větve `supabase-live-snapshot`), pošli majiteli CELÝ text do chatu a čekej na „ano“. Teprve pak `git mv` do `supabase/migrations/` s názvy `2026MMDDa_crypto_core.sql`, `…b_crypto_rpc.sql`, `…c_crypto_hooks.sql` (datum dne schválení; bytové řazení!) a doplň STATE_1–6. Vzory k opsání stylu: `20261130a1_fio_bank_state.sql`, `20261130b1_bank_payment_requests.sql`, `20261130b2_*`, `20261130d_fio_tick_health_and_schedule.sql`.

## Soubor A — tabulky (`crypto_core`)
Všechny: `ENABLE ROW LEVEL SECURITY`, jediná politika = admin SELECT (`is_admin()`), `REVOKE ALL … FROM anon`; `authenticated` jen SELECT (kvůli adminům ve Velínu — stejně jako `bank_payment_requests`). Zápisy výhradně přes RPC / service role.

**`crypto_wallets`** (1 řádek na minci)
`asset text PK CHECK IN ('btc','ltc','dgb','usdt_trc20','usdt_erc20','usdc_erc20')`, `enabled boolean NOT NULL DEFAULT false`, `mode text NOT NULL CHECK IN ('xpub','static')`, `xpub text`, `address text`, `addr_type text NOT NULL DEFAULT 'p2wpkh' CHECK IN ('p2wpkh','p2pkh')`, `min_confirmations int NOT NULL`, `sort_order int`, `verified_at timestamptz`, `verified_by uuid`, `updated_at`, `updated_by`.
CHECK: `enabled` ⇒ `verified_at IS NOT NULL` a (xpub‑režim má `xpub`, static‑režim má `address`). Tokeny (`usdt_*`, `usdc_*`) smí mít jen `mode='static'`.

**`crypto_addresses`** (zásoba adres odvozených z xpub; plní edge při ověření peněženky a doplňuje `crypto-sync`)
`asset text`, `idx int`, `address text NOT NULL`, `PRIMARY KEY (asset, idx)`, `UNIQUE (asset, address)`, `funded boolean NOT NULL DEFAULT false` (někdy na ni přišly peníze → už nikdy znovu nepřidělit), `created_at`. Při změně xpub se zásoba dané mince smaže a vytvoří znovu (jen když žádný požadavek té mince není `pending/detected`).

**`crypto_payment_requests`**
- `id uuid PK DEFAULT gen_random_uuid()`
- `kind text NOT NULL CHECK IN ('booking','surcharge','shop_order','booking_change')` — `booking` = celá platba rezervace (motorka i výbava), `surcharge` = doplatek zadaný ve Velínu / přidání kusu u výpůjčky výbavy (`bookings.mod_surcharge_due`), `shop_order` = e‑shop i poukaz, `booking_change` = doplatek úpravy s odloženým zápisem změny.
- cíl jako u banky: `booking_id uuid FK bookings ON DELETE CASCADE`, `order_id uuid FK shop_orders ON DELETE CASCADE`, `chg text`, `srv text`, `chg_hash text`, `change_kind text` + CHECK „shop_order ⇒ jen order_id; ostatní ⇒ jen booking_id“.
- platba: `asset text NOT NULL REFERENCES crypto_wallets`, `match_mode text NOT NULL CHECK IN ('address','amount')`, `address text NOT NULL`, `address_idx int`, `amount_czk numeric(12,2) NOT NULL CHECK (>0)`, `rate_czk numeric(24,10) NOT NULL`, `rate_sources jsonb`, `amount_crypto numeric(30,8) NOT NULL CHECK (>0)`, `min_confirmations int NOT NULL`.
- stav: `status text NOT NULL DEFAULT 'pending' CHECK IN ('pending','detected','paid','expired','cancelled','review','failed')`, `reason text`, `followup text CHECK IN ('overpaid')`, `received_crypto numeric(30,8) NOT NULL DEFAULT 0`, `confirmations int`, `txids text[]`, `result jsonb`, `note text`.
- časy: `created_at`, `expires_at NOT NULL`, `hold_until NOT NULL`, `watch_until NOT NULL` (= `expires_at + 30 dní`), `detected_at`, `paid_at`, `last_checked_at`.
- původ: `source text CHECK IN ('web','app','velin')`, `language text`, `created_by uuid`.
- Indexy: částečné UNIQUE „nejvýš jeden `pending/detected` na (`kind`,`booking_id`)“ a na `order_id`; UNIQUE (`asset`,`address`) WHERE `match_mode='address'` AND `status IN ('pending','detected')`; UNIQUE (`asset`,`amount_crypto`) WHERE `match_mode='amount'` AND `status IN ('pending','detected')` (jedinečná částka vynucená databází); index na (`status`,`last_checked_at`).

**`crypto_transactions`** (každý příchozí převod, který síť ukázala)
`id bigserial PK`, `asset`, `txid text`, `idx int` (výstup / pořadí logu), `UNIQUE (asset, txid, idx)`, `address`, `from_address`, `amount numeric(30,8)`, `block_height bigint`, `block_time timestamptz`, `confirmations int`, `first_seen_at`, `request_id uuid FK`, `status text CHECK IN ('new','matched','unmatched','ignored')`, `note`, `resolved_by uuid`, `resolved_at`.

**`crypto_rates`**: `asset PK`, `czk numeric(24,10)`, `sources jsonb`, `fetched_at`.
**`crypto_sync_state`**: jediný řádek (`id smallint PK CHECK (id=1)`), `last_run_at`, `last_ok_at`, `last_error`, `last_error_at`, `consecutive_failures`, `lease_until`, `cursors jsonb` (např. poslední zpracovaný blok Etherea), `failure_alert_at`, `rates_alert_at`.

**`crypto_refunds`**
`id uuid PK`, `booking_id FK`, `order_id FK`, `credit_note_id uuid UNIQUE FK invoices`, `request_id uuid FK crypto_payment_requests`, `asset`, `amount_czk numeric(12,2)`, `rate_czk`, `amount_crypto numeric(30,8)`, `address text`, `address_token uuid UNIQUE DEFAULT gen_random_uuid()`, `address_set_at`, `address_set_by text` ('customer'/'admin'), `status text CHECK IN ('awaiting_address','ready','sent','cancelled')`, `due_at` (vznik + `refund_days`), `sent_txid`, `sent_at`, `sent_by uuid`, `note`, `created_at`.

**Ostatní v souboru A:** `feature_flags` řádky `crypto_payments_web`, `crypto_payments_app`, `crypto_payments_app_ios` (`enabled=false`, `ON CONFLICT (key) DO NOTHING`; sloupce si ověř na živé tabulce — veřejný SELECT); `app_settings` klíč `crypto_payments` = `{"quote_minutes_booking":180,"quote_minutes_other":1440,"underpay_tolerance_pct":1,"refund_days":30,"min_czk":50}` (`ON CONFLICT DO NOTHING`; tabulka je veřejně čitelná → jen netajné hodnoty); realtime publikace pro `crypto_payment_requests`, `crypto_transactions`, `crypto_refunds` (vzor STATE_5 „Realtime“).

## Soubor B — funkce (`crypto_rpc`)
Vše `SECURITY DEFINER SET search_path = public`, nejdřív `REVOKE ALL … FROM PUBLIC, anon`, pak GRANT dle sloupce „kdo“.

| Funkce | Kdo | Co |
|---|---|---|
| `get_crypto_payment_options(p_source text)` | anon, authenticated | `{enabled, assets:[{asset,min_confirmations,sort}], quote_minutes_booking, quote_minutes_other}`; `enabled` = příslušný flag (pro `p_source='app_ios'` oba flagy) A existuje zapnutá mince s čerstvým kurzem (≤ 15 min). Nikdy nevrací xpub. |
| `create_crypto_payment_request(p_kind, p_asset, p_amount_czk, p_booking_id, p_order_id, p_hold_minutes, p_chg, p_srv, p_change_kind, p_language, p_source, p_created_by)` | service_role | Ověří cíl jako `create_bank_payment_request` (`invalid_amount`, `already_paid`, `wrong_status`, `not_found`, `bad_target`) + `asset_disabled`, `rate_stale`, `below_minimum`. Existuje‑li `pending` požadavek téhož cíle a téže mince → vrátí ho (`reused:true`); jiné mince → starý zruší. Kurz z `crypto_rates`. Režim `amount`: částku zvyšuje po nejmenším kroku, dokud není volná (max 200 pokusů → `no_free_amount`). Režim `address`: pod `pg_advisory_xact_lock(hashtext('crypto_addr_'||asset))` vezme z `crypto_addresses` nejnižší `idx`, který není `funded` a nemá požadavek s `watch_until > now()`; není‑li → `no_free_address`. Vrací celý řádek jako jsonb. |
| `get_crypto_payment_request(p_request_id, p_booking_id, p_order_id)` | anon, authenticated, service | Stejná pravidla přístupu jako `get_bank_payment_request` (`20261130b2`): znalost UUID požadavku / objednávky = oprávnění; přes `booking_id` jen vlastník nebo admin. Vrací: `status, reason, asset, address, amount_crypto, amount_czk, rate_czk, expires_at, received_crypto, confirmations, min_confirmations, paid_at, result`. |
| `cancel_crypto_payment_request(p_request_id, p_note)` | authenticated, service | jen `pending` → `cancelled`. |
| `crypto_sync_begin()` / `crypto_sync_end(p_ok, p_error, p_cursors)` | service | zámek běhu (`lease_until`, vzor `fio_sync_begin/end`). |
| `crypto_upsert_rates(p_rates jsonb)`, `crypto_fill_addresses(p_asset, p_rows jsonb)` | service | zápis kurzů / zásoby adres. |
| `crypto_record_transfer(p_asset, p_txid, p_idx, p_address, p_from, p_amount, p_height, p_time, p_conf)` | service | upsert do `crypto_transactions`; najde požadavek (adresa, nebo přesná částka + `block_time >= created_at - 10 min`, nejstarší otevřený); přepočte `received_crypto`, `confirmations`, `txids`; `pending→detected`; označí `crypto_addresses.funded`; vrátí `{request_id, ready}` kde `ready` = potvrzení ≥ minimum A částka v toleranci. Bez shody → `unmatched`. |
| `crypto_finish_request(p_id, p_status, p_reason, p_followup, p_result)` | service | konečný stav po potvrzení cíle (`paid/review/failed`), nastaví `paid_at`. |
| `crypto_expire_requests()` | service | `pending` s `expires_at <= now()` → `expired`. |
| `crypto_sync_tick()` | service (cron) | zavolá `crypto_expire_requests()` a `net.http_post` na `/functions/v1/crypto-sync` s `app_settings.service_role_key` — opiš z `fio_sync_tick` (`20261130d`). |
| `crypto_refund_open(p_booking_id, p_order_id, p_credit_note_id, p_amount_czk)` | service | najde zaplacený požadavek cíle, spočítá `amount_crypto = trunc(amount_czk / rate_czk, místa)` se stropem (přijato − dosud vráceno), vloží `awaiting_address`; idempotentní přes `credit_note_id`. |
| `crypto_refund_set_address(p_token, p_address, p_by)` | service | (formát adresy ověřuje edge) → `ready`. |
| `admin_crypto_overview()` | admin | počty: `review`, `unmatched`, vratky `awaiting_address/ready` (+ po lhůtě), stav synchronizace, stáří kurzů, počet otevřených adres na minci. |
| `admin_crypto_pair_transaction(p_tx_id, p_request_id, p_accept, p_note)`, `admin_crypto_ignore_transaction(p_tx_id, p_note)`, `admin_crypto_resolve_request(p_request_id, p_action, p_note)` | admin + audit | ruční spárování / přijetí nižší částky / ignorování; samotné potvrzení cíle pak udělá edge `crypto-sync` akcí `process` (stejné rutiny jako automatika — vzor `admin_fio_pair_transaction` + `fio-sync` `pair`). |
| `admin_crypto_wallet_save(p_asset, p_mode, p_xpub, p_address, p_addr_type, p_min_conf)`, `admin_crypto_wallet_verify(p_asset)`, `admin_crypto_wallet_enable(p_asset, p_on)`, `admin_crypto_settings_save(p_patch jsonb)` | jen superadmin (najdi existující test superadmina — `admin_users`, `velin/src/lib/velinSections.js`) + audit | uložení zruší `verified_at` a vypne minci. |
| `admin_crypto_refund_set_address(p_refund_id, p_address)`, `admin_crypto_refund_sent(p_refund_id, p_txid, p_note)` | admin + audit | „odesláno“: `crypto_refunds.status='sent'` a `bookings.payment_status` `refund_pending → refunded/partial_refund` porovnej‑a‑nastav stejně jako `manualRefundSentLive()` (`velin/src/pages/booking/manualRefundState.js`). |
| `admin_open_refunds()` | admin | jednotný seznam NEVYŘÍZENÝCH vratek všech způsobů platby — viz K4 §3. |
| `get_booking_crypto_refund(p_booking_id)` | authenticated (jen vlastník rezervace) | pro appku: `{status, asset, amount_crypto, due_at, token}` otevřené krypto vratky, jinak `null` (K6 §5). |

**Tichý režim (K7 §2):** `get_crypto_payment_options` vrací `enabled:true` i při vypnutém přepínači, je‑li volající `is_admin()`; stejnou výjimku má kontrola přepínače v edge `crypto-payment` (ověřuje JWT volajícího).

Cron: `SELECT cron.schedule('crypto-sync', '* * * * *', 'SELECT public.crypto_sync_tick()')` (vzor `fio-bank-sync`).
E‑mailové šablony: řádky do `email_templates` se slugy `crypto_payment`, `crypto_refund_address`, `crypto_refund_sent` — vzor `20261130e_bank_qr_email_templates.sql` (funkce mají i záložní texty v kódu, šablony nejsou podmínkou).

## Soubor C — zásahy do EXISTUJÍCÍCH funkcí (`crypto_hooks`) — nejrizikovější část
Před úpravou porovnej poslední definici v repu s živou (větev `supabase-live-snapshot`); kopíruj CELÉ aktuální tělo a měň jen popsané.
1. `auto_cancel_expired_pending()` (poslední tělo `20261130c_qr_hold_from_request.sql`): do podmínky výběru přidat `AND NOT EXISTS (SELECT 1 FROM crypto_payment_requests r WHERE r.booking_id = b.id AND r.kind = 'booking' AND r.status IN ('pending','detected') AND r.hold_until > now())`.
2. `set_web_booking_chosen_method(p_booking_id, p_method)` (`20261011b_web_booking_setters_guard.sql`): povolit i `'crypto'` (zjisti, jak se dnes hodnota ověřuje a zkracuje).
3. Nová `set_booking_crypto_payment(p_booking_id)` (service_role) = obdoba `set_booking_qr_payment`: `pay_channel='crypto'`, `chosen_payment_method='crypto'`; `payment_method` NEMĚNIT (nastaví ho až `confirm_payment`); ověř v těle QR verze, co dalšího dělá (`abandoned_email_sent_at` apod.) a rozhodni stejně.
4. Ověř (jen čtením), že `confirm_payment`, `confirm_shop_payment`, `confirm_booking_surcharge` a triggery nad `bookings`/`shop_orders` nikde nevětví podle výčtu způsobů platby tak, že by `'crypto'` vypadlo (grep `payment_method` v `supabase/migrations`). Nalezené výjimky popiš majiteli.

## Kontroly před odesláním majiteli
- 2× běh na čisté kopii schématu bez chyby; druhý běh nic nemění.
- `anon` nemůže číst žádnou z nových tabulek ani volat servisní/admin funkce (test `SET ROLE anon`).
- `get_crypto_payment_request` s cizím `booking_id` vrací chybu oprávnění.
- Souběh: 2 současná volání `create_crypto_payment_request` pro různé cíle nedostanou stejnou adresu ani stejnou částku.
