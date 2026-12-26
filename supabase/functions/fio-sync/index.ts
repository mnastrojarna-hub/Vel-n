// fio-sync — automatické potvrzování QR / bankovních plateb z Fio API.
//
// Firemní účet je u Fio banky a je napojený na API Bankovnictví
// (https://www.fio.cz/docs/cz/API_Bankovnictvi.pdf). Cron `fio-bank-sync` (pg_cron → fio_sync_tick() →
// tato funkce) stahuje nové pohyby, každý idempotentně uloží do `fio_transactions` (PK = ID pohybu Fio)
// a příchozí platbu spáruje podle variabilního symbolu (dispatch.ts) s rezervací, doplatkem, objednávkou /
// dárkovým poukazem nebo doplatkem úpravy z webu — vždy stejnou potvrzovací rutinou jako ruční tlačítko
// ve Velínu / Stripe webhook. Nespárované a nesedící platby se NEPOTVRZUJÍ: obsluha je vyřídí ve Velínu
// (Finance → Banka), který nabídne nejpravděpodobnější cíl (suggest.ts).
//
// Moduly: handler.ts (ověření volajícího + akce), run.ts (běh: zámek, stažení, fronta), fio-api.ts,
// dispatch.ts (rozcestník), confirm-booking.ts / confirm-order.ts / confirm-change.ts (potvrzení),
// partials.ts (částečné platby, duplicity), ops-mail.ts, suggest.ts, gear-msg.ts.
// Nové chování (zámek běhu, opakování chyb, duplicity, objednávky, požadavky na platbu, návrhy) se zapíná
// AŽ nasazením SQL 20261130a1–b2 (funkce to pozná podle RPC fio_sync_begin / tabulky
// bank_payment_requests); do té doby se chová přesně jako dřív.
// Auth: service key / service_role JWT / klíč z app_settings / admin JWT. Secret: FIO_API_TOKEN.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handle } from './handler.ts';
serve(handle);
