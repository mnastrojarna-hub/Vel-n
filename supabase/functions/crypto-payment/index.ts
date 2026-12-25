// crypto-payment — platba KRYPTOMĚNOU pro web, appku i Velín (plán K3 §2).
//   {action:'options', source}                       mince k nabídce (prázdné = možnost nezobrazovat)
//   {action:'create', booking_id, asset, locale, source, mode?:'surcharge'}
//                                                    požadavek na platbu rezervace (motorka i výbava) / doplatku z Velína
//   {action:'request', request_id | order_id | booking_id}   údaje existujícího požadavku + QR (stav platby)
//   {action:'cancel', request_id}                    zrušení čekajícího požadavku (zákazník zvolil jinou platbu)
//   {action:'refund_get', token} / {action:'refund_set', token, address, address2}   adresa pro vrácení
// E-shop, dárkový poukaz a doplatek úpravy rezervace jdou přes process-payment (pay_method:'crypto').
// Nečinné bez SQL 20261214* (crypto_unavailable) a při vypnutém přepínači kanálu (crypto_not_allowed;
// přihlášený admin smí i tak — tichý režim K7 §2). verify_jwt=false (web volá anon klíčem).
// Moduly: handler.ts (ověření, rozcestník, request/cancel), create.ts, refund-actions.ts, limit.ts.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handle } from './handler.ts';
import { withReasons } from '../_shared/reasons/response.ts';
import { CORS } from './util.ts';
serve((req)=>withReasons(req, handle, {
    cors: CORS,
    source: 'crypto-payment'
  }));
