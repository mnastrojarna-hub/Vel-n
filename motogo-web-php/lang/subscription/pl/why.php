<?php
// MotoGo24 Předplatné — „proč je to zdarma / proč se to platí“ u výpůjčky z předplatného a věty pro zbylé kódy
// odmítnutí (2026-12-17). {…} dosazuje JS. Úplnost kódů hlídá scripts/sub_codes_check.php.
return [
    'sub.ui.w_rent' => 'Wypożyczenie motocykla: 0 Kč — gratis w ramach Twojej subskrypcji {plan}',
    'sub.ui.w_gear' => 'Wyposażenie dla kierowcy i pasażera: 0 Kč — gratis w ramach Twojej subskrypcji',
    'sub.ui.w_cancel' => 'Anulowanie i skrócenie rezerwacji: gratis do momentu odbioru motocykla — w ramach Twojej subskrypcji',
    'sub.ui.w_limit' => 'Taryfa {plan} pozwala na wypożyczenie najwyżej na {days} z rzędu. Dłuższy termin jest możliwy tylko z dopłatą za dodatkowe dni według cennika.',
    'sub.ui.w_delivery' => 'Dostawa i odbiór nie są częścią subskrypcji — płacisz za nie obniżoną stawką swojej taryfy.',
    'sub.ui.w_total_free' => 'Do zapłaty: {price} — gratis w ramach Twojej subskrypcji {plan}',
    'sub.ui.w_total_delivery' => 'Do zapłaty: {price} — tylko dostawa według stawki taryfy; wypożyczenie jest gratis w ramach Twojej subskrypcji {plan}',
    'sub.ui.w_extra_paid' => 'Dodatkowe dni ponad limit taryfy ({n}): {price} — płatne według cennika, ponieważ wykraczają poza subskrypcję',
    'sub.ui.w_extra_waived' => 'Dodatkowe dni darowane przez obsługę ({n}): 0 Kč',
    'sub.ui.w_delivery_paid' => 'Dostawa / odbiór: {price} — nie jest częścią subskrypcji, liczona obniżoną stawką taryfy',
    'sub.ui.w_list' => 'Zwykła cena tego terminu: {price}. Z subskrypcją {plan}: 0 Kč.',
    'sub.ui.w_confirm' => 'Wypożyczenie motocykla i wyposażenie: 0 Kč — gratis w ramach Twojej subskrypcji {plan}.',
    'sub.ui.w_confirm_paid' => 'Zapłacono {price} — tylko to, co nie jest częścią subskrypcji (dostawa według stawki taryfy, ewentualnie dodatkowe dni ponad limit taryfy).',
    'sub.ui.w_booking_free' => '0 Kč — gratis w ramach Twojej subskrypcji',
    'sub.ui.e_unknown' => 'Nie udało się tego teraz dokończyć. Spróbuj ponownie. Jeśli nadal się nie uda, napisz do nas na {email} lub zadzwoń pod {phone} — pomożemy.',
    'sub.ui.e_early_start_blocked' => 'Nie można zacząć jeździć od razu: w ostatnich 12 miesiącach odstąpiono od innej subskrypcji, więc jeździć można dopiero po upływie terminu na odstąpienie. Datę widać w zarządzaniu subskrypcją.',
    'sub.ui.e_customer_overlap' => 'W tym terminie masz już inną rezerwację. Wybierz inny termin albo najpierw zmień tamtą rezerwację.',
    'sub.ui.e_active_subscription' => 'Dopóki trwa Twoja subskrypcja, nie można tego zrobić. Najpierw zakończ subskrypcję w zarządzaniu subskrypcją.',
    'sub.ui.e_card_active' => 'Karta płatnicza jest znów podłączona, nie trzeba jej podawać. Wczytaj aktualny stan.',
];
