# P13 — Rozhodnutí majitele 2026-12-14 (odpoledne) + doplněk kontraktu

Má přednost před P1–P12 tam, kde se liší. Kontrakt níže je ZÁVAZNÝ pro SQL, edge, Velín, web i appku
(názvy akcí, RPC, klíčů a kódů chyb se nemění bez zápisu sem).

## A. Rozhodnutí majitele (doslovný smysl)

A1. **Storno 100 % pro předplatitele.** Zákazník s placeným tarifem (kterýkoli tarif) může rezervaci
   stornovat / zkrátit se 100% vratkou kdykoli, dokud rezervace NENÍ aktivní (i ráno v den začátku).
   Storno pásma se na něj nevztahují. Platí pro: (a) každou výpůjčku z předplatného (dny navíc, přistavení),
   (b) i běžně placenou rezervaci motorky zákazníka, který má v okamžiku storna předplatné ve stavu `active`
   (zaplacené, ne `suspended` / `defaulted`). Neplatí pro e-shop, poukazy, výpůjčku jen výbavy (`booking_kind='gear'`).
   Aktivní (převzatá) rezervace = dnešní pravidla beze změny.
A2. **Pozdní platba ukončeného předplatného se NEVRACÍ — předplatné se OBNOVÍ.** Vratka jen tam, kde obnovit
   nejde (viz C2).
A3. **Vyšší tarif platí okamžitě** (potvrzeno, beze změny).
A4. **Přechod roční → měsíční platba** musí existovat: zákazník sám (web, appka) i obsluha ručně ve Velínu.
A5. **Všechny jednorázové platby jdou kartou, QR / převodem i kryptoměnou** (web: všechny tři; appka: karta +
   krypto, převod přes web jako dnes): koupě roční, obnovení, dny navíc, vyšší tarif, dlužné splátky, zesplatnění.
   Pravidelná MĚSÍČNÍ splátka zůstává kartou (R9); dlužnou splátku lze doplatit i QR / kryptem.
A6. **Smlouva o předplatném**: prozatímní text (P5a + P5b) jde do `document_templates`, potvrzení koupě chodí
   VŽDY se smlouvou (PDF), text je upravitelný ve Velínu; advokát ho schválí později. Nájemní smlouva
   u výpůjčky z předplatného má úpravu ceny („hrazeno předplatným“, dny navíc, přistavení) — R18.
A7. **Nic nesmí uvíznout**: každý stav má cestu dál (zákazník samoobslužně, obsluha ručně ve Velínu), žádná platba
   se neztratí, opakované doručení / souběh nic nezdvojí.
A8. **Výměna motorky** — majitel chce vysvětlení, chování viz C5.

## B. Doplněk kontraktu — zákazník

B1. `get_my_subscription` přidává: `free_cancel` (bool, A1), `can_switch_monthly` (bool: roční, běží, obnovení
    zapnuté nebo zapnutelné, další období ještě není měsíční kartou), `next_pay_channel` ('card' | NULL).
B2. `get_booking_cancel_terms(p_booking_id uuid)` (Z vlastník, A admin) → `{success, refund_pct, free_cancel,
    reason:'subscriber'|'bands', refund_amount}` — jediný zdroj procenta storna pro web / appku / Velín u náhledu
    storna a zkrácení. Chybí-li RPC → klient počítá jako dnes.
B3. Edge `subscription-checkout` — nová akce `switch_monthly` `{locale, origin, source, success_url?, cancel_url?}`
    → `{success, checkout_url}`; karta se zadá hned, první splátka se strhne první den dalšího období, po dokončení
    je `next_billing='monthly'`, `next_pay_channel='card'`. Chyby: `not_annual`, `already_monthly`, `wrong_status`,
    `sub_payment_overdue`, `sub_none`.
B4. Dny navíc (`process-payment`, `type:'subscription_extra'`, `change:{_sub_change|_sub_swap, _base?, new_total?}`)
    přijímá `pay_method:'card'|'bank'|'crypto'` stejně jako doplatek běžné úpravy (web QR přes
    `bank_payment_requests`, krypto přes `crypto-change`); změnu zapíše VÝHRADNĚ server po připsání platby.
B5. `subscription-checkout` akce `pay` a `upgrade` přijímají `pay_method:'card'|'bank'|'crypto'` vždy (i když
    předplatné běží na kartě): `bank` / `crypto` = objednávka (`subscription_create_order`), odpověď jako u `buy`.

## C. Doplněk kontraktu — server

C1. Storno: jeden pomocník `_sub_free_cancel(p_booking bookings) → boolean` použitý VŠUDE, kde se počítá procento
    vratky neaktivní rezervace (storno, zkrácení, levnější motorka, zrušení přistavení). Do `modification_history`
    / auditu zapsat `free_cancel:true`.
C2. Pozdní platba (`subscription_record_payment`, objednávka, doklad Stripe) k předplatnému, které už neběží:
    obnovit (`revived:true`, událost `revived`, e-mail `subscription_revived`) — běží-li původní období, pokračuje
    v něm (doplatí se dluh); jinak nové 12měsíční období ode dne platby se stejným tarifem a AKTUÁLNÍ cenou tarifu
    (rozdíl proti zaplacené částce → pohledávka / přeplatek do vratky, nikdy tiše). Neobnovuje se a platba jde do
    `subscription_refunds` jen když: zákazník je blokovaný, odstoupil do 14 dnů, předplatné zrušila obsluha,
    má jiné běžící předplatné, nebo tarif už neexistuje. Odmítnutí `sub_not_revived` se propisuje až ke klientovi.
C3. Velín — nové admin RPC (všechny přes `_sub_admin_guard`, audit + povinná poznámka):
    - `admin_subscription_set_billing(p_id uuid, p_billing text, p_note text)` → `{success, next_billing,
      needs_card}`; `monthly` u nekaretního předplatného pošle zákazníkovi e-mail `subscription_switch_monthly`
      s odkazem na zadání karty (B3).
    - `admin_subscription_mark_paid(p_id uuid, p_what text, p_amount numeric, p_method text, p_note text)`
      — `p_what` ∈ `debt:<uuid>` | `renewal` | `installment` | `purchase`; `p_method` ∈ cash | bank | card | crypto;
      vede STEJNOU cestou jako skutečná platba (`subscription_record_payment`), vystaví doklad.
    - `admin_create_subscription_booking(p_user uuid, p_moto uuid, p_start date, p_end date, p_fields jsonb,
      p_override boolean, p_note text)` → `{success, booking_id, overridden[]}` — bez mezistavu „čekající
      nezaplacená“, bez e-mailu o nezaplacené rezervaci; `p_override` jen s poznámkou.
    - `admin_subscription_resend(p_id uuid, p_what text)` — `contract` | `confirmation` | `payment_request`.
C4. Souběh: `subscription-cron` a `subscription_tick` nesmí běžet dvakrát naráz (advisory lock / `SKIP LOCKED`),
    každý e-mail a každá platba idempotentně (klíč události).
C5. Výměna motorky u rozjeté výpůjčky (rozdělení na část A a B): část A končí den před výměnou na pobočce výměny,
    část B začíná v den výměny. Sjednaný ODVOZ na konci výpůjčky (adresa, poplatek) se přenáší na část B (konec
    celé výpůjčky), nesmí se ztratit ani účtovat dvakrát. Přistavení nové motorky na adresu se NEzakládá samo —
    zákazník si ho přidá v úpravě části B (sazba předplatitele). Ověřit proti živé výměně (`p09c`) a popsat.
C6. Kódy dveří / kiosk: výpůjčka podmíněná zaplacením dalšího období nedostane kódy, dokud podmínka trvá.
C7. `handover_prefill` (P9b): tvar `{form:{checks,damage,notes,mileage,accessories}, mileage, signed_at, by}`;
    zapisuje `submit-handover-protocol` (mode `kiosk_prefill`), Velín ho čte (`protocolPrefill.js`).

## D. Hotovo v této vlně musí být i (seznam nedodělků z 2026-12-14)
`sub_not_revived` → C2 · `process-refund` spodní hranice u výpůjčky z předplatného (P11a 3.11) · texty storno
e-mailu u předplatného (P11b 4.2) · AI / veřejné API (P11a 2.9) · Analýza: výpůjčky za 0 Kč mimo průměry ·
zvonek vratek počítá i vratky předplatného · odkaz na Finance → Krypto · CMS klíče textů `/predplatne` a
`cryptopay.*` · web: dny navíc QR + krypto, platba dnů navíc už při zakládání rezervace přes limit ·
appka: totéž (karta + krypto), úprava termínu a místa v jednom kroku, pokud to server dovolí.

## E. Rozhraní SQL ↔ edge pro novinky (závazné názvy)
E1. `subscription_bind_card(p_id uuid, p_stripe_customer text, p_stripe_subscription text)` (jen S) →
    `{success, next_billing:'monthly', next_pay_channel:'card'}`. Volá `webhook-receiver` po dokončení Stripe
    Checkout s `metadata.purpose='switch_monthly'` (Stripe předplatné založené s `trial_end` = konec období,
    první `invoice.paid` přijde první den nového období = první splátka nového období). Při přechodu období se
    `next_pay_channel='card'` propíše do `pay_channel`, `billing='monthly'`.
E2. `subscription_record_payment` vrací navíc `revived` (bool); odmítnutí `{success:false, error:'sub_not_revived',
    code, refund_id}`.
E3. `admin_subscription_resend` jen zapíše událost (`resend_contract` | `resend_confirmation` |
    `resend_payment_request`) — e-mail pošle `subscription-cron` jako každou jinou událost.
E4. Nové e-mailové šablony (`email_templates`, 8 jazyků v edge textech): `subscription_revived`,
    `subscription_switch_monthly` — SQL v `sql-navrhy/p16b_email_templates_2.sql` (píše agent edge).
E5. Smluvní šablony `document_templates` typ `subscription_contract`, `subscription_amendment` + úprava nájemní
    smlouvy pro výpůjčku z předplatného — SQL v `sql-navrhy/p17_smlouvy.sql` (píše agent edge, text z P5a/P5b,
    provozovatel doslova, ne přes `{{company_*}}`); případný CHECK na `document_templates.type` řeší tamtéž.
E6. Kdo potřebuje další funkci / klíč mimo tento dokument, DOPÍŠE ho do oddílu F tohoto souboru ve svém worktree
    a uvede to v závěrečné zprávě.

## F. Dodatečně doplněná rozhraní

### F-web (doplnil agent webu, kolo 2, 2026-12-14)
Web tyto klíče ČTE, pokud přijdou; chybí-li, příslušný prvek se neukáže a web se chová jako dosud (nic z toho
není podmínkou nasazení webu). Server je doplní, aby šlo splnit A2 / A7 i u zákazníka.

F1. `get_my_subscription` — předplatné běží (`has_subscription:true`): `revived_at` (timestamptz | NULL) = kdy
    bylo předplatné obnoveno pozdní platbou (C2). Web do 30 dnů ukáže „Předplatné jsme obnovili, platí do …“.
F2. `get_my_subscription` — předplatné neběží (`has_subscription:false`), objekt `last`:
    - `last.id` (uuid ukončeného předplatného),
    - `last.open_orders[]` `{order_id, order_number, purpose, amount}` — nezaplacené objednávky (QR / krypto)
      k ukončenému předplatnému; web je nabídne k zaplacení (stejný tvar jako `open_orders` u běžícího),
    - `last.revive` `{purpose, amount}` — čím lze ukončené předplatné obnovit (purpose pro
      `subscription_create_order`: `installments` | `accelerated` | `renewal`); web ukáže „Zaplatit a obnovit“
      a založí objednávku `subscription_create_order(p_id:=last.id, p_purpose:=last.revive.purpose,
      p_plan:=NULL, p_payment_method:='bank'|'crypto')` — RPC proto musí přijmout i předplatné, které už
      neběží (dnes `wrong_status`). Nejde-li obnovit (C2 výjimky), klíč `revive` nepřijde,
    - `last.not_revived` `{refund_amount}` — poslední pozdní platba obnovit nešla a jde do vratky (C2);
      web ukáže vysvětlení + částku vratky, tlačítka „Koupit předplatné“ / „Rezervovat za běžnou cenu“.
F3. `subscription_create_order`, `subscription-checkout` (`pay`) a `process-payment` (`type:'shop'` u objednávky
    předplatného), když předplatné obnovit nejde: `{success:false, error|code:'sub_not_revived'}` — web má text
    + tlačítka (koupit nové / běžná cena).
F4. `subscription_check_booking` při `sub_too_long` MUSÍ poslat `params {max_days, extra_days, extra_price}`
    (P12b to tak popisuje) — bez nich web tlačítko „Doplatit {n} za {cena}“ při zakládání rezervace neukáže.
F5. Dny navíc už při zakládání rezervace řeší web dvěma kroky nad EXISTUJÍCÍMI cestami (žádné nové RPC):
    rezervace na dny v rámci tarifu (`apply_subscription_to_booking`, dokončení `process-payment type:'booking'`
    s odpovědí `{success, free:true}` / `already_paid`) → web přesměruje do `/upravit-rezervaci?edit_booking=<id>
    &edit_tab=sub&sub_end=<YYYY-MM-DD>` a spustí suchý běh `subscription_change_booking` + doplatek
    `process-payment type:'subscription_extra'` (B4). Kdyby server uměl dny navíc přímo při založení
    (`apply_subscription_to_booking` s doplatkem), web stačí přepojit v `js/subscription-booking-extra.js`.
F6. Návratové adresy, které web posílá edge funkcím a na které po návratu reaguje:
    `/moje-predplatne?mesicne=ok|zruseno` (`switch_monthly`), `/moje-predplatne?zaplaceno=1` a
    `/moje-predplatne?platba=zrusena` (`pay` / `upgrade` kartou, objednávka zaplacená QR / kryptem),
    koupě posílá `success_url=/moje-predplatne?vitejte=1` a `cancel_url` = stránka koupě; výchozí adresy edge
    `/moje-predplatne?purchase=ok&sub=…` a `/predplatne?purchase=cancel` web zná také. Stav po návratu web NIKDY neodvozuje z adresy — dotazuje se
    `get_my_subscription`, dokud ho server nepotvrdí (`next_pay_channel='card'` nebo `can_switch_monthly=false`;
    `status='active'` bez `overdue_since` a bez `open_orders`).
F7. `process-payment` (`subscription_extra`) při odmítnutí změny vrací `code:'change_not_applicable'` + skutečný
    kód v `reason` — web čte `reason || code || error`. Totéž očekává u ostatních edge odpovědí.
