<?php
// MotoGo24 Předplatné — „proč je to zdarma / proč se to platí“ u výpůjčky z předplatného a věty pro zbylé kódy
// odmítnutí (2026-12-17). {…} dosazuje JS. Úplnost kódů hlídá scripts/sub_codes_check.php.
return [
    'sub.ui.w_rent' => 'Motorradmiete: 0 Kč — kostenlos im Rahmen Ihres Abos {plan}',
    'sub.ui.w_gear' => 'Ausrüstung für Fahrer und Beifahrer: 0 Kč — kostenlos im Rahmen Ihres Abos',
    'sub.ui.w_cancel' => 'Stornierung und Verkürzung der Buchung: kostenlos bis zur Übernahme des Motorrads — im Rahmen Ihres Abos',
    'sub.ui.w_limit' => 'Der Tarif {plan} erlaubt eine Miete von höchstens {days} am Stück. Ein längerer Zeitraum ist nur mit Zuzahlung für Zusatztage nach Preisliste möglich.',
    'sub.ui.w_delivery' => 'Zustellung und Abholung sind nicht Teil des Abos — Sie zahlen sie zum ermäßigten Satz Ihres Tarifs.',
    'sub.ui.w_total_free' => 'Zu zahlen: {price} — kostenlos im Rahmen Ihres Abos {plan}',
    'sub.ui.w_total_delivery' => 'Zu zahlen: {price} — nur die Zustellung zum Tarifsatz; die Miete ist kostenlos im Rahmen Ihres Abos {plan}',
    'sub.ui.w_extra_paid' => 'Zusatztage über dem Tariflimit ({n}): {price} — werden nach Preisliste berechnet, weil sie über das Abo hinausgehen',
    'sub.ui.w_extra_waived' => 'Von unserem Team erlassene Zusatztage ({n}): 0 Kč',
    'sub.ui.w_delivery_paid' => 'Zustellung / Abholung: {price} — nicht Teil des Abos, berechnet zum ermäßigten Satz Ihres Tarifs',
    'sub.ui.w_list' => 'Listenpreis für diesen Zeitraum: {price}. Mit dem Abo {plan}: 0 Kč.',
    'sub.ui.w_confirm' => 'Motorradmiete und Ausrüstung: 0 Kč — kostenlos im Rahmen Ihres Abos {plan}.',
    'sub.ui.w_confirm_paid' => 'Sie haben {price} bezahlt — nur das, was nicht Teil des Abos ist (Zustellung zum Tarifsatz, gegebenenfalls Zusatztage über dem Tariflimit).',
    'sub.ui.w_booking_free' => '0 Kč — kostenlos im Rahmen Ihres Abos',
    'sub.ui.e_unknown' => 'Das konnte gerade nicht abgeschlossen werden. Bitte versuchen Sie es erneut. Wenn es auch dann nicht klappt, schreiben Sie uns an {email} oder rufen Sie {phone} an — wir helfen Ihnen.',
    'sub.ui.e_early_start_blocked' => 'Sie können nicht sofort losfahren: Sie haben in den letzten 12 Monaten ein anderes Abo widerrufen, daher können Sie erst nach Ablauf der Widerrufsfrist fahren. Das Datum sehen Sie in der Abo-Verwaltung.',
    'sub.ui.e_customer_overlap' => 'In diesem Zeitraum haben Sie bereits eine andere Buchung. Bitte wählen Sie einen anderen Zeitraum oder ändern Sie zuerst die andere Buchung.',
    'sub.ui.e_active_subscription' => 'Solange Ihr Abo läuft, ist das nicht möglich. Bitte beenden Sie das Abo zuerst in der Abo-Verwaltung.',
    'sub.ui.e_card_active' => 'Die Zahlungskarte ist wieder verbunden, eine Eingabe ist nicht nötig. Bitte laden Sie den aktuellen Stand.',
];
