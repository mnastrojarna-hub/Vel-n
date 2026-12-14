<?php
// MotoGo24 Předplatné — ztracená vazba platební karty u měsíčního předplatného (P13 F-K, FK1, 2026-12-14).
// {date} dosazuje JS. Žádná hláška neposílá zákazníka „zavolat / napsat“ (P10 §5).
return [
    'sub.ui.nc_title' => 'Karta płatnicza nie jest już podłączona',
    'sub.ui.nc_text' => 'Subskrypcja działa dalej do {date}. Bez podłączonej karty nie możemy jednak pobrać kolejnej raty miesięcznej — podaj kartę ponownie, aby subskrypcja trwała bez przerwy.',
    'sub.ui.nc_text0' => 'Subskrypcja działa dalej do opłaconej daty. Bez podłączonej karty nie możemy jednak pobrać kolejnej raty miesięcznej — podaj kartę ponownie, aby subskrypcja trwała bez przerwy.',
    'sub.ui.b_rebind_card' => 'Podaj kartę ponownie',
    'sub.ui.rt_card_ok' => 'Dziękujemy, weryfikujemy kartę. Gdy bank ją potwierdzi, ta strona sama się odświeży.',
    'sub.ui.rt_card_done' => 'Gotowe — karta jest podłączona i kolejne raty będziemy pobierać z niej.',
    'sub.ui.rt_card_cancel' => 'Podawanie karty nie zostało dokończone. Nic się nie zmieniło — kartę możesz podać w każdej chwili przyciskiem poniżej.',
    'sub.ui.rt_card_slow' => 'Potwierdzenie karty jeszcze nie dotarło. Jeśli podawanie karty zostało dokończone, odśwież tę stronę za chwilę; w przeciwnym razie podaj kartę jeszcze raz przyciskiem poniżej.',
    'sub.ui.e_not_monthly' => 'Ta subskrypcja nie jest opłacana miesięcznie kartą, więc nie trzeba podawać karty. Wczytaj aktualny stan.',
    'sub.ui.e_rebind_wrong_status' => 'Karty nie można teraz podać, ponieważ stan subskrypcji w międzyczasie się zmienił. Wczytaj aktualny stan — zobaczysz kolejny krok.',
    'sub.ui.e_rebind_unavailable' => 'Podanie karty jest teraz niedostępne. Spróbuj ponownie później — w tym czasie subskrypcja działa dalej do opłaconej daty.',
];
