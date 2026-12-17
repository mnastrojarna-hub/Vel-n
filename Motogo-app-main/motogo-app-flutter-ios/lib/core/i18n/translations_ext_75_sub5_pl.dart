// Předplatné — 5. vlna textů (pl): rozpis ceny ze serveru (řádek + důvod),
// důvod storna u úpravy, fakta tarifu v odmítnutích (migrace 20261215b7*).
// Registrace v `translations.dart`; klíče shodné ve všech 8 jazycích.

const Map<String, Map<String, String>> translationsExt75Sub5Pl = {
  'pl': {
    'subBd_rent_subscription': 'Wynajem motocykla — bezpłatnie w ramach abonamentu {plan}',
    'subBd_gear_subscription': 'Wyposażenie i akcesoria — bezpłatnie w ramach abonamentu {plan}',
    'subBd_gear_paid': 'Akcesoria i wyposażenie',
    'subBd_extra_days_over_limit': 'Dodatkowe dni ponad limit taryfy {plan} (limit {limit}, dodatkowo {days}) w zwykłej cenie dziennej',
    'subBd_extra_days_adjust': 'Korekta ceny wynajmu z abonamentu',
    'subBd_extra_days_waived_waived_by_staff': 'Dodatkowe dni ponad limit taryfy {plan} ({days}) — darowane przez obsługę, bezpłatnie',
    'subBd_delivery_tariff_rate': 'Dostawa / odbiór — obniżona stawka taryfy {plan} ({base} + {rate}/km), poza abonamentem',
    'subBd_delivery_standard_rate': 'Dostawa / odbiór — poza abonamentem',
    'subBd_rounding_card_rounding': 'Zaokrąglenie / wyrównanie płatności kartą',
    'subEdExtraDaysPlan': 'Dodatkowe dni ponad limit taryfy {plan} ({limit} dni na wynajem): {n} — dopłata {price} (cena zwykła).',
    'subEdFreePlan': 'Zmiana w ramach abonamentu {plan} — 0 Kč.',
    'subEdRefundFree': 'Zwrócimy {amount} (100 %) — motocykl nie został jeszcze odebrany, a jako abonent anulujesz bezpłatnie.',
    'subEdRefundTier': 'Za usunięte płatne dni zwrócimy {amount} ({pct} %) zgodnie z warunkami anulowania — decyduje czas do początku wynajmu.',
    'subFact_pause': 'Taryfa {plan} ma między wynajmami przerwę {n} dni.',
    'subFact_max_future': 'W taryfie {plan} możesz mieć jednocześnie najwyżej {n} przyszłych rezerwacji.',
    'subFact_overdue': 'Od {date} mamy nieopłaconą płatność {amount}.',
    'subFact_plan': 'Twoja taryfa: {plan}.',
    'subWhy_sub_not_active': 'Abonament nie jest teraz aktywny, dlatego nie można użyć obniżonej stawki dostawy.',
    'subHow_sub_not_active': 'Stan i ewentualną płatność znajdziesz w zarządzaniu abonamentem.',
    'pdSwapPayFirst': 'Ta wymiana ma dopłatę, którą trzeba najpierw zapłacić. Nic się nie zmieniło i nic nie pobraliśmy – potwierdź wymianę ponownie i przejdź do płatności.',
    'subEdNoRefund': 'Krótszy wynajem — 0 Kč. Nic nie zwracamy, bo za usuwane dni nic nie dopłacałeś.',
  },
};
