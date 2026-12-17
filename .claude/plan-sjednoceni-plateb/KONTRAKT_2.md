# Sjednocení plateb — KONTRAKT (část 2: kódy a poukazy, firemní údaje, AI agenti, nasazení)

## 6. Kódy a poukazy: „všechna políčka berou obojí“

Jedno pole „Slevový kód nebo dárkový poukaz“, víc kódů najednou, vyhodnocuje VŽDY server. Co které pole bere,
hlásí `get_payment_capabilities().codes` (KONTRAKT §1).

| Kde | Slevový kód | Dárkový poukaz | Slevomat | Jak |
|---|---|---|---|---|
| Rezervace motorky (web, appka) | ano | ano | ano | beze změny |
| Výpůjčka výbavy — web | ano | ano | ne | beze změny |
| Výpůjčka výbavy — appka | **nově** | ano | ne | appka pošle `p_codes` místo `p_voucher_code` (`quote_gear_booking`, `create_web_gear_booking` to umí dnes; bez SQL) |
| E-shop — appka | ano | **nově** | ne | `create_shop_order(p_promo_code)` — kódy oddělené čárkou jako dnes; poukaz přijme po zapnutí `checkout_parity_app` [SQL g] |
| E-shop — web | **nově** | **nově** | ne | `quote_shop_discount(p_base, p_codes)` (náhled) a `set_shop_order_codes(p_order_id, p_codes)` hned po `create_web_shop_order`, před platbou [SQL g] |
| Koupě poukazu — web | ano | ne | ne | beze změny (`quote_web_voucher_order`) |
| Koupě poukazu — appka | **nově** | ne | ne | `create_shop_order` po zapnutí přepínače; po slevě musí zbýt ≥ 15 Kč (jako web) [SQL g] |
| Předplatné (web, appka) | ano | ano | **ne** | hotovo (`20261218a–e`) |
| Doplatek úpravy, „přidat kus“ | ne | ne | ne | pole dnes není nikde (OTAZKY 4) |

Pravidla [SQL g]:
- Poukaz se uplatní **celý** (zbytek hodnoty propadá) — jako u rezervace a předplatného. Jako uplatněný se označí
  až při zaplacení objednávky (`vouchers.redeemed_order_id`); mezitím ho drží nezaplacená objednávka po dobu
  lhůty (`voucher_in_use`).
- Objednávka celá pokrytá slevou se potvrdí hned bez platby (`auto_confirmed: true`) — jako dnes v appce.
- Zbude-li k platbě 0 < částka < 15 Kč → `below_minimum` (karta méně neumí).
- Dárkovým poukazem nejde koupit jiný poukaz; Slevomat jen na půjčení motorky (OTAZKY 1, 2 — napevno, dokud
  majitel neřekne jinak).
- Chyby mají jednotný tvar `{error, code, message}`: `code_invalid`, `voucher_not_allowed`, `slevomat_not_allowed`,
  `voucher_in_use`, `multiple_percent`, `min_order`, `below_minimum`, `rate_limited`, `codes_not_available`.
  Klient ukazuje `message`.

## 7. Firemní údaje (faktura na firmu)

Doklady berou odběratele z **profilu zákazníka** (`generate-invoice`: rezervace, e-shop i doklady předplatného),
u objednávky navíc ze sloupců objednávky. Smlouvy (nájemní, o předplatném) zůstávají na fyzickou osobu.

| Kde | Volání | Pozn. |
|---|---|---|
| Přihlášený zákazník — předplatné (web i appka), rezervace motorky v appce, e-shop a poukaz v appce | `get_my_billing_company()` → předvyplnění; `set_my_billing_company(p_company_name, p_ico, p_dic, p_company_address, p_clear)` před platbou [SQL f] | prázdné hodnoty nepřepisují; `p_clear: true` údaje smaže |
| Rezervace motorky a výbava na webu, výbava v appce | beze změny (`set_web_booking_company`, parametry objednávky výbavy) | |
| Nepřihlášený e-shop na webu | `set_shop_order_company(p_order_id, p_company_name, p_ico, p_dic)` hned po založení objednávky [SQL f] | do 2 h od založení, jen nezaplacená |
| Koupě poukazu na webu | beze změny | |

- Údaje v profilu platí pro **všechny další doklady** zákazníka (i pro pravidelné doklady měsíčního předplatného)
  — proto formulář ukazuje uložené údaje a volbu „Fakturovat na firmu“ jde vypnout (`p_clear`).
- Nabídka předplatného `get_subscription_offer(p_source)` nově vrací **`company_invoice`** (`true` / `false` podle
  přepínače `checkout_parity_<kanál>`) a celé `pay_capabilities` [SQL f]. Pracovní název `company_invoice`
  **potvrzuji** — beze změny, adaptér agentů (`topic-subscription-company.ts`) ho už čte.
- Už vystavené doklady se nepřepisují.

## 8. Co potřebují AI agenti

Agenti dnes drží v kódu konstanty, protože je server nevracel. Po [SQL a, b, f] je vše v odpovědích serveru:

1. **Dostupnost převodu podle kanálu** (`payment-facts.ts` `bankTransferFor()`): číst
   `get_payment_capabilities(source).bank_transfer.enabled` (+ klíče podle druhu platby). Web = vždy `true`;
   appka / iOS = `false`, dokud majitel nezapne přepínač po vydání verze. Stará appka, která QR neumí, od serveru
   platební údaje nedostane (edge je vydá jen na výslovnou žádost nové appky).
2. **Lhůty** (`BANK_DEADLINES`, `due_hours: qr.due_hours || 4`, výpočet `qr_requested_at + konstanta`):
   - obecně: `get_payment_capabilities(source).hold` → `booking_minutes`, `change_minutes`, `order_minutes`
     (po sjednocení tři stejná čísla; před ním dnešní 240 / 60 / 10080, appka bez okna 30);
   - konkrétní rezervace: skutečný konec vrací `booking_pay_window(p_booking_id)` → `expires_at`, `expired`
     (volat servisním klíčem bez `p_source` = jen čtení; platí pro web i appku, kartu i QR); na řádku je
     `bookings.pay_hold_until`, pokud okno existuje;
   - konkrétní požadavek: `bank_payment_requests.expires_at` (už dnes);
   - při založení QR: `set_booking_qr_payment` vrací `hold_minutes` a `expires_at` (`due_hours` zůstává kvůli
     starému kódu).
3. **Kódy u výbavy v appce** (`APP_GEAR_PROMO_CODES = false`): číst
   `get_payment_capabilities(source).codes.gear.promo`.
4. **Faktura na firmu u předplatného**: `get_subscription_offer(source).company_invoice` (potvrzený název);
   pro ostatní druhy nákupu `get_payment_capabilities(source).company_invoice.<druh>`.
5. **E-mail „nedokončená“ z appky a roční předplatné převodem / kryptem v appce**:
   `get_payment_capabilities(source).abandoned_email` a `.bank_transfer.subscription_annual` /
   `.subscription_payment` / `.subscription_monthly`. Krypto podle druhu platby server zatím nevrací — návrh pro
   fázi 2: do `get_crypto_payment_options` přidat stejný blok `kinds` (dnešní pravda: krypto jde všude kromě
   měsíčního předplatného, přistavení z předplatného a SOS).
6. Nástroj agentů `get_payment_options` by měl vracet způsoby **podle druhu platby** (`booking`, `gear`, `change`,
   `shop`, `voucher`, `subscription_annual`, `subscription_monthly`) — data k tomu jsou v bodech 1–5.

Dokud SQL není nasazené, RPC neexistují → agenti zůstávají u dnešních konstant (čtení musí tolerovat chybějící
RPC, jak už dělají).

## 9. Krypto — co zbývá sjednotit (fáze 2)

Krypto je v appce u všech druhů plateb, kde je na webu. Jediný rozdíl: rezervaci z appky drží nejvýš 30 min od
první žádosti (pravidlo H5 v `create_crypto_payment_request`), web 180 min (`crypto_payments.quote_minutes_booking`).
Návrh: u rezervace s vyžádaným oknem (`pay_hold_until`) H5 nepoužít a držet do konce okna. Je to zásah do funkce
z `20261214d7`, proto ho nenavrhuji naslepo — připravím jako `20261219h` po schválení tohoto kontraktu.

## 10. Pořadí nasazení (aby žádný mezistav nelhal)

1. **SQL a–g** (po „ano“ majitele). Nic se nezmění: lhůty dnešní, přepínače vypnuté, dnešní edge funkce fungují
   dál (`set_booking_qr_payment` má druhý parametr s výchozí hodnotou).
2. **Edge funkce + Velín** (fáze 2): `qr-payment` (appka, matice `qr`, texty z `expires_at`), `process-payment`
   (převod pro appku), `_shared/bank-request.ts`, e-mailové texty, AI agenti; Velín: pole lhůty ve Finance →
   Banka, **odstranit `autoCancelStale`** (`ROZBOR.md` §5), šablony e-mailů s `{{deadline}}`.
3. **Web** (nahrát): texty lhůt ze serveru, stránka `/app/*` + AASA, kódy a firemní údaje v e-shopu, firemní údaje
   u předplatného.
4. **Zapnout jednotnou lhůtu** 180 min ve Velínu (nebo krokem `admin_set_payment_hold(180)`), poté
   `checkout_parity_web`.
5. **Appka** (build obou stromů) → vydání → zvednutí povinné verze → `bank_payments_app`, `checkout_parity_app`;
   po schválení Applem `…_app_ios`.

Po každé SQL změně doplnit `SUPABASE_BACKEND_STATE_1–6.md` (nový sloupec `bookings.pay_hold_until`,
`vouchers.redeemed_order_id`, nové RPC, přepínače, nastavení `payment_hold`).
