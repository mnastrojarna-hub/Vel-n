# R1 — Nálezy nezávislé kontroly předplatného (server), 2026-12-14

[RUN] = reprodukováno v lokální DB, [CODE] = dohledáno v kódu. Cesty SQL = `sql-navrhy/`, edge = `supabase/functions/`.
Každý nález musí skončit: opraveno + test, nebo zdůvodněno, proč nález neplatí.

1. [CODE] **Peníze přijaté za rezervaci, která mezitím přešla na předplatné — bez vratky.** `p05_cerpani.sql` 119–123
   (`apply_subscription_to_booking`), `webhook-receiver/payment-confirmers.ts` 128–146, `_shared/duplicate-payment.ts`,
   `fio-sync/confirm-booking.ts` 86–88. A) web QR / převod žije jen na `bookings.pay_channel='qr'` + `payment_vs`
   (žádný řádek v `bank_payment_requests`) → kontrola „platba probíhá“ projde, převod pak dorazí → `was_already_paid`
   → „souběh“, peníze zůstanou. B) karta: otevřená Stripe platba starší 10 min, předplatné použito v jiné záložce,
   pak zaplaceno → `duplicate`, ale vratka jen když existuje JINÁ úspěšná platba. Oprava SQL: odmítnout / vyčistit
   při `pay_channel='qr'` nebo `payment_vs` u nezaplacené; edge: ve třech potvrzovacích cestách `was_already_paid`
   + `payment_method='subscription'` = vrátit celou platbu + upozornit obsluhu.
2. [RUN] **Dluh zaplacený k ukončenému předplatnému se vrátí a dluh zůstane navždy.** `p10a_zalozeni.sql` 159–162:
   větev „stav není active/suspended/defaulted → vratka“ běží PŘED větví dluhu; dluh vzniká v `p11b_tick.sql` 125 právě
   při přechodu na `ended`. Oprava: `p_kind IN ('debt','accelerated')` řešit před kontrolou stavu. Pozor k P13 C2:
   úhrada starého dluhu jen uzavře dluh, NIKDY nezakládá nové období.
3. [RUN] **Vyšší tarif po zaplaceném obnovení → další rok vyšší tarif za starou cenu** (převod / krypto); u karty
   stržení daleko nad nabídku. `p10c` 6–28, 38–72 nehledí na `renewal_paid_at`; `_sub_rollover` (`p11b` 7–43) ocení
   období podle už zvýšeného tarifu. Karta: `subscription-checkout/pay.ts` 39–45 `always_invoice` po `chargeRenewal`.
   Oprava: při `renewal_paid_at IS NOT NULL` přičíst rozdíl ceny dalšího období do nabídky i do platby (nebo odmítnout
   do přechodu období).
4. [RUN] **Tick zruší výpůjčku přes konec období dřív, než se vůbec pokusil strhnout obnovení.** `p11b` 84–94
   (`not_renewed`, práh 24 h před převzetím) vs 113–116 (stržení až 3 dny před koncem). Oprava: při zapnutém obnovení
   nerušit, dokud se neotevřelo okno stržení; existuje-li taková výpůjčka, strhnout dřív; rušit až po neúspěchu.
5. [RUN] **`invoice.payment_failed` doručené po `invoice.paid` označí zaplacené předplatné jako dlužné.** `p10a`
   221–243 nastaví `overdue_since` bez kontroly, že doklad už je zaplacen. Oprava: návrat, když existuje zaplacená
   platba se stejným `stripe_invoice_id`; u obnovení i při `renewal_paid_at`.
6. [CODE] **`renewal_stop` je jednosměrný.** `p11b` 110–112 (kdykoli v období), `_shared/subscription/stripe.ts`
   99–104 (`cancel_at`), 115–125 (`chargeRenewal` maže jen `cancel_at_period_end`). Dočasný dluh / vypnutý prodej →
   Stripe skončí na starém konci, i když se pak strhlo obnovení → splátky nového období nepřijdou. Oprava: v
   `chargeRenewal` mazat `cancel_at`; událost „unschedule“, když je obnovení zase možné; `renewal_stop` jen v okně.
7. [CODE] **Neplacení měsíční splátky pozná systém jen z webhooku Stripe.** Tick nic neodvozuje z `paid_until`.
   Zmizí-li Stripe předplatné (nález 6, zrušení ve Stripe, ztracený webhook, „resume“ obsluhou), jezdí se zadarmo
   do konce období. Oprava: v ticku měsíční + active + `paid_until < dnes − N` + `overdue_since IS NULL` →
   `overdue_since = paid_until + 1` + událost; edge: po `customer.subscription.deleted` zvenku nejen upozornit.
8. [RUN] **Odstoupení + nová koupě dokola = jízdy skoro zdarma, pauza se nuluje.** `p10c` 74–96, `p10a` 15, `p03`.
   Oprava (bez právních dopadů): zákazník, který v posledních 12 měsících odstoupil, nemůže „čerpat hned“ (jezdí až
   po 14 dnech); pauza se počítá přes všechna předplatná zákazníka. K rozhodnutí majitele / advokáta: účtovat při
   odstoupení aspoň ceníkovou cenu odjetých jízd.
9. [RUN] **Roční předplatné pozastavené obsluhou dostane na konci období smyšlený dluh za splátky.** `p11b` 125 bez
   `billing='monthly'`. Dále `_sub_recalc_overdue` (`p10a` 123) platbou tiše zruší ruční pozastavení; pozastavené po
   zaplaceném obnovení skončí bez vratky obnovení. Oprava: podmínka na měsíční, značka „pozastavila obsluha“,
   vratka obnovení při konci.
10. [RUN] **Smazání účtu selže navždy každému, kdo kdy měl řádek předplatného** (i nezaplacený zrušený): FK
    `subscriptions.user_id` RESTRICT (`p01` 38), `delete_customer_account` (`p12b` 67). Oprava: ukončená předplatná
    anonymizovat / odpojit, nikdy nezaplacená smazat.
11. [CODE] **`subscription_tick` je jedna transakce** (`p11b` 45–149): jeden vadný řádek zastaví všem všechno, každou
    hodinu. Oprava: `BEGIN … EXCEPTION` na každou iteraci + `debug_log` + upozornění obsluze.
12. [RUN] **Nevalidované nastavení rozbije cron běžných rezervací.** `admin_subscription_save_settings` (`p12a`
    144–151) uloží cokoli; `_sub_sd_enabled` (`p02` 100–103) `::boolean` → `auto_activate_reserved_bookings()` padá
    pro VŠECHNY rezervace. Oprava: bezpečné čtení všech nastavení (bez výjimky, výchozí hodnota), validace typů.
13. [CODE] **Dvojí stržení obnovení od 2. roku.** `stripe.ts` 115–125: hledá jen `open` doklady a pak vynutí
    `billing_cycle_anchor:'now'`; Stripe si ve stejnou chvíli vystaví vlastní (draft). Oprava: porovnat
    `current_period_end`, hledat i draft, idempotence podle čísla období.
14. [CODE] **Vratka na kartu po odstoupení závisí na úspěchu e-mailu.** `subscription-cron/life-events.ts` 68–74.
    Oprava: nejdřív vratka (idempotentní), pak e-mail.
15. [CODE] **Rizika novinek z P13:** obnovení pozdní platbou NESMÍ nastat, když zákazník sám vypnul obnovení, ani u
    dokladu Stripe, který prošel jen proto, že selhalo `scheduleEnd`. `subscription_record_payment` /
    `subscription_activate` jsou idempotentní jen přes `stripe_invoice_id` / `order_id` — ruční „zaplaceno“ potřebuje
    vlastní klíč (dvojklik = dvě platby); druh `debt` / `accelerated` ignoruje částku (jakákoli suma zavře všechny
    dluhy a nastaví 12 splátek) → kontrolovat částku, částečná úhrada sníží dluh.
16. [CODE] **`defaulted` nikdy neskončí** (`p11b` 119): po konci období blokuje novou koupi i smazání účtu; splátka
    přijatá ve stavu `defaulted` nesnižuje zesplatněný dluh. Oprava: na konci období ukončit (dluh zůstává),
    splátky odečítat.
17. [CODE] **Objednávka obnovení převodem / kryptem bere dnešní ceník, ne oznámenou cenu** (`p10c` 131,
    `next_price_monthly`); je povolená i u karty (druhá platba obnovení pak jde do vratky). Oprava.
18. [CODE] **Vratka / reklamace platby předplatného ve Stripe nic nezmění** (`webhook-receiver/subscription-events.ts`
    138). Oprava: `charge.refunded` / `charge.dispute.created` → upozornění obsluze + pozastavení.
19. [CODE] **Opakovaný pokus o vyšší tarif kartou do hodiny vrátí starou odpověď** (`subscription-checkout/pay.ts` 45,
    klíč po hodinách); `mg_next=upgrade:<plan>` zůstane po neúspěchu. Oprava: klíč na pokus, úklid značky.
20. [CODE] **`_sub_after_return` smaže kolize, které nenastavil** (`p11a` 56). Oprava: mazat jen kódy pauzy.
21. [CODE] **Rozjetou výpůjčku po konci / odstoupení předplatného zákazník nezmění** (`p07`, `sub_ended`). Oprava:
    u aktivní výpůjčky zkrácení vždy, prodloužení za běžnou cenu.
22. [CODE] **Nasazení:** 29 přepsaných živých funkcí je shodných se snímkem z 2026-12-13 mimo bloky PŘEDPLATNÉ —
    v den nasazení porovnat znovu. `_delivery_fee_floor` (p06) IMMUTABLE → STABLE a čte GUC, které přežijí do konce
    transakce (druhá rezervace ve stejné transakci zdědí sazbu první) → nulovat kontext.
23. [CODE] **Vše „po platbě“ čeká na hodinový tick** (`p11b` 137–147 je jediný volající `subscription-cron`, dávka 40):
    potvrzení, smlouva, zastavení Stripe i stržení obnovení se zpozdí až o hodinu. Oprava: volat `subscription-cron`
    hned po aktivaci / odstoupení (pg_net) a rozdělovač pouštět každých pár minut.
24. [CODE] Drobnosti: `p08` 20 kontrola vlastníka není NULL-safe; cesta SOS nechá `motogo.subscription_rpc='1'` do
    konce transakce při chybě vložení; potvrdit s majitelem změny u BĚŽNÝCH rezervací: kód VRACENI jen za první
    3 dokončené jízdy (p14), třetí větev `_gate_obsluzna_activation` při zapnutém přistavení ze samoobsluhy (p15a).
