// ===== _shared/subscription/texts-a.ts =====
// Záložní texty e-mailů předplatného (P6) — cs, en. Použijí se jen když DB šablona (email_templates, návrh
// sql-navrhy/p16_email_templates.sql; Velín → Dokumenty → E-maily) chybí nebo je vypnutá. {{proměnné}} jako v šabloně.
// Klíč → [předmět, tělo]; klíče `_…` jsou věty skládané do proměnných. Částky a data dosazuje kód ve formátu jazyka.
export const TEXTS_CS = {
  _greet: [
    '',
    'Dobrý den, {{first_name}},'
  ],
  _manage: [
    '',
    'Spravovat předplatné'
  ],
  _team: [
    '',
    'Tým MotoGo24 · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Další splátka {{price_monthly}}: {{next_payment_date}} (strhneme ji z karty automaticky).'
  ],
  _paid_full: [
    '',
    'Zaplaceno na celé období. Děkujeme!'
  ],
  _discount_line: [
    '',
    'Uplatněná sleva ({{discount_codes}}): −{{discount_total}} z ceny prvního období.'
  ],
  _card_renew: [
    '',
    'Za rok se předplatné samo obnoví a cenu dalšího roku strhneme z karty — měsíc i týden předem vám to připomeneme; obnovení můžete kdykoli vypnout.'
  ],
  _start_later: [
    '',
    'První výpůjčku můžete zahájit od {{usable_from}} — rezervovat si ji můžete už teď. Chcete jezdit dřív? Potvrďte to ve správě předplatného.'
  ],
  _how_card: [
    '',
    'na vaši platební kartu'
  ],
  _how_bank: [
    '',
    'na bankovní účet, který jste zadali'
  ],
  _how_crypto: [
    '',
    'v kryptoměně na adresu, kterou zadáte podle samostatného e-mailu'
  ],
  _renew_card: [
    '',
    '{{charge_date}} strhneme z vaší karty {{next_price}} na další období.'
  ],
  _renew_order: [
    '',
    'Pro pokračování uhraďte cenu dalšího období ({{next_price}}) do {{ends_at}} — zaplatit můžete ve správě předplatného.'
  ],
  _off_auto: [
    '',
    'automatické obnovení máte vypnuté'
  ],
  _off_sales: [
    '',
    'prodej předplatného byl ukončen'
  ],
  _pay_title: [
    '',
    'Platební údaje'
  ],
  _pay_account: [
    '',
    'Účet'
  ],
  _pay_vs: [
    '',
    'Variabilní symbol'
  ],
  _pay_amount: [
    '',
    'Částka'
  ],
  _contract_later: [
    '',
    'Smlouvu o předplatném vám pošleme v samostatném e-mailu.'
  ],
  subscription_confirmed: [
    'Vítejte v MotoGo24 Předplatném — tarif {{plan_name}} je aktivní',
    'děkujeme, že jste si vybral(a) MotoGo24 Předplatné. Tarif <strong>{{plan_name}}</strong>, číslo smlouvy {{subscription_number}}, platí od {{starts_at}} do {{ends_at}}. {{next_payment_line}}<br><br>V ceně máte všechny motorky, na které máte řidičské oprávnění, neomezený počet výpůjček bez limitu kilometrů, výbavu pro vás i spolujezdce a přistavení za {{delivery_km_rate}} za kilometr (v rámci ČR). Jedna výpůjčka trvá nejdéle {{max_rental_days}} dní, mezi výpůjčkami je pauza {{pause_days}} dní a dopředu můžete mít až {{max_future_bookings}} rezervace. {{start_note}}<br><br>V příloze najdete doklad o platbě a smlouvu o předplatném. Od smlouvy můžete do 14 dnů odstoupit ve správě předplatného.'
  ],
  subscription_payment_receipt: [
    'Splátka {{seq}}/12 zaplacena — MotoGo24 Předplatné',
    'děkujeme, splátku {{amount}} za předplatné {{plan_name}} jsme přijali. Doklad je v příloze.'
  ],
  subscription_payment_failed: [
    'Platbu za předplatné se nepodařilo provést',
    'splátku {{amount}} se nepodařilo strhnout z karty. Zkusíme to znovu; nejrychlejší je kartu zkontrolovat nebo splátku uhradit hned ve správě předplatného. Předplatné zatím běží dál.'
  ],
  subscription_reminder_2: [
    'Připomínáme neuhrazenou splátku',
    'splátka předplatného {{plan_name}} je stále neuhrazená. Pokud ji neuhradíte do {{suspend_date}}, předplatné pozastavíme.'
  ],
  subscription_suspended: [
    'Předplatné jsme pozastavili — čeká na úhradu {{due_total}}',
    'je nám to líto. Nové výpůjčky z předplatného teď nejdou vytvořit a vaše budoucí rezervace zrušíme vždy 24 hodin před začátkem, pokud dluh do té doby neuhradíte. Po úhradě vše hned poběží dál. Neuhradíte-li do {{accelerate_date}}, stanou se splatnými všechny zbývající splátky do konce období ({{remaining_total}}).'
  ],
  subscription_final_notice: [
    'Poslední výzva před zesplatněním',
    'splátky předplatného {{plan_name}} jsou stále neuhrazené ({{due_total}}). Neuhradíte-li je do {{accelerate_date}}, stanou se splatnými všechny zbývající splátky do konce období ({{remaining_total}}).'
  ],
  subscription_accelerated: [
    'Výzva k úhradě zbývající ceny předplatného',
    'protože splátky zůstaly neuhrazené, staly se podle čl. 7.5 smlouvy splatnými všechny zbývající splátky: {{remaining_total}}, splatnost {{due_date}}. Po úhradě předplatné znovu zprovozníme do {{ends_at}}.{{payment_block}}'
  ],
  subscription_resumed: [
    'Hotovo — předplatné zase běží',
    'děkujeme za úhradu {{amount}}. Předplatné {{plan_name}} zase běží a platí do {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Vaše předplatné se {{ends_at}} obnoví na další rok',
    'tarif {{next_plan_name}}, cena {{next_price_line}}. {{renewal_line}} Chcete-li změnit tarif nebo nepokračovat, stačí to do {{ends_at}} nastavit ve správě předplatného.'
  ],
  subscription_renewal_off_notice: [
    'Vaše předplatné končí {{ends_at}}',
    'předplatné {{plan_name}} platí do {{ends_at}} a už se neobnoví ({{off_reason}}). Do té doby můžete jezdit jako dosud.'
  ],
  subscription_renewal_failed: [
    'Obnovení předplatného se nezdařilo',
    'platbu za další období se nepodařilo strhnout z karty. Do {{grace_until}} to zkusíme znovu — zkontrolujte prosím kartu, nebo přejděte na měsíční platbu. Když platba neprojde, předplatné skončí; nic nám nedlužíte.'
  ],
  subscription_renewed: [
    'Předplatné obnoveno do {{ends_at}}',
    'děkujeme! Předplatné {{plan_name}} pokračuje dalším obdobím od {{starts_at}} do {{ends_at}}.'
  ],
  subscription_ended: [
    'Vaše předplatné skončilo',
    'předplatné {{plan_name}} skončilo. Děkujeme, že jste jezdil(a) s námi. Běžné ceny pro vás platí dál a předplatné si můžete kdykoli pořídit znovu.'
  ],
  subscription_upgraded: [
    'Tarif změněn na {{plan_name}}',
    'přechod na tarif {{plan_name}} je hotový (doplatek {{amount}}). Jedna výpůjčka nově až {{max_rental_days}} dní, pauza {{pause_days}} dní. Předplatné platí do {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Potvrzení odstoupení od smlouvy',
    'potvrzujeme odstoupení od smlouvy o předplatném {{subscription_number}}. Poměrná část za čerpání: {{used_amount}}. Vracíme {{refund_amount}} {{refund_how}} do 14 dnů.'
  ],
  subscription_conflict: [
    'Vaše rezervace {{booking_number}} potřebuje úpravu',
    'motorka byla vrácena později, pauza se posunula. Rezervaci {{booking_number}} můžete ve správě rezervace zdarma přesunout, zdarma zrušit, nebo ponechat za běžnou cenu. Bez volby ji 24 hodin před začátkem zdarma zrušíme.'
  ],
  subscription_auto_renew_off: [
    'Obnovení vypnuto — předplatné platí do {{ends_at}}',
    'automatické obnovení předplatného {{plan_name}} je vypnuté. Předplatné platí do {{ends_at}}; obnovení můžete kdykoli znovu zapnout ve správě předplatného.'
  ],
  subscription_refund_sent: [
    'Vratka {{amount}} odeslána',
    'vratku {{amount}} k předplatnému {{subscription_number}} jsme odeslali.'
  ],
  subscription_payment_request: [
    'Platba za předplatné {{plan_name}} — {{amount}}',
    'pro pokračování předplatného uhraďte prosím {{amount}} do {{due_date}}.{{payment_block}}'
  ]
};
export const TEXTS_EN = {
  _greet: [
    '',
    'Hello {{first_name}},'
  ],
  _manage: [
    '',
    'Manage subscription'
  ],
  _team: [
    '',
    'The MotoGo24 team · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Next instalment {{price_monthly}}: {{next_payment_date}} (charged to your card automatically).'
  ],
  _paid_full: [
    '',
    'Paid for the whole period. Thank you!'
  ],
  _discount_line: [
    '',
    'Discount applied ({{discount_codes}}): −{{discount_total}} off the first period.'
  ],
  _card_renew: [
    '',
    'In a year the subscription renews automatically and the next year is charged to your card — we remind you a month and a week before; you can switch renewal off at any time.'
  ],
  _start_later: [
    '',
    'You can start your first rental from {{usable_from}} — you can book it right now. Want to ride sooner? Confirm it in your subscription settings.'
  ],
  _how_card: [
    '',
    'to your payment card'
  ],
  _how_bank: [
    '',
    'to the bank account you entered'
  ],
  _how_crypto: [
    '',
    'in cryptocurrency to the address you enter via a separate e-mail'
  ],
  _renew_card: [
    '',
    'On {{charge_date}} we will charge {{next_price}} to your card for the next period.'
  ],
  _renew_order: [
    '',
    'To continue, pay the next period ({{next_price}}) by {{ends_at}} — you can pay in your subscription settings.'
  ],
  _off_auto: [
    '',
    'automatic renewal is switched off'
  ],
  _off_sales: [
    '',
    'the subscription is no longer offered'
  ],
  _pay_title: [
    '',
    'Payment details'
  ],
  _pay_account: [
    '',
    'Account'
  ],
  _pay_vs: [
    '',
    'Variable symbol'
  ],
  _pay_amount: [
    '',
    'Amount'
  ],
  _contract_later: [
    '',
    'We will send you the subscription contract in a separate e-mail.'
  ],
  subscription_confirmed: [
    'Welcome to MotoGo24 Subscription — your {{plan_name}} plan is active',
    'thank you for choosing MotoGo24 Subscription. Plan <strong>{{plan_name}}</strong>, contract no. {{subscription_number}}, valid from {{starts_at}} to {{ends_at}}. {{next_payment_line}}<br><br>Included: all motorcycles your licence covers, unlimited rentals with no mileage limit, gear for you and your passenger and delivery at {{delivery_km_rate}} per km (within the Czech Republic). One rental lasts at most {{max_rental_days}} days, there is a {{pause_days}}-day break between rentals and you can hold up to {{max_future_bookings}} future bookings. {{start_note}}<br><br>The payment receipt and the subscription contract are attached. You may withdraw from the contract within 14 days in your subscription settings.'
  ],
  subscription_payment_receipt: [
    'Instalment {{seq}}/12 paid — MotoGo24 Subscription',
    'thank you, we have received your instalment of {{amount}} for the {{plan_name}} subscription. The receipt is attached.'
  ],
  subscription_payment_failed: [
    'Your subscription payment failed',
    'we could not charge the instalment of {{amount}} to your card. We will try again; the quickest fix is to check your card or pay the instalment now in your subscription settings. Your subscription continues for now.'
  ],
  subscription_reminder_2: [
    'Reminder: unpaid instalment',
    'the instalment for your {{plan_name}} subscription is still unpaid. If it is not paid by {{suspend_date}}, we will suspend the subscription.'
  ],
  subscription_suspended: [
    'Subscription suspended — {{due_total}} outstanding',
    'we are sorry. New subscription rentals cannot be created now and your future bookings will be cancelled 24 hours before they start unless the debt is paid. Once paid, everything continues immediately. If not paid by {{accelerate_date}}, all remaining instalments until the end of the period ({{remaining_total}}) become due.'
  ],
  subscription_final_notice: [
    'Final notice before acceleration',
    'the instalments of your {{plan_name}} subscription are still unpaid ({{due_total}}). If not paid by {{accelerate_date}}, all remaining instalments until the end of the period ({{remaining_total}}) become due.'
  ],
  subscription_accelerated: [
    'Request to pay the remaining subscription price',
    'as the instalments remained unpaid, all remaining instalments became due under art. 7.5 of the contract: {{remaining_total}}, due {{due_date}}. After payment we will reactivate the subscription until {{ends_at}}.{{payment_block}}'
  ],
  subscription_resumed: [
    'Done — your subscription is running again',
    'thank you for paying {{amount}}. Your {{plan_name}} subscription is running again and is valid until {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Your subscription renews on {{ends_at}} for another year',
    'plan {{next_plan_name}}, price {{next_price_line}}. {{renewal_line}} To change the plan or stop, just set it in your subscription settings by {{ends_at}}.'
  ],
  subscription_renewal_off_notice: [
    'Your subscription ends on {{ends_at}}',
    'your {{plan_name}} subscription is valid until {{ends_at}} and will not renew ({{off_reason}}). Until then you can ride as usual.'
  ],
  subscription_renewal_failed: [
    'Subscription renewal failed',
    'we could not charge the next period to your card. We will try again until {{grace_until}} — please check your card or switch to monthly payments. If the payment fails, the subscription ends; you owe us nothing.'
  ],
  subscription_renewed: [
    'Subscription renewed until {{ends_at}}',
    'thank you! Your {{plan_name}} subscription continues with the next period from {{starts_at}} to {{ends_at}}.'
  ],
  subscription_ended: [
    'Your subscription has ended',
    'your {{plan_name}} subscription has ended. Thank you for riding with us. Regular prices still apply and you can subscribe again at any time.'
  ],
  subscription_upgraded: [
    'Plan changed to {{plan_name}}',
    'your switch to the {{plan_name}} plan is complete (additional payment {{amount}}). One rental can now last up to {{max_rental_days}} days, break {{pause_days}} days. Valid until {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Confirmation of withdrawal from the contract',
    'we confirm your withdrawal from subscription contract {{subscription_number}}. Pro-rata part for use: {{used_amount}}. We will refund {{refund_amount}} {{refund_how}} within 14 days.'
  ],
  subscription_conflict: [
    'Your booking {{booking_number}} needs a change',
    'a motorcycle was returned late and your break moved. In your booking settings you can move booking {{booking_number}} free of charge, cancel it free of charge or keep it at the regular price. Without a choice we cancel it free of charge 24 hours before the start.'
  ],
  subscription_auto_renew_off: [
    'Renewal switched off — subscription valid until {{ends_at}}',
    'automatic renewal of your {{plan_name}} subscription is off. The subscription is valid until {{ends_at}}; you can switch renewal back on at any time in your subscription settings.'
  ],
  subscription_refund_sent: [
    'Refund of {{amount}} sent',
    'we have sent the refund of {{amount}} for subscription {{subscription_number}}.'
  ],
  subscription_payment_request: [
    'Subscription payment {{plan_name}} — {{amount}}',
    'to continue your subscription, please pay {{amount}} by {{due_date}}.{{payment_block}}'
  ]
};
