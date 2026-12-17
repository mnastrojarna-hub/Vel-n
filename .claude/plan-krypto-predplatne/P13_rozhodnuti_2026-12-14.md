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

### F-Velín (2. vlna, 2026-12-14) — co Velín posílá a čte nad rámec oddílu C
Nic z toho není nová funkce; jsou to upřesnění tvarů, které oddíl C nechává otevřené. Velín je čte tolerantně
(chybějící pole = nic se nezobrazí), SQL / edge by je měly dodržet.

F1. `admin_create_subscription_booking` — `p_fields` posílá Velín jako `{ "pickup_time": "HH:MM" | null,
    "notes": text | null }` (totéž, co dosud vkládal do `bookings`; nic dalšího nová rezervace ve Velínu nezadává).
    `p_start` / `p_end` = `YYYY-MM-DD` (pražský den). `overridden[]` = pole KÓDŮ přebitých pravidel (stejné kódy jako
    odmítnutí: `sub_pause`, `sub_pause_between`, `sub_too_long`, `sub_branch`, `sub_future_limit`, `sub_not_started`,
    `sub_outside_validity`, `sub_sold_out`…); Velín snese i objekty `{code, params}`. Bez `p_override` vrací funkce
    odmítnutí běžným tvarem `{success:false, error:<kód>, params:{…}, next_possible_date?}` — podle kódu Velín nabídne
    vědomé přebití (dostupnost motorky, doklady a blokaci zákazníka přebít nenabízí). `p_override=true` bez poznámky →
    `note_required`.
F2. `admin_subscription_mark_paid` — Velín posílá `p_what` = `purchase` (předplatné čeká na první platbu),
    `installment` (měsíční splátka po splatnosti), `renewal` (další období; i ZPĚTNÁ úhrada u předplatného ve stavu
    `ended` — C2, „pozdní platba předplatné obnoví“), `debt:<uuid>` (otevřená pohledávka). `p_amount` = přijatá částka
    v Kč (číslo), `p_note` povinná. Z odpovědi čte: `success`, `revived` (bool — předplatné se obnovilo), `already`
    (bool — bylo už zaplaceno, nic se nezměnilo), `refund_id` (uuid — platba nešla použít a založila se vratka);
    odmítnutí `sub_not_revived`, `nothing_to_pay`, `no_debt`, `wrong_status`, `invalid_input`, `amount_mismatch`,
    `note_required`.
F3. `admin_subscription_set_billing` — `p_billing` ∈ `monthly` | `annual`, `p_note` povinná. Odmítnutí, pro která má
    Velín text: `already_monthly`, `already_annual`, `not_annual`, `wrong_status`, `note_required`.
F4. `get_booking_cancel_terms(p_booking_id uuid)` — Velín ji volá pod přihlášeným adminem u storna (detail rezervace
    i přehled), u „vratka po stornu“, u zkrácení v úpravě rezervace a u úpravy výpůjčky z předplatného; funkce tedy
    musí pustit i admina (ne jen vlastníka rezervace). Čte `refund_pct`, `free_cancel`, `reason`, `refund_amount`
    (může být `null`). Výši vratky dál volí obsluha (výchozí 100 % jako dosud) — údaj je nápověda s tlačítkem „Použít“.
F5. `handover_prefill` (C7) — `by` čte Velín jako text (jméno / označení jednotky) nebo objekt
    `{ name | full_name | email | device_id | kiosk }`; samotné `"kiosk"` nezobrazuje. Stav km: `mileage` na vrchní
    úrovni má přednost před `form.mileage`. `form.checks` = `{ klíč: true|false }` se stejnými klíči, jaké má
    elektronický protokol ve Velínu; `form.accessories[]` = `{ field, checked }` (párování přes `field`, např.
    `helmet_size`).
F6. `subscription_refunds.crypto_refund_id` (R2 nález 1) — Velín podle něj načte řádek `crypto_refunds` (RLS: admin)
    a ukáže stav / adresu / odkaz do Finance → Krypto → Vratky; `NULL` u otevřené krypto vratky = „čeká na adresu
    zákazníka“. Očekává se, že potvrzení odeslání ve Finance → Krypto (`refund_sent`) uzavře i řádek
    `subscription_refunds` (jinak ho obsluha uzavře ručně tlačítkem „Odesláno“ s povinnou poznámkou).
F7. `admin_open_refunds()` — řádky předplatného (`kind='subscription'`, `booking_id NULL`, `subscription_id`,
    `refund_id`, `overdue`) počítá zvonek a odznak položky Předplatné; realtime nad `subscription_refunds` (tabulka
    by měla být v publikaci `supabase_realtime`, jinak se počet obnoví do 2 minut).
F8. Edge `crypto-sync` — Velín volá akce `refund_address {refund_id, address}`, `refund_sent {refund_id, txid, note}`
    (odpověď s `mailed`) a `refund_mail {refund_id}` (odpověď `{success, mailed}`); na odpověď „neznámá akce“ přejde
    u prvních dvou na přímé RPC `admin_crypto_refund_set_address` / `admin_crypto_refund_sent`.
F9. Adresy Velínu: `/finance?tab=<název záložky>` (např. `Krypto`, `Banka`) a `&view=requests|review|refunds|wallets`
    u záložky Krypto; `/predplatne?tab=Vratky[&id=<uuid>]`. E-maily obsluze mohou tyto odkazy používat.
F10. Texty webu ve Velínu (CMS → Texty webu → Předplatné / Platba kryptoměnou): řádek `cms_variables` s klíčem
    `web.layout.<klíč textu>` (`sub.page.*`, `sub.ui.*`, `cryptopay.*`), `category='web'`, prostý text. Web je čte
    stávajícím `_i18nCmsOverlay()` — beze změny webu a bez SQL.
    Texty se do databáze NEPŘEDVYPLŇUJÍ (583 klíčů: 510 předplatné + 73 krypto; řádek vznikne až úpravou textu) —
    `_i18nCmsOverlay()` čte `web.layout.*` jedním dotazem bez stránkování (strop PostgREST 1000 řádků, Velín dnes
    deklaruje ~760 takových klíčů) a strojový překlad řádku by přebil ruční překlady v `lang/subscription/<jazyk>`.
    Předvyplnění jde zapnout jedním přepínačem (`SEED_DEFAULTS` ve `velin/src/pages/cms/webTextsSubscription.js`),
    až web bude overlay číst po stránkách.
F11. Zpevnění krypta (SQL `20261214d*`, názvy přečtené z návrhu 2026-12-14 13:41 — po dokončení ověřit):
    Velín nové prvky ukáže jen když `admin_crypto_pair_cross(p_tx_id:=0, p_request_id:=<nulové uuid>,
    p_confirm:=false)` odpoví `confirm_required` (funkce chybí → prvky skryté). Pak volá:
    `admin_crypto_resolve_request(p_request_id, p_action, p_note)` s `p_action` = `retry` (review / failed
    s penězi), `accept` i pro jiný důvod než `underpaid` (poznámka povinná), `to_review` (stav `detected` déle než
    hodinu); po `retry` / `accept` následuje edge `crypto-sync {action:'process', request_id}`. U `refund` čte
    `mail_queued` — je-li `true`, sám `refund_mail` už nevolá.
    `admin_crypto_pair_transaction` → `asset_mismatch` s `confirm_with`, `credit_amount`, `value_czk` = Velín ukáže
    přepočet a po potvrzení volá `admin_crypto_pair_cross(p_tx_id, p_request_id, p_confirm:=true, p_accept, p_note)`.
    `admin_crypto_wallets()` (pole řádků s `has_key`, `xpub` zkrácený / celý, `address`, `enable_after`) — přednostně
    před čtením tabulky `crypto_wallets`; `admin_crypto_wallet_enable` → `cooldown` + `enable_after`;
    `admin_crypto_wallet_save` → je-li v odpovědi `key_changed`, Velín e-mail majiteli o změně neposílá (posílá ho
    server) a čte `enable_after`. `admin_crypto_overview().assets[]`: `gap`, `gap_warning`.
    `admin_crypto_settings_save` — nové klíče `max_requests_per_hour`, `max_requests_per_target_day`,
    `max_requests_per_client_hour` (na `bad_key` u nich je Velín schová a zbytek uloží znovu).
    ZATÍM NEZAPOJENO (chybí názvy / tvar od autora zpevnění): akce vratky „založit z rozhodnutí“ a „zrušit“ přes
    edge, edge `wallet_save` (kontrolní součet adresy Etherea), „načíst převod podle txid“.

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

(zatím prázdné)

### F-APP — appka, kolo 2 (2026-12-14)
Vše NEPOVINNÉ: chybí-li klíč, appka se chová jako bez něj (nic se nerozbije).
F-APP1. `get_my_subscription.revived_at` (date / timestamptz, jinak NULL) — kdy pozdní platba předplatné obnovila
    (C2). Appka 30 dnů ukazuje kartu „Předplatné je obnovené“ (od kdy, do kdy běží).
F-APP2. `get_my_subscription.open_orders[]` — vedle `order_id`, `amount` i `payment_method` ('bank' | 'crypto' |
    'card') a `purpose` ('new' | 'renewal' | 'accelerated' | 'installments' | 'upgrade'). Podle nich appka
    rozpracovanou objednávku dokončí správnou cestou (krypto = obrazovka krypto platby, převod = web, úhrady i
    kartou přes `pay`); bez nich nabídne volbu způsobu platby.
F-APP3. `get_my_subscription.last{status, plan_name, ended_at}` při `has_subscription:false` — text „Tvé předplatné
    {tarif} skončilo {datum}“ + vysvětlení pozdní platby (C2) u `status='ended'`.
F-APP4. `get_subscription_offer.free_cancel` (bool) — výhoda „storno zdarma“ v nabídce; chybí = `true` (A1 platí
    pro všechny placené tarify), `false` ji skryje.
F-APP5. `subscription-checkout` `pay` s `pay_method:'card'` bez otevřeného dokladu Stripe (zesplatněný zbytek,
    další rok, dluh nekaretního předplatného) → karetní checkout objednávky; appka čte adresu jako
    `checkout_url || pay_url || url` (R2 nález 2). Starší odpověď `nothing_to_pay` / `no_card_subscription` u
    dlužné částky appka ukáže jako „platební stránka teď nejde otevřít“ s kroky Zkusit znovu / web.
F-APP6. `subscription-checkout` `buy.consents` = `{contract, terms, early_start, monthly_card?}` (R2 nález 12b;
    `monthly_card:true` jen u měsíčních splátek).
F-APP7. Datum narození před koupí: appka (jako web) zapisuje `profiles.date_of_birth` přihlášeného zákazníka
    přímým UPDATE vlastního řádku; server dál vrací `dob_required` / `underage`.
F-APP8. `process-payment` `type:'extension'`: u výpůjčky z předplatného appka posílá výměnu motorky s doplatkem
    jako `change:{_sub_swap:{m,d,t}}` (R2 nález 6), změnu termínu `change:{_sub_change:{s,e,m,t}}`; vždy i `source`.
F-APP9. Edge `crypto-payment {action:'cancel', request_id}` → `{success:true}` | `{success:false, error, status}`
    — appka jím ruší čekající krypto požadavek (i objednávky předplatného před platbou kartou, R2 nález 8b);
    `not_found` a stav `cancelled` / `expired` bere jako zrušeno.

### F-edge (doplnil agent edge funkcí, kolo 2, 2026-12-14)
Co edge volá / čte nad rámec oddílů C a E. Chybí-li funkce / sloupec / událost, edge se chová jako dosud
(detekce chybějící funkce = nic se nezapíše, obsluha dostane upozornění tam, kde jde o peníze).

FE1. `subscription_card_lost(p_id uuid, p_stripe_subscription text, p_reason text) → {success}` — Stripe
    předplatné zaniklo MIMO MotoGo24 (zrušení ve Stripe, vyčerpané pokusy; naše zastavení nese `mg_stop` a sem
    nejde). SQL má: vynulovat vazbu karty (`stripe_subscription_id`, `next_pay_channel`), zapsat událost
    `card_lost` (e-mail zákazníkovi „zadejte kartu znovu“ zatím nemá šablonu — obsluha dostává upozornění z edge),
    nezaplacené splátky dál hlídá tick. Volá `webhook-receiver` u `customer.subscription.deleted`.
FE2. `subscription_payment_reversed(p_id uuid, p_stripe_invoice_id text, p_kind text, p_amount numeric,
    p_ref text) → {success, …}` — `p_kind` = `refund` (vratka provedená ve Stripe mimo systém) | `dispute`
    (chargeback); `p_ref` = id vratky / reklamace ve Stripe (idempotence). Očekávání: platbu označit jako vrácenou,
    založit pohledávku / pozastavit předplatné. Volá `webhook-receiver` u `charge.refunded` (jen vratka bez naší
    značky `metadata.type='subscription_refund'`) a `charge.dispute.created`.
FE3. `subscription_bind_card` — musí být idempotentní (volá se z `checkout.session.completed` I z prvního dokladu
    nového Stripe předplatného, v libovolném pořadí); opakování smí vrátit `{success:true}` nebo `{already:true}`.
    Totéž volání slouží akci `rebind_card` (měsíční předplatné, kterému zaniklo Stripe předplatné → nová vazba).
    Jiná odpověď = odmítnutí: edge nové Stripe předplatné zastaví a případnou strženou částku vrátí.
FE4. Události `subscription_events`, které `subscription-cron` zpracuje navíc: `revived`
    `{amount, new_period: bool, difference?, order_id?}` (e-mail `subscription_revived` + upozornění obsluze; SQL
    při `revived` NEPOSÍLÁ zároveň `payment_*` s `notify`, jinak přijdou dva e-maily), `switch_monthly_request`
    (alias `billing_set` s `data.needs_card:true`) → e-mail `subscription_switch_monthly`, `renewal_unstop`
    (aliasy `renewal_resume`, `unschedule`) → zrušení naplánovaného konce Stripe předplatného, `resend_contract`
    / `resend_confirmation` / `resend_payment_request` (E3), `late_payment_refund` `{refund_id}`,
    `order_paid_failed` `{order_id, error}` (jen obsluha), `staff_alert` `{subject, key}` s `dedupe 'alert:<klíč>'`
    (zapisuje edge přes `_sub_event` kvůli jednomu upozornění na věc; `notify` musí být `false`).
FE5. Vyhrazené klíče v `subscription_events.data` (zapisuje `subscription-cron`, SQL je nesmí přepisovat ani
    mazat): `claimed_at`, `claimed_by` (zábor události během; starší 10 min propadá), `next_try_at` (odklad /
    odstup po chybě), `mailed[]` (slugy už odeslaných e-mailů události), `attempts`, `last_error` (ty dva píše
    `subscription_events_mark(p_ids, p_error)`; po 5 pokusech edge událost uzavře a upozorní obsluhu).
FE6. `get_my_subscription.can_switch_monthly` — přítomnost klíče bere edge jako znamení, že SQL P13 je nasazené;
    bez něj `switch_monthly` odpoví 503 `subscription_unavailable`.
FE7. `subscription_create_order(p_id, p_purpose, p_plan, p_payment_method)` — edge posílá i `'card'` (jednorázová
    platba objednávky kartou; odmítne-li SQL `invalid_input`, založí objednávku jako `'bank'` a způsob platby přepíše
    při otevření Checkoutu); převod / krypto musí jít i u předplatného placeného kartou (B5); předplatné, které už
    neběží, s účelem `renewal` / `installments` / `accelerated` = obnova pozdní platbou (F-web F2) — nejde-li,
    `{success:false, error:'sub_not_revived', code:<důvod>}`. Znovupoužitá objednávka: `reused:true`.
FE8. Tick nesmí ukončit předplatné s `next_pay_channel='card'` dřív než 3 dny po `ends_at` (Stripe strhává první
    splátku nového období až první den po konci; při přetočení se `stripe_subscription_id` stává id nového Stripe
    předplatného — to staré má `mg_stop:'scheduled_end'`).
FE9. `subscription_refunds.crypto_refund_id` zapisuje edge (service role) po založení krypto vratky
    (`crypto_refund_open(p_booking_id, p_order_id, p_credit_note_id, p_amount_czk)` nad objednávkou zaplacenou
    kryptem) — u odstoupení i u platby, kterou nešlo přijmout; řádek s vyplněným id se podruhé nezakládá.
FE10. Šablony dokumentů (`sql-navrhy/p17_smlouvy.sql`): `subscription_contract` (bloky `data-only="monthly"` /
    `data-only="annual"`; edge zkouší i `subscription_contract_<billing>`), `subscription_amendment`,
    `rental_contract_subscription_note` (rámeček „hrazeno předplatným“ v nájemní smlouvě a předávacím protokolu;
    proměnné `sub_plan_name, sub_number, sub_covered_days, sub_extra_days, sub_extra_price, delivery_fee,
    extras_price, total_price`; šablona nájemní smlouvy ho může umístit proměnnou `{{subscription_note}}`, jinak
    jde za první nadpis). Chybí-li šablona, edge použije vestavěnou kopii téhož textu. E-maily
    (`sql-navrhy/p16b_email_templates_2.sql`): `subscription_revived`, `subscription_switch_monthly`.
FE11. `confirm_payment` → `{success:false, error:'sub_not_revived', code, refund_dispatched}` u zrušené výpůjčky
    z předplatného: edge uloží PaymentIntent a vratku celé částky vyžádá znovu přes `process-refund`
    (`reason:'subscription_late_payment'`, `source:'subscription'`); `process-refund` stejnou částku do 15 min
    nezdvojí. Klient dostane 409 `{success:false, error:'sub_not_revived', code:'sub_not_revived', reason:<code>,
    booking_id, refund_dispatched}`.
FE12. `process-refund` u rezervace potvrzené předplatným za 0 Kč, ke které nic nepřišlo: 200 `{success:true,
    code:'subscription_nothing_paid', amount:0, refund_amount:0, credit_note_id:null, no_refund:true}` (žádný
    dobropis ani vratka). Storno e-mail čte `bookings.modification_history[].free_cancel:true` (A1).
FE13. `submit-handover-protocol` `mode:'kiosk_prefill'` (i `mode:'kiosk'`, když `_is_self_service_delivery(
    p_booking_id)` vrátí `true`): zapíše jen `bookings.handover_prefill` `{form:{checks, damage, notes, mileage,
    accessories, moto_equipment?}, mileage, signed_at, by:'kiosk', device_id}` + `handover_prefilled_at`; odpověď
    `{success:true, prefilled:true}` nebo `{success:true, already_filled:true, prefilled:true}`. Podpis se
    v tom případě nevyžaduje.
FE14. Akce `subscription-checkout` navíc k oddílu B: `rebind_card` (měsíční předplatné bez živého Stripe
    předplatného → Checkout pro novou kartu; odmítnutí `sub_none`, `wrong_status`, `not_monthly`, `card_active`)
    a `order_status {order_id}` → `{success, order_id, order_number, purpose, amount, payment_status,
    state:'pending'|'applied'|'revived'|'not_revived'|'unknown'|'cancelled', revived}`; `not_revived` = 409
    `{success:false, error:'sub_not_revived', code:'sub_not_revived', reason, state, refund:true}`. Každé odmítnutí
    `subscription-checkout` nese kód v `error` i `code`.
FE15. Stripe metadata, podle kterých edge rozhoduje (nikdo jiný je nesmí přepisovat): předplatné `mg_sub_id`,
    `mg_number`, `mg_purpose` (`switch_monthly` | `rebind_card`), `mg_switch_period`, `mg_prev_sub`, `mg_stop`,
    `mg_next`, `mg_renewed`; doklad `mg_upgrade` (doplatek vyššího tarifu), `mg_oob` (srovnáno platbou mimo
    Stripe), `mg_amount`; vratka `type:'subscription_refund'`.

### F-K — koordinace, pokyn majitele 2026-12-14 („ty mezery taky vyřeš“)

FK1. **Ztracená vazba karty u měsíčního předplatného.** `get_my_subscription.needs_card` (boolean, vždy přítomný) = předplatné
     běží (není ukončené), platí se měsíčně kartou a NEMÁ navázané Stripe předplatné (nikdy nenavázané, nebo vazbu
     zrušil `subscription_card_lost`). Web i appka pak ve správě předplatného ukážou výrazný blok „Platební karta už není
     připojená“ + tlačítko „Zadat kartu znovu“ → edge `subscription-checkout` akce `rebind_card` (odpověď jako
     `switch_monthly`: `checkout_url` | `url`; odmítnutí `sub_none`, `wrong_status`, `not_monthly`, `card_active`).
     Klíč chybí / false = nic se neukazuje (dnešní chování).
FK2. **E-mail zákazníkovi při ztrátě vazby karty.** `subscription_card_lost` zapíše událost `card_lost`; cron pošle
     zákazníkovi e-mail `subscription_card_lost` (8 jazyků; co se stalo, že předplatné běží dál do zaplaceného data,
     odkaz na správu předplatného se „Zadat kartu znovu“) a obsluze upozornění jako dnes. Jednou na událost.
FK3. **Souběžné objednávky téhož účelu.** Po zaplacení jedné objednávky předplatného se u zrušených sourozenců
     ukončí i otevřená platební stránka Stripe (`checkout.sessions.expire`) — hned, když má volající klienta Stripe,
     jinak v nejbližším běhu `subscription-cron` (úklid nad zrušenými objednávkami předplatného s otevřenou relací).
     Platba, která přesto projde (závod), dál končí v kontrole duplicit s vratkou.
FK4. **Krypto vratka předplatného nepokrytá kryptem.** Když `crypto_refund_open` vrátí `uncovered_czk > 0` (nebo vratku
     kryptem založit nejde), zbytek se NESMÍ ztratit: zůstane jako otevřená vratka předplatného k ručnímu vyřízení
     převodem (viditelná ve Velínu ve vratkách předplatného + upozornění obsluze, s částkou krypto části a zbytku).

### F-edge 2 — co edge k F-K potřebuje od SQL (doplnil agent edge funkcí, 2026-12-14)
Vše nepovinné: bez toho edge dělá totéž jinou cestou (popsáno u každého bodu).

FE16. (FK2) `subscription_card_lost` má zapsat událost `card_lost` s `notify:true`, daty `{stripe_subscription, reason}`
    a klíčem `card_lost:<stripe předplatné>` (`_sub_event`). Dokud ji nezapisuje, zapíše ji webhook sám týmž klíčem
    (jedna událost); zapíše-li ji SQL jiným klíčem, cron druhý e-mail k téže ztrátě do 24 h nepošle. Cron posílá
    e-mail `subscription_card_lost` (proměnné `plan_name`, `paid_until` = `subscriptions.paid_until`, jinak `ends_at`,
    `first_name`, `manage_url`) jen předplatnému `active` / `suspended` s `billing='monthly'` nebo
    `next_billing='monthly'`; u měsíčního ne, když `stripe_subscription_id` už ukazuje na jiné Stripe předplatné
    (karta zadaná znovu). Šablona: `sql-navrhy/p16b_email_templates_2.sql`.
FE17. (FK3) Úklid čte `shop_orders` (`status='cancelled'`, `payment_status='pending'`, `subscription_purpose` vyplněný,
    `stripe_session_id` začíná `cs_`, `cancelled_at` do 26 h zpět) a značí hotové do `shop_orders.subscription_meta`
    klíči `session_closed` (čas) a `session_result` (`expired` | `gone`) — SQL tyto dva klíče nesmí mazat (ostatní
    klíče `subscription_meta`, např. `plan`, edge zachovává). Objednávka zrušená SQL má mít vyplněné `cancelled_at`.
    Závod (platba zrušené objednávky přesto projde): SQL při potvrzení objednávky platbu odmítne a založí
    `subscription_refunds` s `order_id` + událost `late_payment_refund {refund_id}` (dnešní `_sub_late_refund`) —
    cron kartu vrací hned z `shop_orders.stripe_payment_intent_id` (klíč idempotence = id vratky).
FE18. (FK4) Nepokrytá krypto vratka — edge zapisuje do `subscription_refunds` službou (service role) přímo:
    - krypto část: původní řádek — `crypto_refund_id` = id první krypto vratky, `amount` SNÍŽENÁ na krytou část,
      `note`; `method` zůstává `crypto`, `status` `pending` (uzavře ho potvrzení odeslání ve Finance → Krypto, F6);
    - zbytek: NOVÝ řádek `{subscription_id, reason:<stejný>, amount:<uncovered_czk>, method:'bank',
      status:'pending', order_id:<stejné>, note:'zbytek krypto vratky <id původního řádku> — kryptem X Kč, převodem
      zbývá Y Kč'}`, `credit_note_id` NULL (dobropis zůstává na původním řádku);
    - krypto vratku nejde založit vůbec: původní řádek `method` → `'bank'`, `status` zůstává `pending`, `note`.
    SQL proto nesmí mít pravidlo, které by službě zakázalo UPDATE `amount` / `method` / `note` / `crypto_refund_id`
    otevřeného řádku nebo INSERT řádku (hodnoty jsou z povolených výčtů p01: method `card|bank|crypto`, status
    `pending|sent|failed|cancelled`). `crypto_refund_open` se volá po objednávkách zaplacených kryptem
    (`p_order_id`, `p_amount_czk` = zbývající částka) a čte se `uncovered_czk` / `covered_czk`; zbytek pod 1 Kč
    se neřeší. Upozornění obsluze nese celek, krypto část i zbytek (jednou na vratku — `staff_alert`
    `alert:crypto_uncovered:<id vratky>`).
FE19. (FK1) `rebind_card`: odpověď `{success, checkout_url, url, session_id, first_charge_date, first_amount,
    charge_now}`; vazbu zapisuje `subscription_bind_card(p_id, p_stripe_customer, p_stripe_subscription)` z
    `checkout.session.completed` i z prvního zaplaceného dokladu nového Stripe předplatného (metadata
    `mg_purpose:'rebind_card'`) — funkce musí u měsíčního předplatného přepsat `stripe_subscription_id` na nové a
    snést opakované volání. První doklad nové karty zapisuje edge jako běžnou splátku
    (`subscription_record_payment` kind `installment`, po 12. splátce `renewal`).

### F-SQL (doplnil agent SQL, kolo 2, 2026-12-14)
Úplný kontrakt kola 2 je v `P12c_sql_api_kolo2.md`, pořadí souborů a důkaz čisté aplikace v
`sql-navrhy/PORADI_MIGRACI.md`, zkoušky v `sql-navrhy/test_vysledky.md` (295 OK / 0 FAIL). Tady jen to, co se liší od
oddílů C, E a bloků výše, a co má druhá strana vědět.

FS1. **Nové / změněné funkce nad rámec oddílu E:** `subscription_card_lost`, `subscription_payment_reversed`
     (obě jen service role; odpovědi v P12c §3), `subscription_bind_card` (opakování = `already:true` i po přetočení
     období; měsíční předplatné = `rebound:true`), `subscription_dispatch()` (cron každých 5 min budí edge),
     `subscription_events_claim(p_limit)` (záložní výdej — podpis BEZ druhého parametru), `subscription_refund_set_crypto
     (p_refund_id, p_crypto_refund_id)`, `get_booking_cancel_terms(p_booking_id)`, `admin_subscription_mark_paid(…, p_key)`.
FS2. **Klíče `get_my_subscription` (vždy přítomné, i bez předplatného):** `free_cancel`, `can_switch_monthly`,
     `needs_card`. U běžícího navíc `next_pay_channel`, `revived_at`, `admin_suspended`, `renewal{…}`, `open_orders[]`;
     u neběžícího `last{…, debt?, revive?, not_revived?}`. První koupě má `open_orders[].purpose = 'annual'`.
FS3. **Události:** `renewal_unstop` (dřívější `renewal_unschedule` už SQL neposílá), `card_lost` (`notify:true`,
     `dedupe 'card_lost:<stripe id>'`), `card_bound`, `billing_set {billing, needs_card}`, `switch_monthly_request`,
     `stripe_void_invoice {invoice_ids[], void_open}`, `payment_reversed`, `refund_crypto_partial {refund_id,
     crypto_refund_id, uncovered_czk, covered_czk}` (`notify:true` — FK4, edge pro ni zatím větev nemá), `tick_error`,
     `order_paid_failed`, `not_revived`. `revived` nese `amount, new_period, order_id?, difference?`; platební událost
     téže platby má `notify:false`. Na typ události není CHECK — nový typ nevyžaduje migraci.
FS4. **Který účel objednávky obnovuje (FE7, F-web F2):** jen `renewal` založí ukončenému předplatnému nové období.
     `installments` / `accelerated` / `debt` jen uzavřou dluh (bez dluhu `no_debt`); předplatné se jimi rozběhne jen
     tehdy, když jeho původní období ještě běží. S otevřeným dluhem `renewal` vrací `sub_payment_overdue`.
FS5. **Důvody `sub_not_revived` navíc proti C2:** `auto_renew_off`, `sales_closed`; pozastavení obsluhou, které doběhlo
     do konce, se hlásí jako `cancelled_by_staff`.
FS6. **Pro edge:** (a) poznámka vratky je `[inv:<id> ]<chyba>[:<kód>]` — důvod je až ZA dvojtečkou; (b) `subOrderOutcome`
     má řádky `subscription_refunds` filtrovat podle `reason` (přeplatek `overpayment` není „neobnoveno“);
     (c) `subscription_payment_reversed` bere `p_ref` jako klíč idempotence — u `charge.refunded` posílat id vratky
     (`re_…`), ne id platby, jinak se druhá částečná vratka téže platby vyhodnotí jako `already`; (d) SQL při zaplacení
     ruší sourozenecké objednávky téhož účelu jen na řádku `shop_orders` (`stripe_session_id` nechává — FK3 úklid
     relace a požadavků QR / krypto je na edge); (e) ruční aktivace měsíčního předplatného nemá Stripe předplatné →
     `needs_card:true`.
FS7. **Šablona smlouvy:** platí JEDNA `subscription_contract` s bloky `data-only` (p17); Velín se má srovnat s ní.
FS8. **Nastavení:** nové klíče `switch_grace_days` (3), `overdue_grace_days` (3), `payment_in_progress_minutes` (10).
FS9. **Názvy migrací** musí být řazené za `20261214d7_crypto_hardening_lists.sql` (návrh `20261215a01_…` až
     `20261215a39_…`); `admin_open_refunds` je odvozená z těla d7 + dva označené bloky předplatného.
FS10. **Po nezávislé kontrole (P12c §10):** nový sloupec `bookings.subscription_extra_waived` (dny navíc odpuštěné
     obsluhou — nikdy se nechtějí podruhé; `extra_waived`, `extra_payable_days` v odpovědích změny výpůjčky);
     `subscription_conflict_to_commercial` → `not_in_conflict` bez značky kolize a `already:true` při opakování;
     `admin_subscription_update` → `invalid_input` + `field` + `reason`, při odmítnutí se nezapíše nic;
     řádek vratky předplatného v `admin_open_refunds()` nese `crypto_part_czk`, `crypto_sent_czk`, `remainder_czk`;
     auditní událost `admin_mark_paid_refused`.

### F-edge 3 — edge srovnaná s finálním SQL (doplnil agent edge funkcí, 2026-12-14)
FG1. **Poznámka vratky patří SQL.** Edge poznámku `subscription_refunds.note` zapsanou SQL nikdy nepřepisuje (SQL podle
     `inv:<id> ` pozná opakované doručení a z části za dvojtečkou bere `last.not_revived.code`). Do prázdné poznámky
     zapíše svou; k poznámce SQL připíše za ` · ` jen chybu vratky kartou (`markRefund` se stavem `failed`).
FG2. **`order_status` u neobnovené platby** vrací HTTP 409 `{success:false, error:<chyba SQL>, code:<chyba SQL>,
     reason:<kód za dvojtečkou | null>, state:'not_revived', refund:true}`. Zdroj = `shop_orders.subscription_meta.result`
     (zapisuje `_sub_order_apply`), nouzově řádek `subscription_refunds` s `reason IN ('late_payment','duplicate')`
     (přeplatek `overpayment` není „neobnoveno“). `revived` se u účelu `annual` nehlásí.
FG3. **FE18 neplatí** (nahrazeno finálním SQL): řádek vratky se nedělí a částka se nemění. K jednomu řádku patří jedna
     krypto vratka (první zaplacená krypto objednávka, u které jde založit); vazbu zapisuje
     `subscription_refund_set_crypto(p_refund_id, p_crypto_refund_id)` (bez funkce přímý zápis `crypto_refund_id`).
     Nejde-li krypto vratka založit, řádek zůstává `pending` s `method='bank'`. Zbytek po částečné krypto vratce hlídá
     SQL: nechá řádek `pending` a zapíše `refund_crypto_partial` → edge pošle obsluze jedno upozornění (celkem /
     kryptem / zbývá převodem); když je řádek mezitím uzavřený, neposílá nic.
FG4. **Vratka / reklamace mimo systém:** `subscription_payment_reversed` se volá ZVLÁŠŤ pro každou cizí vratku platby
     (`p_ref` = `re_…`, `p_amount` = její částka; reklamace `dp_…`). `already:true` → nic. Obsluha jedno upozornění na
     `p_ref`. Zákazník dostane krátký e-mail `subscription_payment_reversed` (šablona v p16b, záložní text 8 jazyků)
     jen po `action` ∈ `installment_unpaid | renewal_unpaid | debt` — právě jednou (klíč = předplatné + `p_ref`);
     po `own_refund_settled` a `recorded` e-mail nejde.
FG5. **Zánik Stripe předplatného:** webhook volá `subscription_card_lost` vždy; `ignored:true` / `success:false` → nic
     (jen záznam). E-mail zákazníkovi jde z události `card_lost`, kterou zapisuje SQL: `which='current'` a
     `'next_period'` e-mail „zadejte kartu znovu“, `'previous'` jen upozornění obsluze. Webhook vlastní událost
     zapisuje jen proti SQL, které `which` nevrací.
FG6. **Nové větve dispatcheru:** `refund_crypto_partial`, `tick_error`, `renewal_shortfall` (upozornění obsluze jednou),
     `switch_unbound` (Stripe předplatné z `data.stripe_subscription_id` se zastaví se značkou `mg_stop`),
     `stripe_void_invoice` (otevřené doklady Stripe se označí „zaplaceno mimo“ se značkou `mg_oob`, vyjmenované
     `invoice_ids` se zneplatní). Vědomě bez kroku: `switch_bound`, `card_bound`, `early_start`, `payment_reversed`,
     `not_revived`, `refund_crypto_linked`, `staff_alert`; neznámý typ = hotovo (žádné opakování, žádné upozornění).
FG7. **Pro SQL (nálezy):** (a) `get_my_subscription.last.not_revived.code` bere z poznámky vše za dvojtečkou — poznámka,
     ke které SQL samo připsalo (` · krypto vratka odeslána, zbývá …`), dá kód i s tímto textem; řez má končit
     na ` · ` (`split_part(…, ' · ', 1)` před rozborem). (b) `PORADI_MIGRACI.md` uvádí u `p16b` 2623 bajtů; soubor má
     po doplnění šablon `subscription_card_lost` a `subscription_payment_reversed` 5168 bajtů.
FG8. **Doplněk P12c §10 (FS10):** rámeček „hrazeno předplatným“ ve smlouvě / předávacím protokolu počítá dny navíc jako
     `subscription_extra_days − subscription_extra_waived` (sloupec chybí → 0, odpuštěných nejvýš tolik, kolik je dnů
     navíc); odpuštěné dny jdou mezi dny kryté předplatným. `process-payment` u `_sub_change` / `_sub_swap` počet dnů
     neověřuje — bere jen částku `net_diff` / `net` ze suchého běhu, takže `extra_payable_days` nepotřebuje.
     `admin_mark_paid_refused` je jen záznam (dispatcher ho vrací jako hotový, bez upozornění). Seznam
     `admin_open_refunds()` edge nečte.
