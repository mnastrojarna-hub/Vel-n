# Zkoušky SQL předplatného — výsledky (2026-12-14, kolo 2)

Spuštění: `sh test_run.sh [připojení psql]` (místní PG16: snímek živého schématu + krypto migrace `20261214a…d7` + návrhy
`p01–p17`). Vše běží v JEDNÉ transakci zakončené `ROLLBACK` — databáze zůstane beze změny. Přihlášení simuluje
`pg_temp.as_(uid, role)`: JWT claims **i skutečná role DB** (`SET LOCAL ROLE anon/authenticated/service_role`), takže platí
granty, RLS i `_rpc_caller_is_staff` jako přes PostgREST. `net.http_post` je v transakci podvržený a volání edge se
zapisují do `pg_temp.http_calls`.

**Výsledek posledního běhu (čerstvá kopie reference, viz `PORADI_MIGRACI.md`): 314 OK / 0 FAIL.** Všech 39 návrhů se
aplikuje 2× po sobě bez chyby. Kontroly krypta (`supabase/functions/_tests/sql/crypto_hardening_{1,2,3}.sql`) po
aplikaci návrhů: 22 / 22 PASS.

## Soubory zkoušek kola 2
| soubor | zkoušky | co ověřuje |
|---|---|---|
| `test_01 … test_09` | T01–T107 (132) | kolo 1 — seznam níže |
| `test_10_storno.sql` | T200–T210c (18) | P13 A1, B2, C1: storno 100 % pro předplatitele na všech místech výpočtu, `get_booking_cancel_terms` |
| `test_11_pozdni_platba.sql` | T220–T257 (22) | A2, C2, E2: obnova pozdní platbou, důvody neobnovení; R1-2, 5, 15, 16; B5 dvojí platba proti Stripe |
| `test_12_prechod.sql` | T260–T271 (19) | A4, B1, B3, E1: přechod na měsíční platbu, zadání / zrušení karty, první splátka po konci období, obsluha |
| `test_13_admin.sql` | T280–T292 (22) | C3, E3: ruční „zaplaceno“, výpůjčka založená obsluhou, opětovné odeslání; R1-9, R1-12, R2-13 |
| `test_14_objednavky.sql` | T300–T310 (19) | A5, B5, F-web F2–F4: objednávky (převod / krypto / karta), obnova objednávkou; R1-3, R1-17, R2-3 |
| `test_15_tick.sql` | T320–T334b (19) | C4, C6: hodinová úloha, fronta, kódy dveří podmíněných výpůjček; R1-4, 6, 7, 11, 16, 23 |
| `test_16_ostatni.sql` | T350–T359h (23) | R1-1 / R2-10, R1-8, 10, 20, 21, 22, 24; C5 odvoz při výměně; R2-1 krypto vratka (i víc řádků / nekrytý zbytek); F-APP |
| `test_17_edge.sql` | T370–T382b (25) | F-edge FE1–FE9: zaniklé Stripe předplatné, nová karta, vrácená / reklamovaná platba, lhůta po konci období, fronta |
| `test_18_audit.sql` | T400–T430 (15) | nezávislá kontrola 2026-12-14: dny navíc odpuštěné obsluhou se nechtějí podruhé, „pokračovat za běžnou cenu“ jen u kolize, validace `admin_subscription_update`, úklid čekající rezervace po „použít předplatné“ |

## „Před opravou padá“ (kolo 2)
Databáze s návrhy kola 1 (28 souborů z gitu) + nové soubory `test_10…test_16`: 21 bloků skončilo chybou (chybějící
`_sub_tick_one`, `subscription_bind_card`, `get_booking_cancel_terms`, `admin_subscription_mark_paid`,
`admin_create_subscription_booking`, `_sub_apply_to_booking(uuid, boolean)`, NOT NULL při úpravě tarifu, `test boom`),
ze zkoušek, které doběhly, 1 OK (T350b — chování platilo už dřív) a 5 FAIL (T250–T253, T350). Po opravách 0 FAIL.
`test_17` volá funkce, které před tímto kolem neexistovaly (`subscription_card_lost`, `subscription_payment_reversed`).

Nálezy nezávislé kontroly (2026-12-14): návrhy ve stavu před opravou (commit `991acc02`) + dnešní zkoušky = 295 OK /
8 FAIL — T400–T406 (blok spadl: sloupec odpuštěných dnů neexistoval, změna času chtěla platbu), T410, T411, T420–T421
(syrová chyba přetypování), T359f–T359h (částky v přehledu vratek), T281b (stopa odmítnutého „zaplaceno“). Po opravě 0 FAIL.
T430 je potvrzení chování (prochází před i po).

## Chyby nalezené zkouškami kola 2 a opravené v návrzích
1. `admin_subscription_save_plan`: úprava existujícího tarifu jen s některými poli padala na NOT NULL (`INSERT … ON CONFLICT`)
   → zvlášť INSERT nového a UPDATE existujícího (T288b).
2. Výjimka obsluhy (`p_override`) mohla obejít kontrolu řidičského oprávnění / dostupnosti motorky, když dřív selhalo
   jiné pravidlo → `_sub_moto_block` se vyhodnocuje vždy a přepsat nejde (T286b).
3. `subscription_bind_card` doručené znovu až po přetočení období vracelo `not_annual` (edge by živé Stripe předplatné
   zastavil) → opakování je vždy `already` (T372).
4. Přehled vratek (`admin_open_refunds`) byl odvozený z krypto verze před zpevněním → přepsán na tělo `20261214d7`;
   krypto vratka o víc řádcích / s nekrytým zbytkem už neuzavře vratku předplatného předčasně (T359d, T359e).

## Chyby nalezené zkouškami kola 1 (opraveno)
1. `subscription_apply_upgrade`: po upgradu zůstávala v `next_price_monthly` cena nižšího tarifu (T91b).
2. Kontext dopravy zůstával do konce transakce → nuluje se (T106).
3. `subscription_create_order`: `shipping_method` NULL (T06).

## Zjištění k zkouškám (ne chyby návrhů)
- Funkce `_sub_*` a serverové RPC zákazník nespustí ani přímo (`permission denied`) — správně.
- Zákazník `subscriptions` přímo nečte (RLS jen admin) — vše přes `get_my_subscription`.
- Server zvedne poplatek dopravy pod podlahou tarifu na podlahu (dnešní chování jádra), nezamítne ho (T105).
- Varování „KF … má total=… (očekáváno 0)“ v běhu = fixtures nemají zálohové doklady (DP); v ostrém toku vznikají.

## Neotestováno v SQL (ověřit na kopii s edge / při zkoušce před spuštěním)
- Souběh dvou sessions (zámky `_sub_lock`, zámek hodinové úlohy, `SKIP LOCKED`) — v jedné transakci nejde; ověřeno jen
  čtením kódu a zkouškou „druhý běh nic nezdvojí“.
- Za běhu nezkoušeno (aplikuje se bez chyby): `update_booking_gear`, `split_booking_moto_swap` (směrování),
  `create_web_booking` (odpojení konceptu), nulování příznaku SOS (R1-24), `trg_sub_booking_extras_zero`.
- Vše kolem Stripe, e-mailů, PDF a kiosku (edge) — SQL jen zapisuje události; `p16b`, `p17` (šablony) jen aplikace 2×.
- Živá databáze: reference je snímek + migrace v repu; shodu 31 nahrazovaných funkcí je nutné znovu ověřit v den nasazení.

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

## Dodatek 2026-12-17 — odvoz u běžné výměny (20261215b2), databáze = snímek + d1…d7 + a01…a39 + b1 + b2 (2×)
Celkem **322 OK / 0 FAIL** (314 dosavadních + 8 nových); bez b2 zůstává 314 OK (nové se přeskočí).
- T440 část A bez odvozu a bez poplatku, končí den před výměnou — OK
- T440b část B: stejný způsob, adresa, souřadnice i poplatek — OK
- T440c A + B = cena před výměnou + doplatek výměny — OK
- T441 přistavení i odvoz: přistavení zůstává na A, odvoz s dílem poplatku na B — OK
- T442 poplatek v `booking_extras` (web): řádek i cena přejdou k B — OK
- T443 bez odvozu: jako dosud — OK
- T444 výměna před začátkem (bez dělení): beze změny — OK
- T445 rozjetá rezervace, dražší motorka s doplatkem — OK

## Dodatek 2026-12-17 (2) — SOS náhrada nese odvoz + mail o přesunutém odvozu (`supabase/migrations/20261215b4_sos_swap_return_leg.sql`)
Čerstvá kopie `mg_live_d` + všech 42 souborů `supabase/migrations/20261215*` v pořadí `LC_ALL=C sort`, 2× bez chyby.
Celkem **332 OK / 0 FAIL** (322 + 10 nových); bez b4 zůstává 322 OK (nové se přeskočí). Krypto kontroly 8 + 7 + 7 = 22 / 22.
- T450 SOS zdarma (obsluha): původní ukončená rezervace už nenese odvoz, cena i poplatek na ní zůstávají — OK
- T451 náhradní nese způsob, adresu, souřadnice i čas odvozu, nic za něj neúčtuje — OK
- T452 součet cen beze změny, konečná faktura původní vychází na 0 s řádkem odvozu, žádný dobropis navíc, zpráva zákazníkovi — OK
- T453 placená náhrada: cena = dny × denní cena + přistavení náhradní jako dosud — OK
- T454 zákazník z appky, poplatek v `booking_extras`: řádek i cena zůstávají na původní; opakované volání nic nezaloží — OK
- T455 bez odvozu: beze změny — OK
- T456 SOS u výpůjčky z předplatného — OK
- T457 mail běžné výměny s odvozem: `return_moved*`, rozdíl ceny bez přesunutého poplatku — OK
- T458 mail běžné výměny bez odvozu: jako dosud — OK
- T459 mail výměny u předplatného: rozdíl ceny 0, žádná „vratka“ poplatku — OK

## Dodatek 2026-12-17 (3) — kolo 3: „Jiná platba“ (b3), mail výměny a SOS odvoz (`20261215b6_swap_mail_net_sos_fee_credit.sql`)
Čerstvá kopie `mg_live_d` + všech 44 souborů `supabase/migrations/20261215*` v pořadí `LC_ALL=C sort`, 2× bez chyby.
Celkem **338 OK / 0 FAIL** (332 + 6 nových); krypto kontroly 8 + 7 + 7 = 22 / 22; Deno `return_moved_mail_test.ts` 4 / 4.
- T457 / T458 (upraveno): mail části A po výměně za stejně drahou motorku — rozdíl ceny 0, `swap_moved_amount` 4800 / 3000, zpráva bez „Vracíme“ — OK
- T460 dražší motorka: rozdíl ceny +1200 (doplatek), přesunuto 3000 — OK
- T461 levnější motorka s vratkou: rozdíl ceny −1200, přesunuto 1800, `process-refund` dostal 1200 — OK
- T462 běžné zkrácení bez výměny: beze změny (−2000, bez klíčů `swap_*`) — OK
- T463 SOS náhradní: přesun adresy odvozu doplácí jen rozdíl proti poplatku zaplacenému na původní (5029 − 1800 = 3229; před opravou 5029) — OK
- T464 SOS náhradní: zrušení odvozu nic nevrací, ceny beze změny — OK
- T465 běžná rezervace: přesun adresy jako dosud — OK
Srovnání s databází bez b6 (3 scénáře běžné výměny + SOS scénáře): ceny A + B, KF, dobropisy i DP shodné (9000 / 7200 / 7800; KF + dobropisy + DP = součet cen); těla funkcí se liší jen u `_booking_extras_delivery` a `trg_send_booking_modified_email`.
`_cap_refund_to_paid` záměrně beze změny (strop přes řetěz z dokladů by ořezával oprávněné dobropisy — DP k doplatkům starších výměn neexistují, `final_overpay` na části A zrcadlí cenu B; strop z plateb drží edge `process-refund/chain.ts`).

## Dodatek 2026-12-17 (4) — předplatné: co je zdarma a proč, důvody odmítnutí (`20261215b7a–b7d`)
Čerstvá kopie `mg_live_d` + všech 48 souborů `supabase/migrations/20261215*` v pořadí `LC_ALL=C sort`, 2× bez chyby.
Celkem **356 OK / 0 FAIL** (338 + 18 nových, T470–T487); bez b7 zůstává 338 OK (nové se přeskočí, T51 přijímá starý i nový text). Krypto kontroly 22 / 22.
- T470–T472 kontrola vrací limit, sazby a závaznou cenu dopravy; `subscription_delivery_quote` dává tutéž částku; uplatnění zapíše přesně ji — OK
- T473–T477 rozpis ceny (nájem 0 Kč v rámci předplatného, výbava zdarma, doprava sazbou tarifu), součet řádků = cena; přehled předplatného; vlastník / cizí / obsluha / běžná rezervace — OK
- T478–T480 odmítnutí nesou fakta (tarif, limit, dny navíc a cena, pauza; bez předplatného; neplacení od kdy a kolik) — OK
- T481–T485 změna: dny navíc, důvod storna, zpráva o úpravě; výměna mimo termín s povoleným rozsahem — OK
- T486–T487 konečná faktura: texty u předplatného, běžná rezervace beze změny — OK
Srovnání s databází bez b7 po průchodu celou sadou zkoušek: doklady (12 ks, 52 000) i ceny rezervací (88 ks, 201 098; z předplatného 41 ks, 21 600) shodné; SOS a běžná výměna (cmp skripty) shodné. Těla funkcí se liší jen u 8 záměrně změněných + 6 nových.

## Dodatek 2026-12-17 (5) — dokončení: brána platby u výměny, doklad na strženou částku, SOS odvoz, kontrola dopravy (`20261215b8a–b8c`)
Čerstvá kopie `mg_live_d` + všech 51 souborů `supabase/migrations/20261215*` v pořadí `LC_ALL=C sort`, 2× bez chyby.
Celkem **376 OK / 0 FAIL** (356 + 20 nových, T490–T509); bez b8 zůstává 356 OK. Krypto kontroly 22 / 22.
- T490–T497 brána platby: zákazník s doplatkem → `payment_required`, rezervace bajt po bajtu beze změny (ani s podvrženým `p_paid` / `p_payment_ref`); server po platbě zapíše; obsluha zapíše; bez doplatku, s vratkou a s doplatkem do 1 Kč projde — OK
- T498–T499 doplatek 9 Kč stržený jako 15 Kč → mail (a tím doklad) na 15; odpuštěný doplatek do 1 Kč → rozdíl 0 — OK
- T500, T504 opakované volání obsluhy pro tentýž incident vrátí existující náhradní; nový incident na náhradní založí další — OK
- T501–T503 zrušení odvozu na náhradní: vratka 1800 z původní jednou (7800 → 6000), po vratce se znovu platí celá cena; poplatek ve webové položce se nevrací a zůstává kreditem — OK
- T505–T509 `subscription_delivery_check` — OK
Srovnání s databází bez b8: běžná výměna i SOS scénáře (cmp skripty) shodné; po průchodu zkouškami 01–21 doklady shodné (14 ks, 58 100), ceny rezervací se liší přesně o 1 800 Kč = záměrná vratka poplatku v T464 (208 798 → 206 998) s jedním voláním `process-refund` na 1 800. Těla funkcí se liší jen u 5 záměrně změněných + 3 nových.

## Dodatek 2026-12-17 (6) — slevové kódy a poukazy při koupi, zrušení nezaplacené objednávky (`20261218a–e`, návrh)
Čerstvá kopie `mg_live_d` + `supabase/migrations/20261215*` a `20261217*` + návrhy `20261217b`, `20261217c`, pak `20261218a–e` 2× bez chyby.
Celkem **440 OK / 0 FAIL** (376 + 64 nových); bez `20261218*` zůstává 376 OK.
- T600–T625b slevy: procento z každé splátky, pevná částka a poukaz postupně od první splátky (i přes více splátek, splátka 0 Kč), roční platba navíc k roční slevě, karta 1–15 Kč → 15 Kč, Slevomat (kód i poukaz) odmítnut, vypršelý / vyčerpaný / ještě neplatný kód a použitý poukaz s přesným důvodem, dva procentní kódy, použití kódu zapsané až zaplacením a jen jednou, poukaz uplatněný mezitím jinde → upozornění obsluze, obnovení za plnou cenu, vyšší tarif (zbývající sleva zaniká), odstoupení, aktivace zdarma, ruční založení a ruční zápis platby se slevou — OK
- T640–T648 zrušení: nabídka hlásí podporu, cizí / nepřihlášený odmítnut, zrušení uzavře objednávku i VS, opakované volání nic nerozbije, hned jde koupit znovu, rozjetá platba kartou / zachycená krypto platba → `payment_in_progress`, zaplacená → `already_paid`, poukaz zůstává volný, pozdní platba po zrušení předplatné obnoví (nebo jde k vrácení, když zákazník mezitím má jiné) — OK

## Dodatek 2026-12-17 (7) — přesun do migrací (`20261217d`, `20261217e`, `20261218a–e`; schváleno majitelem 2026-12-17)
Čerstvá kopie `mg_live_d` + všech 61 souborů `supabase/migrations/2026121[5-8]*` v pořadí `LC_ALL=C sort` bez chyby, sedm nových souborů podruhé bez chyby (jen NOTICE „already exists“).
`test_run.sh` **440 OK / 0 FAIL**. `crypto_upsert_rates`: dva ze čtyř zdrojů ve shodě → uloženo; rozptyl nad 5 %, kurz mimo rozpětí zdrojů, jediný zdroj bez čerstvého kurzu → neuloženo.
`20261217e`: místní kopie nemá řádek `app_settings.site.policies` → jen NOTICE (účinek jde ověřit až na živé DB; mění se jen při shodě md5).
Seznam `odmitnuti_kody.json` přegenerován (170 funkcí, 363 odmítnutí, 140 kódů); kontroly pokrytí: web 0 bez textu (8 jazyků), Velín 146 / 146, Deno 7 / 7.
