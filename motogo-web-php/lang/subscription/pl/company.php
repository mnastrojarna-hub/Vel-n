<?php
// MotoGo24 Předplatné — fakturace na firmu při koupi a ve správě (js/subscription-company.js).
// Pole se ukáže jen když ho server ohlásí (get_subscription_offer → company_invoice). Smlouva zůstává na jméno zákazníka.
return [
    'sub.ui.co_title' => 'Dane do faktury',
    'sub.ui.co_toggle' => 'Faktura na firmę',
    'sub.ui.co_note' => 'Umowa abonamentu pozostaje na Twoje nazwisko; firma będzie tylko na dokumentach.',
    'sub.ui.co_name' => 'Nazwa firmy',
    'sub.ui.co_ico' => 'Numer identyfikacyjny firmy',
    'sub.ui.co_dic' => 'Numer VAT (opcjonalnie)',
    'sub.ui.co_address' => 'Adres firmy (siedziba)',
    'sub.ui.co_err_fill' => 'Podaj nazwę firmy lub numer identyfikacyjny firmy.',
    'sub.ui.co_err_ico' => 'Numer identyfikacyjny firmy ma nieprawidłowy format.',
    'sub.ui.co_err_dic' => 'Numer VAT ma nieprawidłowy format.',
    'sub.ui.co_err_save' => 'Nie udało się zapisać danych firmy. Spróbuj ponownie.',
    'sub.ui.co_save' => 'Zapisz dane do faktury',
    'sub.ui.co_saved' => 'Dane do faktury zapisane. Użyjemy ich na kolejnych dokumentach.',
    'sub.ui.co_cleared' => 'Kolejne dokumenty wystawimy na Twoje nazwisko.',
];
