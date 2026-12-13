# P6 — Předplatné: e‑maily a oznámení (hotové české texty + pravidla)

Šablony do `email_templates` (upravitelné ve Velínu → Dokumenty → E‑maily, `EmailTemplatesTab.jsx`), záložní text v kódu nové edge `send-subscription-email` (vzor `send-order-email`: hlavička, patička z `_shared/company.ts`, 8 jazyků přes stávající překladový mechanismus šablon). Proměnné ve složených závorkách. Tón: tykání NE — vykání, vřelé, krátké věty. Každý e‑mail má tlačítko „Spravovat předplatné“ ({{manage_url}} = web `/moje-predplatne`).

## 1. Potvrzení předplatného — `subscription_confirmed` (hlavní e‑mail)
**Kdy:** po aktivaci (první splátka / roční platba připsána). **Přílohy (vždy):** doklad o platbě (faktura PDF), smlouva o předplatném (PDF, P5). Když se příloha nepodaří vytvořit, e‑mail se NEodešle a zkusí se znovu (smlouva je povinná); po 3 pokusech upozornění obsluze.
**Předmět:** Vítejte v MotoGo24 Předplatném — tarif {{plan_name}} je aktivní

> Dobrý den, {{first_name}},
>
> děkujeme, že jste si vybral(a) MotoGo24 Předplatné. Moc si toho vážíme — a uděláme všechno pro to, aby se vám s námi jezdilo přesně tak, jak čekáte.
>
> **Vaše předplatné**
> Tarif: **{{plan_name}}**
> Číslo smlouvy: {{subscription_number}}
> Platí od {{starts_at}} do {{ends_at}}
> Úhrada: {{billing_label}}
> {{next_payment_line}}
>
> **Co máte v ceně**
> • všechny motorky z naší nabídky, na které máte řidičské oprávnění
> • neomezený počet výpůjček, bez limitu kilometrů
> • výbavu pro vás i spolujezdce
> • zvýhodněné přistavení na adresu: {{delivery_km_rate}} Kč za kilometr místo běžných {{standard_km_rate}} Kč — u všech vašich výpůjček, i těch za běžnou cenu, a nově i ze samoobslužných poboček (v rámci České republiky)
> • pobočky: {{branches_label}}
>
> **Jak na první jízdu**
> 1. Přihlaste se na webu nebo v aplikaci MotoGo24.
> 2. Vyberte motorku a termín jako obvykle.
> 3. Místo ceny uvidíte „Hrazeno předplatným — 0 Kč“. Potvrďte a je to.
> {{start_note}}
>
> **Tři pravidla, která je dobré znát**
> • Jedna výpůjčka trvá nejdéle {{max_rental_days}} dní.
> • Mezi výpůjčkami je pauza {{pause_days}} dní — počítá se ode dne vrácení. Kdy můžete jet příště, vám vždy ukážeme.
> • Dopředu můžete mít až {{max_future_bookings}} rezervace.
> Když se vám termín do pravidel nevejde, nabídneme vám ho za běžnou cenu.
>
> Ke každé rezervaci dostanete jako vždy potvrzení a nájemní smlouvu — jen s cenou 0 Kč.
>
> [ Rezervovat první jízdu ] [ Spravovat předplatné ]
>
> V příloze najdete doklad o platbě a smlouvu o předplatném. Od smlouvy můžete do 14 dnů odstoupit — stačí pár kliknutí ve správě předplatného.
>
> Kdykoli budete cokoli potřebovat, jsme tu pro vás: +420 774 256 271, info@motogo24.cz.
>
> Ať se vám jezdí skvěle!
> Tým MotoGo24

`next_payment_line`: splátky → „Další splátka {{price_monthly}} Kč: {{next_payment_date}} (strhneme ji z karty automaticky)“; jednorázově → „Zaplaceno na celé období. Děkujeme!“ + u platby kartou „Za rok se předplatné samo obnoví a cenu dalšího roku strhneme z karty — měsíc i týden předem vám to připomeneme; obnovení můžete kdykoli vypnout.“
`start_note`: bez souhlasu „chci čerpat hned“ → „První výpůjčku můžete zahájit od {{usable_from}} — rezervovat si ji můžete už teď. Chcete jezdit dřív? Potvrďte to ve správě předplatného.“; se souhlasem prázdné.

## 2. Ostatní e‑maily zákazníkovi (předmět → jádro textu)
| Slug | Kdy | Předmět | Jádro |
|---|---|---|---|
| `subscription_payment_receipt` | každá další zaplacená splátka | Splátka {{seq}}/12 zaplacena — MotoGo24 Předplatné | „Děkujeme, splátku jsme přijali. Doklad je v příloze.“ + příloha doklad |
| `subscription_payment_failed` | den 0 (1. upomínka) | Platbu za předplatné se nepodařilo provést | „Splátku {{amount}} Kč se nepodařilo strhnout z karty. Zkusíme to znovu; nejrychlejší je kartu zkontrolovat nebo splátku uhradit hned. Předplatné zatím běží dál.“ [Uhradit / Aktualizovat kartu] |
| `subscription_reminder_2` | den 10 | Připomínáme neuhrazenou splátku | totéž + „Pokud splátku neuhradíte do {{suspend_date}}, předplatné pozastavíme.“ |
| `subscription_suspended` | den 30 (3. upomínka) | Předplatné jsme pozastavili — čeká na úhradu {{due_total}} Kč | „Je nám to líto. Nové výpůjčky z předplatného teď nejdou vytvořit a vaše budoucí rezervace zrušíme vždy 24 hodin před začátkem, pokud dluh do té doby neuhradíte. Po úhradě vše hned poběží dál. Neuhradíte‑li do {{accelerate_date}}, stanou se splatnými všechny zbývající splátky do konce období ({{remaining_total}} Kč).“ |
| `subscription_final_notice` | den 53 | Poslední výzva před zesplatněním | krátké zopakování, datum, částky |
| `subscription_accelerated` | den 60 | Výzva k úhradě zbývající ceny předplatného | „Protože splátky zůstaly neuhrazené, staly se podle čl. 7.5 smlouvy splatnými všechny zbývající splátky: {{remaining_total}} Kč, splatnost {{due_date}}.“ + platební údaje a QR (ze serveru), „Po úhradě předplatné znovu zprovozníme do {{ends_at}}.“ |
| `subscription_resumed` | po úhradě dluhu | Hotovo — předplatné zase běží | poděkování, další splátka |
| `subscription_renewal_notice` | 30 a 7 dní před koncem | Vaše předplatné se {{ends_at}} obnoví na další rok | „Tarif {{next_plan_name}}, cena {{next_price_line}}. Chcete‑li změnit tarif nebo nepokračovat, stačí to do {{ends_at}} nastavit ve správě předplatného.“ [Spravovat předplatné]; u roční platby kartou: „{{charge_date}} strhneme z vaší karty {{next_price}} Kč na další rok.“; u roční platby převodem / kryptem: „Pro pokračování uhraďte cenu dalšího období do {{ends_at}}.“ [Zaplatit další rok] [Přejít na měsíční platbu] |
| `subscription_renewal_failed` | stržení první platby nového období neprošlo | Obnovení předplatného se nezdařilo | „Platbu za další období se nepodařilo strhnout z karty. Do {{grace_until}} to zkusíme znovu — zkontrolujte prosím kartu, nebo přejděte na měsíční platbu. Když platba neprojde, předplatné skončí; nic nám nedlužíte.“ [Aktualizovat kartu] |
| `subscription_renewed` | po zaplacení první platby nového období | Předplatné obnoveno do {{ends_at}} | poděkování + doklad |
| `subscription_ended` | konec bez obnovení | Vaše předplatné skončilo | poděkování, pozvánka zpět, běžné ceny platí dál |
| `subscription_upgraded` | po zaplacení doplatku | Tarif změněn na {{plan_name}} | nové parametry, doplatek, příloha dodatek + doklad |
| `subscription_withdrawn` | po odstoupení do 14 dnů | Potvrzení odstoupení od smlouvy | datum, poměrná část {{used_amount}} Kč, vracíme {{refund_amount}} Kč {{refund_how}} do 14 dnů; příloha opravný doklad |
| `subscription_conflict` | pozdní vrácení rozbilo další rezervaci | Vaše rezervace {{booking_number}} potřebuje úpravu | „Motorka byla vrácena později, pauza se posunula do {{pause_until}}. Vyberte: přesunout zdarma · zrušit zdarma · ponechat za běžnou cenu {{commercial_price}} Kč. Bez volby rezervaci 24 hodin před začátkem zdarma zrušíme.“ |
| `subscription_booking_cancelled_due` | zrušení rezervace kvůli pozastavení | Rezervaci {{booking_number}} jsme museli zrušit | důvod, jak obnovit |
| `subscription_auto_renew_off` | zákazník vypnul obnovení | Obnovení vypnuto — předplatné platí do {{ends_at}} | potvrzení, možnost zapnout zpět |

## 3. E‑maily k jednotlivým rezervacím z předplatného
Beze změny chodí standardní e‑maily a dokumenty (potvrzení rezervace, nájemní smlouva, kódy, předávací protokol, poděkování po dokončení). Rozdíl jen v datech: cena pronájmu 0 Kč a řádek „Hrazeno předplatným {{plan_name}}“ (v e‑mailu `booking_reserved`, v nájemní smlouvě a v cenové tabulce — proměnná `payment_method_label`/blok ceny; ověř, že šablony nezobrazí „Sleva 100 %“ nebo prázdnou fakturu). Doklad k nulové rezervaci se nevystavuje a e‑mail o něm nemluví.

## 4. Oznámení v appce a na webu
Push + vlákno zpráv (stávající mechanismus oznámení) pro: nezdařenou platbu, pozastavení, kolizi, blížící se obnovení, „pauza skončila — můžete zase jet“ (volitelné, výchozí zapnuto; jednou za pauzu, jen když zákazník nemá budoucí rezervaci).

## 5. Oznámení obsluze (Velín)
Zvonek + řádek na Dashboardu: nové předplatné (tarif, úhrada, částka) · neuhrazená splátka > 10 dní · pozastavení · zesplatnění (nová pohledávka) · odstoupení do 14 dnů (vratka k vyřízení → jednotný odznak vratek z K4) · upgrade · kolize po pozdním vrácení · třetí nevyzvednutá rezervace téhož zákazníka. E‑mail na info@motogo24.cz jen pro: nové předplatné, zesplatnění, odstoupení (šablona `subscription_admin_notice`, krátká tabulka + odkaz do Velínu).

## 6. Pravidla odesílání
- Každé odeslání idempotentně (klíč = předplatné + slug + pořadí/den) — cron ani opakovaný webhook nepošle totéž dvakrát; záznam do stávajícího logu e‑mailů (`sent_emails` / ekvivalent — ověř).
- Jazyk = `subscriptions.language`; částky formát `1 234 Kč`; data `d. M. yyyy`.
- Platební údaje a QR vždy ze serveru (`app_settings.company_info`), nikdy natvrdo.
- Texty schvaluje majitel před zapnutím přepínačů; právní věty (pozastavení, zesplatnění, odstoupení) po kontrole advokátem.
