// Předplatné — 5. vlna textů (en): rozpis ceny ze serveru (řádek + důvod),
// důvod storna u úpravy, fakta tarifu v odmítnutích (migrace 20261215b7*).
// Registrace v `translations.dart`; klíče shodné ve všech 8 jazycích.

const Map<String, Map<String, String>> translationsExt75Sub5En = {
  'en': {
    'subBd_rent_subscription': 'Motorcycle rental — free with your {plan} subscription',
    'subBd_gear_subscription': 'Gear and accessories — free with your {plan} subscription',
    'subBd_gear_paid': 'Accessories and gear',
    'subBd_extra_days_over_limit': 'Extra days over the {plan} plan limit (limit {limit}, extra {days}) at the regular daily price',
    'subBd_extra_days_adjust': 'Price adjustment of the subscription rental',
    'subBd_extra_days_waived_waived_by_staff': 'Extra days over the {plan} plan limit ({days}) — waived by staff, free',
    'subBd_delivery_tariff_rate': 'Delivery / collection — discounted {plan} plan rate ({base} + {rate}/km), not part of the subscription',
    'subBd_delivery_standard_rate': 'Delivery / collection — not part of the subscription',
    'subBd_rounding_card_rounding': 'Card payment rounding / top-up',
    'subEdExtraDaysPlan': 'Extra days over the {plan} plan limit ({limit} days per rental): {n} — surcharge {price} (regular price).',
    'subEdFreePlan': 'Change within your {plan} subscription — 0 Kč.',
    'subEdRefundFree': 'We will refund {amount} (100 %) — you have not picked up the motorcycle yet and as a subscriber you cancel for free.',
    'subEdRefundTier': 'For the removed paid days we will refund {amount} ({pct} %) under the cancellation terms — the time until the rental starts decides.',
    'subFact_pause': 'The {plan} plan has a {n}-day pause between rentals.',
    'subFact_max_future': 'With the {plan} plan you can have at most {n} future bookings at a time.',
    'subFact_overdue': 'We have had an unpaid payment of {amount} on record since {date}.',
    'subFact_plan': 'Your plan: {plan}.',
    'subWhy_sub_not_active': 'The subscription is not active right now, so the discounted delivery rate cannot be used.',
    'subHow_sub_not_active': 'You will find the status and any payment due in subscription management.',
    'pdSwapPayFirst': 'This swap has a surcharge that has to be paid first. Nothing has changed and nothing was charged – confirm the swap again and continue to payment.',
    'subEdNoRefund': 'Shorter rental — 0 Kč. Nothing is refunded because you paid nothing extra for the removed days.',
  },
};
