<?php
// MotoGo24 Předplatné — fakturace na firmu při koupi a ve správě (js/subscription-company.js).
// Pole se ukáže jen když ho server ohlásí (get_subscription_offer → company_invoice). Smlouva zůstává na jméno zákazníka.
return [
    'sub.ui.co_title' => 'Datos de facturación',
    'sub.ui.co_toggle' => 'Facturar a una empresa',
    'sub.ui.co_note' => 'El contrato de suscripción sigue a tu nombre; la empresa solo aparece en las facturas.',
    'sub.ui.co_name' => 'Nombre de la empresa',
    'sub.ui.co_ico' => 'NIF de la empresa',
    'sub.ui.co_dic' => 'NIF-IVA (opcional)',
    'sub.ui.co_address' => 'Dirección de la empresa (domicilio social)',
    'sub.ui.co_err_fill' => 'Introduce el nombre de la empresa o su NIF.',
    'sub.ui.co_err_ico' => 'El NIF de la empresa no tiene un formato válido.',
    'sub.ui.co_err_dic' => 'El NIF-IVA no tiene un formato válido.',
    'sub.ui.co_err_save' => 'No hemos podido guardar los datos de la empresa. Inténtalo de nuevo.',
    'sub.ui.co_save' => 'Guardar datos de facturación',
    'sub.ui.co_saved' => 'Datos de facturación guardados. Los usaremos en las próximas facturas.',
    'sub.ui.co_cleared' => 'Las próximas facturas se emitirán a tu nombre.',
];
