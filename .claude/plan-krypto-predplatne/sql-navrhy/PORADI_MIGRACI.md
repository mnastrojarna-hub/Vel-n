# Předplatné — pořadí migrací a důkaz čisté aplikace (2026-12-14, kolo 2)

Návrhy zůstávají v `sql-navrhy/` (do `supabase/migrations/` až po „ano“ majitele). Tento soubor říká, v jakém pořadí
a pod jakými názvy tam půjdou, a co bylo ověřeno.

## 1. Pořadí (závazné = pořadí, ve kterém proběhly zkoušky)
Skutečné pořadí nasazení: živé schéma → `20261214a…c` (krypto) → `20261214d1…d7` (zpevnění krypta) → **tyto soubory**.
Názvy jsou očíslované (`a01…a39`), takže `LC_ALL=C sort` dá přesně toto pořadí a všechny se řadí za
`20261214d7_crypto_hardening_lists.sql` (ověřeno skriptem nad výpisem `supabase/migrations/`). Soubory `p16b` a `p17`
napsal agent edge funkcí (jen vkládají šablony, `ON CONFLICT DO NOTHING`).

| # | návrh | název migrace | bajtů | obsah |
|---|---|---|---|---|
| 1 | `p01_tabulky.sql` | `20261215a01_sub_p01_tabulky.sql` | 17174 | tabulky, sloupce, RLS, přepínače, práva service role |
| 2 | `p02_pomocne.sql` | `20261215a02_sub_p02_pomocne.sql` | 13322 | pomocné funkce (nastavení, zámek, události, doprava) |
| 3 | `p02b_storno_kody.sql` | `20261215a03_sub_p02b_storno_kody.sql` | 7121 | storno zdarma + kódy dveří podmíněných výpůjček |
| 4 | `p03_kontrola.sql` | `20261215a04_sub_p03_kontrola.sql` | 14878 | kontrola pravidel tarifu |
| 5 | `p04_nabidka.sql` | `20261215a05_sub_p04_nabidka.sql` | 12777 | nabídka, moje předplatné |
| 6 | `p05_cerpani.sql` | `20261215a06_sub_p05_cerpani.sql` | 20275 | čerpání (použití předplatného na rezervaci) |
| 7 | `p06_pojistka.sql` | `20261215a07_sub_p06_pojistka.sql` | 11521 | pojistka sloupců rezervace, kontext dopravy |
| 8 | `p07_zmena.sql` | `20261215a08_sub_p07_zmena.sql` | 16478 | změna výpůjčky |
| 9 | `p08_vymena.sql` | `20261215a09_sub_p08_vymena.sql` | 15005 | výměna motorky |
| 10 | `p09a_obaly.sql` | `20261215a10_sub_p09a_obaly.sql` | 20089 | obaly živých RPC úprav |
| 11 | `p09b_presun.sql` | `20261215a11_sub_p09b_presun.sql` | 14405 | přesun termínu (živé funkce) |
| 12 | `p09c_vymena_stara.sql` | `20261215a12_sub_p09c_vymena_stara.sql` | 25052 | výměna motorky — živá funkce |
| 13 | `p09d2_storno.sql` | `20261215a13_sub_p09d2_storno.sql` | 7909 | storno (živá funkce) |
| 14 | `p09d_vybava.sql` | `20261215a14_sub_p09d_vybava.sql` | 12591 | výbava (živá funkce) |
| 15 | `p09e_obnoveni_platba.sql` | `20261215a15_sub_p09e_obnoveni_platba.sql` | 13540 | obnovení rezervace, confirm_payment |
| 16 | `p09f2_sos.sql` | `20261215a16_sub_p09f2_sos.sql` | 10899 | SOS výměna |
| 17 | `p09f_web.sql` | `20261215a17_sub_p09f_web.sql` | 18775 | web (create_web_booking, zkrácení) |
| 18 | `p09g_jadro_zmen.sql` | `20261215a18_sub_p09g_jadro_zmen.sql` | 37367 | jádro úprav rezervace (živá funkce) |
| 19 | `p10a_zalozeni.sql` | `20261215a19_sub_p10a_zalozeni.sql` | 11177 | založení, vratky, zápis plateb |
| 20 | `p10aa_aktivace.sql` | `20261215a20_sub_p10aa_aktivace.sql` | 13871 | aktivace a obnova pozdní platbou |
| 21 | `p10ab_platby.sql` | `20261215a21_sub_p10ab_platby.sql` | 11803 | splátky, dluh, zneplatnění dokladů Stripe |
| 22 | `p10ac_platby_vstup.sql` | `20261215a22_sub_p10ac_platby_vstup.sql` | 14690 | vstup plateb (record_payment, obnovení, neúspěch, objednávka) |
| 23 | `p10b_volby.sql` | `20261215a23_sub_p10b_volby.sql` | 16050 | volby zákazníka, přechod na měsíční platbu, zadání karty |
| 24 | `p10c_upgrade_odstoupeni.sql` | `20261215a24_sub_p10c_upgrade_odstoupeni.sql` | 13530 | vyšší tarif, odstoupení |
| 25 | `p10d_objednavka.sql` | `20261215a25_sub_p10d_objednavka.sql` | 9028 | objednávka (převod / krypto / karta) |
| 26 | `p10e_karta_stripe.sql` | `20261215a26_sub_p10e_karta_stripe.sql` | 11142 | zaniklé Stripe předplatné, vrácená / reklamovaná platba |
| 27 | `p11a_triggery.sql` | `20261215a27_sub_p11a_triggery.sql` | 6987 | triggery rezervací a objednávek |
| 28 | `p11b_tick.sql` | `20261215a28_sub_p11b_tick.sql` | 20176 | hodinová úloha — kroky |
| 29 | `p11c_fronta.sql` | `20261215a29_sub_p11c_fronta.sql` | 9653 | hodinová úloha — řízení, fronta, pg_cron |
| 30 | `p12a_admin.sql` | `20261215a30_sub_p12a_admin.sql` | 23032 | Velín — správa |
| 31 | `p12b_vratky_ucet.sql` | `20261215a31_sub_p12b_vratky_ucet.sql` | 17280 | přehled vratek, krypto vratky, smazání účtu |
| 32 | `p12c_admin_platby.sql` | `20261215a32_sub_p12c_admin_platby.sql` | 16446 | Velín — platby, ruční rezervace, opětovné odeslání |
| 33 | `p13_vernost.sql` | `20261215a33_sub_p13_vernost.sql` | 11176 | věrnost bez výpůjček z předplatného |
| 34 | `p14_vraceni_kf.sql` | `20261215a34_sub_p14_vraceni_kf.sql` | 16091 | konečná faktura, kód VRACENI |
| 35 | `p15a_samoobsluha_aktivace.sql` | `20261215a35_sub_p15a_samoobsluha_aktivace.sql` | 8188 | samoobsluha — aktivace |
| 36 | `p15b_samoobsluha_kiosk.sql` | `20261215a36_sub_p15b_samoobsluha_kiosk.sql` | 15192 | samoobsluha — kiosk |
| 37 | `p16_email_templates.sql` | `20261215a37_sub_p16_email_templates.sql` | 13063 | e-mailové šablony |
| 38 | `p16b_email_templates_2.sql` | `20261215a38_sub_p16b_email_templates_2.sql` | 5168 | e-mailové šablony 2 (edge) |
| 39 | `p17_smlouvy.sql` | `20261215a39_sub_p17_smlouvy.sql` | 28239 | smluvní šablony (edge) |

Pravidla při přesunu: obsah beze změny, název po aplikaci už neměnit (evidence `_git_migrations` je podle názvu),
všech 39 souborů v JEDNOM merge (funkce se volají napříč soubory; `deploy-sql.yml` je aplikuje po jednom v tomto
pořadí, každý v jedné transakci). Žádný soubor neobsahuje `BEGIN;` / `COMMIT;`. Každý jde pustit opakovaně.
Velikost: nad 20 kB jsou jen `p09g` (37 kB) a `p09c` (25 kB) — každý je JEDNA živá funkce, dělit nejde — a `p17`
(texty smluv, edge); `p09a` a `p11b` mají 20,1 kB.

## 2. Důkaz čisté aplikace (místní PG16, nikdy ostrá databáze)
Databáze `mg_clean` = čerstvá kopie referenční databáze (snímek živého schématu + `20261214a…c` + `20261214d1…d7`):

| krok | výsledek |
|---|---|
| před: tabulky `subscription*` / funkce předplatného / sloupce `bookings.subscription*` / e-maily / smluvní šablony | 0 / 0 / 0 / 0 / 0 |
| 1. aplikace všech 39 souborů (každý `psql -1 -v ON_ERROR_STOP=1`) | bez chyby |
| 2. aplikace týchž 39 souborů | bez chyby |
| po: tabulky / funkce / sloupce / e-maily / smluvní šablony | 7 / 121 / 7 / 23 / 3 |
| úlohy pg_cron | `subscription-tick` `17 * * * *`, `subscription-dispatch` `*/5 * * * *` (každá jednou) |
| `sh test_run.sh` (zkoušky předplatného, jedna transakce + ROLLBACK) | **314 OK / 0 FAIL** |
| kontroly krypta `supabase/functions/_tests/sql/crypto_hardening_{1,2,3}.sql` PO předplatném | 8 + 7 + 7 = **22 / 22 PASS** (stejně jako před ním) |
| funkce předplatného spustitelné bez přihlášení (anon) | jen `get_subscription_offer(text)`; žádná není spustitelná rolí PUBLIC |

Poslední důkaz (2026-12-14): 39 návrhů zkopírovaných pod konečnými názvy `20261215a01_… a39_…` (kopie shodné bajt po
bajtu; `LC_ALL=C sort` názvů = toto pořadí a všechny se řadí za `20261214d7_crypto_hardening_lists.sql`; žádný soubor nemá
`BEGIN;` / `COMMIT;` na vrchní úrovni) aplikováno v seřazeném pořadí na další čerstvou kopii reference — 39 / 39 bez chyby
(i podruhé), stav po 7 / 121 / 7 / 23 / 3, zkoušky 314 OK / 0 FAIL, kontroly krypta 22 / 22 PASS.

## 3. Shoda s živými funkcemi (parita)
31 živých funkcí návrhy nahrazují celým tělem. Porovnáno `pg_get_functiondef` referenční databáze (po `d7`) proti
databázi s návrhy: každý rozdíl je označený blok „PŘEDPLATNÉ“; mimo bloky jsou těla shodná s referencí
(`admin_open_refunds` = tělo z `20261214d7` + dva bloky). Žádnou jinou funkci z `d1–d7` návrhy nenahrazují
(`auto_cancel_expired_pending` ani funkce `crypto_*` se nemění). Řádky přidané / změněné živé řádky:

| funkce | + / − | co se mění |
|---|---|---|
| `_activate_on_protocol_signed` | +6 / 0 | přistavení ze samoobsluhy: podpis ve Velínu aktivuje hned |
| `_apply_booking_changes_core` | +4 / 0 | storno 100 % pro předplatitele (`free_cancel`) |
| `_customer_restore_check` | +14 / 0 | obnovení zrušené výpůjčky jen při splněných pravidlech tarifu |
| `_delivery_fee_floor` | +10 / −6 | sazba a výchozí bod dopravy z kontextu rezervace (bez kontextu dnešní čísla); IMMUTABLE → STABLE |
| `_gate_obsluzna_activation` | +5 / 0 | přistavení ze samoobsluhy se aktivuje podpisem |
| `_handover_from_door_event` | +1 / −1 | totéž (`ELSE` → `ELSIF NOT …`) |
| `_kiosk_odometer` | +5 / 0 | výdej obsluhou se nebere jako vrácení |
| `_kiosk_protocol` | +4 / −1 | po předvyplnění kóje bez dalšího protokolu |
| `_late_pickup_discount` | +2 / 0 | u výpůjčky z předplatného se sleva nepřepočítává |
| `_loyalty_raw_points` | +1 / 0 | výpůjčky z předplatného bez bodů |
| `_protect_handover_columns` | +2 / 0 | zákazník nesmaže předvyplněný protokol |
| `admin_open_refunds` | +21 / −1 | druh `subscription` (částky: celá vratka, část kryptem, zbytek převodem) + odkaz u krypto vratky |
| `apply_booking_change_light`, `apply_booking_changes` | +11 / 0 | směrování výpůjčky z předplatného, zámek po předvyplnění |
| `auto_activate_reserved_bookings` | +14 / 0 | noční aktivace předvyplněné a nepodepsané |
| `cancel_booking_tracked` | +35 / −4 | storno 100 %, pauza, systémové storno |
| `check_booking_delivery_change` | +2 / 0 | podlaha dopravy podle podmínek rezervace |
| `confirm_payment` | +26 / 0 | pozdní platba zrušené výpůjčky z předplatného (`sub_not_revived` + vratka) |
| `create_web_booking` | +3 / −1 | odpojení konceptu od předplatného |
| `delete_customer_account` | +5 / 0 | živé předplatné → `{success:false, error:'active_subscription'}` |
| `extend_booking` | +4 / 0 | `sub_no_payment_needed` |
| `generate_final_invoice_on_complete` | +49 / −1 | žádná KF na 0 Kč, řádky „hrazeno předplatným“; kód VRACENI jen za první 3 jízdy |
| `get_handover_protocol_state` | +5 / −1 | podpis u obsluhy |
| `get_loyalty_leaderboard`, `loyalty_award_monthly_winner` | +3 / −3 | bez výpůjček z předplatného |
| `reschedule_booking_free` | +7 / 0 | pravidla tarifu, zámek po předvyplnění |
| `shorten_booking_with_refund` | +9 / −1 | storno 100 % pro předplatitele |
| `sos_swap_bookings` | +14 / 0 | náhradní výpůjčka dědí předplatné |
| `split_booking_moto_swap` | +7 / 0 | směrování na výměnu z předplatného |
| `trg_loyalty_floor_on_complete` | +1 / −1 | bez výpůjček z předplatného |
| `update_booking_gear` | +2 / 0 | výbava zdarma |

## 4. V den nasazení (povinné)
1. Reference je snímek živé databáze + migrace v repu k 2026-12-14. **Před přesunem znovu porovnat těchto 31 funkcí
   s živou databází** (`pg_get_functiondef`): změní-li je do té doby jiná migrace, návrh ji přepíše — nejdřív do něj
   změnu přenést. Totéž, kdyby přibyla migrace mezi `d7` a `a01`.
2. Zopakovat kroky z bodu 2 na čerstvé kopii (2× aplikace, zkoušky předplatného, kontroly krypta).
3. Po nasazení je vše nečinné: přepínače prodeje vypnuté, žádné předplatné neexistuje, úlohy pg_cron nemají co dělat,
   bez kontextu dopravy platí dnešní ceny (zkouška T01).
4. STATE_1–6 aktualizovat až s migracemi.

## 5. Dodatek 2026-12-17 — odvoz u běžné výměny motorky (návrh, mimo 39 souborů)
`20261215b2_swap_return_leg_to_new_part.sql` — jen `split_booking_moto_swap` (tělo z `20261215a12`, změny označené „ODVOZ“):
při rozdělení běžné rezervace přejde sjednaný odvoz (způsob, adresa, souřadnice, poplatek / řádek `booking_extras`)
na část B, část A se vrací na pobočce. Pořadí: po `20261215a39` (a po `20261215b1`). Součet cen A + B se nemění.
Zkoušky `test_19_swap_odvoz.sql` (T440–T445; na databázi bez b2 se přeskočí).

## 6. Dodatek 2026-12-17 — slevové kódy a poukazy při koupi předplatného, zrušení nezaplacené objednávky
**Stav: schváleno majitelem 2026-12-17, soubory jsou v `supabase/migrations/` bajt po bajtu shodné s kopiemi zde (auto-deploy po merge).**
Pět souborů, pořadí podle názvu, po všech `20261215*` a `20261217*` (i po `20261217b`–`20261217e`):
| Soubor | Co dělá |
|---|---|
| `20261218a_sub_discount_core.sql` | sloupce slevy u předplatného (`discount_codes`, `discount_total`, `discount_schedule`, `discount_period_no`, `discount_consumed_at`), vazba použití kódu / poukazu na předplatné, výpočet rozpisu slevy na splátky, RPC `subscription_quote` (cena se slevou před koupí; Slevomat odmítá) |
| `20261218b_sub_discount_purchase.sql` | koupě s kódem (`subscription_create_pending … p_codes`), zápis použití kódu až při zaplacení, splátky pokryté slevou se označí samy, aktivace zdarma (`subscription_activate_free`), ruční založení ve Velínu s kódem |
| `20261218c_sub_discount_payments.sql` | splátky, dluh, zesplatnění, objednávka (QR / krypto) a ruční zápis platby počítají se sníženou částkou |
| `20261218d_sub_cancel_pending.sql` | RPC `subscription_cancel_pending` — zákazník zruší svou nezaplacenou objednávku (objednávka, VS i krypto požadavek se uzavřou; rozjetá platba = odmítnutí s důvodem) |
| `20261218e_sub_discount_views.sql` | vyšší tarif (zbývající sleva zaniká), odstoupení (poměr ze skutečně zaplaceného), `get_my_subscription` (+ `discount`, `first_due`, `next_installment_amount`, `can_cancel_pending`), `get_subscription_offer` (+ `discount_codes`, `cancel_pending`) |

Předefinované funkce vycházejí z nejnovějších definic v `20261215*` / `20261217*` (mezi nimi a `20261218a` žádná jiná
migrace tyto funkce nemění). Edge, web i Velín jsou bez těchto souborů nečinné (pole pro kód ani
tlačítko „Zrušit objednávku“ se neukážou; kód poslaný starší cestou edge odmítne s `discount_unsupported`).
Zkoušky `test_23_slevove_kody.sql` (T600–T625b) a `test_24_zruseni_koupe.sql` (T640–T648); na databázi bez `20261218*` se přeskočí.

## 7. Dodatek 2026-12-17 — kurzy kryptoměn ze čtyř zdrojů, zásada fakturace (v migracích, schváleno majitelem 2026-12-17)
| Soubor | Co dělá |
|---|---|
| `20261217d_crypto_rates_more_sources.sql` | `crypto_upsert_rates`: kurz se uloží při shodě aspoň dvou ze čtyř zdrojů (coingecko, coinpaprika, coinbase, coinmate) do 5 %, kurz mezi jejich minimem a maximem; jediný zdroj jako dosud. Kopie návrhu zde, v migracích shodná. |
| `20261217e_policies_invoicing_company.sql` | text `app_settings.site.policies.invoicing` (faktura s firemními údaji jde); mění se jen při shodě md5 živého textu. Návrh v `.claude/plan-ai-agenti/sql-navrhy/`, v migracích shodný. |

Ověření přesunu (2026-12-17): čerstvá kopie `mg_live_d` + všech 61 souborů `supabase/migrations/2026121[5-8]*` v pořadí
`LC_ALL=C sort`, sedm nových souborů (`20261217d`, `20261217e`, `20261218a–e`) podruhé bez chyby; `test_run.sh` 440 OK / 0 FAIL.
