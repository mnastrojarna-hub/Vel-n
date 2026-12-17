# P2b — Předplatné: edge funkce, Stripe, platby, doklady, výpočty

Platí README: každá změna edge funkcí musí být v každém commitu bezpečně nasaditelná (bez SQL části = dnešní chování; detekuj existenci tabulky / RPC). Importy ve stylu repa (`https://esm.sh/...`). Rozhraní Stripe pro předplatné si před psaním OVĚŘ v aktuální dokumentaci Stripe (repo ho dosud nepoužívá) — názvy parametrů níže ber jako vodítko, ne jako jistotu.

## 1. Nové edge funkce
**`subscription-checkout`** (vyžaduje přihlášení; `verify_jwt` dle vzoru `process-payment` v `config.toml`). Vstup `{plan, billing, pay_method?, asset?, locale, source, consents:{contract, terms, early_start}}` (`early_start` je NEPOVINNÝ — P1 R20). Kroky: přepínač pro `source` → `subscription_create_pending` → 
- **roční převodem / kryptem** (`pay_channel` `bank` / `crypto`): založ `shop_orders` (položka „MotoGo24 Předplatné {TARIF} — roční“, cena ze serveru, `subscription_id`, `subscription_purpose='annual'`) stejnou cestou, jakou vzniká objednávka poukazu (`process-payment/voucher-order.ts`, `handleWebShopCheckout`), a vrať platbu `bank` (`bank-shop.ts`) nebo `crypto` (`crypto-shop.ts` z části K; není‑li část K nasazená, volbu nenabízej).
- **kartou — měsíčně i ročně** (`pay_channel='card'`): Stripe Checkout `mode:'subscription'`, zákazník přes `getOrCreateStripeCustomer` (`process-payment/stripe-customer.ts`), jedna položka v CZK s intervalem měsíc (měsíční cena) nebo rok (roční cena po slevě) — karta se uloží a další období se strhne samo, `subscription_data.metadata = {subscription_id, user_id, plan}`, `success_url` / `cancel_url`, jazyk. Vrací URL (web přesměruje; appka otevře stejně jako stránku pro uložení karty — `manage-payment-methods` akce `setup`, `payment_provider.dart` `setupNewCard`).
**`subscription-manage`** (přihlášený vlastník; akce): `status` · `set_auto_renew` · `set_next_plan` · `upgrade_quote` · `upgrade` (platba kartou, měsíční i roční: změna ceny ve Stripe s okamžitým vyúčtováním rozdílu, která se uplatní JEN při úspěšné platbě; roční převodem / kryptem: objednávka `upgrade` → QR / krypto / karta) · `start_now` (dodatečný souhlas „chci čerpat hned“) · `withdraw_quote` · `withdraw` · `portal` (Stripe zákaznický portál — aktualizace karty) · `pay_due` (úhrada dlužných splátek: po změně karty zaplať všechny otevřené doklady Stripe; záloha = odkaz na stránku dokladu Stripe) · `pay_accelerated` (objednávka `accelerated` → karta / QR) · `renewal_pay` (roční převodem / kryptem: objednávka `renewal`) · `switch_to_monthly` (pro další období: Stripe Checkout se začátkem strhávání v den nového období).
**`subscription-cron`** (jen servisní klíč): provádí to, co `subscription_tick()` nesmí z databáze — e‑maily, zrušení / úpravy ve Stripe (zastavení po zesplatnění, `cancel_at` při vypnutém obnovení, cena pro nové období bez dorovnání), opakované pokusy o přílohy.
**`send-subscription-email`** (admin / service; vzor `send-order-email`): šablony P6, přílohy (doklad, smlouva, dodatek), log odeslání, idempotence.

## 2. `webhook-receiver` — nové události
Stávající větve (`checkout.session.completed`, `payment_intent.succeeded`, …) nesmí předplatné splést s rezervací ani objednávkou: rozliš podle `mode` relace a metadat; nové zpracování dej do nového souboru `webhook-receiver/subscription-events.ts`.
| Událost | Akce |
|---|---|
| `checkout.session.completed`, `mode='subscription'` | ulož `stripe_subscription_id`, `contract_at`; aktivace proběhne až s první zaplacenou splátkou |
| `invoice.paid` (doklad předplatného) | `subscription_record_payment`; první platba (splátka nebo roční cena) → `subscription_activate` + e‑mail `subscription_confirmed` (doklad + smlouva); další splátka → doklad + `subscription_payment_receipt`; první platba nového období (roční cena i první splátka) → `subscription_renew` + doklad + `subscription_renewed`; doklad z upgradu → `subscription_apply_upgrade` |
| `invoice.payment_failed` | splátka uvnitř období → `subscription_payment_failed` + 1. upomínka (jen při prvním neúspěchu daného dokladu); první platba nového období → `subscription_renewal_failed` a lhůta 3 dnů (žádná časová osa neplacení) |
| `customer.subscription.updated` | srovnání stavu (`past_due` ↔ `active`) |
| `customer.subscription.deleted` | je‑li to naše zastavení (zesplatnění, konec, odstoupení) → nic; jinak událost + upozornění obsluze |
Idempotence přes `stripe_invoice_id`; pořadí událostí není zaručené (aktivace musí snést `invoice.paid` před `checkout.session.completed`).
**Majitel ve Stripe (krok před P‑2):** přidat tyto události k webhooku; zapnout zákaznický portál jen s „aktualizovat platební metodu“ (bez zrušení a změny tarifu); nastavení neúspěšných plateb: opakované pokusy na nejdelší nabízenou dobu a po jejich vyčerpání předplatné NEZRUŠIT (nechat „po splatnosti“) — časovou osu řídí náš systém; vypnout e‑maily Stripe zákazníkům o neúspěšné platbě (posíláme vlastní).

## 3. `process-payment` (opatrně — ostrá platební funkce)
1. **Nulová výpůjčka z předplatného.** Větev „zdarma“ v `index.ts` (~ř. 992–1050, `isTrue100`, `confirm_payment(…,'free')`), `floor-check.ts` (`freeVerifiedByFloor`, `verifiedBookingFloors`), `_shared/free-verify.ts`, `due-verify.ts`: má‑li rezervace `subscription_id` (nastavitelné jen serverem, P2 §3) → nájem i doplňky výbavy se do spodní hranice ceny počítají jako 0; při celkové částce 0 → `confirm_payment(p_booking_id, 'subscription')`; dál STEJNÉ dokončení jako u dnešní rezervace zdarma (e‑maily, dokumenty, kódy).
2. **Web:** `handleWebBookingCheckout` v `payment-flows.ts` (~138–236) dnes u nulové rezervace otevírá Stripe „setup“ (ověření karty). U výpůjčky z předplatného ověření přeskoč a proveď to, co se dnes stane PO úspěšném ověření karty.
3. **Doprava se slevou pro předplatitele** (P9): u výpůjčky z předplatného je k úhradě jen doprava po slevě; u běžně placené rezervace předplatitele běžná cena s dopravou po slevě. Částku bere `process-payment` z řádku rezervace PO serverovém přepočtu (`apply_subscriber_delivery`); ověř, že žádná kontrola částky nepočítá s dopravou 40 Kč/km (`due-verify.ts` dopravu jen přičítá).
4. **Typ `extension`** pro rezervaci se `subscription_id`: změna JEN místa / přistavení → povolit dnešní cestou (doplatek za dopravu, P10 §1.3); změna termínu nebo motorky → odmítni `sub_no_payment_needed` (jdou bez doplatku přes `subscription_change_booking` / `subscription_swap_moto`).
5. **Objednávka předplatného** (`type:'shop'` s `subscription_id`): částku ber z řádku objednávky (klientovi nevěř), žádné slevové kódy, žádná doprava.
Způsob platby `subscription` doplň do popisků (Velín `bookingConstants.js`, šablona dokladu, `process-refund` — rezervace s touto metodou nemá co vracet).

## 4. Doklady, smlouva, dokumenty
- **Doklad za každou platbu předplatného** (první / další splátka, roční, obnovení, doplatek upgradu, zesplatněná částka): přes `generate-invoice` ve stejné číselné řadě a podobě jako dnešní doklady e‑shopu (rozhodni podle kódu: `shop_final` / `issued`); položka „MotoGo24 Předplatné {TARIF} — splátka n/12 (období od–do)“; bez DPH; vystavitel z `app_settings.company_info`. Vratka při odstoupení = opravný doklad (dědí vystavitele).
- **Výpůjčka za 0 Kč:** žádná zálohová ani konečná faktura (`generate-invoice` při `total_price <= 0` nevystavuje; ověř `generate_final_invoice_on_complete`); s placeným přistavením doklad jen na přistavení. Nájemní smlouva a předávací protokol beze změny; v cenové části řádek „Hrazeno předplatným {TARIF}“ a cena 0 Kč (`generate-document/vars.ts`).
- **Smlouva o předplatném:** `document_templates.type='subscription_contract'` (text P5a + P5b), větev v `generate-document` (`resolveDocSlug`, proměnné P5b §B, zařadit mezi právní dokumenty bez záložního textu — `LEGAL_SLUGS`); uložit ke zákazníkovi (Velín → zákazník → dokumenty) a přiložit k e‑mailu. Dodatek při upgradu `subscription_amendment`.
- Veřejný náhled smlouvy před koupí: stejná šablona s parametry zvoleného tarifu (web `/podminky-predplatneho?tarif=…`), aby zákazník viděl přesně to, co uzavírá.

## 5. Výpočet doplatku při přechodu na vyšší tarif
`D` = dnů od dneška do `ends_at` včetně; `N` = dnů období.
- Roční převodem / kryptem: `doplatek = round((roční_cena_nový − zaplacená_cena_období) × D / N)`; nová roční cena z aktuálního ceníku se stejnou slevou.
- Kartou (měsíční i roční): Stripe vyúčtuje poměrný rozdíl za zbytek zaplaceného měsíce / roku a od další platby novou cenu; náš záznam = částka z dokladu Stripe. Změna se nesmí projevit, když platba neprojde.
- Po zaplacení: nová kopie parametrů (`plan_code`, délka, pauza, pobočky, cena), `ends_at` beze změny, dodatek + e‑mail `subscription_upgraded`. Při dluhu (`overdue_since`) upgrade nenabízej.

## 6. Výpočet při odstoupení do 14 dnů
Bez souhlasu „chci čerpat hned“ (`early_start_at IS NULL`) se vrací VŠE. Se souhlasem: `U` = dnů ode dne souhlasu do dne odstoupení včetně (probíhá‑li výpůjčka, do jejího plánovaného konce); `poměrná_část = round(cena_období × U / N)`; `vratka = zaplaceno − poměrná_část` (nejméně 0; u měsíční platby typicky část první splátky).
- Karta: vratka přes Stripe na původní platbu (více plateb → od nejnovější); selže → `subscription_refunds.status='failed'` + úkol obsluze.
- Převod: zákazník zadá číslo účtu → `pending` → obsluha odešle a potvrdí ve Velínu.
- Krypto: stejný postup jako vratka krypto platby z části K (zákazník zadá adresu, obsluha pošle ručně; množství = vracená část původního množství).
- Měsíční: Stripe předplatné ihned ukončit. Vždy: opravný doklad, e‑mail `subscription_withdrawn`, zrušení budoucích výpůjček, otevřené vratky do jednotného přehledu vratek (`admin_open_refunds()` z K4 rozšiř o druh `subscription`).

## 7. Zesplatnění a pohledávky
Den 60: `defaulted`, `subscription_debts` (`accelerated`) = součet zbývajících splátek období (včetně už neuhrazených), splatnost +15 dnů; Stripe předplatné zastavit (ať dál nezkouší strhávat); e‑mail `subscription_accelerated` s platebními údaji a QR ze serveru (objednávka `accelerated` má VS a páruje ji `fio-sync` jako každou objednávku e‑shopu). Úhrada → `active` do konce období, `auto_renew=false` (obnovení si zákazník může zapnout sám; při zapnutí u měsíční platby nové zadání karty). Odepsání pohledávky jen obsluhou. Neúspěšná první platba NOVÉHO období (roční cena nebo první splátka po obnovení) pohledávku NEZAKLÁDÁ: 3 dny pokusů a upozornění (`subscription_renewal_failed` — změna karty, přechod na měsíční platbu), pak konec smlouvy a zastavení Stripe.

## 8. Testy (Deno + Stripe testovací režim)
Vzorové události webhooku (včetně dvojího doručení a prohozeného pořadí); aktivace roční objednávky kartou / převodem / kryptem; nulová výpůjčka web i appka bez karty; pokus zaplatit `extension` u výpůjčky z předplatného; upgrade roční i měsíční (i s neúspěšnou platbou); odstoupení s vratkou na kartu; celý rok zrychleně přes testovací hodiny Stripe: 12 splátek → obnovení → 13. splátka; obnovení kartou (roční i měsíční): úspěšné stržení → nové období; neúspěšné → po 3 dnech konec bez pohledávky; neúspěšná splátka → 30 → 60 dnů; vypnuté obnovení → konec bez 13. splátky. Regrese: běžná rezervace, poukaz, e‑shop, doplatek úpravy — výsledky shodné s dneškem.
