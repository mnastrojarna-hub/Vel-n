<?php
// MotoGo24 Předplatné — ztracená vazba platební karty u měsíčního předplatného (P13 F-K, FK1, 2026-12-14).
// {date} dosazuje JS. Žádná hláška neposílá zákazníka „zavolat / napsat“ (P10 §5).
return [
    'sub.ui.nc_title' => 'Tu tarjeta de pago ya no está conectada',
    'sub.ui.nc_text' => 'Tu suscripción sigue activa hasta el {date}. Sin una tarjeta conectada no podemos cobrar la próxima cuota mensual: introduce la tarjeta de nuevo para que la suscripción continúe sin interrupción.',
    'sub.ui.nc_text0' => 'Tu suscripción sigue activa hasta la fecha pagada. Sin una tarjeta conectada no podemos cobrar la próxima cuota mensual: introduce la tarjeta de nuevo para que la suscripción continúe sin interrupción.',
    'sub.ui.b_rebind_card' => 'Introducir la tarjeta de nuevo',
    'sub.ui.rt_card_ok' => 'Gracias, estamos verificando la tarjeta. En cuanto el banco la confirme, esta página se actualizará sola.',
    'sub.ui.rt_card_done' => 'Listo: la tarjeta está conectada y cobraremos de ella las próximas cuotas.',
    'sub.ui.rt_card_cancel' => 'No has terminado de introducir la tarjeta. No ha cambiado nada: puedes introducirla cuando quieras con el botón de abajo.',
    'sub.ui.rt_card_slow' => 'La confirmación de la tarjeta aún no ha llegado. Si terminaste de introducirla, vuelve a cargar esta página en un momento; si no, introduce la tarjeta otra vez con el botón de abajo.',
    'sub.ui.e_not_monthly' => 'Esta suscripción no se paga mensualmente con tarjeta, así que no hace falta introducir ninguna tarjeta. Carga el estado actual.',
    'sub.ui.e_rebind_wrong_status' => 'Ahora no se puede introducir la tarjeta porque el estado de tu suscripción ha cambiado entretanto. Carga el estado actual: verás cuál es el siguiente paso.',
    'sub.ui.e_rebind_unavailable' => 'Ahora mismo no es posible introducir la tarjeta. Inténtalo más tarde: mientras tanto, tu suscripción sigue activa hasta la fecha pagada.',
];
