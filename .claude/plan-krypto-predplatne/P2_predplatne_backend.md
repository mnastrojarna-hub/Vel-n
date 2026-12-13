# P2 — Předplatné: databáze a serverová část (první návrh)

Platí pravidla z README (SQL nejdřív majiteli; kód nečinný bez SQL; REVOKE anon; idempotentní migrace).

## 1. Tabulky
**`subscription_plans`** — `code text PK` (`start`/`standard`/`premium`), `name`, `monthly_price numeric(12,2)`, `max_rental_days int`, `pause_days int`, `staffed_branches boolean`, `max_future_bookings int DEFAULT 3`, `is_active`, `sort_order`, `translations jsonb` (název + krátké texty pro 8 jazyků), `updated_at`. Veřejné čtení jen přes RPC. Výchozí řádky dle P1 §1.
**`app_settings.subscription`** (veřejně čitelné → jen netajné): `{"annual_discount_pct":8,"commitment_months":12,"pending_days":7,"economics":{…předpoklady ze zadání §6…}}`.
**`subscriptions`** — `id uuid PK`, `user_id uuid FK profiles`, `plan_code`, kopie parametrů v okamžiku koupě (`max_rental_days`, `pause_days`, `staffed_branches`, `max_future_bookings`, `monthly_price`, `discount_pct`), `billing text CHECK IN ('monthly','annual')`, `price_total numeric`, `status text CHECK IN ('pending','active','suspended','ended','cancelled')`, `starts_at date`, `ends_at date`, `paid_until date`, `installments_paid int DEFAULT 0`, `order_id uuid FK shop_orders` (roční), `stripe_subscription_id text UNIQUE`, `payment_method text`, `consent_at`, `contract_doc_id`, `source` (web/app/velin), `language`, `created_at`, `activated_at`, `ended_at`, `note`. Částečný UNIQUE: jeden `pending/active/suspended` na `user_id`. RLS: admin vše; zákazník SELECT svých řádků (nebo jen přes RPC).
**`subscription_payments`** — `id`, `subscription_id FK`, `seq int`, `amount`, `status CHECK IN ('paid','failed','refunded')`, `paid_at`, `method`, `stripe_invoice_id text UNIQUE`, `stripe_payment_intent_id`, `order_id`, `invoice_id FK invoices`, `created_at`; UNIQUE (`subscription_id`,`seq`) pro `paid`.
**`subscription_events`** — `id`, `subscription_id`, `type` (created/activated/payment_paid/payment_failed/suspended/resumed/ended/cancelled/admin_change/conflict), `data jsonb`, `actor uuid`, `created_at`.
**Změny existujících:** `bookings.subscription_id uuid NULL FK subscriptions`, `bookings.subscription_conflict text NULL`; `shop_orders.subscription_id uuid NULL FK`; `booking_discounts.kind` nová hodnota `'subscription'` (definice tabulky není v `supabase/migrations/` — ověř CHECK na sloupci dotazem do živé DB / STATE_2, případně ho v migraci rozšiř); `feature_flags` 3 řádky (P1 §7); realtime pro `subscriptions`.

## 2. Funkce
| Funkce | Kdo | Co |
|---|---|---|
| `get_subscription_offer()` | anon | zapnuto?, tarify s cenami (měsíčně, ročně, úspora), texty; nic osobního |
| `get_my_subscription()` | authenticated | stav, tarif, od–do, zaplaceno do, další splátka, počet budoucích rezervací, **nejbližší možný začátek**, využití (počet a dny výpůjček) |
| `subscription_check_booking(p_moto_id, p_start, p_end, p_exclude_booking_id)` | authenticated | náhled: `{eligible, code, params:{date, days, …}, commercial_price}` |
| `_subscription_check(p_user, p_moto, p_start, p_end, p_exclude)` | interní | jediná implementace pravidel P1 §4; pořadí kontrol: předplatné existuje → stav → platnost → délka → pobočka → počet budoucích → pauza vůči předchozí i následující rezervaci z předplatného |
| `apply_subscription_to_booking(p_booking_id)` | authenticated (vlastník), service, admin | pod `pg_advisory_xact_lock` na zákazníka: rezervace musí být `pending/unpaid`, `booking_kind='moto'`; `_subscription_check`; smaže ostatní slevy rezervace (kód / poukaz / věrnost / pozdní vyzvednutí — nezaplacená rezervace je ještě nespotřebovala; ověř trigger `redeem_booking_discounts_on_paid`), vloží `booking_discounts(kind 'subscription', amount = _moto_dayprice_sum)`, nastaví `subscription_id` a `total_price = příplatky + přistavení`; vrací novou cenu. Zamítnutí = `{error:'sub_…', params}` |
| `remove_subscription_from_booking(p_booking_id)` | vlastník, admin | převod na běžně placenou (řešení kolize): cena = běžná cena pronájmu + příplatky, stav `pending/unpaid`, lhůta k úhradě jako u obnovené rezervace |
| `subscription_create_pending(p_plan, p_billing, p_source, p_language)` | service | založí `pending`, spočítá cenu, kontroluje „žádné jiné aktivní“ a přepínač |
| `subscription_activate(p_id, p_method, p_ref)` | service | `active`, `starts_at = dnes`, `ends_at = starts_at + 12 měsíců − 1 den`, `paid_until` (roční = `ends_at`; měsíční = konec zaplaceného měsíce), událost, e‑mail přes edge |
| `subscription_record_payment(p_id, p_seq, p_amount, p_stripe_invoice, p_pi, p_period_end)` / `subscription_payment_failed(p_id, …)` | service | idempotentně (`stripe_invoice_id`); posune `paid_until`; `suspended` ↔ `active` |
| `subscription_daily()` | cron 1× denně | `pending` starší než `pending_days` → zrušit; `ends_at < dnes` → `ended`; upozornění 30 a 7 dní před koncem; přehled pozastavených obsluze |
| `admin_subscription_*` | admin + audit + událost | přehled, ruční založení (např. hotově), pozastavit / obnovit / ukončit / prodloužit / změnit tarif či parametry jednoho předplatného, uložit tarify a nastavení |

## 3. Triggery
1. **Ochrana vazby** (`BEFORE INSERT OR UPDATE ON bookings`): zákazník nesmí `subscription_id` nastavit ani změnit přímo (appka vkládá řádky sama!) — smí to jen RPC výše (příznak přes `set_config('motogo.subscription_rpc','1',true)`, vzor GUC `motogo.kiosk_return_keep_codes`). Zároveň: u rezervace s `subscription_id` ve stavu `pending/reserved` při změně `start_date/end_date/moto_id` znovu `_subscription_check` (sama sebe vynechá) → `RAISE EXCEPTION 'sub_…'`; a nedovolí klientovi zvednout/snížit `total_price` pod příplatky. Pozor na pořadí s existujícími triggery (`_trg_guard_customer_booking_pricing`, `trg_zz_gear_booking_guard`).
2. **Po vrácení** (`AFTER UPDATE OF status, returned_at, actual_return_date` → `completed`): pro další rezervace téhož předplatného přepočti pauzu ze skutečného dne vrácení (`COALESCE(actual_return_date, returned_at)` v čase Prahy — Velín „Přijmout zpět“ plní jen `returned_at`; noční automatické dokončení zapisuje čas běhu, ne skutečnost → u něj ber `end_date`); kolizi zapiš do `subscription_conflict='pause'`, událost + zpráva zákazníkovi (vlákno zpráv + push + e‑mail) s volbami: přesunout zdarma, zrušit zdarma, převést na placenou. Dřívější vrácení nic nekazí (jen uvolní dřívější termín).
3. **Aktivace roční platby** (`BEFORE/AFTER UPDATE ON shop_orders`, `payment_status → 'paid'` a `subscription_id IS NOT NULL`) → `subscription_activate` + řádek `subscription_payments` (vzor `auto_process_voucher_order`).
4. Zrušení rezervace z předplatného: stávající `cancel_booking_tracked` (vratka se počítá z `total_price` = jen příplatky) — beze změny; uvolní místo v limitu 3.

## 4. Nulová cena a platba rezervace (zásah do `process-payment` — opatrně)
- Místa: aplikace — větev „FREE“ v `process-payment/index.ts` (~ř. 992–1050, `isTrue100`, `confirm_payment(…,'free')`); web — `handleWebBookingCheckout` v `payment-flows.ts` (~138–236, při 0 Kč otevírá Stripe „setup“ ověření karty); spodní hranice ceny `floor-check.ts` (`freeVerifiedByFloor`, `verifiedBookingFloors`), `_shared/free-verify.ts`, `due-verify.ts`.
- Úprava: má‑li rezervace platné `subscription_id` (nastavitelné jen serverem) → cena pronájmu se do spodní hranice počítá jako 0; při celkové částce 0 → rovnou `confirm_payment(p_booking_id, 'subscription')` BEZ ověřování karty (web i appka). Při částce > 0 (příplatky) běžná platba kartou / převodem / kryptem.
- Způsob platby `'subscription'` doplnit do popisků (Velín `bookingConstants.js`, doklady).
- Doklady: `generate-invoice` dnes při `total_price <= 0` zálohovou fakturu a doklad o platbě nevystavuje; ověř `generate_final_invoice_on_complete` (konečná faktura po dokončení) — pro nulovou rezervaci z předplatného nevystavovat nic, s příplatky jen na příplatky.
- Auto‑zrušení nezaplacených (30 min / 4 h) platí i zde (rezervace s příplatky musí být zaplacena).

## 5. Koupě — edge `subscription-checkout` (vyžaduje přihlášení)
Vstup `{plan, billing, pay_method?, asset?, locale, source, consents}`. Kroky: přepínač → zákazník nemá jiné předplatné → `subscription_create_pending` → podle varianty:
- **`annual`**: založ `shop_orders` (položka „Předplatné MotoGo24 {TARIF} — roční“, `product_id NULL`, cena ze serveru, `subscription_id`) cestou, jakou `process-payment` zakládá objednávku poukazu (`handleWebShopCheckout` / `voucher-order.ts`), a vrať platbu: karta = Stripe Checkout / PaymentIntent pro appku (existující cesty `type:'shop'`), `bank` = `bank-shop.ts`, `crypto` = `crypto-shop.ts`. Ověř triggery nad `shop_orders`, které rozpoznávají poukazy podle názvu položky (nesmí se splést), a sklad (`products` se netýká).
- **`monthly`**: Stripe Checkout `mode:'subscription'`, `customer` = `getOrCreateStripeCustomer` (`process-payment/stripe-customer.ts`), `line_items:[{price_data:{currency:'czk', unit_amount: cena×100, recurring:{interval:'month'}, product_data:{name}}, quantity:1}]`, `subscription_data.metadata = {subscription_id, user_id, plan}`, `success_url`/`cancel_url`, `locale`. Vrátí URL (web přesměruje; appka otevře stejně, jako dnes otevírá Stripe stránku pro uložení karty — `manage-payment-methods` akce `setup`, `payment_provider.dart setupNewCard`).
Edge `subscription-portal` → `stripe.billingPortal.sessions.create` (aktualizace karty).

## 6. `webhook-receiver` — nové události (dnes zpracovává jen jednorázové platby)
| Událost Stripe | Akce |
|---|---|
| `checkout.session.completed` s `mode='subscription'` | ulož `stripe_subscription_id`; nastav na Stripe `cancel_at` = začátek + 12 měsíců; `subscription_activate` (první splátku zapíše `invoice.paid`) |
| `invoice.paid` (předplatné) | `subscription_record_payment` (pořadí splátky), vlastní doklad přes `generate-invoice` (položka „Předplatné … splátka n/12“), e‑mail s dokladem |
| `invoice.payment_failed` | `subscription_payment_failed` → `suspended`, e‑mail + push s odkazem na portál; upozornění obsluze |
| `customer.subscription.updated` | srovnání stavu (`past_due` / `active`) |
| `customer.subscription.deleted` | 12 zaplaceno → `ended`; jinak ponech `suspended` + událost „ukončeno Stripe při nedoplatku“ (dluh řeší obsluha) |
Stávající větve `checkout.session.completed` / `payment_intent.succeeded` nesmí předplatné splést s rezervací (rozliš podle `mode` a metadat). Idempotence přes `stripe_invoice_id`.
**Majitel ve Stripe:** přidat události k webhooku; zapnout zákaznický portál jen s „aktualizovat platební metodu“ (bez zrušení); nastavit opakování neúspěšných plateb.

## 7. Doklady, smlouva, e‑maily
- Doklad za každou úhradu (roční 1×, měsíční 12×): nový typ nebo položka v existujícím typu faktury — rozhodni podle `generate-invoice` (typy `shop_final` / `issued`); číslování stávající řadou; bez DPH; vystavitel z `app_settings.company_info`.
- Smlouva o předplatném: nový typ v `document_templates` (`subscription_contract`) + větev v `generate-document` (`resolveDocSlug`, `vars.ts`); text dodá / schválí majitel (provozovatel se ve smluvních textech píše doslova). Souhlas se smlouvou a podmínkami se ukládá k předplatnému (`consent_at`).
- E‑maily (8 jazyků, šablony `email_templates` + záložní texty v kódu): aktivováno (se smlouvou), doklad o splátce, platba se nezdařila, pozastaveno, obnoveno, blíží se konec (30 / 7 dní), skončilo, kolize po pozdním vrácení.

## 8. Dopady na okolní systémy (ověřit a rozhodnout)
- Věrnostní body (`_loyalty_raw_points`, `_loyalty_qualifying_count`): výchozí návrh — rezervace z předplatného se NEpočítají (otázka P4).
- Statistiky a tržby (`velin/src/lib/revenueUtils.js`, Finance): tržby z předplatného jdou přes doklady; výpůjčky za 0 Kč nesmí zkreslit průměry (označit).
- Úpravy rezervace z předplatného (`_apply_booking_changes_core`, `reschedule_booking_free`, `split_booking_moto_swap`, `shorten_booking_with_refund`, přímé úpravy z appky): V1 návrh — povolit bezplatný přesun na jiný termín stejné délky a zrušení; prodloužení / zkrácení / výměnu motorky řešit „zrušit a vytvořit novou“ s jasnou hláškou (plná podpora úprav = další etapa; otázka P4).
- Kiosk, kódy dveří, předávací protokol, SOS: beze změny.
- Ekonomické vyhodnocení (zadání §6): V1 jen ukládá data (běžná cena každé výpůjčky je ve slevě typu `subscription`; skutečné dny a km); přehled ve Velínu jako další etapa.

## 9. Testy
SQL: sada scénářů pravidel (délka, pauza před/po, 3 budoucí, pobočka, platnost, pozastavení, dřívější a pozdní vrácení, souběh dvou rezervací). Deno: webhooky se vzorovými událostmi Stripe (včetně opakovaného doručení), aktivace roční objednávky, nulová rezervace web i appka, pokus klienta podvrhnout `subscription_id` / nulovou cenu. Stripe testovací režim: celý rok „zrychleně“ přes testovací hodiny Stripe.
