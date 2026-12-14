# P12b — Předplatné: RPC (signatury, návrat, chyby) — doplněk k `P12_sql_api.md`

> **Kolo 2 (2026-12-14):** řádky níže jsou aktualizované; úplný popis novinek (události, nové RPC, klíče pro web / appku /
> Velín / edge, kódy chyb) je v **`P12c_sql_api_kolo2.md`**.

Návrat je vždy `jsonb`. Úspěch `{success:true, …}`, chyba `{success:false, error:'kód', params?}`; kontroly vrací `{ok, code, params}`.
Role: **A** = anon, **Z** = authenticated (zákazník; admin Velínu je také Z + `is_admin()`), **S** = service_role. Interní `_sub_*` jen S.

## 1. Kódy pravidel tarifu (`code` z kontroly / `error` z RPC) — přeložit ve webu i appce (8 jazyků)
`sub_none` (nemá) · `sub_pending` (čeká na platbu) · `sub_payment_overdue` (dluh / pozastaveno) · `sub_ended` · `sub_not_started` (`params.date`)
· `sub_outside_validity` (`params.ends_at`) · `sub_moto_unavailable` · `sub_license` (`params.required`) · `sub_branch` (`params.plan` — jen obslužné u PREMIUM / jen samoobslužné u ostatních)
· `sub_too_long` (`params.days, max_days, extra_days, extra_price`) · `sub_max_future` (`params.max`) · `sub_pause` / `sub_pause_between` (`params.date, pause_days`) · `invalid_range`.
Ke kódům pauzy / délky / platnosti přibývá `next_possible_date` (nejbližší den, kdy to projde; NULL = v horizontu není).
Další společné: `self_service_no_delivery` (přistavení ze samoobsluhy vypnuto), `outside_cz`, `payment_in_progress` (`params.minutes`),
`sales_closed`, `subscription_change_only_via_rpc` (výjimka pojistky), `subscription_forbidden` (výjimka pojistky), `sub_two_steps`, `sub_no_payment_needed`, `sub_not_revived`.

## 2. Nabídka a čerpání (web, appka)
| RPC | Role | Návrat / chyby |
|---|---|---|
| `get_subscription_offer(p_source text='web')` source web / app / app_ios | A Z S | `{sales_open, annual_discount_pct, period_months, withdrawal_days, cz_only, currency, plans[{code, name, monthly_price, monthly_total, annual_price, annual_saving, max_rental_days, pause_days, staffed_branches, max_future_bookings, delivery_km_rate, delivery_base_fee, translations, sold_out, branches[{id,name,city,type}]}]}` — vypnutý prodej NENÍ chyba (`sales_open:false`) |
| `get_my_subscription(p_source='web')` | Z | bez předplatného `{has_subscription:false, sales_open, last{number,status,plan_name,ended_at,cancel_reason}}`; jinak `{has_subscription, id, number, status, plan_code, plan_name, billing, pay_channel, monthly_price, price_period, period_no, starts_at, ends_at, paid_until, installments_paid, next_installment_date, overdue_since, debt_open, params{…, self_service_delivery}, auto_renew, next_plan_code, next_billing, next_price_monthly, renewal{charge_date, paid_at, failed_at, sales_active, will_renew}, contract_at, early_start_at, usable_from, withdrawal{until, can_withdraw}, can_start_now, can_upgrade, usage{rides_period, list_value_period}}`; chyba `unauthenticated` |
| `subscription_check_booking(p_moto_id uuid, p_start date, p_end date, p_exclude_booking_id uuid=NULL)` | Z | `{ok, code, params, next_possible_date, list_price, conditional, conditional_until, subscription_id, plan_code, plan_name}`; `unauthenticated`, `not_found` |
| `apply_subscriber_delivery(p_booking_id uuid)` | Z (vlastník) S | `{success, applied, reason: already / no_subscription / delivery_paid / self_service_no_delivery / outside_cz / not_applicable, delivery_km_rate, total, …}`; `not_found` |
| `apply_subscription_to_booking(p_booking_id uuid)` (jen `pending`+`unpaid`, ne gear / SOS / test) | Z S | `{success, ok, total, list_price, confirmed, status, subscription_id, plan_name, conditional, conditional_until}` (`already:true` při opakování); chyby `not_found`, `not_applicable`, `wrong_status`, `payment_in_progress`, kódy §1 (+`params`, `next_possible_date`, `list_price`), `self_service_no_delivery`, `outside_cz` |
| `subscription_conflict_to_commercial(p_booking_id uuid)` | Z S | zruší (systémově, bez pauzy) a vrátí `{success, prefill{moto_id,start_date,end_date,pickup_*,return_*}}`; `not_found`, `wrong_status` |
| `subscription_change_booking(p_booking_id, p_new_start date=NULL, p_new_end date=NULL, p_new_moto_id uuid=NULL, p_dry_run bool=true, p_new_pickup_time time=NULL, p_paid numeric=NULL, p_payment_ref text=NULL)` | Z (vlastník, admin) S; `p_paid` jen S | suchý běh / doplatek bez platby → `{success, payment_required, payment_type:'subscription_extra', net_diff, refund_amount, new_total, extra_days, extra_price, storno_pct, list_price, conditional}`; ostře `{success, payment_required:false, net_diff, refund_amount, new_total, extra_days, list_price, pause_counts}`; `already:true` (stejný ref); chyby `not_found`, `forbidden`, `not_subscription`, `wrong_status`, `active_start_locked`, `active_moto_locked`, `active_pickup_time_locked`, `invalid_range`, `sub_chain_locked`, `no_change`, `moto_not_found`, `trailer_staffed_only`, `sub_moto_unavailable`, `paid_mismatch`, kódy §1 |
| `subscription_swap_moto(p_booking_id, p_new_moto_id, p_swap_date date, p_swap_time text=NULL, p_dry_run=true, p_paid=NULL, p_payment_ref=NULL)` | Z S; `p_paid` jen S | `{success, mode:'replace'/'split', net, payment_required, payment_type, refund_amount, new_booking_id, a_end, b_start, extra_days}`; chyby `invalid_new_moto`, `swap_date_out_of_range`, `sub_chain_locked`, `trailer_staffed_only`, `sub_moto_unavailable`, `paid_mismatch`, `forbidden`, `wrong_status`, `not_subscription`, kódy §1 |

Staré cesty (beze změny signatur): `apply_booking_changes`, `apply_booking_change_light`, `reschedule_booking_free`, `shorten_booking_with_refund`,
`split_booking_moto_swap`, `extend_booking` (→ `sub_no_payment_needed`), `update_booking_gear` (u předplatného zdarma), `cancel_booking_tracked`
(`wrong_status` po předvyplnění protokolu), `confirm_payment` (`sub_not_revived` + `code`, `refund_dispatched`), `_customer_restore_check`
(`cancelled_by_staff` u systémově zrušené, kódy §1), `create_web_booking` (`p_existing_booking_id` odpojí předplatné), `sos_swap_bookings`.

## 3. Koupě, platby, správa
| RPC | Role | Návrat / chyby |
|---|---|---|
| `subscription_create_pending(p_user uuid, p_plan text, p_billing 'monthly'/'annual', p_pay_channel 'card'/'bank'/'crypto', p_source 'web'/'app'/'app_ios'/'velin', p_language='cs', p_consents jsonb='{}')` (consents: `vop`, `early_start` …) | S (edge `subscription-checkout`, Velín přes admin RPC) | `{success, subscription_id, number, plan_code, plan_name, billing, pay_channel, monthly_price, price_period, first_amount, replaced_subscription_id}`; `forbidden`, `not_found`, `blocked`, `dob_required`, `underage`, `plan_unavailable`, `invalid_input`, `monthly_card_only`, `sales_closed`, `already_subscribed`, `sold_out` |
| `subscription_activate(p_id, p_method, p_amount, p_stripe_invoice_id=NULL, p_order_id=NULL, p_stripe_subscription_id=NULL, p_paid_at=now())` | S (admin) | `{success, status, starts_at, ends_at, usable_from}` / `already`; `not_pending` (+`refund_id`, vratka založena), `forbidden`, `not_found` |
| `subscription_record_payment(p_id, p_kind 'installment'/'renewal'/'debt'/'accelerated', p_amount, p_method, p_stripe_invoice_id=NULL, p_order_id=NULL, p_paid_at=now(), p_stripe_payment_intent_id=NULL)` | S | `{success, status, paid_until, overdue_since, revived, refund_id?, debt?}` / `already`; předplatné, které už neběží → obnova (`revived:true`) nebo `{success:false, error:'sub_not_revived', code, refund_id}`; platbu, kterou nejde použít, vždy zapíše a založí vratku: `renewal_already_paid`, `sub_payment_overdue`, `auto_renew_off`, `sales_closed`, `no_debt`, `nothing_to_pay`, `amount_too_low`; stejný doklad odmítnutý dřív → `already_rejected`; dvojí platba téhož (doklad Stripe po platbě mimo Stripe) → `duplicate` (+`refund_id`); `invalid_input`, `forbidden`, `not_found` |
| `subscription_renew(p_id, p_amount, p_method, p_stripe_invoice_id=NULL, p_order_id=NULL, p_paid_at=now())` | S | = `record_payment(kind 'renewal')` |
| `subscription_payment_failed(p_id, p_kind, p_amount, p_stripe_invoice_id=NULL, p_due_date=NULL)` | S | `{success, overdue_since}` / `renewal_failed` / `ignored`; `forbidden`, `not_found` |
| `subscription_set_auto_renew(p_on bool, p_confirm bool=false)` | Z | `{success, auto_renew, cancelled[]}`; `confirm_required` + `bookings[]` (podmíněné rezervace), `sales_closed` (jen zapnutí), `sub_payment_overdue`, `sub_none` |
| `subscription_set_next_plan(p_plan, p_billing=NULL, p_confirm=false)` | Z | `{success, next_plan_code, next_billing, next_pay_channel, next_price_monthly, cancelled[]}`; `confirm_required` + `bookings[…]`, `sales_closed`, `plan_unavailable`, `invalid_input`, `monthly_card_only` (+`needs_card:true` — měsíční platba jen se zadanou kartou, viz `switch_monthly`), `renewal_already_paid`, `sub_none` |
| `subscription_start_now()` | Z | `{success, usable_from}`; `already_started`, `early_start_blocked` (odstoupil v posledních 12 měsících), `sub_none` |
| `subscription_upgrade_quote(p_plan)` | Z | `{success, plan_code, plan_name, monthly_price, price_period, amount, days_left, days_period, via:'stripe'/'order', exact}`; `not_upgrade`, `sales_closed`, `sub_payment_overdue`, `plan_unavailable`, `sub_none` |
| `subscription_apply_upgrade(p_id, p_plan, p_amount, p_method, p_stripe_invoice_id=NULL, p_order_id=NULL)` | S | `{success, plan_code}` / `already`; `not_upgrade`, `upgrade_amount_mismatch` (obě s `refund_id` — platba se vrací) |
| `subscription_withdraw_quote()` | Z | `{success, until, paid, used_days, period_days, used_part, refund, method, needs_bank_account, needs_crypto_address, cancel_bookings}`; `withdrawal_expired` (`params.until`), `sub_none` |
| `subscription_withdraw(p_bank_account text=NULL)` (formát `předčíslí-číslo/banka` nebo IBAN; krypto adresu sbírá stránka vratky z K-4) | Z | `{success, refund, refund_id, method}`; `bank_account_required`, chyby quote |
| `subscription_create_order(p_id, p_purpose 'annual'/'renewal'/'upgrade'/'accelerated'/'installments', p_plan=NULL, p_payment_method 'bank'/'crypto'/'card')` | Z (vlastník) S | `{success, order_id, order_number, amount, reused, payment_method}` → dál běžná platba objednávky (QR / krypto / jednorázově kartou) — i u předplatného placeného kartou (B5). **`renewal` u běžícího = další období za oznámenou cenu; `renewal` u ukončeného = OBNOVA (nové období za aktuální roční cenu, `revive:true`); `installments` / `accelerated` = jen úhrada dluhu / dlužných splátek, nikdy nezakládá nové období.** Chyby: `wrong_status`, `monthly_card_only`, `no_debt`, `nothing_to_pay`, `sales_closed`, `sub_payment_overdue`, `sub_not_revived` + `code`, `not_upgrade`, `invalid_input`, `not_found` |
| `subscription_tick()` | S (pg_cron `subscription-tick` `17 * * * *`) | `{success, bookings_checked, subscriptions, errors, busy, orders_retried}` / `{success, skipped:'already_running'}` |
| `subscription_dispatch()` | S (pg_cron `subscription-dispatch` `*/5 * * * *`) | `{success, events_waiting, orders_retried}` — probudí edge `subscription-cron`, čeká-li událost |
| `subscription_events_mark(p_ids bigint[], p_error text=NULL)` | S | počet řádků; chyba = `data.attempts` +1 a `data.last_error`, ostatní klíče `data` beze změny |

## 4. Velín (Z + `is_admin()`, jinak výjimka / `forbidden`)
`admin_subscription_create(p_user, p_plan, p_billing, p_pay_channel, p_paid=false, p_amount=NULL, p_method='bank', p_early_start=false, p_note=NULL)` → jako create_pending (+ aktivace při `p_paid`) ·
`admin_subscription_action(p_id, p_action 'suspend'/'resume'/'end'/'cancel', p_note)` (`end`/`cancel` systémově zruší budoucí výpůjčky) → `wrong_status`, `not_found` ·
`admin_subscription_update(p_id, p_fields jsonb, p_note)` (kopie parametrů, platnost, `usable_from`, `auto_renew`, tarif bez platby) → `plan_unavailable` ·
`admin_subscription_debt_write_off(p_debt_id, p_note)` · `admin_subscription_refund_done(p_refund_id, p_status 'sent'/'failed'/'cancelled', p_note)` ·
`admin_subscription_save_plan(p_code, p_fields jsonb)` · `admin_subscription_save_settings(p_value jsonb)` (merge, `invalid_input`) ·
`admin_subscription_tester(p_user, p_add bool, p_note)` ·
`admin_subscription_change_booking(p_booking_id, p_new_start, p_new_end, p_new_moto_id, p_dry_run=true, p_override=false, p_note, p_new_pickup_time)` (`override` → `note_required`) ·
`admin_open_refunds()` (+ druh `subscription`) · `delete_customer_account` (+ `active_subscription`).
