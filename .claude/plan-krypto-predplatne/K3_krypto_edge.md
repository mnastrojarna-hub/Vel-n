# K3 — Krypto platby: serverové funkce (edge)

Styl importů v repu: `https://esm.sh/<balíček>@<verze>` (viz ostatní funkce) — verze VŽDY připnout. Každá nová funkce musí být **nečinná bez SQL**: první dotaz obal detekcí `isMissing` (vzor `fio-sync/util.ts`, `_shared/bank-request.ts` → `bankSqlMissing`) a vrať `{error:'crypto_unavailable'}`.

## 1. Sdílené moduly `supabase/functions/_shared/crypto/`
| Soubor | Obsah |
|---|---|
| `assets.ts` | Registr mincí: kód, název, síť, desetinná místa sítě i zobrazení, `hrp` (`bc`/`ltc`/`dgb`), verze legacy adres (BTC `0x00`, LTC `0x30`, DGB `0x1e`), schéma odkazu (`bitcoin:`/`litecoin:`/`digibyte:`), kontrakt tokenu, odkaz na prohlížeč transakcí. Jediný zdroj pravdy pro edge. |
| `derive.ts` | `normalizeXpub()` (base58check → přepis verzních bajtů xpub/ypub/zpub/Ltub/Mtub na `0488b21e`), `deriveAddress(asset, xpub, addrType, idx)` = veřejný klíč `m/0/idx` → HASH160 → bech32 (P2WPKH, witness v0) nebo base58check (P2PKH). Balíčky: `@scure/bip32`, `@scure/base`, `@noble/hashes`. |
| `address-validate.ts` | Kontrola adresy pro vratku: bech32/base58check dle mince; Tron = base58check s bajtem `0x41` (34 znaků, začíná `T`); Ethereum = `0x` + 40 hex, u smíšené velikosti písmen ověř kontrolní součet EIP‑55. |
| `provider-esplora.ts` | BTC/LTC/DGB přes API typu Esplora/mempool: `GET {base}/address/{addr}/txs` (+ `/txs/mempool`), výška `GET {base}/blocks/tip/height`. Základny: BTC `https://mempool.space/api` → záloha `https://blockstream.info/api`; LTC `https://litecoinspace.org/api`; DGB `https://digiexplorer.info/api`. (Dostupnost koncových bodů ověřena 13. 12. 2026; **znovu ověř z nasazené funkce** — běží z jiné sítě.) Součet výstupů `vout[].scriptpubkey_address == addr`; potvrzení = `tip − block_height + 1`. |
| `provider-tron.ts` | `GET https://api.trongrid.io/v1/accounts/{addr}/transactions/trc20?only_to=true&only_confirmed=true&contract_address=<USDT>&min_timestamp=<ms>`; volitelná hlavička `TRON-PRO-API-KEY` ze secretu `TRONGRID_API_KEY` (bez něj funguje s nižším limitem). |
| `provider-evm.ts` | JSON‑RPC `eth_blockNumber` + `eth_getLogs` (téma `Transfer`, třetí téma = naše adresa doplněná nulami, `address` = kontrakt) po dávkách ≤ 500 bloků od kurzoru v `crypto_sync_state.cursors`. RPC: `https://ethereum-rpc.publicnode.com` → záloha druhý veřejný uzel; volitelně secret `ETH_RPC_URL`. |
| `rates.ts` | CoinGecko + CoinPaprika (K1 §3) → `crypto_upsert_rates`. |
| `qr.ts` | Matice QR (`qrcode-generator`, úroveň M) jako pole řetězců `0/1` + odkaz pro peněženku (`bitcoin:<adresa>?amount=<částka>`; u tokenů jen adresa). |
| `request.ts` | `cryptoSqlMissing`, `cryptoAvailable(sb, source)`, `createCryptoRequest(...)` (volá RPC, přidá QR), `readCryptoRequest(...)`, `sendCryptoRequestMail(...)` — vzor `_shared/bank-request.ts` (`createBankRequest`, `sendBankRequestMail`). |
| `texts.ts` | Texty e‑mailů v 8 jazycích (vzor `_shared/bank-request-texts.ts`, `qr-payment/texts.ts`). |
| `confirm.ts` | Čtyři potvrzovací rutiny — viz §4. |
| `refund.ts` | `openCryptoRefund(...)`, texty dobropisu a e‑mailu. |

## 2. Funkce `crypto-payment` (veřejná, `verify_jwt = false` v `supabase/config.toml`)
Akce (`body.action`):
- `options` `{source}` → `get_crypto_payment_options`.
- `create` `{booking_id, asset, locale, source}` — celá platba rezervace (motorka i výbava; web i appka). **Oprávnění opiš přesně z `qr-payment/handler.ts`** (webová rezervace: znalost UUID + pravidla webu; appka: JWT vlastníka). Kroky: ověř flag kanálu → načti rezervaci (`pending/unpaid`; částka = `total_price` bez kartového zaokrouhlení — zjisti, jak to dělá `qr-payment`) → `set_booking_crypto_payment` → `create_crypto_payment_request(kind 'booking', hold = quote_minutes_booking)` → e‑mail s údaji → odpověď `{request_id, asset, address, amount_crypto, amount_czk, rate_czk, expires_at, min_confirmations, pay_uri, qr}`.
- `create` s `mode:'surcharge'` — doplatek z Velínu / přidání kusu výbavy (obdoba režimu doplatku v `qr-payment`, RPC `set_booking_mod_surcharge`).
- `request` `{request_id | order_id | booking_id}` — vrátí údaje existujícího požadavku + QR (obdoba `qr-payment` akce `request`).
- `cancel` `{request_id}`.
- `refund_get` `{token}` → co se vrací (mince, množství, zamaskované číslo rezervace) a zda už adresa je; `refund_set` `{token, address, address2}` → shoda obou polí + `address-validate` → `crypto_refund_set_address`.
Ochrana: omezení počtu volání `create` na IP / rezervaci (zjisti, zda repo má vzor; jinak jednoduché počítadlo v paměti + unikátní index „jeden otevřený požadavek na cíl“ to drží v mezích).

## 3. `process-payment`: větev `pay_method:'crypto'`
Dnes `pay_method:'bank'` obsluhují `process-payment/bank-shop.ts` (e‑shop + poukaz, drží 7 dní, vrací `confirm_url`) a `bank-change.ts` (doplatek úpravy z webu, 60 min). Přidej `crypto-shop.ts` a `crypto-change.ts` jako jejich zrcadla (`grep -n "pay_method" supabase/functions/process-payment/*.ts` ukáže všechna místa větvení): tělo navíc nese `asset`; místo `createBankRequest` → `createCryptoRequest`; odpověď `{success:true, pay_method:'crypto', order_id?, request_id, confirm_url?, …údaje platby}`; chyby `crypto_unavailable`, `crypto_not_allowed`, `asset_disabled`, `rate_stale`. Ověř, že větev úpravy funguje i pro volání z appky (`type:'extension'` + `change` ve formátu appky + JWT) — bankovní větev je dnes jen webová; případné rozdíly dorovnej v `crypto-change.ts`, ne v bankovním kódu.

## 4. Potvrzení cíle (`_shared/crypto/confirm.ts`) — STEJNÉ RPC jako karta/převod
Vstup: řádek požadavku (`ready` z `crypto_record_transfer`). Odkaz na platbu `ref = 'KRYPTO ' + ASSET + ' ' + txid.slice(0,12)`.
| `kind` | Rutina (opiš rozhodování z odpovídajícího souboru `fio-sync/confirm-*.ts`, vynech sčítání částí v Kč) |
|---|---|
| `booking` | `bookings.payment_reference = ref` → RPC `confirm_payment(p_booking_id, 'crypto')` → doklady + e‑mail + zpráva do appky + audit. Poslední krok dnes dělá neexportovaná `afterBookingPaid` v `fio-sync/confirm-booking.ts` → **jediný zásah do bankovního kódu**: exportuj ji a přidej volitelný 5. parametr `{method?: string, auditAction?: string}` (výchozí = dnešní hodnoty, chování banky beze změny); krypto ji volá s umělým `Tx` (`fio_id: 0`, `tx_date`, `amount = amount_czk`) a `{method:'crypto', auditAction:'booking_payment_confirmed_crypto'}`. Zrušená automaticky + nezaplacená → zkusit (oživení dělá `confirm_payment`); neúspěch → `failed/late_cancelled`. Už zaplacená → `review/duplicate`. |
| `surcharge` | RPC `confirm_booking_surcharge(p_booking_id, 'crypto', p_vs:=NULL/prázdné, p_paid_date, p_transaction_ref:=ref)`; zrušená rezervace → `review/target_closed`. |
| `shop_order` | `confirmShopPayment(sb, orderId, ref, null, 'crypto')` z `webhook-receiver/payment-confirmers.ts` (už má parametr způsobu platby) → ověř `payment_status='paid'`; zrušená objednávka → `review/target_closed`. |
| `booking_change` | `applyPaidExtension(sb, {bookingId, chg, srv, paidCzk: amount_czk, payRef: ref, rounding: 0, since: created_at, via: 'webhook'})` → při `applied/already_applied` `markPaidAfterChange(sb, bookingId, 'crypto')`; `duplicate` → `review/duplicate`; `failed/no_payload` → `handlePaidChangeFailure(... autoRefund:false ...)` + `failed/change_failed` (vzor `fio-sync/confirm-change.ts`). |
Po každém: `crypto_finish_request`, audit, provozní e‑mail na info@motogo24.cz jen u `review/failed` (vzor `fio-sync/ops-mail.ts`).

## 5. Funkce `crypto-sync` (`verify_jwt = false`, oprávnění opiš z `fio-sync/handler.ts:42-60`: servisní klíč / klíč z `app_settings` / admin JWT)
Běh (`action:'sync'`, cron): `crypto_sync_begin` → kurzy → doplnění zásoby adres (když volných < 50 a mince má xpub) → pro každou zapnutou minci: režim `amount` = 1 dotaz na adresu; režim `address` = adresy požadavků `pending/detected` každou minutu, `expired` v době `watch_until` jednou za 30 min (podle `last_checked_at`), nejvýš 25 adres za běh → každý převod do `crypto_record_transfer` → `ready` požadavky potvrď (§4; nad 20 000 Kč nejdřív druhý zdroj, kde existuje) → `crypto_sync_end`. Chyba jednoho zdroje nesmí shodit běh ostatních mincí. 5 selhání po sobě nebo kurzy starší 30 min → jeden provozní e‑mail (ne každou minutu — sloupce `*_alert_at`).
Další akce pro Velín: `process` `{request_id}` (po ručním spárování / „přesto přijmout“), `overview`, `derive_preview` `{asset, xpub, addr_type}` → prvních 5 adres (jen admin; nic neukládá), `wallet_fill` `{asset}` → odvoď 200 adres do `crypto_addresses`.

## 6. Doklady a e‑maily
- `generate-invoice`: dnes `index.ts` (~ř. 419–427, e‑shop ~374–377) určuje text platby podle Stripe ID a `template.ts` (~121–158) bez něj tiskne bankovní účet + VS. Přidej: je‑li `payment_method='crypto'` (rezervace i objednávka), načti zaplacený `crypto_payment_requests` a vytiskni blok „Uhrazeno kryptoměnou“ (K1 §6) místo bankovních údajů. U `payment_receipt` vystaveného po doplatku ber požadavek daného doplatku. Bez SQL → dnešní chování.
- `process-refund/index.ts`: v `manualBookingRefund` (~ř. 904; ruční cesta pro `MANUAL_PAY_METHODS`) po vložení dobropisu, je‑li platba krypto: přeskoč `tryFioRefund`, zavolej `openCryptoRefund` a pošli zákazníkovi e‑mail s odkazem na zadání adresy. Text dobropisu (`renderCreditNoteHtml`, ~ř. 104–108 „PŘEVODEM NA ÚČET do 14 dnů“) → krypto varianta. Prostuduj, jak funkce dělí vratku u rezervace placené víc způsoby (karta + doplatek převodem — `docSums`) a krypto veď přesně jako převod.
- `send-cancellation-email` (~ř. 716–728, osmijazyčná poznámka o vratce převodem) → varianta pro krypto („vrátíme v kryptoměně do 30 dnů, adresu zadejte zde: …“).
- Po potvrzení platby odchází stejné e‑maily jako u převodu (řeší §4).

## 7. Testy (Deno, složka `supabase/functions/_tests/` — zjisti, jak se spouští stávající)
- `derive`: vektory BIP‑84 (mnemonika „abandon … about“): zpub `zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs` → `m/0/0` = `bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu`, `m/0/1` = `bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g` (ověř proti textu BIP‑84). Pro LTC/DGB ověř odvození proti skutečné peněžence při K‑7.
- `address-validate`: platné/neplatné adresy všech 6 mincí, záměna mince (BTC adresa pro LTC) = chyba.
- částky: zaokrouhlení nahoru, jedinečnost, tolerance nedoplatku, strop vratky.
- poskytovatelé: rozbor uložených vzorových odpovědí (bez sítě).
- `confirm`: se zfalšovaným klientem DB projdi větve duplicitní / pozdní / zrušený cíl.
- Stávající testy storna (`_tests/*`) musí zůstat zelené.

## 8. Secrets (názvy; hodnoty zadává majitel v Supabase, všechny volitelné)
`TRONGRID_API_KEY`, `ETH_RPC_URL`. Žádný povinný nový secret.
