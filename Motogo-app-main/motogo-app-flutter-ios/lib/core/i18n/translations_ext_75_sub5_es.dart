// Předplatné — 5. vlna textů (es): rozpis ceny ze serveru (řádek + důvod),
// důvod storna u úpravy, fakta tarifu v odmítnutích (migrace 20261215b7*).
// Registrace v `translations.dart`; klíče shodné ve všech 8 jazycích.

const Map<String, Map<String, String>> translationsExt75Sub5Es = {
  'es': {
    'subBd_rent_subscription': 'Alquiler de la moto — gratis con tu suscripción {plan}',
    'subBd_gear_subscription': 'Equipación y accesorios — gratis con tu suscripción {plan}',
    'subBd_gear_paid': 'Accesorios y equipación',
    'subBd_extra_days_over_limit': 'Días extra sobre el límite del plan {plan} (límite {limit}, extra {days}) al precio diario normal',
    'subBd_extra_days_adjust': 'Ajuste de precio del alquiler de la suscripción',
    'subBd_extra_days_waived_waived_by_staff': 'Días extra sobre el límite del plan {plan} ({days}) — perdonados por el personal, gratis',
    'subBd_delivery_tariff_rate': 'Entrega / recogida — tarifa reducida del plan {plan} ({base} + {rate}/km), no forma parte de la suscripción',
    'subBd_delivery_standard_rate': 'Entrega / recogida — no forma parte de la suscripción',
    'subBd_rounding_card_rounding': 'Redondeo / ajuste del pago con tarjeta',
    'subEdExtraDaysPlan': 'Días extra sobre el límite del plan {plan} ({limit} días por alquiler): {n} — recargo {price} (precio normal).',
    'subEdFreePlan': 'Cambio dentro de tu suscripción {plan} — 0 Kč.',
    'subEdRefundFree': 'Devolveremos {amount} (100 %): aún no has recogido la moto y como suscriptor cancelas gratis.',
    'subEdRefundTier': 'Por los días de pago eliminados devolveremos {amount} ({pct} %) según las condiciones de cancelación; decide el tiempo hasta el inicio del alquiler.',
    'subFact_pause': 'El plan {plan} tiene una pausa de {n} días entre alquileres.',
    'subFact_max_future': 'Con el plan {plan} puedes tener como máximo {n} reservas futuras a la vez.',
    'subFact_overdue': 'Tenemos un pago pendiente de {amount} desde el {date}.',
    'subFact_plan': 'Tu plan: {plan}.',
    'subWhy_sub_not_active': 'La suscripción no está activa ahora, por eso no se puede usar la tarifa reducida de entrega.',
    'subHow_sub_not_active': 'El estado y el pago pendiente están en la gestión de la suscripción.',
    'pdSwapPayFirst': 'Este cambio tiene un suplemento que hay que pagar primero. No ha cambiado nada y no se ha cargado nada: confirma el cambio de nuevo y continúa al pago.',
    'subEdNoRefund': 'Alquiler más corto — 0 Kč. No se devuelve nada porque no pagaste nada extra por los días eliminados.',
  },
};
