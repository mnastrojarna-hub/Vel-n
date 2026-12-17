# Předplatné — co je zdarma a proč, důvody odmítnutí (pro web, appku a Velín)

Stav po migracích `20261215b7a–b7d` (zadání majitele 2026-12-17). Server nově vrací vše, z čeho jde zákazníkovi i obsluze
složit srozumitelná věta. Klienti nic nepočítají sami.

## Soubory
- `odmitnuti_kody.json` — úplný strojový seznam odmítnutí (funkce, kód, vracená pole, kdo ho vidí: customer / staff / server),
  vygenerovaný z těl funkcí (`sql-navrhy/gen_refusals.py "<psql připojení>"`), včetně `RAISE EXCEPTION` z triggerů.
- `predplatne_texty_kodu.json` — výchozí česká věta ke každému kódu (`codes`), věty k důvodu storna (`storno_reason`),
  kódy řádků rozpisu (`breakdown_line_codes`) a seznam nových polí (`new_fields_b7`).

## Rozpis ceny (jediný zdroj)
`get_subscription_booking_breakdown(p_booking_id)` — vlastník rezervace i obsluha. Totéž je jako `breakdown` v
`get_my_subscription.bookings[]`, ve výsledku `apply_subscription_to_booking` a provedené `subscription_change_booking`.
Řádky `lines[]`: `rent` (0 Kč, `list_price` pro informaci), `gear` (0 Kč), `extra_days` (placené dny nad limit, `days`,
`limit_days`), `extra_days_waived` (prominuté obsluhou, 0 Kč), `delivery` (není součástí předplatného; `reason`
`tariff_rate` + `km_rate`, `base_fee`), `rounding`. Každý řádek má `reason` a hotovou českou větu `text_cs`; součet
`amount` = `total`. Cizí jazyky: překládat podle `code` + `reason`, `text_cs` je záloha.

## Doprava
- formulář před založením rezervace: `subscription_delivery_quote(p_pickup_fee, p_return_fee)` — vstup je standardní cena
  každé strany, výstup závazná cena sazbou tarifu;
- existující nezaplacená rezervace: `subscription_check_booking(…, p_exclude_booking_id)` → `delivery.amount` je přesně
  částka, kterou zapíše `apply_subscription_to_booking`; `delivery_refusal` říká předem, proč by doprava neprošla.

## Odmítnutí
Kód je v `code` (kontroly) nebo `error` (akce); fakta v `params`. Věta = `predplatne_texty_kodu.json → codes[kód]`
s doplněním `{klíčů}` z `params` / odpovědi. Pravidla tarifu (`sub_*`) nesou vždy `plan_name`, `limit_days`, `pause_days`,
`max_future`, `usable_from`, `valid_until`; neplacení navíc `overdue_since`, `debt_open`. Neznámý kód → obecná věta
`server_error` + kód pro obsluhu.

## Doklady a zprávy (dělá server)
Konečná faktura výpůjčky z předplatného: „… — zdarma v rámci vašeho předplatného (tarif X)“ (0 Kč), „Dny navíc nad limit
tarifu X (limit N dní na výpůjčku): M dní za běžnou denní cenu“, „… — prominuto obsluhou, zdarma“ (0 Kč), „Přistavení /
odvoz motorky — zvýhodněná sazba tarifu X (… Kč + … Kč/km), není součástí předplatného“. Zpráva v aplikaci o úpravě říká,
zda je úprava zdarma v rámci předplatného, nebo za co je doplatek. Dříve vystavené doklady se nemění.

## Co zůstává na klientech / edge
Doklad o platbě (DP) a dobropis vystavuje edge `generate-invoice`, potvrzovací a storno e-maily edge `send-*` — jejich
texty tato migrace nemění. Payload mailu o úpravě nově nese `subscription` a `subscription_plan`.

## Doplněk 20261215b8 — důvod odmítnutí dopravy ještě před založením rezervace
Nové RPC (přihlášený zákazník, volat s pojmenovanými parametry; všechny parametry mají výchozí hodnotu):

```
subscription_delivery_check(
  p_moto_id uuid DEFAULT NULL, p_branch_id uuid DEFAULT NULL,
  p_pickup_delivery boolean DEFAULT false, p_return_delivery boolean DEFAULT false,
  p_pickup_lat double precision DEFAULT NULL, p_pickup_lng double precision DEFAULT NULL,
  p_return_lat double precision DEFAULT NULL, p_return_lng double precision DEFAULT NULL,
  p_pickup_fee numeric DEFAULT NULL, p_return_fee numeric DEFAULT NULL) RETURNS jsonb
```

Vrací `ok`, při odmítnutí `code` (`unauthenticated`, `sub_none`, `sub_not_active`, `moto_not_found`,
`self_service_no_delivery`, `outside_cz`), vždy `delivery_refusal` (`self_service_no_delivery` / `outside_cz` / `null`),
`params` (`plan_name`, `plan_code`, `sub_status`, `branch_type`, `branch_id`, `self_service_delivery`, `cz_only`) a — když
byly předány standardní ceny stran — `amount`, `pickup`, `return`, `standard_amount`, `km_rate`, `base_fee`,
`standard_km_rate`, `standard_base_fee` (stejný výpočet jako `subscription_delivery_quote`). Stejné kódy a pořadí kontrol
jako `apply_subscription_to_booking`. `subscription_check_booking` a `subscription_delivery_quote` se nemění.

Výměna motorky u běžné rezervace (`split_booking_moto_swap`): zákazníkův ostrý běh s doplatkem nad hranici vrátí
`{success:false, error:'payment_required', net, threshold}` a nic nezmění — věta v `codes.payment_required`.
