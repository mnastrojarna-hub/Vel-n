<?php
// MotoGo24 Předplatné — fakturace na firmu při koupi a ve správě (js/subscription-company.js).
// Pole se ukáže jen když ho server ohlásí (get_subscription_offer → company_invoice). Smlouva zůstává na jméno zákazníka.
return [
    'sub.ui.co_title' => 'Rechnungsdaten',
    'sub.ui.co_toggle' => 'Auf Firma abrechnen',
    'sub.ui.co_note' => 'Der Abovertrag bleibt auf deinen Namen; die Firma steht nur auf den Belegen.',
    'sub.ui.co_name' => 'Firmenname',
    'sub.ui.co_ico' => 'Firmen-ID',
    'sub.ui.co_dic' => 'USt-IdNr. (optional)',
    'sub.ui.co_address' => 'Firmenadresse (Sitz)',
    'sub.ui.co_err_fill' => 'Bitte Firmennamen oder Firmen-ID eintragen.',
    'sub.ui.co_err_ico' => 'Die Firmen-ID hat kein gültiges Format.',
    'sub.ui.co_err_dic' => 'Die USt-IdNr. hat kein gültiges Format.',
    'sub.ui.co_err_save' => 'Die Firmendaten konnten nicht gespeichert werden. Bitte versuche es erneut.',
    'sub.ui.co_save' => 'Rechnungsdaten speichern',
    'sub.ui.co_saved' => 'Rechnungsdaten gespeichert. Wir verwenden sie für künftige Belege.',
    'sub.ui.co_cleared' => 'Künftige Belege stellen wir auf deinen Namen aus.',
];
