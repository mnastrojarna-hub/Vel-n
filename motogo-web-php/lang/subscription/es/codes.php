<?php
// MotoGo24 Předplatné — soulad s finálním SQL (P12c, 2026-12-14): odhad doplatku vyššího tarifu, důvody neobnovené
// platby, stav plateb, pozastavení obsluhou, dluh ukončeného předplatného. {…} dosazuje JS.
return [
    'sub.ui.a_up_quote_est' => 'Cambio a {plan}: diferencia de aproximadamente {price}, después {monthly} al mes. Calculamos el importe exacto en el momento del pago y lo verás en la página de pago antes de confirmar; si pagas con la tarjeta guardada en la suscripción, lo cobramos al instante y lo mostramos en la confirmación.',
    'sub.ui.rt_up_paid' => 'Hemos cobrado la diferencia de {price} en tu tarjeta. El plan {plan} se activará en cuanto el banco confirme el pago: esta página se actualizará sola.',
    'sub.ui.rt_up_done' => 'Listo: la diferencia de {price} está pagada y se aplica el plan {plan}.',
    'sub.ui.e_upgrade_not_charged' => 'No se ha podido cobrar la diferencia en la tarjeta y el plan no ha cambiado. Inténtalo de nuevo o elige transferencia / QR o criptomoneda.',
    'sub.ui.nr_withdrawn' => 'Motivo: desististe del contrato de suscripción.',
    'sub.ui.nr_auto_renew_off' => 'Motivo: la renovación automática estaba desactivada y el periodo ha terminado entretanto.',
    'sub.ui.nr_other_subscription' => 'Motivo: ya tienes otra suscripción activa.',
    'sub.ui.nr_plan_gone' => 'Motivo: este plan ya no se ofrece.',
    'sub.ui.nr_sales_closed' => 'Motivo: la venta de suscripciones está en pausa ahora mismo.',
    'sub.ui.nr_cancelled_by_staff' => 'Motivo: nuestro equipo dio por terminada la suscripción.',
    'sub.ui.nr_blocked' => 'Motivo: la cuenta está bloqueada.',
    'sub.ui.e_auto_renew_off' => 'Ahora no se puede pagar el próximo periodo porque tienes desactivada la renovación automática. Actívala e inténtalo de nuevo.',
    'sub.ui.e_delivery_payment_required' => 'La reserva tiene una entrega sin pagar. Págala en Mis reservas y vuelve a intentarlo.',
    'sub.ui.e_needs_card' => 'La suscripción no tiene ninguna tarjeta de pago conectada. Introdúcela de nuevo y podrás continuar.',
    'sub.ui.ps_void' => 'anulado, no cobrado',
    'sub.ui.op_debt' => 'Importe pendiente',
    'sub.ui.m_admin_suspended' => 'El equipo de MotoGo24 ha suspendido la suscripción. Te escribiremos por correo electrónico con los siguientes pasos; hasta entonces no hay nada que pagar. Contacto: {email}, {phone}.',
    'sub.ui.rv_debt_title' => 'Importe impagado de la suscripción terminada',
    'sub.ui.rv_debt_text' => 'De la suscripción terminada quedan por pagar {price}. Al pagarlo se salda la deuda; la suscripción no se restablece con ello.',
];
