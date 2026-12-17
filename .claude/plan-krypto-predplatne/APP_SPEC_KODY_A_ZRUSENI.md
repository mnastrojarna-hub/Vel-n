# Appka — slevový kód / poukaz při koupi předplatného a zrušení nezaplacené objednávky

Zadání pro agenta appky (oba stromy shodně). Backend: návrhy SQL `sql-navrhy/20261218a–e`, edge `subscription-checkout`.
Web dělá totéž v `motogo-web-php/js/subscription-discount.js` (+ háčky v `subscription-buy.js`, `subscription-manage.js`) —
appka má být 1 : 1. Všechno počítá server; appka nic nesčítá ani neodhaduje.

## 0. Kdy co ukázat (bez nasazeného SQL se v appce nic nemění)
| Co | Podmínka |
|---|---|
| pole pro kód v koupi předplatného | `get_subscription_offer` vrátí `discount_codes == true` |
| tlačítko „Zrušit objednávku“ | `get_my_subscription` vrátí `status == 'pending'` a `can_cancel_pending == true` |
| řádek se slevou v „Moje předplatné“ | `get_my_subscription.discount != null` |

Klíč chybí / `false` → prvek se nevykreslí (starší server). Nabídka má navíc `cancel_pending: true` (jen informace, že
server zrušení umí; o tlačítku rozhoduje `can_cancel_pending`).

## 1. Pravidla slevy (majitel 2026-12-17) — text pro zákazníka
- Platí slevové kódy i dárkové poukazy. Kódy a poukazy ze Slevomatu ne (`slevomat_not_allowed`).
- Sleva jen na první období; obnovení za běžnou cenu. Přechodem na vyšší tarif zbývající sleva zaniká.
- Roční platba: sleva se odečte z roční ceny (navíc k roční slevě). Měsíční platba: procento sníží každou splátku
  prvního období; pevná částka / poukaz spotřebuje první splátku, pak druhou… (splátka může být 0 Kč).
- Víc kódů najednou jde (nejvýš jeden procentní → `multiple_percent`).

## 2. Nabídka ceny — RPC `subscription_quote` (přihlášený zákazník, nic nezapisuje)
Parametry: `p_plan` (kód tarifu), `p_billing` (`monthly` | `annual`), `p_pay_channel` (`card` | `bank` | `crypto`; u měsíční
vždy `card`), `p_codes` (pole textů, velká písmena), `p_source` (`app` | `app_ios`).

Úspěch:
```
{ success:true, plan_code, plan_name, billing, pay_channel, currency:'CZK', monthly_price, annual_discount_pct,
  list_price,      // běžná cena období (roční cena / 12 × splátka)
  payments,        // 1 nebo 12
  discount, total, // sleva celkem, cena období po slevě
  first_amount,    // kolik se platí TEĎ (může být 0)
  codes:[{ code, kind:'promo_code'|'voucher', discount_type:'percent'|'fixed', value, amount, per_payment? }],
  schedule:[{ seq, list, discount, rounding, amount }],   // amount = kolik se za splátku zaplatí
  invalid:[] }
```
Neplatný kód: `{ success:false, error:<důvod>, bad_code:<kód>, message:<česká věta>, params?:{min}, invalid:[{code,error,message,min?}], … }`
(+ cena bez neplatných kódů). Appka: kód `bad_code` odebere, ukáže větu podle `error` (tabulka §6) a zeptá se znovu se
zbylými kódy. Při `rate_limited` už ověřené kódy nechá být.

Volat po „Uplatnit“ a znovu při změně tarifu / roční ↔ měsíční / způsobu platby (karta má nejnižší částku 15 Kč, převod
ne). Počítadlo pokusů počítá jen NEPLATNÉ pokusy (10 za hodinu na zákazníka) — opakovaný dotaz s platným kódem nevadí.

## 3. Koupě — edge `subscription-checkout`, `action:'buy'`
Nový nepovinný parametr `codes: [..]` (jen když zákazník kód zadal; jinak ho neposílat). Ostatní beze změny.

Odpověď navíc (jen se slevou): `discount`, `discount_codes`, `schedule`, `total`, `list_first`; `first_amount` je už po slevě.
- **Roční cena celá pokrytá slevou:** `{ success:true, free:true, activated:true, pay_method:'none', subscription_id }` — žádná
  platba, rovnou „Moje předplatné“ (uvítání jako po zaplacení).
- **Karta, první splátky pokryté slevou:** `checkout_url` + `charge_now:false`, `free_installments:<počet>` — zákazník na
  stránce Stripe jen zadá kartu, nic se nestrhne (Stripe to ukáže jako zkušební období do dne první placené splátky).
- **Karta se slevou:** `checkout_url` jako dnes; Stripe ukáže běžnou cenu a slevu na první platbu.
- **Převod / QR, krypto (roční):** objednávka na `first_amount` po slevě, dál jako dnes.

Odmítnutí kódu při koupi (HTTP 409): `{ success:false, error, bad_code, invalid, params? }` — koupě nevznikla; kód
odebrat, ukázat důvod, nechat zákazníka objednat znovu. Starší server: `error:'discount_unsupported'` (kód se nikdy tiše
nezahodí).

## 4. Moje předplatné — `get_my_subscription` (nové klíče)
- `discount`: `null` nebo `{ codes:[…jako v §2], total, period_no, active, consumed_at, list_price, price_after, remaining,
  ended_by_upgrade, schedule }` → řádek „Slevový kód: KÓD · sleva X Kč na první období“; když `active` a `remaining > 0`:
  „Z dalších splátek se ještě odečte X Kč.“; když `ended_by_upgrade`: „Zbývající sleva zanikla přechodem na vyšší tarif.“
- `next_installment_amount`: částka příští splátky (použít místo `monthly_price` u „Další splátka“).
- `first_due`: kolik se platí při dokončení nezaplacené objednávky.
- `can_cancel_pending`: viz §5.
- `subscription_upgrade_quote` vrací navíc `discount_lost` (> 0 → před potvrzením vyššího tarifu napsat: „Přechodem na vyšší
  tarif zaniká zbývající sleva z kódu (X Kč) — další splátky budou za běžnou cenu vyššího tarifu.“).

## 5. Zrušení nezaplacené objednávky
Kde: karta nezaplaceného předplatného v „Moje předplatné“ a upozornění „Máte rozpracovanou objednávku“ v koupi.
Tlačítko „Zrušit objednávku“ → potvrzení („Zrušit nezaplacenou objednávku?“ / „Objednávka předplatného {tarif} se zruší
a nic se nezaplatí. Slevový kód nebo poukaz z této objednávky zůstane k použití. Hned potom si můžete objednat znovu.“ /
„Ano, zrušit objednávku“).

Volání (doporučené): edge `subscription-checkout` `{ action:'cancel_pending', subscription_id }` — zruší i rozdělanou platbu
ve Stripe. (Samotné RPC `subscription_cancel_pending(p_subscription_id)` existuje, ale Stripe neuklidí — nepoužívat přímo.)

Odpověď: `{ success:true, cancelled:true, already:false, subscription_id, number }` (opakované volání `already:true`).
Po úspěchu: zpráva „Objednávka je zrušená. Můžete si vybrat tarif a objednat znovu.“ a zákazník skončí u výběru tarifu.

Odmítnutí:
| `error` | Co ukázat |
|---|---|
| `payment_in_progress` (`params.minutes`, `params.channel`) | „U objednávky právě probíhá platba, proto ji teď zrušit nejde. Pokud platbu nedokončíte, zkuste to znovu za {minutes} min.“ |
| `already_paid` | „Objednávka už je zaplacená — předplatné běží.“ + načíst stav znovu |
| `no_pending` | „Žádnou nezaplacenou objednávku u vás nevidíme — mohla být mezitím zaplacena nebo zrušena.“ + načíst stav |
| `cancel_unsupported` | „Objednávku teď zrušit nejde. Zkuste to později.“ (starší server; tlačítko se ale bez `can_cancel_pending` neukáže) |
| `auth_required` / `unauthenticated` | přihlášení vypršelo — běžný postup appky |

Platba, která dorazí až po zrušení (převod / krypto poslané dřív): platí stejné pravidlo jako po vypršení objednávky —
server předplatné obnoví, pokud tomu nic nebrání; jinak platbu zařadí k vrácení. Appka nic navíc nedělá.

## 6. Důvody odmítnutí kódu (texty = web `lang/subscription/<jazyk>/discount.php`, klíče `sub.ui.e_*`, 8 jazyků)
| `error` | Česky |
|---|---|
| `code_invalid` | Tento kód neexistuje nebo už neplatí. Zkontrolujte prosím, jestli je zadaný správně. |
| `code_expired` | Platnost tohoto kódu už vypršela. |
| `code_not_yet_valid` | Tento kód ještě neplatí. Zkuste ho prosím uplatnit později. |
| `code_exhausted` | Tento kód už byl vyčerpán. |
| `voucher_used` | Tento dárkový poukaz už byl uplatněn. |
| `slevomat_not_allowed` | Kódy a poukazy ze Slevomatu se na předplatné uplatnit nedají — platí jen na půjčení motorky. |
| `not_applicable` | Tento kód platí jen na půjčení vybraných motorek, ne na předplatné. (POZOR: jiný text než `not_applicable` u rezervace) |
| `min_order` (`params.min`) | Tento kód jde uplatnit až od částky {min}. |
| `multiple_percent` | Procentuální slevy nejde sčítat — uplatnit jde jen jeden kód s procentuální slevou. |
| `rate_limited` | Příliš mnoho pokusů o zadání kódu. Zkuste to prosím znovu za hodinu. |
| `discount_unsupported` | Slevový kód teď u předplatného uplatnit nejde. Objednejte prosím bez kódu, nebo to zkuste později. |
| `not_free` | Cena se mezitím změnila a sleva už ji celou nepokryje. Načtěte prosím stránku a objednejte znovu. |

## 7. Vzhled a postup (stejné jako kód u rezervace v appce)
Použít stávající komponentu pole pro slevový kód z rezervace: zaškrtávátko „Mám slevový kód nebo dárkový poukaz“ → pole +
„Uplatnit“ → řádky „Sleva (kód X): −Y Kč“ s „Odebrat“. Pod tím: běžná cena, sleva, cena po slevě; u měsíční platby rozpis
splátek (stejné částky sloučit: „3.–12. splátka: 4 490 Kč“) a „Zaplatíte teď: X Kč“. Poznámka u pole: „Sleva platí na první
období předplatného (12 měsíců). Další období se obnovuje za běžnou cenu. Kódy ze Slevomatu platí jen na půjčení motorky.“
Když je `first_amount == 0`: roční „Sleva pokryje celou cenu — nic neplatíte…“, měsíční „První splátku pokryje sleva. Kartu
zadáte kvůli dalším splátkám — teď se z ní nic nestrhne.“ Tlačítko „Objednat“ nepovolit, dokud neběží ověřená nabídka pro
aktuálně zvolený tarif a způsob platby.
