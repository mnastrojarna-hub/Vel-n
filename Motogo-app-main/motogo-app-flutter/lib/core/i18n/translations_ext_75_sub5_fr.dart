// Předplatné — 5. vlna textů (fr): rozpis ceny ze serveru (řádek + důvod),
// důvod storna u úpravy, fakta tarifu v odmítnutích (migrace 20261215b7*).
// Registrace v `translations.dart`; klíče shodné ve všech 8 jazycích.

const Map<String, Map<String, String>> translationsExt75Sub5Fr = {
  'fr': {
    'subBd_rent_subscription': 'Location de la moto — gratuit avec ton abonnement {plan}',
    'subBd_gear_subscription': 'Équipement et accessoires — gratuit avec ton abonnement {plan}',
    'subBd_gear_paid': 'Accessoires et équipement',
    'subBd_extra_days_over_limit': 'Jours supplémentaires au-delà de la limite de la formule {plan} (limite {limit}, en plus {days}) au prix journalier normal',
    'subBd_extra_days_adjust': 'Ajustement du prix de la location de l’abonnement',
    'subBd_extra_days_waived_waived_by_staff': 'Jours supplémentaires au-delà de la limite de la formule {plan} ({days}) — offerts par le personnel, gratuit',
    'subBd_delivery_tariff_rate': 'Livraison / reprise — tarif réduit de la formule {plan} ({base} + {rate}/km), hors abonnement',
    'subBd_delivery_standard_rate': 'Livraison / reprise — hors abonnement',
    'subBd_rounding_card_rounding': 'Arrondi / complément du paiement par carte',
    'subEdExtraDaysPlan': 'Jours supplémentaires au-delà de la limite de la formule {plan} ({limit} jours par location) : {n} — supplément {price} (prix normal).',
    'subEdFreePlan': 'Modification dans le cadre de ton abonnement {plan} — 0 Kč.',
    'subEdRefundFree': 'Nous rembourserons {amount} (100 %) — tu n’as pas encore pris la moto et, en tant qu’abonné, tu annules gratuitement.',
    'subEdRefundTier': 'Pour les jours payés retirés, nous rembourserons {amount} ({pct} %) selon les conditions d’annulation — c’est le délai avant le début de la location qui compte.',
    'subFact_pause': 'La formule {plan} impose une pause de {n} jours entre les locations.',
    'subFact_max_future': 'Avec la formule {plan}, tu peux avoir au maximum {n} réservations à venir en même temps.',
    'subFact_overdue': 'Un paiement de {amount} est impayé depuis le {date}.',
    'subFact_plan': 'Ta formule : {plan}.',
    'subWhy_sub_not_active': 'L’abonnement n’est pas actif pour le moment, le tarif réduit de livraison ne peut donc pas être utilisé.',
    'subHow_sub_not_active': 'L’état et le paiement dû se trouvent dans la gestion de l’abonnement.',
    'pdSwapPayFirst': 'Cet échange comporte un supplément à payer d’abord. Rien n’a changé et rien n’a été débité – confirme à nouveau l’échange et continue vers le paiement.',
    'subEdNoRefund': 'Location plus courte — 0 Kč. Rien n’est remboursé, car tu n’as rien payé en plus pour les jours retirés.',
  },
};
