<?php
// MotoGo24 Předplatné — „proč je to zdarma / proč se to platí“ u výpůjčky z předplatného a věty pro zbylé kódy
// odmítnutí (2026-12-17). {…} dosazuje JS. Úplnost kódů hlídá scripts/sub_codes_check.php.
return [
    'sub.ui.w_rent' => 'Motorcycle rental: 0 Kč — free as part of your {plan} subscription',
    'sub.ui.w_gear' => 'Gear for rider and passenger: 0 Kč — free as part of your subscription',
    'sub.ui.w_cancel' => 'Cancelling and shortening a booking: free until you pick up the motorcycle — as part of your subscription',
    'sub.ui.w_limit' => 'The {plan} plan allows a rental of at most {days} in a row. A longer period is possible only by paying for extra days at list price.',
    'sub.ui.w_delivery' => 'Delivery and collection are not part of the subscription — you pay them at the reduced rate of your plan.',
    'sub.ui.w_total_free' => 'To pay: {price} — free as part of your {plan} subscription',
    'sub.ui.w_total_delivery' => 'To pay: {price} — delivery only, at your plan rate; the rental is free as part of your {plan} subscription',
    'sub.ui.w_extra_paid' => 'Extra days above the plan limit ({n}): {price} — charged at list price because they are beyond the subscription',
    'sub.ui.w_extra_waived' => 'Extra days waived by our staff ({n}): 0 Kč',
    'sub.ui.w_delivery_paid' => 'Delivery / collection: {price} — not part of the subscription, charged at the reduced rate of your plan',
    'sub.ui.w_list' => 'List price for these dates: {price}. With the {plan} subscription: 0 Kč.',
    'sub.ui.w_confirm' => 'Motorcycle rental and gear: 0 Kč — free as part of your {plan} subscription.',
    'sub.ui.w_confirm_paid' => 'You paid {price} — only what is not part of the subscription (delivery at your plan rate, or extra days above the plan limit).',
    'sub.ui.w_booking_free' => '0 Kč — free as part of your subscription',
    'sub.ui.e_unknown' => 'This could not be completed right now. Please try again. If it still does not work, write to us at {email} or call {phone} — we will help you.',
    'sub.ui.e_early_start_blocked' => 'You cannot start riding right away: you withdrew from another subscription in the last 12 months, so you can ride only after the withdrawal period ends. You can see the date in subscription management.',
    'sub.ui.e_customer_overlap' => 'You already have another booking in this period. Please choose different dates, or change the other booking first.',
    'sub.ui.e_active_subscription' => 'This cannot be done while your subscription is running. Please end the subscription in subscription management first.',
    'sub.ui.e_card_active' => 'The payment card is connected again, there is no need to enter it. Please load the current status.',
];
