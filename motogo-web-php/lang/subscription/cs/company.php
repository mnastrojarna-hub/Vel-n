<?php
// MotoGo24 Předplatné — fakturace na firmu při koupi a ve správě (js/subscription-company.js).
// Pole se ukáže jen když ho server ohlásí (get_subscription_offer → company_invoice). Smlouva zůstává na jméno zákazníka.
return [
    'sub.ui.co_title' => 'Fakturační údaje',
    'sub.ui.co_toggle' => 'Fakturovat na firmu',
    'sub.ui.co_note' => 'Smlouva o předplatném zůstává na vaše jméno, firma bude jen na dokladech.',
    'sub.ui.co_name' => 'Název firmy',
    'sub.ui.co_ico' => 'IČO',
    'sub.ui.co_dic' => 'DIČ (nepovinné)',
    'sub.ui.co_address' => 'Adresa firmy (sídlo)',
    'sub.ui.co_err_fill' => 'Vyplňte prosím název firmy nebo IČO.',
    'sub.ui.co_err_ico' => 'IČO nemá platný tvar.',
    'sub.ui.co_err_dic' => 'DIČ nemá platný tvar.',
    'sub.ui.co_err_save' => 'Firemní údaje se nepodařilo uložit. Zkuste to prosím znovu.',
    'sub.ui.co_save' => 'Uložit fakturační údaje',
    'sub.ui.co_saved' => 'Fakturační údaje jsme uložili. Použijeme je na další doklady.',
    'sub.ui.co_cleared' => 'Další doklady vystavíme na vaše jméno.',
];
