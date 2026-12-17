<?php
// MotoGo24 Předplatné — fakturace na firmu při koupi a ve správě (js/subscription-company.js).
// Pole se ukáže jen když ho server ohlásí (get_subscription_offer → company_invoice). Smlouva zůstává na jméno zákazníka.
return [
    'sub.ui.co_title' => 'Coordonnées de facturation',
    'sub.ui.co_toggle' => 'Facturer à une société',
    'sub.ui.co_note' => 'Le contrat d\'abonnement reste à votre nom ; la société figure uniquement sur les factures.',
    'sub.ui.co_name' => 'Nom de la société',
    'sub.ui.co_ico' => 'Numéro d\'identification de la société',
    'sub.ui.co_dic' => 'Numéro de TVA (facultatif)',
    'sub.ui.co_address' => 'Adresse de la société (siège)',
    'sub.ui.co_err_fill' => 'Merci d\'indiquer le nom de la société ou son numéro d\'identification.',
    'sub.ui.co_err_ico' => 'Le numéro d\'identification de la société n\'a pas un format valide.',
    'sub.ui.co_err_dic' => 'Le numéro de TVA n\'a pas un format valide.',
    'sub.ui.co_err_save' => 'Impossible d\'enregistrer les coordonnées de la société. Merci de réessayer.',
    'sub.ui.co_save' => 'Enregistrer les coordonnées de facturation',
    'sub.ui.co_saved' => 'Coordonnées de facturation enregistrées. Nous les utiliserons pour les prochaines factures.',
    'sub.ui.co_cleared' => 'Les prochaines factures seront établies à votre nom.',
];
