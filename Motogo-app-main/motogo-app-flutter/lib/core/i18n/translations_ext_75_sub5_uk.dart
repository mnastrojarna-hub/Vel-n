// Předplatné — 5. vlna textů (uk): rozpis ceny ze serveru (řádek + důvod),
// důvod storna u úpravy, fakta tarifu v odmítnutích (migrace 20261215b7*).
// Registrace v `translations.dart`; klíče shodné ve všech 8 jazycích.

const Map<String, Map<String, String>> translationsExt75Sub5Uk = {
  'uk': {
    'subBd_rent_subscription': 'Оренда мотоцикла — безкоштовно в межах підписки {plan}',
    'subBd_gear_subscription': 'Екіпірування та аксесуари — безкоштовно в межах підписки {plan}',
    'subBd_gear_paid': 'Аксесуари та екіпірування',
    'subBd_extra_days_over_limit': 'Додаткові дні понад ліміт тарифу {plan} (ліміт {limit}, додатково {days}) за звичайною денною ціною',
    'subBd_extra_days_adjust': 'Коригування ціни оренди за підпискою',
    'subBd_extra_days_waived_waived_by_staff': 'Додаткові дні понад ліміт тарифу {plan} ({days}) — подаровано персоналом, безкоштовно',
    'subBd_delivery_tariff_rate': 'Доставка / забирання — пільгова ставка тарифу {plan} ({base} + {rate}/км), не входить до підписки',
    'subBd_delivery_standard_rate': 'Доставка / забирання — не входить до підписки',
    'subBd_rounding_card_rounding': 'Округлення / вирівнювання оплати карткою',
    'subEdExtraDaysPlan': 'Додаткові дні понад ліміт тарифу {plan} ({limit} днів на оренду): {n} — доплата {price} (звичайна ціна).',
    'subEdFreePlan': 'Зміна в межах підписки {plan} — 0 Kč.',
    'subEdRefundFree': 'Повернемо {amount} (100 %) — мотоцикл ще не отримано, а передплатник скасовує безкоштовно.',
    'subEdRefundTier': 'За вилучені оплачені дні повернемо {amount} ({pct} %) за умовами скасування — вирішує час до початку оренди.',
    'subFact_pause': 'Тариф {plan} має паузу {n} днів між орендами.',
    'subFact_max_future': 'У тарифі {plan} можна мати одночасно не більше {n} майбутніх бронювань.',
    'subFact_overdue': 'З {date} маємо неоплачений платіж {amount}.',
    'subFact_plan': 'Твій тариф: {plan}.',
    'subWhy_sub_not_active': 'Підписка зараз не активна, тому пільгову ставку доставки застосувати не можна.',
    'subHow_sub_not_active': 'Стан і можливий платіж знайдеш у керуванні підпискою.',
    'pdSwapPayFirst': 'Ця заміна має доплату, яку спершу потрібно сплатити. Нічого не змінилося і нічого не списано – підтвердь заміну ще раз і перейди до оплати.',
    'subEdNoRefund': 'Коротша оренда — 0 Kč. Нічого не повертається, бо за вилучені дні ти нічого не доплачував.',
  },
};
