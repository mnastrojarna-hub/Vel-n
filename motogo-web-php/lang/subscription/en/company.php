<?php
// MotoGo24 Předplatné — fakturace na firmu při koupi a ve správě (js/subscription-company.js).
// Pole se ukáže jen když ho server ohlásí (get_subscription_offer → company_invoice). Smlouva zůstává na jméno zákazníka.
return [
    'sub.ui.co_title' => 'Billing details',
    'sub.ui.co_toggle' => 'Invoice to a company',
    'sub.ui.co_note' => 'The subscription contract stays in your name; the company appears on invoices only.',
    'sub.ui.co_name' => 'Company name',
    'sub.ui.co_ico' => 'Company ID',
    'sub.ui.co_dic' => 'VAT number (optional)',
    'sub.ui.co_address' => 'Company address (registered office)',
    'sub.ui.co_err_fill' => 'Please enter the company name or company ID.',
    'sub.ui.co_err_ico' => 'The company ID is not in a valid format.',
    'sub.ui.co_err_dic' => 'The VAT number is not in a valid format.',
    'sub.ui.co_err_save' => 'We could not save the company details. Please try again.',
    'sub.ui.co_save' => 'Save billing details',
    'sub.ui.co_saved' => 'Billing details saved. We will use them on future invoices.',
    'sub.ui.co_cleared' => 'Future invoices will be issued in your name.',
];
