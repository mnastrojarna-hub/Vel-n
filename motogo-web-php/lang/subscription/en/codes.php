<?php
// MotoGo24 Předplatné — soulad s finálním SQL (P12c, 2026-12-14): odhad doplatku vyššího tarifu, důvody neobnovené
// platby, stav plateb, pozastavení obsluhou, dluh ukončeného předplatného. {…} dosazuje JS.
return [
    'sub.ui.a_up_quote_est' => 'Upgrade to {plan}: a difference of approximately {price}, then {monthly} a month. We calculate the exact amount at the moment of payment and you will see it on the payment page before you confirm; when paying with the card saved for the subscription we charge it right away and show it in the confirmation.',
    'sub.ui.rt_up_paid' => 'We have charged the difference of {price} to your card. The {plan} plan switches on as soon as the bank confirms the payment — this page updates itself.',
    'sub.ui.rt_up_done' => 'Done — the difference of {price} is paid and the {plan} plan applies.',
    'sub.ui.e_upgrade_not_charged' => 'The difference could not be charged to the card and the plan has not changed. Please try again, or choose bank transfer / QR or cryptocurrency.',
    'sub.ui.nr_withdrawn' => 'Reason: you withdrew from the subscription contract.',
    'sub.ui.nr_auto_renew_off' => 'Reason: automatic renewal was switched off and the period has ended in the meantime.',
    'sub.ui.nr_other_subscription' => 'Reason: you already have another running subscription.',
    'sub.ui.nr_plan_gone' => 'Reason: this plan is no longer offered.',
    'sub.ui.nr_sales_closed' => 'Reason: the sale of subscriptions is paused at the moment.',
    'sub.ui.nr_cancelled_by_staff' => 'Reason: the subscription was ended by our staff.',
    'sub.ui.nr_blocked' => 'Reason: the account is blocked.',
    'sub.ui.e_auto_renew_off' => 'The next period cannot be paid now because automatic renewal is switched off. Please switch it on and try again.',
    'sub.ui.e_delivery_payment_required' => 'The booking has unpaid delivery. Please pay it in My bookings and then try again.',
    'sub.ui.e_needs_card' => 'No payment card is connected to the subscription. Please enter it again — then you can continue.',
    'sub.ui.ps_void' => 'cancelled, not charged',
    'sub.ui.op_debt' => 'Outstanding amount',
    'sub.ui.m_admin_suspended' => 'The subscription was suspended by MotoGo24 staff. We will contact you by e-mail with the next steps — until then there is nothing to pay. Contact: {email}, {phone}.',
    'sub.ui.rv_debt_title' => 'Unpaid amount from the ended subscription',
    'sub.ui.rv_debt_text' => '{price} from the ended subscription remains to be paid. Paying it closes the debt; it does not restore the subscription.',
];
