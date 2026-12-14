# Zkoušky SQL předplatného — výsledky (2026-12-14)

Spuštění: `sh test_run.sh` (lokální PG16 se živým schématem + krypto migracemi + návrhy p01–p15). Vše běží v JEDNÉ transakci
zakončené `ROLLBACK` — databáze zůstane beze změny. Přihlášení simuluje `pg_temp.as_(uid, role)`: JWT claims **i skutečná role DB**
(`SET LOCAL ROLE anon/authenticated/service_role`), takže platí granty, RLS i `_rpc_caller_is_staff` jako přes PostgREST.
`net.http_post` je v transakci podvržený a volání edge zapisuje do `pg_temp.http_calls`.

**Výsledek posledního běhu: 132 OK / 0 FAIL.** Všechny návrhy p01–p15 se aplikují 2× po sobě bez chyby.

## Chyby nalezené zkouškami a opravené v návrzích
1. `p10c` `subscription_apply_upgrade`: po upgradu zůstávala v `next_price_monthly` cena nižšího tarifu (zapsaná upozorněním 30 dní) →
   obnovení by proběhlo za starou cenu. Oprava: cena (a naplánovaný tarif) dalšího období se přepíše na nový tarif (T91b).
2. `p06` kontext dopravy: trigger `trg_aa_delivery_ctx` nově i na INSERT (nový řádek vždy vrátí výchozí kontext) a `_sub_apply_changes_route`
   (p09a) kontext po sobě nuluje — dřív zůstal do konce transakce (T106).
3. `p10c` `subscription_create_order`: `shipping_method` NULL (CHECK nedovoluje 'none') — v DB byla starší verze, znovu aplikováno (T06).

## Zjištění k zkouškám (ne chyby návrhů)
- Funkce `_sub_*` a `subscription_activate` / `extend_booking` zákazník nespustí ani přímo (`permission denied`) — správně.
- Zákazník `subscriptions` přímo nečte (RLS jen admin) — vše přes `get_my_subscription`.
- Server zvedne poplatek dopravy pod podlahou tarifu na podlahu (dnešní chování jádra), nezamítne ho (T105).
- Varování „KF … má total=… (očekáváno 0)“ v běhu = fixtures nemají zálohové doklady (DP); v ostrém toku vznikají.

## Neotestováno v SQL (ověřit v P-8 / na kopii s edge)
- Souběh dvou sessions (advisory zámek `_sub_lock`) — v jedné transakci nejde.
- `update_booking_gear`, `sos_swap_bookings`, `split_booking_moto_swap`, `shorten_booking_with_refund`, `create_web_booking`
  (odpojení konceptu), `_customer_restore_check`, `admin_subscription_update/save_plan/refund_done/debt_write_off/change_booking`,
  `_handover_from_door_event`, `trg_sub_booking_extras_zero` — aplikují se bez chyby, za běhu nezkoušeny.
- Vše kolem Stripe / e-mailů / kiosku (edge, P-2 a dál).

## Seznam zkoušek (test_01 … test_09)
- T01 podlaha dopravy bez kontextu = původní (1000 bodů) — OK
- T02 podlaha s kontextem 20 Kč/km od pobočky motorky — OK
- T02b kontext vynulován → zase 40 Kč/km od Mezné — OK
- T03 nabídka web: prodej otevřen, 3 tarify — OK
- T03b nabídka appka: přepínač vypnut → prodej ukončen (ne chyba) — OK
- T04 mladší 18 let → underage — OK
- T04b bez data narození → dob_required — OK
- T04c měsíčně jen kartou — OK
- T04d prodej v appce vypnut → sales_closed — OK
- T04e zákazník sám pending nezaloží — OK
- T05 druhá záložka koupě nahradí vlastní pending (P11b 4.6) — OK
- T05b roční cena START = round(4490*12*0.92) — OK
- T06 objednávka roční platby; druhé volání použije tutéž (žádný druhý VS) — OK
- T06b název položky bez „poukaz/voucher“ — OK
- T07 zaplacená objednávka → aktivní, contract_at, období 12 měsíců — OK
- T07b bez souhlasu „čerpat hned“: usable_from = den po konci 14denní lhůty (P11b 5.1) — OK
- T07c objednávka rovnou delivered (žádný e-mail e-shopu, jeden doklad shop_final) — OK
- T07d opakované potvrzení = jedna platba — OK
- T08 před koncem lhůty: sub_not_started s datem — OK
- T08b „chci čerpat hned“ → usable_from dnes — OK
- T08c get_my_subscription: aktivní, can_withdraw — OK
- T10 výpůjčka z předplatného: 0 Kč, potvrzená, vozík i výbava zdarma (P11b 8.1) — OK
- T10b opakované uplatnění = idempotentní — OK
- T11 4 dny na START → sub_too_long + cena dnů navíc — OK
- T12 pauza 9 dní po výpůjčce → sub_pause + nejbližší možný den — OK
- T13 START na obslužné pobočce → sub_branch — OK
- T14 rozjetá platba → payment_in_progress (P11a 2.5) — OK
- T15 přistavení ze samoobslužné pobočky (SD vypnuto) → self_service_no_delivery — OK
- T15b apply_subscriber_delivery totéž jen jako důvod — OK
- T16 Velín založí PREMIUM zaplacené, čerpat hned — OK
- T17 PREMIUM s přistavením: platí jen dopravu sazbou tarifu, zůstává k zaplacení — OK
- T18 bez předplatného: apply_subscriber_delivery → no_subscription — OK
- T18b bez předplatného: apply_subscription_to_booking → sub_none — OK
- T19 zákazník mění cenu výpůjčky z předplatného → zamítnuto — OK
- T19b service_role nesmí odpojit předplatné → subscription_forbidden — OK
- T19c ani service_role neprodlouží mimo RPC — OK
- T19d nesouvisející sloupec (notes) projde — OK
- T19e INSERT rovnou se subscription_id → subscription_forbidden — OK
- T19f admin smí změnit termín přímo → událost admin_change — OK
- T20 změna jen dopravy (Δcena = Δdoprava) projde — OK
- T20b Δcena ≠ Δdoprava → zamítnuto — OK
- T30 suchý běh prodloužení na 6 dní: 2 dny navíc za ceník (2 × 1200) — OK
- T30b zákazník nesmí sám zapsat zaplaceno → forbidden — OK
- T30c ostrý běh bez platby nic nemění (jen výzva k platbě) — OK
- T31 po zaplacení (služba): konec +4, dny navíc 2, cena 2400 — OK
- T31b stejná platba znovu (webhook 2×) = already, nic dvakrát — OK
- T32 zkrácení o placené dny → vratka dle storna (≥7 dní = 100 %), process-refund edit_shortening — OK
- T33 posun termínu zdarma, víc než 48 h předem → nepočítá se do pauzy — OK
- T34 STANDARD na motorku obslužné pobočky → sub_branch — OK
- T35 termín + místo najednou staré RPC → sub_two_steps — OK
- T35b staré RPC apply_booking_changes jen termín → přes jádro předplatného, zdarma — OK
- T36 placené prodloužení starší appky → sub_no_payment_needed — OK
- T37 reschedule_booking_free → jádro předplatného — OK
- T38 po předvyplnění protokolu nejde posunout začátek → active_start_locked — OK
- T38b ani čas vyzvednutí → active_pickup_time_locked — OK
- T38c zákazník po předvyplnění nestornuje → wrong_status — OK
- T40 pozdní storno zákazníkem → zrušeno, počítá se do pauzy — OK
- T40b po pozdním stornu běží pauza → další jízda až po ní — OK
- T41 systémové zrušení → cancelled_by_source system, bez pauzy, 100 % — OK
- T41b GUC systémového storna po volání vynulován — OK
- T42- příprava: výpůjčka vydána (aktivní) — OK
- T42 suchý běh výměny (dražší → zdarma, bez doplatku) — OK
- T42b výměna rozdělením: B navazuje, z předplatného, zaplaceno — OK
- T42c první část řetězu má zamčený konec → sub_chain_locked — OK
- T43 další výpůjčka po pauze přijata — OK
- T43b pozdní vrácení → kolize s výpůjčkou v pauze (subscription_conflict = pause + událost) — OK
- T43c „pokračovat za běžnou cenu“ → zrušeno + předvyplnění — OK
- T50 výpůjčka z předplatného za 0 Kč: žádná KF na 0 Kč — OK
- T50b … ale poděkování booking_completed bez slevového kódu (subscription = true) — OK
- T50c … a žádný kód VRACENI — OK
- T51 KF předplatného: řádek „hrazeno předplatným“ za 0 + „Dny navíc nad limit tarifu (2)“ — OK
- T51b ani placená výpůjčka z předplatného nedává VRACENI — OK
- T52 výpůjčky z předplatného bez věrnostních bodů — OK
- T53 kód VRACENI za 1., 2. a 3. jízdu, za 4. už ne (P-V) — OK
- T53b KF běžné jízdy vzniká dál — OK
- T54 věrnostní body běžných jízd beze změny — OK
- T60 rezervace za koncem období (do +60 dní, obnovení zapnuto) = podmíněná — OK
- T61 vypnutí obnovení s podmíněnou rezervací → confirm_required + seznam — OK
- T61b po potvrzení: obnovení vypnuto, podmíněná rezervace zrušena systémem — OK
- T61c bez obnovení nejde rezervovat za konec období → sub_outside_validity — OK
- T62 prodej vypnut: zapnout obnovení nejde → sales_closed — OK
- T62b prodej vypnut: vyšší tarif nejde → sales_closed — OK
- T62c prodej vypnut: správa předplatného funguje — OK
- T62d prodej vypnut: čerpání v období funguje — OK
- T62e prodej vypnut: nabídka bez nákupu — OK
- T62f prodej vypnut: nová koupě → sales_closed — OK
- T62g tester smí i při vypnutém prodeji (tichý režim) — OK
- T63 vyšší tarif: poměrný doplatek, převodem přes objednávku — OK
- T63b stejný / nižší tarif → not_upgrade — OK
- T64 odstoupení: vrací zaplaceno − poměr za využité dny — OK
- T64b převodem zaplaceno → číslo účtu povinné — OK
- T64c odstoupení provedeno: zrušeno, rezervace zrušeny, vratka čeká na obsluhu — OK
- T64d Velín: vratka předplatného v seznamu otevřených vratek — OK
- T65 smazání účtu se živým předplatným → active_subscription — OK
- T66 další období na nižší tarif (platí od přetočení) — OK
- T70 pending po 7 dnech → cancelled + pending_expired — OK
- T71 60 dní po splatnosti: upomínky 0/10/30, pozastavení, výzva 53, zesplatnění (9 × 4490) — OK
- T71b výpůjčka do 24 h u dlužníka zrušena systémem (100 %, bez pauzy) — OK
- T72 2 dny před koncem: upozornění 30 i 7 dní + stržení obnovení (renewal_charge) — OK
- T73 obnovení vypnuté + konec období → ended bez dluhu, rezervace zrušeny systémem — OK
- T74 tick zavolá edge subscription-cron (čekají e-maily) jednou — OK
- T75 druhý tick nic nezdvojí (dedupe) — OK
- T76 objednávka obnovení zaplacena → renewal_paid_at, částka = roční START (další tarif) — OK
- T77 po konci období přetočení: 2. období od dneška, parametry nového tarifu START — OK
- T78 subscription_events_mark: chyba = pokus +1, potom zpracováno — OK
- T78b zákazník tick nespustí — OK
- T80 SD zapnuto: přistavení ze samoobsluhy z předplatného, výchozí bod = pobočka motorky, platí jen dopravu — OK
- T80b rezervace je „přistavení ze samoobsluhy“ — OK
- T81 nepředplatitel: přistavení ze samoobsluhy → self_service_no_delivery — OK
- T82 SD se neaktivuje bez podpisu protokolu (drží se jako obslužná) — OK
- T83 kiosk: motorka zatím není „přistavená“ (výdej obsluhou ≠ vrácení) — OK
- T84 kiosk: před předvyplněním protokol vyžadován — OK
- T84b po předvyplnění obsluhou kóje bez dalšího protokolu — OK
- T85 appka: podpis u obsluhy (staff_handover), sám podepsat nemůže — OK
- T85b zákazník předvyplnění nesmaže (chráněné sloupce) — OK
- T86 podpis ve Velínu → aktivní hned, převzetí = čas podpisu — OK
- T86b po podpisu kiosk bere motorku jako přistavenou — OK
- T87 předvyplněno a do konce dne nepodepsáno → noční aktivace — OK
- T88 SD vypnuto → žádná rezervace není „přistavení ze samoobsluhy“ (dnešní chování) — OK
- T90 objednávka vyššího tarifu = poměrný doplatek z nabídky — OK
- T91 zaplaceno → STANDARD hned, konec období beze změny, událost upgraded — OK
- T91b cena dalšího období po upgradu není stará cena nižšího tarifu — OK
- T92 platba po vypršení: not_pending + vratka čeká na obsluhu — OK
- T93 zákazník aktivaci nezavolá — OK
- T100 app zapnuto, app_ios vypnuto → Android prodává, iPhone ne — OK
- T101 Velín pozastaví předplatné — OK
- T102 Velín obnoví + uloží nastavení (merge, ostatní klíče zůstanou) — OK
- T103 zákazník admin RPC nespustí — OK
- T104 suchý běh: jen doprava, sazba tarifu (10 Kč/km), nic jiného se nemění — OK
- T105 poplatek pod podlahou tarifu → server ho zvedne na podlahu tarifu (tolerance 2 km) — OK
- T106 kontext dopravy po volání nezůstal v transakci — OK
- T107 platba dorazila po zrušení → sub_not_revived, zůstává zrušená, zaplaceno + process-refund — OK
