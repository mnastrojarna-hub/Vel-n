// Předplatné — 5. vlna textů (cs): rozpis ceny ze serveru (řádek + důvod),
// důvod storna u úpravy, fakta tarifu v odmítnutích (migrace 20261215b7*).
// Registrace v `translations.dart`; klíče shodné ve všech 8 jazycích.

const Map<String, Map<String, String>> translationsExt75Sub5Cs = {
  'cs': {
    'subBd_rent_subscription': 'Pronájem motorky — zdarma v rámci předplatného {plan}',
    'subBd_gear_subscription': 'Výbava a příslušenství — zdarma v rámci předplatného {plan}',
    'subBd_gear_paid': 'Příslušenství a výbava',
    'subBd_extra_days_over_limit': 'Dny navíc nad limit tarifu {plan} (limit {limit}, navíc {days}) za běžnou denní cenu',
    'subBd_extra_days_adjust': 'Úprava ceny výpůjčky z předplatného',
    'subBd_extra_days_waived_waived_by_staff': 'Dny navíc nad limit tarifu {plan} ({days}) — prominuto obsluhou, zdarma',
    'subBd_delivery_tariff_rate': 'Přistavení / odvoz — zvýhodněná sazba tarifu {plan} ({base} + {rate}/km), není součástí předplatného',
    'subBd_delivery_standard_rate': 'Přistavení / odvoz — není součástí předplatného',
    'subBd_rounding_card_rounding': 'Zaokrouhlení / dorovnání platby kartou',
    'subEdExtraDaysPlan': 'Dny navíc nad limit tarifu {plan} ({limit} dní na výpůjčku): {n} — doplatek {price} (běžná cena).',
    'subEdFreePlan': 'Změna v rámci předplatného {plan} — 0 Kč.',
    'subEdRefundFree': 'Vrátíme {amount} (100 %) — motorku jsi ještě nepřevzal a jako předplatitel máš storno zdarma.',
    'subEdRefundTier': 'Za odebrané placené dny vrátíme {amount} ({pct} %) podle storno podmínek — rozhoduje čas do začátku výpůjčky.',
    'subFact_pause': 'Tarif {plan} má mezi výpůjčkami pauzu {n} dní.',
    'subFact_max_future': 'V tarifu {plan} můžeš mít najednou nejvýše {n} budoucích rezervací.',
    'subFact_overdue': 'Neuhrazenou platbu {amount} evidujeme od {date}.',
    'subFact_plan': 'Tvůj tarif: {plan}.',
    'subWhy_sub_not_active': 'Předplatné teď není aktivní, zvýhodněnou sazbu dopravy proto nejde použít.',
    'subHow_sub_not_active': 'Stav a případnou úhradu najdeš ve správě předplatného.',
    'pdSwapPayFirst': 'Výměna má doplatek, který je potřeba nejdřív zaplatit. Nic jsme nestrhli a nic se nezměnilo – potvrď výměnu znovu a pokračuj k platbě.',
    'subEdNoRefund': 'Kratší výpůjčka — 0 Kč. Nic se nevrací, protože za odebírané dny jsi nic nedoplácel.',
  },
};
