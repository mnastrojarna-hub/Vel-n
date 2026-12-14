<?php
// MotoGo24 Předplatné — ztracená vazba platební karty u měsíčního předplatného (P13 F-K, FK1, 2026-12-14).
// {date} dosazuje JS. Žádná hláška neposílá zákazníka „zavolat / napsat“ (P10 §5).
return [
    'sub.ui.nc_title' => 'Your payment card is no longer connected',
    'sub.ui.nc_text' => 'Your subscription keeps running until {date}. Without a connected card we cannot take the next monthly instalment — please enter your card again so the subscription continues without a break.',
    'sub.ui.nc_text0' => 'Your subscription keeps running until the paid date. Without a connected card we cannot take the next monthly instalment — please enter your card again so the subscription continues without a break.',
    'sub.ui.b_rebind_card' => 'Enter card again',
    'sub.ui.rt_card_ok' => 'Thank you, we are verifying the card. As soon as the bank confirms it, this page updates itself.',
    'sub.ui.rt_card_done' => 'Done — the card is connected and we will take the next instalments from it.',
    'sub.ui.rt_card_cancel' => 'You did not finish entering the card. Nothing has changed — you can enter it at any time with the button below.',
    'sub.ui.rt_card_slow' => 'The card confirmation has not arrived yet. If you finished entering the card, reload this page in a moment; otherwise enter the card once more with the button below.',
    'sub.ui.e_not_monthly' => 'This subscription is not paid monthly by card, so there is no need to enter a card. Please load the current status.',
    'sub.ui.e_rebind_wrong_status' => 'The card cannot be entered right now because the status of your subscription has changed in the meantime. Please load the current status — you will see the next step.',
    'sub.ui.e_rebind_unavailable' => 'Entering a card is not available right now. Please try again later — your subscription keeps running until the paid date in the meantime.',
];
