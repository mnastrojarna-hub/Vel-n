// qr-payment — WEB (motogo24.cz): platba QR kódem / bankovním převodem.
//   {booking_id, locale}                 zvolení QR u rezervace motorky i výpůjčky JEN výbavy (VS, zálohová
//                                        faktura, e-mail s QR; lhůta 4 h)
//   {booking_id, surcharge:true}         doplatek úpravy zadaný ve Velínu (jen důvěryhodný volající)
//   {action:'request'|'request_cancel'}  QR údaje / zrušení požadavku na platbu (poukaz, doplatek úpravy z webu)
// Celá logika je v handler.ts (+ request-actions.ts, texts.ts, gear-texts.ts, spd.ts, fallback-*.ts).
// verify_jwt=false (volá se anon apikey z prohlížeče); dovnitř běží service role.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handle } from './handler.ts';
serve(handle);
