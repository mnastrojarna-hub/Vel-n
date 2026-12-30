// ===== _shared/subscription/texts-d.ts =====
// Záložní texty e-mailů předplatného (P6) — pl, uk. Viz texts-a.ts.
export const TEXTS_PL = {
  _greet: [
    '',
    'Dzień dobry, {{first_name}},'
  ],
  _manage: [
    '',
    'Zarządzaj subskrypcją'
  ],
  _team: [
    '',
    'Zespół MotoGo24 · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Następna rata {{price_monthly}}: {{next_payment_date}} (pobierzemy ją automatycznie z karty).'
  ],
  _paid_full: [
    '',
    'Opłacono za cały okres. Dziękujemy!'
  ],
  _discount_line: [
    '',
    'Zastosowany rabat ({{discount_codes}}): −{{discount_total}} od ceny pierwszego okresu.'
  ],
  _card_renew: [
    '',
    'Za rok subskrypcja odnowi się automatycznie, a kolejny rok pobierzemy z karty — przypomnimy miesiąc i tydzień wcześniej; odnowienie możesz w każdej chwili wyłączyć.'
  ],
  _start_later: [
    '',
    'Pierwsze wypożyczenie możesz rozpocząć od {{usable_from}} — zarezerwować możesz już teraz. Chcesz jeździć wcześniej? Potwierdź to w zarządzaniu subskrypcją.'
  ],
  _how_card: [
    '',
    'na twoją kartę płatniczą'
  ],
  _how_bank: [
    '',
    'na podany rachunek bankowy'
  ],
  _how_crypto: [
    '',
    'w kryptowalucie na adres, który podasz w osobnym e-mailu'
  ],
  _renew_card: [
    '',
    '{{charge_date}} pobierzemy z karty {{next_price}} za kolejny okres.'
  ],
  _renew_order: [
    '',
    'Aby kontynuować, opłać kolejny okres ({{next_price}}) do {{ends_at}} w zarządzaniu subskrypcją.'
  ],
  _off_auto: [
    '',
    'automatyczne odnowienie jest wyłączone'
  ],
  _off_sales: [
    '',
    'subskrypcja nie jest już oferowana'
  ],
  _pay_title: [
    '',
    'Dane do płatności'
  ],
  _pay_account: [
    '',
    'Rachunek'
  ],
  _pay_vs: [
    '',
    'Symbol zmienny'
  ],
  _pay_amount: [
    '',
    'Kwota'
  ],
  _contract_later: [
    '',
    'Umowę subskrypcji wyślemy w osobnym e-mailu.'
  ],
  subscription_confirmed: [
    'Witamy w Subskrypcji MotoGo24 — pakiet {{plan_name}} jest aktywny',
    'dziękujemy za wybór Subskrypcji MotoGo24. Pakiet <strong>{{plan_name}}</strong>, umowa nr {{subscription_number}}, ważna od {{starts_at}} do {{ends_at}}. {{next_payment_line}}<br><br>W cenie: wszystkie motocykle, na które masz uprawnienia, nielimitowane wypożyczenia bez limitu kilometrów, wyposażenie dla ciebie i pasażera oraz dostawa za {{delivery_km_rate}} za km (na terenie Czech). Jedno wypożyczenie trwa maksymalnie {{max_rental_days}} dni, między wypożyczeniami jest przerwa {{pause_days}} dni i możesz mieć do {{max_future_bookings}} przyszłych rezerwacji. {{start_note}}<br><br>W załączniku potwierdzenie płatności i umowa. W ciągu 14 dni możesz odstąpić od umowy w zarządzaniu subskrypcją.'
  ],
  subscription_payment_receipt: [
    'Rata {{seq}}/12 opłacona — Subskrypcja MotoGo24',
    'dziękujemy, otrzymaliśmy ratę {{amount}} za subskrypcję {{plan_name}}. Potwierdzenie w załączniku.'
  ],
  subscription_payment_failed: [
    'Płatność za subskrypcję nie powiodła się',
    'nie udało się pobrać raty {{amount}} z karty. Spróbujemy ponownie; najszybciej sprawdź kartę lub opłać ratę teraz w zarządzaniu subskrypcją. Subskrypcja na razie działa dalej.'
  ],
  subscription_reminder_2: [
    'Przypomnienie o nieopłaconej racie',
    'rata subskrypcji {{plan_name}} jest nadal nieopłacona. Jeśli nie zostanie opłacona do {{suspend_date}}, zawiesimy subskrypcję.'
  ],
  subscription_suspended: [
    'Subskrypcja zawieszona — do zapłaty {{due_total}}',
    'przykro nam. Nowych wypożyczeń z subskrypcji nie można teraz tworzyć, a przyszłe rezerwacje anulujemy 24 godziny przed rozpoczęciem, jeśli dług nie zostanie spłacony. Po zapłacie wszystko od razu działa dalej. Bez zapłaty do {{accelerate_date}} wymagalne staną się wszystkie pozostałe raty do końca okresu ({{remaining_total}}).'
  ],
  subscription_final_notice: [
    'Ostatnie wezwanie przed postawieniem w stan wymagalności',
    'raty subskrypcji {{plan_name}} są nadal nieopłacone ({{due_total}}). Bez zapłaty do {{accelerate_date}} wymagalne staną się wszystkie pozostałe raty ({{remaining_total}}).'
  ],
  subscription_accelerated: [
    'Wezwanie do zapłaty pozostałej ceny subskrypcji',
    'ponieważ raty pozostały nieopłacone, zgodnie z art. 7.5 umowy wymagalne stały się wszystkie pozostałe raty: {{remaining_total}}, termin {{due_date}}. Po zapłacie przywrócimy subskrypcję do {{ends_at}}.{{payment_block}}'
  ],
  subscription_resumed: [
    'Gotowe — subskrypcja znów działa',
    'dziękujemy za zapłatę {{amount}}. Subskrypcja {{plan_name}} znów działa i jest ważna do {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Twoja subskrypcja odnowi się {{ends_at}} na kolejny rok',
    'pakiet {{next_plan_name}}, cena {{next_price_line}}. {{renewal_line}} Aby zmienić pakiet lub nie kontynuować, ustaw to do {{ends_at}} w zarządzaniu subskrypcją.'
  ],
  subscription_renewal_off_notice: [
    'Twoja subskrypcja kończy się {{ends_at}}',
    'subskrypcja {{plan_name}} jest ważna do {{ends_at}} i nie zostanie odnowiona ({{off_reason}}). Do tego czasu jeździsz jak dotąd.'
  ],
  subscription_renewal_failed: [
    'Odnowienie subskrypcji nie powiodło się',
    'nie udało się pobrać z karty płatności za kolejny okres. Będziemy próbować do {{grace_until}} — sprawdź kartę lub przejdź na płatność miesięczną. Jeśli płatność nie przejdzie, subskrypcja się zakończy; nic nam nie jesteś winien.'
  ],
  subscription_renewed: [
    'Subskrypcja odnowiona do {{ends_at}}',
    'dziękujemy! Subskrypcja {{plan_name}} trwa dalej w kolejnym okresie od {{starts_at}} do {{ends_at}}.'
  ],
  subscription_ended: [
    'Twoja subskrypcja się zakończyła',
    'subskrypcja {{plan_name}} się zakończyła. Dziękujemy za wspólne jazdy. Zwykłe ceny obowiązują dalej, a subskrypcję możesz w każdej chwili kupić ponownie.'
  ],
  subscription_upgraded: [
    'Pakiet zmieniony na {{plan_name}}',
    'zmiana na pakiet {{plan_name}} zakończona (dopłata {{amount}}). Jedno wypożyczenie teraz do {{max_rental_days}} dni, przerwa {{pause_days}} dni. Ważna do {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Potwierdzenie odstąpienia od umowy',
    'potwierdzamy odstąpienie od umowy subskrypcji {{subscription_number}}. Część proporcjonalna za korzystanie: {{used_amount}}. Zwrócimy {{refund_amount}} {{refund_how}} w ciągu 14 dni.'
  ],
  subscription_conflict: [
    'Twoja rezerwacja {{booking_number}} wymaga zmiany',
    'motocykl został zwrócony później i przesunęła się twoja przerwa. W zarządzaniu rezerwacją możesz bezpłatnie przesunąć rezerwację {{booking_number}}, bezpłatnie ją anulować lub zachować w zwykłej cenie. Bez wyboru anulujemy ją bezpłatnie 24 godziny przed rozpoczęciem.'
  ],
  subscription_auto_renew_off: [
    'Odnowienie wyłączone — ważna do {{ends_at}}',
    'automatyczne odnowienie subskrypcji {{plan_name}} jest wyłączone. Subskrypcja jest ważna do {{ends_at}}; odnowienie możesz w każdej chwili włączyć w zarządzaniu subskrypcją.'
  ],
  subscription_refund_sent: [
    'Zwrot {{amount}} wysłany',
    'wysłaliśmy zwrot {{amount}} do subskrypcji {{subscription_number}}.'
  ],
  subscription_payment_request: [
    'Płatność za subskrypcję {{plan_name}} — {{amount}}',
    'aby kontynuować subskrypcję, zapłać {{amount}} do {{due_date}}.{{payment_block}}'
  ]
};
export const TEXTS_UK = {
  _greet: [
    '',
    'Вітаємо, {{first_name}}!'
  ],
  _manage: [
    '',
    'Керувати передплатою'
  ],
  _team: [
    '',
    'Команда MotoGo24 · +420 774 256 271 · info@motogo24.cz'
  ],
  _next_monthly: [
    '',
    'Наступний платіж {{price_monthly}}: {{next_payment_date}} (спишемо з картки автоматично).'
  ],
  _paid_full: [
    '',
    'Оплачено за весь період. Дякуємо!'
  ],
  _discount_line: [
    '',
    'Застосована знижка ({{discount_codes}}): −{{discount_total}} від ціни першого періоду.'
  ],
  _card_renew: [
    '',
    'Через рік передплата поновиться автоматично, і наступний рік ми спишемо з картки — нагадаємо за місяць і за тиждень; поновлення можна будь-коли вимкнути.'
  ],
  _start_later: [
    '',
    'Першу оренду можна почати з {{usable_from}} — забронювати її можна вже зараз. Хочете їздити раніше? Підтвердіть це в керуванні передплатою.'
  ],
  _how_card: [
    '',
    'на вашу платіжну картку'
  ],
  _how_bank: [
    '',
    'на вказаний банківський рахунок'
  ],
  _how_crypto: [
    '',
    'у криптовалюті на адресу, яку ви вкажете за окремим листом'
  ],
  _renew_card: [
    '',
    '{{charge_date}} ми спишемо з картки {{next_price}} за наступний період.'
  ],
  _renew_order: [
    '',
    'Щоб продовжити, сплатіть наступний період ({{next_price}}) до {{ends_at}} у керуванні передплатою.'
  ],
  _off_auto: [
    '',
    'автоматичне поновлення вимкнене'
  ],
  _off_sales: [
    '',
    'передплата більше не пропонується'
  ],
  _pay_title: [
    '',
    'Платіжні дані'
  ],
  _pay_account: [
    '',
    'Рахунок'
  ],
  _pay_vs: [
    '',
    'Змінний символ'
  ],
  _pay_amount: [
    '',
    'Сума'
  ],
  _contract_later: [
    '',
    'Договір передплати надішлемо окремим листом.'
  ],
  subscription_confirmed: [
    'Вітаємо в Передплаті MotoGo24 — тариф {{plan_name}} активний',
    'дякуємо, що обрали Передплату MotoGo24. Тариф <strong>{{plan_name}}</strong>, договір № {{subscription_number}}, діє з {{starts_at}} до {{ends_at}}. {{next_payment_line}}<br><br>У ціні: усі мотоцикли, на які у вас є посвідчення, необмежена кількість оренд без ліміту кілометрів, екіпірування для вас і пасажира та доставка за {{delivery_km_rate}} за км (у межах Чехії). Одна оренда триває щонайбільше {{max_rental_days}} днів, між орендами пауза {{pause_days}} днів, і наперед можна мати до {{max_future_bookings}} бронювань. {{start_note}}<br><br>У вкладенні — підтвердження оплати та договір. Протягом 14 днів можна відмовитися від договору в керуванні передплатою.'
  ],
  subscription_payment_receipt: [
    'Платіж {{seq}}/12 сплачено — Передплата MotoGo24',
    'дякуємо, ми отримали платіж {{amount}} за передплату {{plan_name}}. Підтвердження у вкладенні.'
  ],
  subscription_payment_failed: [
    'Не вдалося оплатити передплату',
    'не вдалося списати платіж {{amount}} з картки. Ми спробуємо ще раз; найшвидше перевірити картку або сплатити зараз у керуванні передплатою. Передплата поки діє далі.'
  ],
  subscription_reminder_2: [
    'Нагадування про несплачений платіж',
    'платіж за передплату {{plan_name}} досі не сплачено. Якщо його не буде сплачено до {{suspend_date}}, ми призупинимо передплату.'
  ],
  subscription_suspended: [
    'Передплату призупинено — до сплати {{due_total}}',
    'нам шкода. Нові оренди з передплати зараз створити не можна, а майбутні бронювання ми скасуємо за 24 години до початку, якщо борг не буде сплачено. Після оплати все одразу запрацює. Без оплати до {{accelerate_date}} до сплати стануть усі решта платежів до кінця періоду ({{remaining_total}}).'
  ],
  subscription_final_notice: [
    'Остання вимога перед достроковим стягненням',
    'платежі за передплату {{plan_name}} досі не сплачено ({{due_total}}). Без оплати до {{accelerate_date}} до сплати стануть усі решта платежів ({{remaining_total}}).'
  ],
  subscription_accelerated: [
    'Вимога сплатити решту ціни передплати',
    'оскільки платежі залишилися несплаченими, згідно з п. 7.5 договору до сплати стали всі решта платежів: {{remaining_total}}, строк {{due_date}}. Після оплати ми відновимо передплату до {{ends_at}}.{{payment_block}}'
  ],
  subscription_resumed: [
    'Готово — передплата знову діє',
    'дякуємо за оплату {{amount}}. Передплата {{plan_name}} знову діє до {{ends_at}}.'
  ],
  subscription_renewal_notice: [
    'Ваша передплата поновиться {{ends_at}} на наступний рік',
    'тариф {{next_plan_name}}, ціна {{next_price_line}}. {{renewal_line}} Щоб змінити тариф або не продовжувати, налаштуйте це до {{ends_at}} у керуванні передплатою.'
  ],
  subscription_renewal_off_notice: [
    'Ваша передплата закінчується {{ends_at}}',
    'передплата {{plan_name}} діє до {{ends_at}} і не поновиться ({{off_reason}}). До того часу ви їздите як завжди.'
  ],
  subscription_renewal_failed: [
    'Не вдалося поновити передплату',
    'не вдалося списати з картки оплату за наступний період. Ми пробуватимемо до {{grace_until}} — перевірте картку або перейдіть на щомісячну оплату. Якщо оплата не пройде, передплата закінчиться; ви нам нічого не винні.'
  ],
  subscription_renewed: [
    'Передплату поновлено до {{ends_at}}',
    'дякуємо! Передплата {{plan_name}} продовжується наступним періодом з {{starts_at}} до {{ends_at}}.'
  ],
  subscription_ended: [
    'Ваша передплата закінчилася',
    'передплата {{plan_name}} закінчилася. Дякуємо, що їздили з нами. Звичайні ціни діють далі, і передплату можна будь-коли оформити знову.'
  ],
  subscription_upgraded: [
    'Тариф змінено на {{plan_name}}',
    'перехід на тариф {{plan_name}} виконано (доплата {{amount}}). Одна оренда тепер до {{max_rental_days}} днів, пауза {{pause_days}} днів. Діє до {{ends_at}}.'
  ],
  subscription_withdrawn: [
    'Підтвердження відмови від договору',
    'підтверджуємо вашу відмову від договору передплати {{subscription_number}}. Пропорційна частина за користування: {{used_amount}}. Повернемо {{refund_amount}} {{refund_how}} протягом 14 днів.'
  ],
  subscription_conflict: [
    'Ваше бронювання {{booking_number}} потребує змін',
    'мотоцикл повернули пізніше, і ваша пауза зсунулася. У керуванні бронюванням можна безкоштовно перенести бронювання {{booking_number}}, безкоштовно скасувати його або залишити за звичайною ціною. Без вибору ми безкоштовно скасуємо його за 24 години до початку.'
  ],
  subscription_auto_renew_off: [
    'Поновлення вимкнено — діє до {{ends_at}}',
    'автоматичне поновлення передплати {{plan_name}} вимкнене. Передплата діє до {{ends_at}}; поновлення можна будь-коли знову увімкнути в керуванні передплатою.'
  ],
  subscription_refund_sent: [
    'Повернення {{amount}} надіслано',
    'ми надіслали повернення {{amount}} за передплату {{subscription_number}}.'
  ],
  subscription_payment_request: [
    'Оплата передплати {{plan_name}} — {{amount}}',
    'щоб продовжити передплату, сплатіть {{amount}} до {{due_date}}.{{payment_block}}'
  ]
};
