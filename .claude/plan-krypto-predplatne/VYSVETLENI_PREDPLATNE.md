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
