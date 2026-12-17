<?php
// MotoGo24 Předplatné — „proč je to zdarma / proč se to platí“ u výpůjčky z předplatného a věty pro zbylé kódy
// odmítnutí (2026-12-17). {…} dosazuje JS. Úplnost kódů hlídá scripts/sub_codes_check.php.
return [
    'sub.ui.w_rent' => 'Alquiler de la moto: 0 Kč — gratis dentro de tu suscripción {plan}',
    'sub.ui.w_gear' => 'Equipación para piloto y acompañante: 0 Kč — gratis dentro de tu suscripción',
    'sub.ui.w_cancel' => 'Cancelar y acortar la reserva: gratis hasta que recojas la moto — dentro de tu suscripción',
    'sub.ui.w_limit' => 'El plan {plan} permite un alquiler de como máximo {days} seguidos. Un periodo más largo solo es posible pagando días extra según la tarifa.',
    'sub.ui.w_delivery' => 'La entrega y la recogida no forman parte de la suscripción: las pagas a la tarifa reducida de tu plan.',
    'sub.ui.w_total_free' => 'A pagar: {price} — gratis dentro de tu suscripción {plan}',
    'sub.ui.w_total_delivery' => 'A pagar: {price} — solo la entrega a la tarifa de tu plan; el alquiler es gratis dentro de tu suscripción {plan}',
    'sub.ui.w_extra_paid' => 'Días extra por encima del límite del plan ({n}): {price} — se cobran según la tarifa porque quedan fuera de la suscripción',
    'sub.ui.w_extra_waived' => 'Días extra perdonados por nuestro equipo ({n}): 0 Kč',
    'sub.ui.w_delivery_paid' => 'Entrega / recogida: {price} — no forma parte de la suscripción, se cobra a la tarifa reducida de tu plan',
    'sub.ui.w_list' => 'Precio normal de estas fechas: {price}. Con la suscripción {plan}: 0 Kč.',
    'sub.ui.w_confirm' => 'Alquiler de la moto y equipación: 0 Kč — gratis dentro de tu suscripción {plan}.',
    'sub.ui.w_confirm_paid' => 'Has pagado {price}: solo lo que no forma parte de la suscripción (entrega a la tarifa de tu plan o días extra por encima del límite del plan).',
    'sub.ui.w_booking_free' => '0 Kč — gratis dentro de tu suscripción',
    'sub.ui.e_unknown' => 'Esto no se ha podido completar ahora. Inténtalo de nuevo. Si sigue sin funcionar, escríbenos a {email} o llama al {phone}: te ayudaremos.',
    'sub.ui.e_early_start_blocked' => 'No puedes empezar a rodar ahora mismo: en los últimos 12 meses desististe de otra suscripción, así que solo puedes rodar cuando termine el plazo de desistimiento. La fecha la ves en la gestión de la suscripción.',
    'sub.ui.e_customer_overlap' => 'Ya tienes otra reserva en estas fechas. Elige otras fechas o modifica primero la otra reserva.',
    'sub.ui.e_active_subscription' => 'Mientras tu suscripción esté activa, esto no se puede hacer. Termina primero la suscripción en la gestión de la suscripción.',
    'sub.ui.e_card_active' => 'La tarjeta de pago vuelve a estar conectada, no hace falta introducirla. Carga el estado actual.',
];
