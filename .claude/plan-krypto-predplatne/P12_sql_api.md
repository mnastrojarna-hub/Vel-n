# P12 — Předplatné: kontrakt SQL ↔ edge / web / appka / Velín (výstup fáze P-0/P-1, 2026-12-14)

Zdroj pravdy = návrhy v `sql-navrhy/p01…p17*.sql` (zatím NE v `supabase/migrations/`, čekají na „ano“ majitele).
Signatury RPC a chybové kódy: **`P12b_sql_api_rpc.md`**; novinky kola 2 (P13, nálezy R1 / R2, oddíl F): **`P12c_sql_api_kolo2.md`** —
kde se liší, platí P12c. Pořadí migrací a důkaz čisté aplikace: `sql-navrhy/PORADI_MIGRACI.md`. Zkoušky: `sql-navrhy/test_vysledky.md`.
Má přednost před P2/P2b/P9/P9b/P10 všude, kde se liší (zapracovává P11a + P11b vč. §8).

## 1. Nasazení
- Jedna dávka 39 souborů v pořadí `LC_ALL=C sort` (kolo 2): `p01 p02 p02b p03 p04 p05 p06 p07 p08 p09a p09b p09c p09d2 p09d p09e
  p09f2 p09f p09g p10a p10aa p10ab p10ac p10b p10c p10d p10e p11a p11b p11c p12a p12b p12c p13 p14 p15a p15b p16 p16b p17`
  — názvy migrací (`20261215a01_sub_… a39_…`) a důkaz čisté aplikace jsou v `sql-navrhy/PORADI_MIGRACI.md`.
  Každý soubor jde aplikovat 2× bez chyby, bez BEGIN/COMMIT.
- `p12b` (admin_open_refunds) = tělo z krypto zpevnění `20261214d7` + bloky předplatného → nasadit AŽ po krypto SQL `a…d7`.
- `p09*`, `p13–p15` = celé kopie živých funkcí (pg_get_functiondef 2026-12-14) se změnami v blocích „PŘEDPLATNÉ“.
  **Před přesunem do migrací znovu porovnat s živou DB** (od 14. 12. je nesmí změnit jiná migrace, jinak ji přepíšou).
- Po nasazení je vše nečinné: přepínače vypnuté, žádné předplatné neexistuje, bez kontextu dopravy dnešní ceny (ověřeno T01).
- STATE_1–6 aktualizovat až s migracemi.

## 2. Tabulky (RLS: SELECT jen admin; zákazník čte VÝHRADNĚ přes RPC; zápis jen přes RPC / service)
| Tabulka | K čemu | Pozn. |
|---|---|---|
| `subscription_plans` | ceník (start / standard / premium) | `max_rental_days`, `pause_days`, `staffed_branches`, `max_future_bookings`, `delivery_km_rate`, `delivery_base_fee`, `translations` |
| `subscriptions` | předplatné zákazníka = kopie parametrů tarifu | `status` pending/active/suspended/defaulted/ended/cancelled; jedno živé na uživatele; `usable_from`, `contract_at`, `early_start_at`, `renewal_paid_at`, `next_plan_code/next_billing/next_price_monthly`, `auto_renew`, `pay_channel` card/bank/crypto, `billing` monthly(jen card)/annual |
| `subscription_payments` | každá přijatá platba | `kind` installment/annual/renewal/upgrade/accelerated/debt; unikátní `stripe_invoice_id`, `order_id` (idempotence) |
| `subscription_events` | log + fronta e-mailů | `notify=true` + `processed_at IS NULL` = čeká na edge; `dedupe_key` unikátní |
| `subscription_debts` | pohledávky | `installments` (konec pozastaveného), `accelerated` (zesplatnění); `status` open/paid/written_off |
| `subscription_refunds` | vratky k provedení | `status` pending/sent/failed/cancelled; `method` card/bank/crypto; Velín je potvrzuje |
| `subscription_testers` | tichý režim (vidí prodej i při vypnutých přepínačích) | NE v `app_settings` (ta je veřejná) |
| `bookings` + | `subscription_id`, `subscription_list_price`, `subscription_pause_counts`, `subscription_conflict`, `subscription_extra_days`, `subscription_extra_paid`, `subscription_extra_waived`, `delivery_km_rate`, `delivery_base_fee`, `delivery_origin_branch_id`, `handover_prefill`, `handover_prefilled_at` | zapisuje JEN server s příznakem (pojistka `trg_zzy_subscription_guard`) |
| `shop_orders` + | `subscription_id`, `subscription_purpose` annual/renewal/upgrade/accelerated/installments, `subscription_meta` | roční platba / obnovení / upgrade / dluh převodem nebo kryptem |

Realtime: `subscriptions`, `subscription_events`, `subscription_refunds`. Číslo předplatného `PP-RRRR-NNNN`.

## 3. Přepínače a nastavení
- `feature_flags`: `subscription_web`, `subscription_app` (Android), `subscription_app_ios` (iPhone prodává jen při `app` **A** `app_ios`). Výchozí `false`.
  Prodej nového = přepínač zdroje (`p_source` web / app / app_ios); **obnovení, upgrade, tarif dalšího období, rezervace za konec období = aspoň jeden přepínač** (`_sub_sales_active`). Tester vždy.
  Všechno vypnuté = žádná nová koupě, obnovení ani upgrade; stávající doběhnou (čerpání, správa, odstoupení, Velín fungují).
- `app_settings.subscription` (veřejné, netajné; Velín: `admin_subscription_save_settings` = merge): `annual_discount_pct` 8, `period_months` 12,
  `pending_days` 7, `withdrawal_days` 14, `late_cancel_hours` 48, `self_service_delivery` false (část B P9b — přistavení ze samoobsluhy),
  `cz_only` true, `renewal_notice_days` [30,7], `renewal_charge_days_before` 3, `renewal_booking_days` 60, `next_possible_horizon_days` 90,
  `payment_in_progress_minutes` 10, `dunning` {reminder_days [0,10,30], suspend_day 30, final_notice_day 53, accelerate_day 60,
  accelerated_due_days 15, cancel_booking_hours_before 24}, `economics` {}.
- `self_service_delivery` zapnout až po edge `submit-handover-protocol` (předvyplnění) + Velín „podpis u obsluhy“ + kiosk.

## 4. Klíčová pravidla (jak je SQL vynucuje)
- **Jeden zámek** `_sub_lock(user)` (advisory, transakce) ve VŠECH zápisech předplatného; **jedna kontrola** `_sub_rules` / `_subscription_check` (dny v Praze).
- Čerpat od `usable_from` = den platby + 15 (bez souhlasu „čerpat hned“) / den souhlasu (`subscription_start_now`). Kód `sub_not_started` + `params.date`.
- Výpůjčka z předplatného: nájem 0 Kč, **všechny doplňky kromě dopravy zdarma (i vozík)**, bez slev, věrnosti, promo a slevy za pozdní vyzvednutí;
  doprava sazbou tarifu (za stranu `základ + (běžná − 1000) × sazba / 40`); 0 Kč = rovnou potvrzená (`payment_method 'subscription'`).
- Dny navíc nad limit (P-E): cena = ceník posledních dnů; doplatek `payment_type 'subscription_extra'`; zkrácení placených dnů = storno dle běžných pásem.
- Rezervace za konec období: jen při zapnutém obnovení a aktivním prodeji, do +60 dní = **podmíněná** (`conditional`); nezaplacené obnovení → systémové zrušení 24 h před začátkem.
- Systémové zrušení (`_sub_cancel_booking`): 100 % vratka placené části, `cancelled_by_source 'system'`, nepočítá se do pauzy.
- Zákaznické storno / posun / zkrácení / výměna < `late_cancel_hours` před začátkem → `subscription_pause_counts` (pauza běží).
- Pozdní vrácení prodlouží pauzu → `trg_sub_after_return` označí kolidující rezervaci `subscription_conflict='pause'` + událost `conflict`.
- Pojistka `trg_zzy_subscription_guard`: sloupce předplatného jen server; u výpůjčky z předplatného termín / motorka / ceny jen přes RPC
  (`subscription_change_only_via_rpc`, i service_role); admin smí (událost `admin_change`); výjimka „jen doprava“ (Δcena = Δdoprava + Δzaokrouhlení).
- Kód VRACENI jen za první 3 dokončené jízdy (bez testů, SOS, předplatného, navazujících částí výměny); výpůjčka z předplatného nikdy.
  Výpůjčka za 0 Kč bez dokladu = žádná KF, jen e-mail `booking_completed` s `discount_code ''` a `subscription: true`.
- Věrnost: výpůjčky z předplatného bez bodů a mimo žebříček / měsíčního vítěze.

## 5. Co musí udělat EDGE (fáze P-2)
1. **`subscription-cron`** (volá ho `subscription_tick` přes `net.http_post`, jen když čekají události; service role): vybrat
   `subscription_events WHERE notify AND processed_at IS NULL`, poslat e-mail / provést akci a zavolat `subscription_events_mark(ids)`
   (při chybě `subscription_events_mark(ids, 'chyba')` → pokus +1). Typy s notify: `activated`, `replaced`, `pending_expired`,
   `dunning_reminder`, `suspended`, `final_notice`, `accelerated`, `renewal_notice` (data: will_renew, next_plan, next_price_monthly,
   conditional_bookings), `renewal_stop` (Stripe `cancel_at` = konec období; při pozdějším `auto_renew_on` zrušit), `renewal_charge`
   (karta: strhnout přes Stripe; převod/krypto: poslat výzvu s objednávkou `subscription_create_order(…,'renewal')`), `renewal_paid`,
   `renewal_failed`, `renewed`, `ended`, `conflict`, `withdrawn` (karta: refund přes Stripe → `admin_subscription_refund_done`),
   `upgraded`, `auto_renew_on` (`send_notice`), `auto_renew_off`, `early_start`, `late_payment_refund` (karta: refund automaticky),
   `order_paid_failed`, `next_plan_set`, `refund_sent`, `admin_end`, `admin_cancel`, `payment_failed`.
2. **`subscription-checkout`** (web/appka): ověřit JWT → `subscription_create_pending(user, …, source)` → karta: Stripe Subscription
   (měsíčně) / PaymentIntent (ročně); převod/krypto: `subscription_create_order(id,'annual',NULL,'bank'|'crypto')` (RPC zákazníka).
3. **`stripe-webhook`**: `invoice.paid` první → `subscription_activate`; další → `subscription_record_payment(kind 'installment'|'renewal'|
   'debt'|'accelerated')`; upgrade → `subscription_apply_upgrade`; `invoice.payment_failed` → `subscription_payment_failed`. Vše idempotentní
   (stejné `stripe_invoice_id` = `already`). Pozdní / nečekaná platba → funkce sama založí vratku (`not_pending`, `renewal_already_paid`…).
4. Převod / krypto: nic nového — `confirm_shop_payment` objednávky spustí `trg_sub_order_paid` (aktivace / obnovení / upgrade / dluh);
   objednávka jde rovnou `delivered` (žádný e-mail e-shopu, jeden doklad `shop_final`).
5. **`process-payment`** u výpůjčky z předplatného: (a) dny navíc / výměna s doplatkem — po zaplacení zavolat jako service role
   `subscription_change_booking(…, p_dry_run=false, p_paid, p_payment_ref)` nebo `subscription_swap_moto(…, p_paid, p_payment_ref)`
   (ref = PI id; opakování vrací `already`); (b) změna jen dopravy — stávající cesta, pojistka pustí jen Δcena = Δdoprava;
   (c) `confirm_payment` může vrátit `sub_not_revived` (rezervace zůstává zrušená, vratku už odeslal SQL) → zákazníkovi to říct.
6. `submit-handover-protocol` (část B / SD): obsluha předvyplní → zapsat service rolí `handover_prefill`, `handover_prefilled_at`;
   podpis ve Velínu = `handover_protocol_filled_at` (aktivace hned, převzetí = čas podpisu).
7. `send-booking-email` `booking_completed`: prázdný `discount_code` = větu o slevě vynechat (8 jazyků); `subscription: true` → text „hrazeno předplatným“.
8. `process-refund`: nové důvody `edit_shortening` (už existuje), `subscription_late_payment`; vratky předplatného (`subscription_refunds`)
   karta → Stripe, převod/krypto → ručně ve Velínu.

### 5a. Stav edge P-2 (2026-12-14) a návrh `p16`
- **`sql-navrhy/p16_email_templates.sql`** (nový, idempotentní, `ON CONFLICT (slug) DO NOTHING`, ověřeno 2× na místní DB): 19 šablon
  `subscription_*` v `email_templates` (CS text = záloha z `_shared/subscription/texts-a.ts`). Bez p16 edge posílá záložní texty (8 jazyků).
  Nasazení: za `p15b` (`LC_ALL=C sort`). Jiné SQL edge nepotřebuje.
- Hotovo: `subscription-checkout` (`buy` / `upgrade` / `pay` / `portal`), `subscription-cron` (všechny typy z bodu 1; služba nebo admin),
  `webhook-receiver/subscription-events.ts` (= bod 3; skok hned po `webhook_received`, platby faktur v `payment_intent.*` / `charge.*` přeskočí),
  dny navíc `_sub_change` / `_sub_swap` (bod 5a, `_shared/extension-apply-sub.ts` pro všechny potvrzovací cesty), `apply_subscriber_delivery`
  před platbou rezervace (P11a 2.6), spodní mez ceny (P11a 3.11, `due-verify.ts`), karta předplatného v `manage-payment-methods` (P11b 4.8),
  bod 7 (`send-booking-email/completed-mail.ts`).
- Karta: Stripe Checkout `mode: subscription` s `price_data` v CZK (žádná ručně založená cena), Adaptive Pricing vypnuté; ročně = roční
  interval (ne PaymentIntent). `withdrawn` / `late_payment_refund` / duplicita vrací kartou edge sám a řádek `subscription_refunds` zapíše
  přímo (`admin_subscription_refund_done` je jen pro admina) + událost `refund_sent`.
- Zbývá (mimo P-2 edge): bod 5c `sub_not_revived`, bod 6 `submit-handover-protocol`, bod 8 `process-refund`, texty storna P11b 4.2.

## 6. Web a appka (fáze P-3/P-4)
- Nabídka: `get_subscription_offer(source)` (anon). Stav: `get_my_subscription(source)`. Vybraný termín: `subscription_check_booking`
  (vrací `ok`, `code`, `params`, `next_possible_date`, `list_price`, `conditional`).
- Po vytvoření rezervace (stávající `create_web_booking` / appka): předplatitel s přistavením → `apply_subscriber_delivery(id)` (sleva na
  dopravu i pro běžnou placenou rezervaci); „použít předplatné“ → `apply_subscription_to_booking(id)`; při `confirmed` platba nenásleduje,
  jinak zaplatit `total` (jen doprava). Chyby `sub_*` přeložit (seznam P12b), `payment_in_progress` = jiná záložka platí.
- Úpravy výpůjčky z předplatného: `subscription_change_booking` (suchý běh → `payment_required` / `refund_amount` / `extra_days`),
  `subscription_swap_moto`; staré RPC úprav se samy přesměrují (termín i místo najednou → `sub_two_steps`: nejdřív termín, pak místo).
- Správa: `subscription_set_auto_renew` (`confirm_required` + `bookings` → potvrdit), `subscription_set_next_plan`, `subscription_start_now`,
  `subscription_upgrade_quote` + karta (edge) / `subscription_create_order('upgrade')`, `subscription_withdraw_quote` + `subscription_withdraw(účet)`,
  úhrada dluhu `subscription_create_order(id,'accelerated'|'installments')`. Kolize: `subscription_conflict_to_commercial` → předvyplnění běžné rezervace.
- Smazání účtu: `delete_customer_account` → `active_subscription` = nejdřív odstoupit / nechat doběhnout / uhradit dluh.

## 7. Velín (fáze P-5)
- Admin RPC (P12b §5): založení, akce suspend/resume/end/cancel, úprava kopie, odpis dluhu, potvrzení vratky, ceník, nastavení, testeři,
  úprava výpůjčky s `override` (poznámka povinná). Realtime na 3 tabulky.
- Finance → vratky: `admin_open_refunds` obsahuje i druh `subscription`.
- SD: „chybí podpis protokolu“ = `status='active'` AND `handover_prefilled_at IS NOT NULL` AND `handover_protocol_filled_at IS NULL`
  (noční pojistka aktivovala bez podpisu) a čekající podpis = `reserved` + předvyplněno.
- Přepínače: CMS → Feature flags (3 klíče); nastavení `app_settings.subscription` přes `admin_subscription_save_settings`.
