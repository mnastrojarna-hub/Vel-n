<?php
// MotoGo24 Předplatné — soulad s finálním SQL (P12c, 2026-12-14): odhad doplatku vyššího tarifu, důvody neobnovené
// platby, stav plateb, pozastavení obsluhou, dluh ukončeného předplatného. {…} dosazuje JS.
return [
    'sub.ui.a_up_quote_est' => 'Przejście na {plan}: dopłata około {price}, potem {monthly} miesięcznie. Dokładną kwotę obliczymy w chwili płatności i zobaczysz ją na stronie płatności przed potwierdzeniem; przy płatności kartą zapisaną przy subskrypcji pobierzemy ją od razu i pokażemy w potwierdzeniu.',
    'sub.ui.rt_up_paid' => 'Pobraliśmy dopłatę {price} z Twojej karty. Taryfa {plan} włączy się, gdy bank potwierdzi płatność — ta strona sama się odświeży.',
    'sub.ui.rt_up_done' => 'Gotowe — dopłata {price} jest opłacona i obowiązuje taryfa {plan}.',
    'sub.ui.e_upgrade_not_charged' => 'Nie udało się pobrać dopłaty z karty, taryfa się nie zmieniła. Spróbuj ponownie albo wybierz przelew / QR lub kryptowalutę.',
    'sub.ui.nr_withdrawn' => 'Powód: odstąpiono od umowy subskrypcji.',
    'sub.ui.nr_auto_renew_off' => 'Powód: automatyczne odnawianie było wyłączone, a okres w międzyczasie się skończył.',
    'sub.ui.nr_other_subscription' => 'Powód: masz już inną trwającą subskrypcję.',
    'sub.ui.nr_plan_gone' => 'Powód: tej taryfy nie ma już w ofercie.',
    'sub.ui.nr_sales_closed' => 'Powód: sprzedaż subskrypcji jest teraz wstrzymana.',
    'sub.ui.nr_cancelled_by_staff' => 'Powód: subskrypcję zakończyła obsługa.',
    'sub.ui.nr_blocked' => 'Powód: konto jest zablokowane.',
    'sub.ui.e_auto_renew_off' => 'Kolejnego okresu nie można teraz opłacić, ponieważ automatyczne odnawianie jest wyłączone. Włącz je i spróbuj ponownie.',
    'sub.ui.e_delivery_payment_required' => 'Rezerwacja ma nieopłaconą dostawę. Opłać ją w Moje rezerwacje, a potem spróbuj ponownie.',
    'sub.ui.e_needs_card' => 'Do subskrypcji nie jest podłączona karta płatnicza. Podaj ją ponownie — potem będzie można kontynuować.',
    'sub.ui.ps_void' => 'anulowano, nie pobrano',
    'sub.ui.op_debt' => 'Zaległa kwota',
    'sub.ui.m_admin_suspended' => 'Subskrypcję wstrzymała obsługa MotoGo24. Odezwiemy się e-mailem z dalszymi krokami — do tego czasu nie trzeba nic płacić. Kontakt: {email}, {phone}.',
    'sub.ui.rv_debt_title' => 'Nieopłacona kwota z zakończonej subskrypcji',
    'sub.ui.rv_debt_text' => 'Z zakończonej subskrypcji pozostało do zapłaty {price}. Zapłata zamyka dług; nie przywraca subskrypcji.',
];
