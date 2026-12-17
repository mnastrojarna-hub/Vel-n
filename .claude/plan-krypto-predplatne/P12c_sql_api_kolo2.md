# P12c — Předplatné: SQL kontrakt, kolo 2 (P13, nálezy R1 / R2, oddíl F) — doplněk k P12 / P12b

Stav 2026-12-14: návrhy `sql-navrhy/p01–p17` (39 souborů), zkoušky 314 OK / 0 FAIL, pořadí a důkaz čisté aplikace
v `sql-navrhy/PORADI_MIGRACI.md`. Kde se liší od P12 / P12b, platí tento soubor. Role: **Z** zákazník, **S** service role,
**Adm** = Z + `_sub_admin_guard()`.

## 1. Storno a kódy dveří (P13 A1, B2, C1, C6)
- `_sub_free_cancel(bookings) → boolean` — jediný pomocník: neaktivní rezervace MOTORKY (`booking_kind='moto'`), která je
  výpůjčkou z předplatného, nebo jejíž zákazník má předplatné `active`. Používá ho storno, zkrácení, levnější motorka,
  zrušení přistavení (`cancel_booking_tracked`, `_apply_booking_changes_core`, `shorten_booking_with_refund`).
  Do `modification_history` / události jde `free_cancel:true`.
- `get_booking_cancel_terms(p_booking_id uuid)` (Z vlastník, Adm) → `{success, refund_pct, free_cancel,
  reason:'subscriber'|'bands', refund_amount, status, cancellable}`; chyby `unauthenticated`, `not_found`.
- Kódy dveří: výpůjčka podmíněná zaplacením dalšího období, výpůjčka dlužníka a pozastaveného předplatného kódy
  nedostane (`_sub_codes_sync`); po zaplacení se uvolní živou funkcí `release_withheld_door_codes_for_user`.

## 2. Platby a obnova pozdní platbou (A2, C2, E2, B5)
- **Který účel obnovuje:** `renewal` — u ukončeného / zrušeného předplatného, které někdy běželo, založí NOVÉ
  dvanáctiměsíční období ode dne platby za aktuální cenu tarifu (`revived:true`). **Který jen doplácí:**
  `installments`, `accelerated`, `debt` — uzavřou dluh; běží-li původní období (zesplatněno), předplatné v něm pokračuje
  (`revived:true`, `new_period:false`), jinak zůstává ukončené. S otevřeným dluhem `renewal` vrací `sub_payment_overdue`.
- Neobnoví se (`{success:false, error:'sub_not_revived', code, refund_id}`, platba zapsaná a v `subscription_refunds`):
  `blocked` (blokovaný / smazaný účet), `withdrawn`, `cancelled_by_staff`, `other_subscription`, `plan_gone`; navíc
  proti C2: `auto_renew_off` (zákazník obnovení sám vypnul a období doběhlo), `sales_closed` (prodej je vypnutý).
- Rozdíl proti ceně: přeplatek → `subscription_refunds` (`overpayment`), nedoplatek → `subscription_debts`.
- Odpovědi navíc: `already_rejected` (týž doklad už odmítnut), `duplicate` (dvojí platba téhož), `amount_too_low`,
  `renewal_already_paid`, `auto_renew_off`, `upgrade_amount_mismatch`, `no_debt`, `nothing_to_pay`.
- Kartové předplatné zaplacené mimo Stripe (převod / krypto / jednorázová karta / ručně): neúspěšné doklady Stripe
  se označí `void` + událost `stripe_void_invoice`; kdyby je Stripe přesto strhl, platba se pozná a vrátí.
- `subscription_create_order` přijímá `bank` / `crypto` / `card`, i u předplatného na kartě; `reused:true` u téže objednávky.
- `confirm_payment` u zrušené výpůjčky z předplatného: `{success:false, error:'sub_not_revived', code,
  refund_dispatched, new_status:'cancelled'}` — platbu zapíše a vratku vyžádá sám (`process-refund`).

## 3. Přechod na měsíční platbu a karta (A4, B1, E1, F-edge FE1–FE3)
- `subscription_bind_card(p_id, p_stripe_customer, p_stripe_subscription)` (S) → `{success, next_billing:'monthly',
  next_pay_channel:'card'}`; opakování s týmž Stripe předplatným = `{success:true, already:true}` vždy (i po přetočení
  období). Měsíční předplatné (`rebind_card`) → `{success:true, rebound:true}`, událost `card_bound`. Chyby: `sub_none`,
  `sub_payment_overdue`, `already_monthly`, `wrong_status`, `invalid_input`, `forbidden`.
- `subscription_card_lost(p_id, p_stripe_subscription, p_reason)` (S) → `{success, which:'current'|'next_period'|'previous',
  needs_card, …}` / `{success:true, ignored:true, reason:'not_linked'|'not_running'}`; událost **`card_lost`**
  (`notify:true`, `data{stripe_subscription_id, which, reason, billing, paid_until}`). `next_period` = zanikla karta
  zadaná pro další období → stav jako před zadáním + událost `renewal_unstop` (původní Stripe předplatné smí zase strhnout).
- `subscription_payment_reversed(p_id, p_stripe_invoice_id, p_kind 'refund'|'dispute', p_amount, p_ref)` (S) →
  `{success, action, status, suspended, amount, payment_id, debt_id, refund_id}` / `already`. `action`:
  `own_refund_settled` (naše čekající vratka kartou provedená ručně ve Stripe → `sent`), `installment_unpaid`
  (splátka zpět nezaplacená; po splatnosti pozastaveno), `renewal_unpaid` (další období zpět nezaplacené; u reklamace
  se vypne obnovení), `debt` (pohledávka ve výši platby + pozastaveno), `recorded` (už neběží). Pozastavení tu NENÍ
  pozastavení obsluhou — doplacením (`installments`) se předplatné samo rozběhne. Událost `payment_reversed` (bez e-mailu).
- Hodinová úloha neukončí předplatné s `next_pay_channel='card'` (nebo zadanou kartou) dřív než `switch_grace_days`
  (3) dny po konci období, ani když první pokus o stržení selhal.
- `admin_subscription_set_billing` → události `switch_monthly_request` (bez karty: e-mail s odkazem) nebo `billing_set`
  `{billing, needs_card:false}` (edge srovná Stripe); chyby `already_annual`, `already_monthly`, `renewal_already_paid`.

## 4. `get_my_subscription` — klíče přidané v kole 2
Běžící: `free_cancel`, `can_switch_monthly`, `next_pay_channel`, `revived_at`, `admin_suspended`, **`needs_card`**
(měsíční platba, stav `active` / `suspended`, bez Stripe předplatného → „Zadat kartu znovu“ = edge `rebind_card`),
`renewal{charge_date, paid_at, failed_at, sales_active, will_renew}`, `open_orders[]{order_id, order_number, purpose,
amount, payment_method}`; beze změny `can_change_next_plan`, `next_possible_date`, `bookings`, `payments`, `usage`.
Neběžící: `{has_subscription:false, sales_open, free_cancel:false, can_switch_monthly:false, needs_card:false,
last{id, number, status, plan_code, plan_name, ended_at, cancel_reason, open_orders[], debt{purpose, amount}?,
revive{purpose:'renewal', plan_code, amount}?, not_revived{refund_amount, error, code, refund_status, created_at}?}}`.
`not_revived.error` / `.code` se čtou z poznámky vratky `[inv:<id> ]<chyba>[:<kód>]` oříznuté u prvního „ · “ (text připsaný
později — krypto vratka, Stripe, chyba vratky kartou — kód neznečistí).
`last.debt` = dluh, jehož úhrada předplatné NEobnoví (jen uzavře dluh); `last.revive` se nabízí jen bez dluhu.
`open_orders[].purpose` první koupě je `annual` (web / appka ho berou jako „koupě“).
`get_subscription_offer.free_cancel` = `true`. `subscription_check_booking` u `sub_too_long` vrací
`params{days, max_days, extra_days, extra_price}`. `subscription_withdraw_quote` → `{success, until, paid, used_days,
period_days, used_part, refund, method, needs_bank_account, needs_crypto_address, cancel_bookings}`.

## 5. Velín (C3, E3, R2-13, F-Velín)
- `admin_subscription_mark_paid(p_id, p_what 'purchase'|'renewal'|'installment'|'debt:<uuid>', p_amount, p_method
  'cash'|'bank'|'card'|'crypto', p_note, p_key=NULL)` → jako skutečná platba (vnitřní objednávka → doklad); platbu,
  kterou nejde použít, NEuloží (`saved:false` + důvod). Dvojklik: `p_key`, jinak klíč z údajů a dne. Kódy navíc:
  `not_monthly`, `apply_failed`, `renewal_already_paid`, `sub_payment_overdue`, `auto_renew_off`, `sales_closed`,
  `amount_too_low`, `sub_not_revived` + `code`, `note_required`.
- `admin_create_subscription_booking(p_user, p_moto, p_start, p_end, p_fields jsonb, p_override, p_note)` →
  `{success, booking_id, overridden[]}`; `note_required`, `booking_rejected`, `delivery_payment_required` (nezaplacené
  přistavení — `p_fields.delivery_paid`), kódy pravidel. Řidičské oprávnění a dostupnost motorky přepsat nejde.
- `admin_subscription_resend(p_id, p_what 'contract'|'confirmation'|'payment_request')` → událost `resend_<co>`.
- `admin_subscription_save_plan` — validace polí, úprava existujícího tarifu jen měněnými poli;
  `admin_subscription_change_booking` → `{saved:false, payment_required:true, amount}` u doplatku.
- `admin_open_refunds()` = tělo z `20261214d7` + druh `subscription` + u krypto vratky `subscription_refund_id`,
  `subscription_id`. `subscription_refund_set_crypto(p_refund_id, p_crypto_refund_id)` (S, Adm) zapíše vazbu; odeslaná
  krypto vratka uzavře vratku předplatného až po odeslání všech řádků téhož založení a jen bez nekrytého zbytku
  (`uncovered_czk`) — jinak zůstane otevřená (`pending`) s poznámkou o zbytku k vrácení převodem a zapíše se událost
  `refund_crypto_partial` `{refund_id, crypto_refund_id, uncovered_czk, covered_czk}` (`notify:true`, P13 FK4).
- `delete_customer_account` se živým předplatným → `{success:false, error:'active_subscription'}`; ukončené
  předplatné se anonymizuje (`subscriptions.user_id` NULL).

## 6. Hodinová úloha a fronta (C4, R1-11, R1-23, F-edge FE4–FE5)
- `subscription_tick()` — zámek proti dvojímu běhu, chyba jednoho předplatného nezastaví ostatní (`tick_error`),
  zákazník s rozdělanou akcí se přeskočí do dalšího běhu; prošlou měsíční splátku pozná sama z `paid_until`
  (`payment_failed` s `derived:true`, po `overdue_grace_days`). `subscription_dispatch()` každých 5 minut budí edge.
- Zaplacená objednávka, která se nepromítla, se zkouší znovu (`order_paid_failed {order_id, error}` při neúspěchu).
- Vyhrazené klíče `subscription_events.data` (píše edge): `claimed_at`, `claimed_by`, `next_try_at`, `mailed`,
  `attempts`, `last_error`. SQL je nemaže ani nepřepisuje; `subscription_events_mark` přidá jen `attempts` /
  `last_error`. Service role má na tabulkách předplatného výslovný `SELECT, INSERT, UPDATE, DELETE`. Na typ události
  není CHECK. `subscription_events_claim(p_limit)` (S) je záložní výdej stejným záborem (`claimed_by:'sql'`).

## 7. Události (`subscription_events`, `notify:true` = čeká na edge)
| událost | data | pozn. |
|---|---|---|
| `revived` | `mode first_activation|new_period|continued, amount, new_period, difference?, order_id?, debt, refund_id, needs_stripe_subscription` | `notify` jen u obnovy (ne u první aktivace); zároveň nejde žádná `payment_*` s `notify` |
| `not_revived` | `code, amount` | audit |
| `late_payment_refund` | `refund_id, amount, reason, method, note, stripe_invoice_id, order_id` | každá založená vratka |
| `renewal_stop` / `renewal_unstop` | `ends_at, stripe_subscription_id, reason` | `renewal_unstop` nahrazuje dřívější `renewal_unschedule` |
| `renewal_charge` | `ends_at, channel, attempt_day, early, period_no` | `early` = před první podmíněnou výpůjčkou |
| `renewal_paid` | `amount, next_start, method, offline, stripe_subscription_id` | |
| `renewed` | `…, switched_to_monthly, prev_stripe_subscription_id, refund_id, debt` | |
| `payment_failed` | `amount, due_date, derived?` | |
| `stripe_void_invoice` | `invoice_ids[], void_open, stripe_subscription_id, reason` | edge zneplatní doklady |
| `switch_bound` / `switch_unbound` / `card_bound` / `card_lost` | Stripe id, `which`, `reason` | `card_lost` má `notify:true` (e-mail doplní edge) |
| `switch_monthly_request` / `billing_set` | `note, by, ends_at` / `billing, needs_card` | |
| `resend_contract` / `resend_confirmation` / `resend_payment_request` | `note, by` | |
| `refund_crypto_partial` | `refund_id, crypto_refund_id, uncovered_czk, covered_czk` | `notify:true` — obsluze (FK4); edge zatím bez větve |
| `payment_reversed`, `refund_crypto_linked`, `free_cancel`, `admin_*`, `tick_error`, `renewal_shortfall` | — | audit, bez e-mailu |
| `order_paid_failed` | `order_id, error` | jen obsluha |
| `ended` | `reason defaulted|suspended_by_staff|payment_overdue|renewal_failed|auto_renew_off|not_renewed, debt, refund_id` | |

## 8. Nastavení (`app_settings.subscription_settings`)
Nové klíče s výchozí hodnotou: `switch_grace_days` 3, `overdue_grace_days` 3, `payment_in_progress_minutes` 10.
`_sub_cfg()` nikdy nevyhodí výjimku — chybějící / špatně uložená hodnota = výchozí (R1-12).

## 9. Výměna motorky a odvoz (C5)
Část A končí den před výměnou a vrací se na pobočce výměny (`return_method='store'`, adresa pryč, podíl poplatku
a řádky „Vrácení motorky…“ v `booking_extras` pryč); část B nese sjednaný odvoz (způsob, adresa, souřadnice, poplatek).
Součet cen A + B se nemění; výsledek / historie / událost nesou `return_delivery_moved`, `return_fee_moved`.
Přistavení nové motorky se nezakládá samo. Běžná (nepředplatitelská) živá výměna `split_booking_moto_swap` nechává
odvoz na části A — dnešní chování, kvůli paritě se nemění (otázka pro majitele).

## 10. Doplněk po nezávislé kontrole (2026-12-14)
- **Dny navíc odpuštěné obsluhou.** Nový sloupec `bookings.subscription_extra_waived` (integer, výchozí 0; zapisuje jen
  server). `subscription_extra_days` = VŠECHNY dny nad limit tarifu (zaplacené + odpuštěné), `subscription_extra_waived`
  = kolik z nich obsluha odpustila, `subscription_extra_paid` = skutečně zaplacená částka. Výjimka obsluhy
  (`admin_subscription_change_booking` / `admin_create_subscription_booking` s `p_override`) dny nad limit zapíše jako
  odpuštěné. Každá další změna (zákazník i obsluha bez výjimky): změna jen času nic nepřepočítává a pravidla termínu
  znovu neposuzuje; prodloužení účtuje JEN nově přidané dny; zaplacené dny se neúčtují znovu ani po změně ceníku.
  Zkrátí-li zákazník pod odpuštěné dny a znovu prodlouží, nově přidané dny už platí. Odpovědi navíc: suchý běh a zápis
  `extra_waived`, `extra_payable_days`; `admin_create_subscription_booking` → `extra_days`, `extra_waived`;
  `get_my_subscription.bookings[].extra_waived`. Při výměně motorky rozdělením jdou odpuštěné dny přednostně s částí B.
- `subscription_conflict_to_commercial(p_booking_id)` → jen u výpůjčky se značkou kolize (`subscription_conflict`);
  jinak `{success:false, error:'not_in_conflict'}` a nic se nemění. Opakování po úspěchu = `{success:true, already:true,
  prefill}` (stejné předvyplnění, žádné druhé storno). Další chyby: `not_found`, `wrong_status`, `cancel_failed`.
- `admin_subscription_update(p_id, p_fields, p_note)` — hodnoty se ověří před zápisem: `max_rental_days` 1–60,
  `pause_days` 0–120, `max_future_bookings` 1–20 (jen celá čísla), `delivery_km_rate` ≥ 0, `delivery_base_fee` ≥ 0 nebo
  null, `staffed_branches` / `auto_renew` ano-ne, `ends_at` / `usable_from` datum (`ends_at` ne před začátkem). Odmítnutí:
  `{success:false, error:'invalid_input', field, reason:'not_a_number'|'not_an_integer'|'out_of_range'|'not_a_boolean'|
  'not_a_date'}` a nezapíše se nic (ani platná pole téhož volání). Hodnota null = beze změny. Stejně `not_an_integer`
  nově vrací i `admin_subscription_save_plan`.
- `admin_open_refunds()` — řádek vratky předplatného: `kind:'subscription'`, `refund_id`, `subscription_id`, `order_id`,
  `method`, `reason`, `status` (`pending` | `failed`), `note`, `bank_account`, `amount_czk` (celá vratka),
  `crypto_refund_id`, `crypto_part_czk` (část krytá krypto vratkou — nezrušené řádky), `crypto_sent_czk` (z toho už
  odesláno), `uncovered_czk` (zbytek hlášený krypto vratkou), **`remainder_czk`** (= `amount_czk − crypto_part_czk`,
  zbývá vrátit převodem; bez krypto části celá částka), `since`, `due_at`, `overdue`, `booking_id:null`. Dokud je
  kterýkoli řádek krypto vratky otevřený, je vidět jen řádek `manual_crypto` (nese `subscription_refund_id`,
  `subscription_id`, `uncovered_czk`). Po doplacení zbytku převodem obsluha vratku uzavře `admin_subscription_refund_done`.
- `admin_subscription_mark_paid` při odmítnutí (`saved:false`) nezapíše objednávku, platbu ani vratku; zůstane jen
  auditní událost `admin_mark_paid_refused` `{what, amount, method, note, error, code, by}` (bez e-mailu).
