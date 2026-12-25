// crypto-sync — sledování plateb kryptoměnou a jejich potvrzování (plán K3 §5).
//
// Cron `crypto-sync` (pg_cron → crypto_sync_tick() → tato funkce, {"action":"sync"}) každou minutu:
// zámek běhu (crypto_sync_begin) → kurzy (CoinGecko + CoinPaprika) → doplnění zásoby adres z veřejného klíče →
// převody na sledované adresy z veřejných prohlížečů blockchainu (Esplora / Ethereum eth_getLogs / TronGrid) →
// crypto_record_transfer (párování dělá SQL) → požadavky „ready“ potvrdí STEJNÉ rutiny jako karta a převod
// (_shared/crypto/confirm.ts; nad 20 000 Kč nejdřív druhý zdroj, kde existuje) → crypto_sync_end.
// Akce pro Velín (jen admin JWT / server): process, pair, pair_cross, resolve, fetch_tx, overview, derive_preview,
// wallet_fill, wallet_save, refund_open, refund_address, refund_sent, refund_cancel, refund_renew, refund_mail —
// popis v handler.ts, admin-actions.ts, refund-admin.ts. Upozornění obsluze (platba ke kontrole, převod bez
// přiřazení, kurz mimo pásmo) posílá běh sám, každou věc jednou (_shared/crypto/ops-claim.ts).
// Nečinné bez SQL 20261214* (odpověď skipped:'sql_missing'). Nikdy nevidí soukromé klíče; veřejný klíč ani adresy
// se nelogují. Secrets (volitelné): ETH_RPC_URL, TRONGRID_API_KEY.
// Moduly: handler.ts, run.ts (běh), scan.ts (zdroje dat), wallet.ts (adresy), admin-actions.ts + refund-admin.ts (Velín).
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handle } from './handler.ts';
serve(handle);
